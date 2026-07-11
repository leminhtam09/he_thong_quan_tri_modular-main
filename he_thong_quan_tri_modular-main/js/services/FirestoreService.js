// FirestoreService.js
// Firestore is the source of truth. localStorage is only for cache/drafts.

import { auth, db } from '../firebase.js';

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

const COLLECTIONS = {
  users: 'users',
  projects: 'projects'
};

const SUBCOLLECTIONS = {
  members: 'members',
  tasks: 'tasks',
  settings: 'settings',
  boards: 'boards'
};

function requireSignedIn() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('AUTH_REQUIRED: please sign in before using Firestore.');
  }
  return user;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function uniqueStrings(values) {
  return [...new Set((values || []).map((value) => String(value || '').trim()).filter(Boolean))];
}

function toDateMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortByCreatedAtDesc(items) {
  return [...items].sort((a, b) => toDateMillis(b.createdAt) - toDateMillis(a.createdAt));
}

function publicUserPayload(user) {
  const email = normalizeEmail(user.email);
  const displayName = user.displayName || user.name || '';
  const existingProfile = user.profile && typeof user.profile === 'object' ? user.profile : {};
  const strengths = normalizeStrengths(user.strengths || existingProfile.strengths);
  const skillLevel = normalizeSkillLevel(user.skillLevel || existingProfile.skillLevel);
  const mainTasks = String(user.mainTasks || existingProfile.mainTasks || '').trim();

  return {
    uid: String(user.uid),
    displayName,
    name: user.name || displayName,
    email,
    emailLower: email,
    profile: {
      email,
      strengths,
      skillLevel,
      mainTasks
    },
    strengths,
    skillLevel,
    mainTasks,
    avatar: user.photoURL || user.avatar || '',
    role: user.role || 'member',
    skills: Array.isArray(user.skills) ? user.skills : [],
    maxWorkload: Number.isFinite(Number(user.maxWorkload)) ? Number(user.maxWorkload) : 4,
    updatedAt: serverTimestamp(),
    createdAt: user.createdAt || serverTimestamp()
  };
}

function normalizeStrengths(values) {
  if (Array.isArray(values)) return uniqueStrings(values);
  return uniqueStrings(String(values || '').split(','));
}

function normalizeSkillLevel(value) {
  const level = String(value || '').trim();
  return ['Junior', 'Mid', 'Senior'].includes(level) ? level : 'Mid';
}

function normalizeProjectMember(member = {}) {
  const email = normalizeEmail(member.email);
  const role = member.role || (member.mainRole === 'Project Owner' ? 'owner' : 'member');

  return {
    userId: String(member.userId || member.uid || member.id || ''),
    email,
    displayName: member.displayName || member.name || email,
    role,
    mainRole: member.mainRole || (role === 'owner' ? 'Project Owner' : ''),
    strengths: normalizeStrengths(member.strengths),
    skillLevel: normalizeSkillLevel(member.skillLevel),
    joinedAt: member.joinedAt || new Date().toISOString()
  };
}

function profileSource(user = {}, profile = {}) {
  const hasExplicitProfile = profile && Object.keys(profile).length > 0;
  if (hasExplicitProfile) return profile;
  if (user.profile && typeof user.profile === 'object') return user.profile;
  return user;
}

function projectMemberPayload({ projectId, user, role = 'member', addedBy, profile = {} }) {
  const email = normalizeEmail(user.email);
  const source = profileSource(user, profile);
  const mainRole = source.mainRole || source.mainTasks || (role === 'owner' ? 'Project Owner' : '');

  return {
    projectId: String(projectId),
    userId: String(user.uid || user.userId || user.id),
    email,
    displayName: user.displayName || user.name || email,
    role,
    mainRole,
    strengths: normalizeStrengths(source.strengths),
    skillLevel: normalizeSkillLevel(source.skillLevel),
    addedBy: String(addedBy || ''),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
}

function projectMemberArrayPayload({ user, role = 'member', profile = {} }) {
  const email = normalizeEmail(user.email);
  const source = profileSource(user, profile);
  const mainRole = source.mainRole || source.mainTasks || (role === 'owner' ? 'Project Owner' : '');

  return normalizeProjectMember({
    userId: user.uid || user.userId || user.id,
    email,
    displayName: user.displayName || user.name || email,
    role,
    mainRole,
    strengths: source.strengths,
    skillLevel: source.skillLevel,
    joinedAt: source.joinedAt
  });
}

function keywordTokens(values) {
  return uniqueStrings(
    values
      .flatMap((value) => String(value || '').split(/[\s,;#/|]+/))
      .map((value) => value.toLowerCase())
  );
}

function taskKeywords(task = {}) {
  return keywordTokens([
    task.title,
    task.name,
    task.skill,
    ...(Array.isArray(task.keywords) ? task.keywords : [task.keywords]),
    ...(Array.isArray(task.tags) ? task.tags : [task.tags]),
    ...(Array.isArray(task.requiredSkills) ? task.requiredSkills : [])
  ]);
}

function skillLevelWeight(level) {
  if (level === 'Senior') return 3;
  if (level === 'Mid') return 2;
  return 1;
}

function assigneeEmail(task = {}) {
  return normalizeEmail(task.assignee || task.assignedTo);
}

function isTaskUnassigned(task = {}) {
  const assignee = String(task.assignee || task.assignedTo || '').trim();
  return !assignee || assignee === 'None';
}

function scoreMemberForTask(member, task, activeCount = 0) {
  const taskSet = new Set(taskKeywords(task));
  const strengths = normalizeStrengths(member.strengths).map((value) => value.toLowerCase());
  const roleTokens = keywordTokens([member.mainRole, member.role]);

  let score = 0;

  // Exact strength-to-keyword matches are the strongest signal.
  strengths.forEach((strength) => {
    const strengthTokens = keywordTokens([strength]);
    strengthTokens.forEach((token) => {
      if (taskSet.has(token)) score += 10;
    });

    // Partial phrases still matter, e.g. "Bug fixing" vs "fix login bug".
    if ([...taskSet].some((token) => strength.includes(token) || token.includes(strength))) {
      score += 4;
    }
  });

  // Main role is a secondary tie-breaker.
  roleTokens.forEach((token) => {
    if (taskSet.has(token)) score += 3;
  });

  // Seniority is useful, but kept lower than skill match to avoid overloading seniors.
  score += skillLevelWeight(member.skillLevel);

  // Light load balancing: prefer a similarly skilled member with less active work.
  score -= activeCount * 0.5;

  return score;
}

function pickBestMemberForTask(task, members, activeCounts) {
  let best = null;
  let bestScore = 0;

  members.forEach((member) => {
    if (!member.email) return;
    const score = scoreMemberForTask(member, task, activeCounts.get(member.email) || 0);
    if (score > bestScore) {
      best = member;
      bestScore = score;
    }
  });

  return best ? { member: best, score: bestScore } : null;
}

export default class FirestoreService {
  async createUser(user) {
    if (!user?.uid) throw new Error('createUser: missing uid');

    const ref = doc(db, COLLECTIONS.users, String(user.uid));
    const existing = await getDoc(ref);
    const existingData = existing.exists() ? existing.data() : {};
    const payload = publicUserPayload({
      ...existingData,
      ...user,
      profile: user.profile || existingData.profile,
      strengths: user.strengths || existingData.strengths,
      skillLevel: user.skillLevel || existingData.skillLevel,
      mainTasks: user.mainTasks || existingData.mainTasks
    });
    if (existing.exists()) delete payload.createdAt;

    await setDoc(ref, payload, { merge: true });
    return { id: user.uid };
  }

  async getUser(uid) {
    if (!uid) return null;
    const ref = doc(db, COLLECTIONS.users, String(uid));
    const snap = await getDoc(ref);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  }

  async getUsers() {
    requireSignedIn();
    const snap = await getDocs(collection(db, COLLECTIONS.users));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => normalizeEmail(a.email).localeCompare(normalizeEmail(b.email)));
  }

  async updateUserProfile(uid, profile = {}) {
    const currentUser = requireSignedIn();
    if (!uid) throw new Error('updateUserProfile: missing uid');
    if (String(uid) !== currentUser.uid) {
      throw new Error('ONLY_SELF_PROFILE_UPDATE_ALLOWED');
    }

    const email = normalizeEmail(currentUser.email);
    const strengths = normalizeStrengths(profile.strengths);
    const skillLevel = normalizeSkillLevel(profile.skillLevel);
    const mainTasks = String(profile.mainTasks || '').trim();

    const payload = {
      email,
      emailLower: email,
      profile: {
        email,
        strengths,
        skillLevel,
        mainTasks
      },
      strengths,
      skillLevel,
      mainTasks,
      updatedAt: serverTimestamp()
    };

    await updateDoc(doc(db, COLLECTIONS.users, String(uid)), payload);
    return { id: uid, ...payload };
  }

  async findUserByEmail(email) {
    const emailLower = normalizeEmail(email);
    if (!emailLower) return null;

    const q = query(
      collection(db, COLLECTIONS.users),
      where('emailLower', '==', emailLower),
      limit(1)
    );

    const snap = await getDocs(q);
    const first = snap.docs[0];
    return first ? { id: first.id, ...first.data() } : null;
  }

  async createProject(project = {}) {
    const currentUser = requireSignedIn();
    const projectRef = project.id
      ? doc(db, COLLECTIONS.projects, String(project.id))
      : doc(collection(db, COLLECTIONS.projects));

    const name = project.name || project.projectName || project.title || '';
    if (!name.trim()) throw new Error('createProject: missing project name');

    const code = String(project.code || project.projectCode || '').trim().toUpperCase();
    const memberIds = uniqueStrings([currentUser.uid]);
    const ownerMember = projectMemberArrayPayload({
      user: currentUser,
      role: 'owner',
      profile: {
        mainRole: 'Project Owner',
        strengths: project.ownerStrengths || [],
        skillLevel: project.ownerSkillLevel || 'Senior'
      }
    });

    const payload = {
      code,
      name: name.trim(),
      title: name.trim(),
      description: project.description || '',
      status: project.status || 'active',
      ownerId: currentUser.uid,
      ownerEmail: normalizeEmail(currentUser.email),
      ownerDisplayName: currentUser.displayName || '',
      createdBy: normalizeEmail(currentUser.email),
      members: [ownerMember],
      memberEmails: [ownerMember.email],
      memberIds,
      memberCount: memberIds.length,
      visibility: 'private',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const batch = writeBatch(db);
    batch.set(projectRef, payload);

    batch.set(
      doc(projectRef, SUBCOLLECTIONS.members, currentUser.uid),
      projectMemberPayload({
        projectId: projectRef.id,
        user: currentUser,
        role: 'owner',
        addedBy: currentUser.uid,
        profile: ownerMember
      })
    );

    batch.set(doc(projectRef, SUBCOLLECTIONS.settings, 'default'), {
      projectId: projectRef.id,
      defaultTaskStatus: 'To-Do',
      allowMemberTaskUpdates: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    batch.set(doc(projectRef, SUBCOLLECTIONS.boards, 'default'), {
      projectId: projectRef.id,
      name: 'Default board',
      columns: ['To-Do', 'In Progress', 'Done'],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await batch.commit();

    const syncedAt = new Date().toISOString();
    return {
      id: projectRef.id,
      ...payload,
      createdAt: syncedAt,
      updatedAt: syncedAt
    };
  }

  async getProject(projectId) {
    if (!projectId) return null;
    const snap = await getDoc(doc(db, COLLECTIONS.projects, String(projectId)));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  }

  async getProjects({ ownerId, uid } = {}) {
    const currentUser = requireSignedIn();
    const viewerUid = uid || currentUser.uid;
    const colRef = collection(db, COLLECTIONS.projects);

    const constraints = ownerId
      ? [where('ownerId', '==', String(ownerId)), where('memberIds', 'array-contains', viewerUid)]
      : [where('memberIds', 'array-contains', viewerUid)];

    const snap = await getDocs(query(colRef, ...constraints));
    return sortByCreatedAtDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }

  subscribeProjects(cb, onError) {
    const currentUser = requireSignedIn();
    const q = query(
      collection(db, COLLECTIONS.projects),
      where('memberIds', 'array-contains', currentUser.uid)
    );

    return onSnapshot(
      q,
      (snap) => {
        cb(sortByCreatedAtDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
      },
      (error) => {
        if (onError) onError(error);
        else console.error('subscribeProjects error:', error);
      }
    );
  }

  async updateProject(projectId, patch = {}) {
    if (!projectId) throw new Error('updateProject: missing projectId');
    const blockedFields = [
      'ownerId',
      'ownerEmail',
      'createdBy',
      'memberIds',
      'memberEmails',
      'members',
      'memberCount',
      'createdAt'
    ];
    const sanitized = { ...patch };
    blockedFields.forEach((field) => delete sanitized[field]);

    await updateDoc(doc(db, COLLECTIONS.projects, String(projectId)), {
      ...sanitized,
      updatedAt: serverTimestamp()
    });
  }

  async deleteProject(projectId) {
    if (!projectId) throw new Error('deleteProject: missing projectId');
    await deleteDoc(doc(db, COLLECTIONS.projects, String(projectId)));
  }

  async addProjectMemberByEmail(projectId, email, role = 'member', profile = {}) {
    const user = await this.findUserByEmail(email);
    if (!user) {
      throw new Error('USER_NOT_FOUND: no account exists for this email.');
    }

    return this.addProjectMemberByUid(projectId, user.uid || user.id, role, profile);
  }

  async addProjectMemberByUid(projectId, userId, role = 'member', profile = {}) {
    const currentUser = requireSignedIn();
    if (!projectId) throw new Error('addProjectMemberByUid: missing projectId');
    if (!userId) throw new Error('addProjectMemberByUid: missing userId');

    const targetUser = await this.getUser(userId);
    if (!targetUser) throw new Error('USER_NOT_FOUND: target user profile is missing.');

    const projectRef = doc(db, COLLECTIONS.projects, String(projectId));
    const memberRef = doc(projectRef, SUBCOLLECTIONS.members, String(userId));

    await runTransaction(db, async (transaction) => {
      const projectSnap = await transaction.get(projectRef);
      if (!projectSnap.exists()) throw new Error('PROJECT_NOT_FOUND');

      const project = projectSnap.data();
      if (project.ownerId !== currentUser.uid) {
        throw new Error('ONLY_OWNER_CAN_ADD_MEMBERS');
      }

      const memberIds = Array.isArray(project.memberIds) ? project.memberIds : [];
      const members = Array.isArray(project.members) ? project.members.map(normalizeProjectMember) : [];
      const memberEmails = Array.isArray(project.memberEmails)
        ? project.memberEmails.map(normalizeEmail)
        : members.map((member) => member.email).filter(Boolean);
      const alreadyMember = memberIds.includes(String(userId));
      const memberProfile = projectMemberArrayPayload({
        user: targetUser,
        role,
        profile
      });
      const nextMembers = [
        ...members.filter((member) => member.userId !== String(userId)),
        memberProfile
      ];
      const nextMemberEmails = uniqueStrings([
        ...memberEmails,
        ...nextMembers.map((member) => member.email)
      ]);

      transaction.set(
        memberRef,
        projectMemberPayload({
          projectId,
          user: targetUser,
          role,
          addedBy: currentUser.uid,
          profile: memberProfile
        }),
        { merge: true }
      );

      if (!alreadyMember) {
        transaction.update(projectRef, {
          memberIds: arrayUnion(String(userId)),
          memberEmails: nextMemberEmails,
          members: nextMembers,
          memberCount: nextMembers.length,
          updatedAt: serverTimestamp()
        });
      } else {
        transaction.update(projectRef, {
          memberEmails: nextMemberEmails,
          members: nextMembers,
          memberCount: nextMembers.length,
          updatedAt: serverTimestamp()
        });
      }
    });

    return { id: String(userId), projectId: String(projectId), role };
  }

  async createMember(member = {}) {
    if (member.email) {
      return this.addProjectMemberByEmail(member.projectId, member.email, member.role, member);
    }

    return this.addProjectMemberByUid(member.projectId, member.userId || member.uid, member.role, member);
  }

  async getMembersByProject(projectId) {
    if (!projectId) return [];
    const snap = await getDocs(collection(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.members));
    const rawMembers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const members = await Promise.all(
      rawMembers.map(async (member) => {
        const user = member.userId ? await this.getUser(member.userId).catch(() => null) : null;
        const profile = user?.profile || {};
        return normalizeProjectMember({
          ...member,
          mainRole: member.mainRole || profile.mainTasks,
          strengths: normalizeStrengths(member.strengths).length ? member.strengths : profile.strengths,
          skillLevel: member.skillLevel || profile.skillLevel
        });
      })
    );

    if (members.length) {
      return members.sort((a, b) => toDateMillis(a.joinedAt) - toDateMillis(b.joinedAt));
    }

    const project = await this.getProject(projectId);
    return (Array.isArray(project?.members) ? project.members : [])
      .map(normalizeProjectMember)
      .sort((a, b) => toDateMillis(a.joinedAt) - toDateMillis(b.joinedAt));
  }

  subscribeProjectMembers(projectId, cb, onError) {
    if (!projectId) throw new Error('subscribeProjectMembers: missing projectId');
    const memberCol = collection(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.members);

    return onSnapshot(
      memberCol,
      async (snap) => {
        try {
          const rawMembers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const data = await Promise.all(
            rawMembers.map(async (member) => {
              const user = member.userId ? await this.getUser(member.userId).catch(() => null) : null;
              const profile = user?.profile || {};
              return normalizeProjectMember({
                ...member,
                mainRole: member.mainRole || profile.mainTasks,
                strengths: normalizeStrengths(member.strengths).length ? member.strengths : profile.strengths,
                skillLevel: member.skillLevel || profile.skillLevel
              });
            })
          );
          cb(data.sort((a, b) => toDateMillis(a.joinedAt) - toDateMillis(b.joinedAt)));
        } catch (error) {
          if (onError) onError(error);
          else console.error('subscribeProjectMembers hydrate error:', error);
        }
      },
      (error) => {
        if (onError) onError(error);
        else console.error('subscribeProjectMembers error:', error);
      }
    );
  }

  async updateMember(projectId, userId, patch = {}) {
    const currentUser = requireSignedIn();
    if (!projectId || !userId) throw new Error('updateMember: missing projectId/userId');
    const sanitized = { ...patch };
    delete sanitized.userId;
    delete sanitized.projectId;
    delete sanitized.joinedAt;

    const projectRef = doc(db, COLLECTIONS.projects, String(projectId));
    const memberRef = doc(projectRef, SUBCOLLECTIONS.members, String(userId));

    await runTransaction(db, async (transaction) => {
      const projectSnap = await transaction.get(projectRef);
      if (!projectSnap.exists()) throw new Error('PROJECT_NOT_FOUND');

      const project = projectSnap.data();
      if (project.ownerId !== currentUser.uid) {
        throw new Error('ONLY_OWNER_CAN_UPDATE_MEMBER_PROFILE');
      }

      const memberSnap = await transaction.get(memberRef);
      if (!memberSnap.exists()) throw new Error('MEMBER_NOT_FOUND');

      const currentMember = normalizeProjectMember({ id: userId, ...memberSnap.data() });
      const updatedMember = normalizeProjectMember({
        ...currentMember,
        ...sanitized,
        userId: currentMember.userId || String(userId),
        email: sanitized.email || currentMember.email,
        joinedAt: currentMember.joinedAt
      });
      const members = Array.isArray(project.members) ? project.members.map(normalizeProjectMember) : [];
      const sourceMembers = members.length ? members : [currentMember];
      let didUpdateMember = false;
      const nextMembers = sourceMembers.map((member) => {
        const shouldUpdate = member.userId === String(userId) || member.email === updatedMember.email;
        if (shouldUpdate) didUpdateMember = true;
        return shouldUpdate ? updatedMember : member;
      });

      if (!didUpdateMember) nextMembers.push(updatedMember);

      transaction.update(memberRef, {
        mainRole: updatedMember.mainRole,
        strengths: updatedMember.strengths,
        skillLevel: updatedMember.skillLevel,
        updatedAt: serverTimestamp()
      });

      transaction.update(projectRef, {
        members: nextMembers,
        memberEmails: uniqueStrings(nextMembers.map((member) => member.email)),
        memberCount: nextMembers.length,
        updatedAt: serverTimestamp()
      });
    });
  }

  async removeProjectMember(projectId, userId) {
    const currentUser = requireSignedIn();
    if (!projectId || !userId) throw new Error('removeProjectMember: missing projectId/userId');

    const projectRef = doc(db, COLLECTIONS.projects, String(projectId));
    const memberRef = doc(projectRef, SUBCOLLECTIONS.members, String(userId));

    await runTransaction(db, async (transaction) => {
      const projectSnap = await transaction.get(projectRef);
      if (!projectSnap.exists()) throw new Error('PROJECT_NOT_FOUND');

      const project = projectSnap.data();
      if (project.ownerId !== currentUser.uid) {
        throw new Error('ONLY_OWNER_CAN_REMOVE_MEMBERS');
      }

      if (project.ownerId === String(userId)) {
        throw new Error('OWNER_CANNOT_BE_REMOVED');
      }

      const members = Array.isArray(project.members) ? project.members.map(normalizeProjectMember) : [];
      const targetMember = members.find((member) => member.userId === String(userId));
      const nextMembers = members.filter((member) => member.userId !== String(userId));

      transaction.update(projectRef, {
        memberIds: arrayRemove(String(userId)),
        memberEmails: uniqueStrings(
          nextMembers
            .map((member) => member.email)
            .filter((email) => email !== targetMember?.email)
        ),
        members: nextMembers,
        memberCount: nextMembers.length,
        updatedAt: serverTimestamp()
      });
      transaction.delete(memberRef);
    });
  }

  async deleteMember(projectId, userId) {
    return this.removeProjectMember(projectId, userId);
  }

  async createTask(task = {}) {
    const currentUser = requireSignedIn();
    if (!task.projectId) throw new Error('createTask: missing projectId');

    const projectId = String(task.projectId);
    const taskRef = task.id
      ? doc(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.tasks, String(task.id))
      : doc(collection(db, COLLECTIONS.projects, projectId, SUBCOLLECTIONS.tasks));
    const keywords = Array.isArray(task.keywords)
      ? task.keywords
      : String(task.keywords || '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
    const tags = Array.isArray(task.tags)
      ? task.tags
      : String(task.tags || '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);

    const payload = {
      projectId,
      title: task.title || task.name || '',
      name: task.name || task.title || '',
      description: task.description || '',
      priority: task.priority || 'Trung Binh',
      skill: task.skill || '',
      requiredSkills: Array.isArray(task.requiredSkills) ? task.requiredSkills : uniqueStrings([task.skill]),
      keywords: keywords.length ? uniqueStrings(keywords) : taskKeywords(task),
      tags: tags.length ? uniqueStrings(tags) : taskKeywords(task),
      assignee: normalizeEmail(task.assignee || task.assignedTo),
      assignedTo: normalizeEmail(task.assignee || task.assignedTo) || null,
      status: task.status || 'To-Do',
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(taskRef, payload, { merge: false });
    return { id: taskRef.id, ...payload };
  }

  async autoAssignTasks(projectId) {
    if (!projectId) throw new Error('autoAssignTasks: missing projectId');

    const [members, tasks] = await Promise.all([
      this.getMembersByProject(projectId),
      this.getTasks({ projectId })
    ]);

    const eligibleMembers = members.filter((member) => member.email);
    if (!eligibleMembers.length) {
      return { assignedCount: 0, skippedCount: tasks.length, assignments: [] };
    }

    const activeCounts = new Map();
    tasks.forEach((task) => {
      const email = assigneeEmail(task);
      if (!email || task.status === 'Done') return;
      activeCounts.set(email, (activeCounts.get(email) || 0) + 1);
    });

    const batch = writeBatch(db);
    const assignments = [];
    let skippedCount = 0;

    tasks.filter(isTaskUnassigned).forEach((task) => {
      const match = pickBestMemberForTask(task, eligibleMembers, activeCounts);

      if (!match) {
        skippedCount += 1;
        return;
      }

      const assignedEmail = match.member.email;
      activeCounts.set(assignedEmail, (activeCounts.get(assignedEmail) || 0) + 1);

      // The assignment is rule-based: task title/keywords/tags are matched
      // against member strengths first, then role and skill level are used as
      // tie-breakers. This keeps the decision explainable without an AI API.
      batch.update(doc(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.tasks, task.id), {
        assignee: assignedEmail,
        assignedTo: assignedEmail,
        assignedToUid: match.member.userId || null,
        autoAssigned: true,
        autoAssignScore: match.score,
        status: task.status === 'Done' ? 'Done' : 'In Progress',
        updatedAt: serverTimestamp()
      });

      assignments.push({
        taskId: task.id,
        taskTitle: task.title || task.name || '',
        assignee: assignedEmail,
        score: match.score
      });
    });

    if (assignments.length) await batch.commit();

    return {
      assignedCount: assignments.length,
      skippedCount,
      assignments
    };
  }

  async getTasks({ projectId } = {}) {
    if (projectId) {
      const snap = await getDocs(collection(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.tasks));
      return sortByCreatedAtDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }

    const projects = await this.getProjects();
    const taskGroups = await Promise.all(projects.map((project) => this.getTasks({ projectId: project.id })));
    return sortByCreatedAtDesc(taskGroups.flat());
  }

  subscribeTasks(cb, { projectId } = {}, onError) {
    if (!projectId) {
      let active = true;
      this.getTasks()
        .then((tasks) => {
          if (active) cb(tasks);
        })
        .catch((error) => {
          if (onError) onError(error);
          else console.error('subscribeTasks error:', error);
        });
      return () => {
        active = false;
      };
    }

    return onSnapshot(
      collection(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.tasks),
      (snap) => {
        cb(sortByCreatedAtDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
      },
      (error) => {
        if (onError) onError(error);
        else console.error('subscribeTasks error:', error);
      }
    );
  }

  async updateTask(projectIdOrTaskId, taskIdOrPatch, maybePatch) {
    const projectId = maybePatch ? projectIdOrTaskId : taskIdOrPatch?.projectId;
    const taskId = maybePatch ? taskIdOrPatch : projectIdOrTaskId;
    const patch = maybePatch || taskIdOrPatch || {};

    if (!projectId || !taskId) throw new Error('updateTask: missing projectId/taskId');
    const sanitized = { ...patch };
    delete sanitized.id;
    delete sanitized.projectId;
    delete sanitized.createdAt;
    delete sanitized.createdBy;

    await updateDoc(doc(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.tasks, String(taskId)), {
      ...sanitized,
      updatedAt: serverTimestamp()
    });
  }

  async deleteTask(projectIdOrTaskId, maybeTaskId) {
    const projectId = maybeTaskId ? projectIdOrTaskId : null;
    const taskId = maybeTaskId || projectIdOrTaskId;

    if (!projectId || !taskId) {
      throw new Error('deleteTask now requires projectId and taskId.');
    }

    await deleteDoc(doc(db, COLLECTIONS.projects, String(projectId), SUBCOLLECTIONS.tasks, String(taskId)));
  }
}
