import { auth, db } from '../firebase.js';
import {
  Timestamp,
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
import {
  hasCompletedProfileOnboarding,
  hasValidSkills,
  normalizeSkills
} from '../skillCatalog.js';

export const COLLECTIONS = Object.freeze({
  users: 'users',
  projects: 'projects',
  projectMembers: 'projectMembers',
  tasks: 'tasks',
  assignmentDecisions: 'assignmentDecisions'
});

export const MEMBER_SKILLS_REQUIRED_MESSAGE =
  'Thành viên này chưa cập nhật kỹ năng cá nhân, không thể thêm vào dự án';

const TASK_STATUSES = new Set([
  'pending_approval',
  'assigned',
  'in_progress',
  'completed',
  'cancelled'
]);

function requireSignedIn() {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED');
  return user;
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function toMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortNewest(items) {
  return [...items].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

function memberDocumentId(projectId, userId) {
  return `${String(projectId)}_${String(userId)}`;
}

function safeRole(role) {
  return role === 'leader' ? 'leader' : 'member';
}

function managerFromSnapshots(currentUser, project, currentProfile, membership) {
  return Boolean(
    currentProfile?.role === 'admin' ||
      project?.ownerId === currentUser.uid ||
      membership?.role === 'leader'
  );
}

function cleanSuggestion(suggestion) {
  return {
    userId: String(suggestion.userId),
    displayName: String(suggestion.displayName || suggestion.userId),
    avatar: suggestion.avatar || null,
    matchScore: Math.max(0, Math.min(100, Math.round(Number(suggestion.matchScore) || 0))),
    matchedSkills: Array.isArray(suggestion.matchedSkills) ? suggestion.matchedSkills.slice(0, 8) : [],
    currentWorkload: {
      activeTaskCount: Math.max(0, Number(suggestion.currentWorkload?.activeTaskCount) || 0),
      estimatedHours: Math.max(0, Number(suggestion.currentWorkload?.estimatedHours) || 0)
    },
    scoreBreakdown: {
      skillMatchScore: Math.max(0, Number(suggestion.scoreBreakdown?.skillMatchScore) || 0),
      availabilityScore: Math.max(0, Number(suggestion.scoreBreakdown?.availabilityScore) || 0),
      workloadBalanceScore: Math.max(0, Number(suggestion.scoreBreakdown?.workloadBalanceScore) || 0)
    },
    reasons: Array.isArray(suggestion.reasons)
      ? suggestion.reasons.map((reason) => String(reason).slice(0, 300)).slice(0, 5)
      : [],
    generatedAt: Timestamp.now()
  };
}

export default class FirestoreService {
  async createUser(firebaseUser) {
    if (!firebaseUser?.uid) throw new Error('createUser: missing uid');
    const ref = doc(db, COLLECTIONS.users, firebaseUser.uid);

    return runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (snapshot.exists()) return { id: snapshot.id, ...snapshot.data() };

      const email = normalizeEmail(firebaseUser.email);
      const profile = {
        uid: firebaseUser.uid,
        displayName: String(firebaseUser.displayName || email.split('@')[0] || '').trim(),
        email,
        emailLower: email,
        avatar: firebaseUser.photoURL || null,
        role: 'member',
        skills: [],
        onboardingCompleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      transaction.set(ref, profile);
      return { id: firebaseUser.uid, ...profile };
    });
  }

  async getCurrentUserProfile(uid) {
    const userId = uid || requireSignedIn().uid;
    const snapshot = await getDoc(doc(db, COLLECTIONS.users, String(userId)));
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  async getUser(uid) {
    if (!uid) return null;
    return this.getCurrentUserProfile(uid);
  }

  async getUsers() {
    requireSignedIn();
    const snapshot = await getDocs(collection(db, COLLECTIONS.users));
    return snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => String(a.displayName || a.email).localeCompare(String(b.displayName || b.email)));
  }

  subscribeUsers(callback, onError) {
    requireSignedIn();
    return onSnapshot(
      collection(db, COLLECTIONS.users),
      (snapshot) => {
        const users = snapshot.docs
          .map((item) => ({ id: item.id, ...item.data() }))
          .sort((a, b) => String(a.displayName || a.email).localeCompare(String(b.displayName || b.email)));
        callback(users);
      },
      onError
    );
  }

  async updateUserProfile(uid, profileData = {}) {
    const currentUser = requireSignedIn();
    if (String(uid) !== currentUser.uid) throw new Error('ONLY_SELF_PROFILE_UPDATE_ALLOWED');

    const patch = {
      updatedAt: serverTimestamp()
    };
    if (Object.hasOwn(profileData, 'displayName')) {
      patch.displayName = String(profileData.displayName || '').trim().slice(0, 120);
    }
    if (Object.hasOwn(profileData, 'avatar')) {
      patch.avatar = profileData.avatar ? String(profileData.avatar).trim().slice(0, 1000) : null;
    }
    if (Object.hasOwn(profileData, 'skills')) {
      const skills = normalizeSkills(profileData.skills);
      if (!skills.length) throw new Error('Vui lòng chọn ít nhất một kỹ năng.');
      patch.skills = skills;
      patch.onboardingCompleted = true;
    }

    await updateDoc(doc(db, COLLECTIONS.users, currentUser.uid), patch);
    return this.getCurrentUserProfile(currentUser.uid);
  }

  async saveUserSkills(uid, skills) {
    const normalized = normalizeSkills(skills);
    if (!normalized.length) throw new Error('Vui lòng chọn ít nhất một kỹ năng.');
    return this.updateUserProfile(uid, { skills: normalized });
  }

  async hasCompletedOnboarding(uid) {
    return hasCompletedProfileOnboarding(await this.getCurrentUserProfile(uid));
  }

  async findUserByEmail(email) {
    requireSignedIn();
    const emailLower = normalizeEmail(email);
    if (!emailLower) return null;
    const snapshot = await getDocs(
      query(
        collection(db, COLLECTIONS.users),
        where('emailLower', '==', emailLower),
        limit(1)
      )
    );
    const first = snapshot.docs[0];
    return first ? { id: first.id, ...first.data() } : null;
  }

  async createProject(projectData = {}) {
    const currentUser = requireSignedIn();
    const profile = await this.getCurrentUserProfile(currentUser.uid);
    if (!hasCompletedProfileOnboarding(profile)) throw new Error('ONBOARDING_REQUIRED');

    const name = String(projectData.name || projectData.title || '').trim();
    if (!name) throw new Error('Vui lòng nhập tên dự án.');

    const projectRef = doc(collection(db, COLLECTIONS.projects));
    const membershipRef = doc(
      db,
      COLLECTIONS.projectMembers,
      memberDocumentId(projectRef.id, currentUser.uid)
    );
    const project = {
      code: String(projectData.code || '').trim().toUpperCase().slice(0, 30),
      name: name.slice(0, 160),
      description: String(projectData.description || '').trim().slice(0, 2000),
      status: projectData.status || 'active',
      ownerId: currentUser.uid,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    const membership = {
      projectId: projectRef.id,
      userId: currentUser.uid,
      role: 'leader',
      joinedAt: serverTimestamp(),
      addedBy: currentUser.uid
    };

    const batch = writeBatch(db);
    batch.set(projectRef, project);
    batch.set(membershipRef, membership);
    await batch.commit();
    return { id: projectRef.id, ...project };
  }

  async getProject(projectId) {
    if (!projectId) return null;
    const snapshot = await getDoc(doc(db, COLLECTIONS.projects, String(projectId)));
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  async getProjects() {
    const currentUser = requireSignedIn();
    const profile = await this.getCurrentUserProfile(currentUser.uid);

    if (profile?.role === 'admin') {
      const snapshot = await getDocs(collection(db, COLLECTIONS.projects));
      return sortNewest(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }

    const memberships = await getDocs(
      query(
        collection(db, COLLECTIONS.projectMembers),
        where('userId', '==', currentUser.uid)
      )
    );
    const projects = await Promise.all(
      memberships.docs.map((membership) => this.getProject(membership.data().projectId))
    );
    return sortNewest(projects.filter(Boolean));
  }

  subscribeProjects(callback, onError) {
    const currentUser = requireSignedIn();
    let stopped = false;
    let unsubscribeMemberships = () => {};
    const projectUnsubscribers = new Map();
    const projectData = new Map();

    const emit = () => callback(sortNewest([...projectData.values()]));
    const stopProjectListeners = () => {
      projectUnsubscribers.forEach((unsubscribe) => unsubscribe());
      projectUnsubscribers.clear();
      projectData.clear();
    };

    this.getCurrentUserProfile(currentUser.uid)
      .then((profile) => {
        if (stopped) return;
        if (profile?.role === 'admin') {
          unsubscribeMemberships = onSnapshot(
            collection(db, COLLECTIONS.projects),
            (snapshot) => callback(sortNewest(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))),
            onError
          );
          return;
        }

        unsubscribeMemberships = onSnapshot(
          query(
            collection(db, COLLECTIONS.projectMembers),
            where('userId', '==', currentUser.uid)
          ),
          (membershipSnapshot) => {
            const nextIds = new Set(membershipSnapshot.docs.map((item) => item.data().projectId));
            projectUnsubscribers.forEach((unsubscribe, projectId) => {
              if (nextIds.has(projectId)) return;
              unsubscribe();
              projectUnsubscribers.delete(projectId);
              projectData.delete(projectId);
            });

            nextIds.forEach((projectId) => {
              if (projectUnsubscribers.has(projectId)) return;
              const unsubscribe = onSnapshot(
                doc(db, COLLECTIONS.projects, projectId),
                (snapshot) => {
                  if (snapshot.exists()) projectData.set(projectId, { id: snapshot.id, ...snapshot.data() });
                  else projectData.delete(projectId);
                  emit();
                },
                onError
              );
              projectUnsubscribers.set(projectId, unsubscribe);
            });
            if (!nextIds.size) emit();
          },
          onError
        );
      })
      .catch((error) => onError?.(error));

    return () => {
      stopped = true;
      unsubscribeMemberships();
      stopProjectListeners();
    };
  }

  async canManageProject(projectId) {
    const currentUser = requireSignedIn();
    const [project, profile, membership] = await Promise.all([
      this.getProject(projectId),
      this.getCurrentUserProfile(currentUser.uid),
      this.getProjectMember(projectId, currentUser.uid)
    ]);
    return managerFromSnapshots(currentUser, project, profile, membership);
  }

  async updateProject(projectId, patch = {}) {
    if (!(await this.canManageProject(projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    const allowed = {};
    for (const field of ['code', 'name', 'description', 'status']) {
      if (Object.hasOwn(patch, field)) allowed[field] = String(patch[field] || '').trim();
    }
    await updateDoc(doc(db, COLLECTIONS.projects, String(projectId)), {
      ...allowed,
      updatedAt: serverTimestamp()
    });
  }

  async deleteProject(projectId) {
    if (!(await this.canManageProject(projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    const [members, tasks] = await Promise.all([
      getDocs(query(collection(db, COLLECTIONS.projectMembers), where('projectId', '==', projectId))),
      getDocs(query(collection(db, COLLECTIONS.tasks), where('projectId', '==', projectId)))
    ]);
    const dependentDocs = [...members.docs, ...tasks.docs];
    if (dependentDocs.length > 450) throw new Error('PROJECT_TOO_LARGE_FOR_CLIENT_DELETE');
    const batch = writeBatch(db);
    dependentDocs.forEach((item) => batch.delete(item.ref));
    batch.delete(doc(db, COLLECTIONS.projects, String(projectId)));
    await batch.commit();
  }

  async addProjectMemberByEmail(projectId, email, role = 'member') {
    const targetUser = await this.findUserByEmail(email);
    if (!targetUser) throw new Error('Không tìm thấy tài khoản với email này.');
    if (!hasValidSkills(targetUser)) throw new Error(MEMBER_SKILLS_REQUIRED_MESSAGE);
    return this.addProjectMemberByUid(projectId, targetUser.uid || targetUser.id, role);
  }

  async addProjectMemberByUid(projectId, userId, role = 'member') {
    const currentUser = requireSignedIn();
    const projectRef = doc(db, COLLECTIONS.projects, String(projectId));
    const userRef = doc(db, COLLECTIONS.users, String(userId));
    const currentProfileRef = doc(db, COLLECTIONS.users, currentUser.uid);
    const managerMembershipRef = doc(
      db,
      COLLECTIONS.projectMembers,
      memberDocumentId(projectId, currentUser.uid)
    );
    const memberRef = doc(
      db,
      COLLECTIONS.projectMembers,
      memberDocumentId(projectId, userId)
    );

    return runTransaction(db, async (transaction) => {
      const [projectSnapshot, userSnapshot, currentProfileSnapshot, managerSnapshot, memberSnapshot] =
        await Promise.all([
          transaction.get(projectRef),
          transaction.get(userRef),
          transaction.get(currentProfileRef),
          transaction.get(managerMembershipRef),
          transaction.get(memberRef)
        ]);

      if (!projectSnapshot.exists()) throw new Error('PROJECT_NOT_FOUND');
      if (!userSnapshot.exists()) throw new Error('Không tìm thấy hồ sơ người dùng.');
      if (!hasValidSkills(userSnapshot.data())) throw new Error(MEMBER_SKILLS_REQUIRED_MESSAGE);
      if (
        !managerFromSnapshots(
          currentUser,
          projectSnapshot.data(),
          currentProfileSnapshot.data(),
          managerSnapshot.exists() ? managerSnapshot.data() : null
        )
      ) {
        throw new Error('Chỉ Leader, chủ dự án hoặc Admin mới có thể thêm thành viên.');
      }
      if (memberSnapshot.exists()) throw new Error('Thành viên đã có trong dự án.');

      const membership = {
        projectId: String(projectId),
        userId: String(userId),
        role: safeRole(role),
        joinedAt: serverTimestamp(),
        addedBy: currentUser.uid
      };
      transaction.set(memberRef, membership);
      return { id: memberRef.id, ...membership };
    });
  }

  async getProjectMember(projectId, userId) {
    if (!projectId || !userId) return null;
    const snapshot = await getDoc(
      doc(db, COLLECTIONS.projectMembers, memberDocumentId(projectId, userId))
    );
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  async getMembersByProject(projectId) {
    requireSignedIn();
    const snapshot = await getDocs(
      query(
        collection(db, COLLECTIONS.projectMembers),
        where('projectId', '==', String(projectId))
      )
    );
    return this._joinMemberProfiles(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }

  async _joinMemberProfiles(memberships) {
    return Promise.all(
      memberships.map(async (membership) => {
        const profile = await this.getUser(membership.userId);
        return {
          ...membership,
          displayName: profile?.displayName || profile?.email || membership.userId,
          email: profile?.email || '',
          avatar: profile?.avatar || null,
          skills: normalizeSkills(profile?.skills),
          profile
        };
      })
    );
  }

  subscribeProjectMembers(projectId, callback, onError) {
    requireSignedIn();
    let revision = 0;
    return onSnapshot(
      query(
        collection(db, COLLECTIONS.projectMembers),
        where('projectId', '==', String(projectId))
      ),
      async (snapshot) => {
        const currentRevision = ++revision;
        try {
          const members = await this._joinMemberProfiles(
            snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
          );
          if (currentRevision === revision) callback(members);
        } catch (error) {
          onError?.(error);
        }
      },
      onError
    );
  }

  async updateMember(projectId, userId, patch = {}) {
    if (!(await this.canManageProject(projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    await updateDoc(
      doc(db, COLLECTIONS.projectMembers, memberDocumentId(projectId, userId)),
      { role: safeRole(patch.role) }
    );
  }

  async removeProjectMember(projectId, userId) {
    const currentUser = requireSignedIn();
    const projectRef = doc(db, COLLECTIONS.projects, String(projectId));
    const currentProfileRef = doc(db, COLLECTIONS.users, currentUser.uid);
    const managerRef = doc(db, COLLECTIONS.projectMembers, memberDocumentId(projectId, currentUser.uid));
    const targetRef = doc(db, COLLECTIONS.projectMembers, memberDocumentId(projectId, userId));

    await runTransaction(db, async (transaction) => {
      const [projectSnapshot, currentProfileSnapshot, managerSnapshot, targetSnapshot] = await Promise.all([
        transaction.get(projectRef),
        transaction.get(currentProfileRef),
        transaction.get(managerRef),
        transaction.get(targetRef)
      ]);
      if (!projectSnapshot.exists() || !targetSnapshot.exists()) throw new Error('MEMBER_NOT_FOUND');
      if (projectSnapshot.data().ownerId === String(userId)) throw new Error('Không thể xóa chủ dự án.');
      if (
        !managerFromSnapshots(
          currentUser,
          projectSnapshot.data(),
          currentProfileSnapshot.data(),
          managerSnapshot.exists() ? managerSnapshot.data() : null
        )
      ) {
        throw new Error('PROJECT_MANAGER_REQUIRED');
      }
      transaction.delete(targetRef);
    });
  }

  async createTask(taskData = {}) {
    const currentUser = requireSignedIn();
    const projectId = String(taskData.projectId || '');
    if (!projectId || !(await this.canManageProject(projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    const title = String(taskData.title || taskData.name || '').trim();
    if (!title) throw new Error('Vui lòng nhập tiêu đề công việc.');

    const taskRef = doc(collection(db, COLLECTIONS.tasks));
    const task = {
      projectId,
      title: title.slice(0, 200),
      description: String(taskData.description || '').trim().slice(0, 5000),
      priority: ['low', 'medium', 'high', 'urgent'].includes(taskData.priority)
        ? taskData.priority
        : 'medium',
      deadline: taskData.deadline || null,
      estimatedHours: Math.max(0, Math.min(1000, Number(taskData.estimatedHours) || 0)),
      workloadWeight: Math.max(0, Math.min(100, Number(taskData.workloadWeight) || 0)),
      status: 'pending_approval',
      assignedTo: null,
      assignmentMethod: 'ai_pending',
      requiredSkills: [],
      aiSuggestions: [],
      aiSuggestionUserIds: [],
      aiAnalysisStatus: 'processing',
      noEligibleCandidateReason: null,
      approvedBy: null,
      approvedAt: null,
      overriddenBy: null,
      overriddenAt: null,
      overrideReason: null,
      assignmentDecisionId: null,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(taskRef, task);
    return { id: taskRef.id, ...task };
  }

  async updateTaskAIAnalysis(taskId, { requiredSkills = [], aiSuggestions = [], noEligibleCandidateReason = null } = {}) {
    const task = await this.getTask(taskId);
    if (!task || !(await this.canManageProject(task.projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    const suggestions = aiSuggestions.slice(0, 3).map(cleanSuggestion);
    await updateDoc(doc(db, COLLECTIONS.tasks, String(taskId)), {
      requiredSkills: requiredSkills.slice(0, 8),
      aiSuggestions: suggestions,
      aiSuggestionUserIds: suggestions.map((suggestion) => suggestion.userId),
      aiAnalysisStatus: 'completed',
      noEligibleCandidateReason: suggestions.length ? null : String(noEligibleCandidateReason || '').slice(0, 1000),
      updatedAt: serverTimestamp()
    });
    return this.getTask(taskId);
  }

  async markTaskAIAnalysisFailed(taskId, reason) {
    const task = await this.getTask(taskId);
    if (!task || !(await this.canManageProject(task.projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    await updateDoc(doc(db, COLLECTIONS.tasks, String(taskId)), {
      aiAnalysisStatus: 'failed',
      noEligibleCandidateReason: String(reason || 'AI analysis failed; task was preserved.').slice(0, 1000),
      updatedAt: serverTimestamp()
    });
  }

  async getTask(taskId) {
    if (!taskId) return null;
    const snapshot = await getDoc(doc(db, COLLECTIONS.tasks, String(taskId)));
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  async getTasks({ projectId } = {}) {
    requireSignedIn();
    if (!projectId) {
      const projects = await this.getProjects();
      const groups = await Promise.all(projects.map((project) => this.getTasks({ projectId: project.id })));
      return sortNewest(groups.flat());
    }
    const snapshot = await getDocs(
      query(collection(db, COLLECTIONS.tasks), where('projectId', '==', String(projectId)))
    );
    return sortNewest(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }

  subscribeTasks(callback, { projectId } = {}, onError) {
    requireSignedIn();
    if (!projectId) throw new Error('subscribeTasks requires projectId');
    return onSnapshot(
      query(collection(db, COLLECTIONS.tasks), where('projectId', '==', String(projectId))),
      (snapshot) => callback(sortNewest(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))),
      onError
    );
  }

  async updateTask(taskIdOrProjectId, patchOrTaskId, maybePatch) {
    const taskId = maybePatch ? patchOrTaskId : taskIdOrProjectId;
    const patch = maybePatch || patchOrTaskId || {};
    const task = await this.getTask(taskId);
    if (!task) throw new Error('TASK_NOT_FOUND');
    const currentUser = requireSignedIn();
    const manager = await this.canManageProject(task.projectId);
    if (!manager && task.assignedTo !== currentUser.uid) throw new Error('TASK_UPDATE_FORBIDDEN');

    const status = String(patch.status || '');
    if (!TASK_STATUSES.has(status) || status === 'pending_approval' || status === 'assigned') {
      throw new Error('INVALID_TASK_STATUS');
    }
    await updateDoc(doc(db, COLLECTIONS.tasks, task.id), {
      status,
      updatedAt: serverTimestamp()
    });
  }

  async approveTask(taskId, selectedUserId) {
    return this._decideAssignment(taskId, selectedUserId, {
      decision: 'approved_ai',
      assignmentMethod: 'ai_approved',
      reason: null
    });
  }

  async overrideTask(taskId, selectedUserId, reason) {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new Error('Vui lòng nhập lý do Override.');
    return this._decideAssignment(taskId, selectedUserId, {
      decision: 'overridden_by_leader',
      assignmentMethod: 'leader_override',
      reason: cleanReason.slice(0, 1000)
    });
  }

  async _decideAssignment(taskId, selectedUserId, decisionData) {
    const currentUser = requireSignedIn();
    const taskRef = doc(db, COLLECTIONS.tasks, String(taskId));
    const currentProfileRef = doc(db, COLLECTIONS.users, currentUser.uid);
    const selectedProfileRef = doc(db, COLLECTIONS.users, String(selectedUserId));
    const decisionRef = doc(collection(db, COLLECTIONS.assignmentDecisions));

    return runTransaction(db, async (transaction) => {
      const taskSnapshot = await transaction.get(taskRef);
      if (!taskSnapshot.exists()) throw new Error('TASK_NOT_FOUND');
      const task = taskSnapshot.data();
      const projectRef = doc(db, COLLECTIONS.projects, task.projectId);
      const managerRef = doc(
        db,
        COLLECTIONS.projectMembers,
        memberDocumentId(task.projectId, currentUser.uid)
      );
      const selectedMemberRef = doc(
        db,
        COLLECTIONS.projectMembers,
        memberDocumentId(task.projectId, selectedUserId)
      );

      const [projectSnapshot, currentProfileSnapshot, managerSnapshot, selectedProfileSnapshot, selectedMemberSnapshot] =
        await Promise.all([
          transaction.get(projectRef),
          transaction.get(currentProfileRef),
          transaction.get(managerRef),
          transaction.get(selectedProfileRef),
          transaction.get(selectedMemberRef)
        ]);

      if (task.status !== 'pending_approval' || task.assignedTo !== null) {
        throw new Error('Task đã được một Leader khác xử lý.');
      }
      if (
        !managerFromSnapshots(
          currentUser,
          projectSnapshot.data(),
          currentProfileSnapshot.data(),
          managerSnapshot.exists() ? managerSnapshot.data() : null
        )
      ) {
        throw new Error('Chỉ Leader, chủ dự án hoặc Admin mới có thể duyệt.');
      }
      if (!selectedMemberSnapshot.exists()) throw new Error('Người được chọn không thuộc dự án.');
      if (!selectedProfileSnapshot.exists() || !hasValidSkills(selectedProfileSnapshot.data())) {
        throw new Error(MEMBER_SKILLS_REQUIRED_MESSAGE);
      }
      if (
        decisionData.decision === 'approved_ai' &&
        !(task.aiSuggestionUserIds || []).includes(String(selectedUserId))
      ) {
        throw new Error('Ứng viên này không nằm trong đề xuất AI ban đầu.');
      }

      const approvalPatch = {
        assignedTo: String(selectedUserId),
        status: 'assigned',
        assignmentMethod: decisionData.assignmentMethod,
        assignmentDecisionId: decisionRef.id,
        updatedAt: serverTimestamp()
      };
      if (decisionData.decision === 'approved_ai') {
        Object.assign(approvalPatch, {
          approvedBy: currentUser.uid,
          approvedAt: serverTimestamp()
        });
      } else {
        Object.assign(approvalPatch, {
          overriddenBy: currentUser.uid,
          overriddenAt: serverTimestamp(),
          overrideReason: decisionData.reason
        });
      }

      transaction.update(taskRef, approvalPatch);
      transaction.set(decisionRef, {
        taskId: String(taskId),
        projectId: task.projectId,
        originalSuggestions: Array.isArray(task.aiSuggestions) ? task.aiSuggestions : [],
        selectedUserId: String(selectedUserId),
        decision: decisionData.decision,
        leaderId: currentUser.uid,
        reason: decisionData.reason,
        createdAt: serverTimestamp()
      });

      return { taskId: String(taskId), decisionId: decisionRef.id, ...approvalPatch };
    });
  }

  async deleteTask(projectIdOrTaskId, maybeTaskId) {
    const taskId = maybeTaskId || projectIdOrTaskId;
    const task = await this.getTask(taskId);
    if (!task || !(await this.canManageProject(task.projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    await deleteDoc(doc(db, COLLECTIONS.tasks, String(taskId)));
  }

  async getAssignmentDecisions(taskId) {
    requireSignedIn();
    const task = await this.getTask(taskId);
    if (!task) return [];
    const snapshot = await getDocs(
      query(
        collection(db, COLLECTIONS.assignmentDecisions),
        where('projectId', '==', task.projectId),
        where('taskId', '==', String(taskId))
      )
    );
    return sortNewest(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }
}

export { memberDocumentId };
