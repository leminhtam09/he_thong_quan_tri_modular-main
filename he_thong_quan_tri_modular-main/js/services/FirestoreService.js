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
import {
  canManageProjectSkillMatrix as canManageProjectSkillMatrixForUser,
  normalizeProjectSkill,
  normalizeProjectSkillMatrix
} from './ProjectSkillMatrixService.js';

// COLLECTIONS gom tên collection Firestore để tránh gõ lệch giữa các service.
export const COLLECTIONS = Object.freeze({
  users: 'users',
  projects: 'projects',
  projectMembers: 'projectMembers',
  tasks: 'tasks',
  assignmentDecisions: 'assignmentDecisions'
});

// Thông báo dùng chung khi thành viên chưa có Skill Matrix cá nhân hợp lệ.
export const MEMBER_SKILLS_REQUIRED_MESSAGE =
  'Thành viên này chưa cập nhật kỹ năng cá nhân, không thể thêm vào dự án';

// TASK_STATUSES là các trạng thái task được phép cập nhật từ UI.
const TASK_STATUSES = new Set([
  'pending_approval',
  'assigned',
  'in_progress',
  'completed',
  'cancelled'
]);

// requireSignedIn trả user hiện tại hoặc chặn thao tác khi chưa đăng nhập.
function requireSignedIn() {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED');
  return user;
}

// projectSkillMatrixError tạo lỗi có code riêng cho nghiệp vụ Skill Matrix project.
function projectSkillMatrixError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

// normalizeEmail chuẩn hóa email để tìm kiếm không phân biệt chữ hoa/thường.
function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

// toMillis đổi Timestamp/string/date thành số millis để sắp xếp an toàn.
function toMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

// sortNewest sắp xếp danh sách theo createdAt mới nhất trước.
function sortNewest(items) {
  return [...items].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

// memberDocumentId tạo id duy nhất cho quan hệ project-user.
function memberDocumentId(projectId, userId) {
  return `${String(projectId)}_${String(userId)}`;
}

// safeRole chỉ cho phép hai role nội bộ: leader hoặc member.
function safeRole(role) {
  return role === 'leader' ? 'leader' : 'member';
}

// managerFromSnapshots xác định user có quyền quản lý project từ profile, owner hoặc membership.
function managerFromSnapshots(currentUser, project, currentProfile, membership) {
  return Boolean(
    currentProfile?.role === 'admin' ||
      project?.ownerId === currentUser.uid ||
      membership?.role === 'leader'
  );
}

// cleanSuggestion chuẩn hóa đề xuất AI trước khi lưu vào document task.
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

// FirestoreService là lớp truy cập dữ liệu chính cho user, project, member, task và audit assignment.
export default class FirestoreService {
  // createUser tạo hồ sơ Firestore lần đầu cho Firebase user và giữ nguyên nếu đã tồn tại.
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

  // getCurrentUserProfile đọc hồ sơ user theo uid hoặc user đang đăng nhập.
  async getCurrentUserProfile(uid) {
    const userId = uid || requireSignedIn().uid;
    const snapshot = await getDoc(doc(db, COLLECTIONS.users, String(userId)));
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  // getUser là alias đọc hồ sơ user, trả null khi thiếu uid.
  async getUser(uid) {
    if (!uid) return null;
    return this.getCurrentUserProfile(uid);
  }

  // getUsers đọc toàn bộ hồ sơ tài khoản để trang nhân sự hiển thị.
  async getUsers() {
    requireSignedIn();
    const snapshot = await getDocs(collection(db, COLLECTIONS.users));
    return snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => String(a.displayName || a.email).localeCompare(String(b.displayName || b.email)));
  }

  // subscribeUsers theo dõi realtime danh sách user và trả unsubscribe.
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

  // updateUserProfile cho phép user tự cập nhật tên, avatar và kỹ năng cá nhân.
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

  // saveUserSkills chuẩn hóa kỹ năng rồi đánh dấu onboarding đã hoàn tất.
  async saveUserSkills(uid, skills) {
    const normalized = normalizeSkills(skills);
    if (!normalized.length) throw new Error('Vui lòng chọn ít nhất một kỹ năng.');
    return this.updateUserProfile(uid, { skills: normalized });
  }

  // hasCompletedOnboarding kiểm tra user đã có hồ sơ skill hợp lệ hay chưa.
  async hasCompletedOnboarding(uid) {
    return hasCompletedProfileOnboarding(await this.getCurrentUserProfile(uid));
  }

  // findUserByEmail tìm một user theo emailLower để thêm vào project.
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

  // createProject tạo project mới và tự thêm người tạo làm leader.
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
      skillMatrix: normalizeProjectSkillMatrix(projectData.skillMatrix || []),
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

  // getProject đọc một project theo id, trả null nếu không tồn tại.
  async getProject(projectId) {
    if (!projectId) return null;
    const snapshot = await getDoc(doc(db, COLLECTIONS.projects, String(projectId)));
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  // getProjects trả project user được xem; admin thấy toàn bộ project.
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

  // subscribeProjects theo dõi realtime project user được tham gia hoặc toàn bộ nếu là admin.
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

  // canManageProject kiểm tra quyền quản lý project cho thao tác sửa/xóa/thành viên/task.
  async canManageProject(projectId) {
    const currentUser = requireSignedIn();
    const [project, profile, membership] = await Promise.all([
      this.getProject(projectId),
      this.getCurrentUserProfile(currentUser.uid),
      this.getProjectMember(projectId, currentUser.uid)
    ]);
    return managerFromSnapshots(currentUser, project, profile, membership);
  }

  // canManageProjectSkillMatrix kiểm tra quyền sửa Skill Matrix project từ profile và membership.
  async canManageProjectSkillMatrix(projectId) {
    const currentUser = requireSignedIn();
    const [project, profile, membership] = await Promise.all([
      this.getProject(projectId),
      this.getCurrentUserProfile(currentUser.uid),
      this.getProjectMember(projectId, currentUser.uid)
    ]);
    if (!project) return false;
    return canManageProjectSkillMatrixForUser(project, {
      uid: currentUser.uid,
      role: profile?.role,
      projectRole: membership?.role
    }) && managerFromSnapshots(currentUser, project, profile, membership);
  }

  // getProjectSkillMatrix đọc và chuẩn hóa Skill Matrix của project.
  async getProjectSkillMatrix(projectId) {
    const project = await this.getProject(projectId);
    if (!project) throw projectSkillMatrixError('PROJECT_NOT_FOUND', 'Không tìm thấy project này.');
    return normalizeProjectSkillMatrix(project.skillMatrix || []);
  }

  // _runProjectSkillMatrixTransaction kiểm tra quyền rồi cập nhật matrix trong transaction.
  async _runProjectSkillMatrixTransaction(projectId, operation) {
    const currentUser = requireSignedIn();
    const projectRef = doc(db, COLLECTIONS.projects, String(projectId));
    const profileRef = doc(db, COLLECTIONS.users, currentUser.uid);
    const membershipRef = doc(
      db,
      COLLECTIONS.projectMembers,
      memberDocumentId(projectId, currentUser.uid)
    );

    return runTransaction(db, async (transaction) => {
      const [projectSnapshot, profileSnapshot, membershipSnapshot] = await Promise.all([
        transaction.get(projectRef),
        transaction.get(profileRef),
        transaction.get(membershipRef)
      ]);
      if (!projectSnapshot.exists()) throw projectSkillMatrixError('PROJECT_NOT_FOUND', 'Không tìm thấy project này.');

      const project = { id: projectSnapshot.id, ...projectSnapshot.data() };
      const membership = membershipSnapshot.exists() ? membershipSnapshot.data() : null;
      if (!managerFromSnapshots(currentUser, project, profileSnapshot.data(), membership)) {
        throw projectSkillMatrixError(
          'PROJECT_SKILL_MATRIX_FORBIDDEN',
          'Bạn không có quyền chỉnh sửa Skill Matrix của project này.'
        );
      }

      const currentSkills = normalizeProjectSkillMatrix(project.skillMatrix || []);
      const nextSkills = operation(currentSkills, project);
      normalizeProjectSkillMatrix(nextSkills);
      transaction.update(projectRef, {
        skillMatrix: nextSkills,
        updatedAt: serverTimestamp()
      });
      return nextSkills;
    });
  }

  // addProjectSkill thêm một skill mới vào Skill Matrix của project.
  async addProjectSkill(projectId, skillData, currentUser) {
    const newSkill = normalizeProjectSkill(skillData);
    return this._runProjectSkillMatrixTransaction(projectId, (currentSkills) => {
      if (currentSkills.some((skill) => skill.skillName.toLocaleLowerCase() === newSkill.skillName.toLocaleLowerCase())) {
        throw new Error('Skill này đã tồn tại trong project.');
      }
      if (currentSkills.length >= 8) throw new Error('Project chỉ được có tối đa 8 skill.');
      return [...currentSkills, newSkill];
    });
  }

  // updateProjectSkill sửa tên, level hoặc mô tả của một skill trong project.
  async updateProjectSkill(projectId, skillId, skillData, currentUser) {
    const oldSkillId = String(skillId || '').trim();
    if (!oldSkillId) throw new Error('Không xác định được skill cần sửa.');
    const updatedSkill = normalizeProjectSkill(skillData);
    return this._runProjectSkillMatrixTransaction(projectId, (currentSkills) => {
      const index = currentSkills.findIndex((skill) => skill.skillId === oldSkillId);
      if (index < 0) throw projectSkillMatrixError('PROJECT_SKILL_NOT_FOUND', 'Không tìm thấy skill này trong project.');
      if (currentSkills.some((skill, skillIndex) => skillIndex !== index && skill.skillId === updatedSkill.skillId)) {
        throw new Error('Skill này đã tồn tại trong project.');
      }
      return currentSkills.map((skill, skillIndex) => skillIndex === index ? updatedSkill : skill);
    });
  }

  // deleteProjectSkill xóa một skill khỏi Skill Matrix của project.
  async deleteProjectSkill(projectId, skillId, currentUser) {
    const targetSkillId = String(skillId || '').trim();
    if (!targetSkillId) throw new Error('Không xác định được skill cần xóa.');
    return this._runProjectSkillMatrixTransaction(projectId, (currentSkills) => {
      if (!currentSkills.some((skill) => skill.skillId === targetSkillId)) {
        throw projectSkillMatrixError('PROJECT_SKILL_NOT_FOUND', 'Không tìm thấy skill này trong project.');
      }
      return currentSkills.filter((skill) => skill.skillId !== targetSkillId);
    });
  }

  // updateProject chỉ cập nhật các field project được cho phép khi user có quyền quản lý.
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

  // deleteProject xóa project kèm member và task phụ thuộc bằng batch client.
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

  // addProjectMemberByEmail tìm user theo email rồi thêm vào project nếu hồ sơ skill hợp lệ.
  async addProjectMemberByEmail(projectId, email, role = 'member') {
    const targetUser = await this.findUserByEmail(email);
    if (!targetUser) throw new Error('Không tìm thấy tài khoản với email này.');
    if (!hasValidSkills(targetUser)) throw new Error(MEMBER_SKILLS_REQUIRED_MESSAGE);
    return this.addProjectMemberByUid(projectId, targetUser.uid || targetUser.id, role);
  }

  // addProjectMemberByUid thêm user vào project trong transaction sau khi kiểm quyền leader/admin.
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

  // getProjectMember đọc một membership cụ thể của user trong project.
  async getProjectMember(projectId, userId) {
    if (!projectId || !userId) return null;
    const snapshot = await getDoc(
      doc(db, COLLECTIONS.projectMembers, memberDocumentId(projectId, userId))
    );
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  // getMembersByProject đọc danh sách membership rồi ghép hồ sơ và skill cá nhân.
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

  // _joinMemberProfiles bổ sung displayName, email, avatar và skill cho từng membership.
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

  // subscribeProjectMembers theo dõi realtime thành viên project và ghép profile mới nhất.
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

  // updateMember đổi role của thành viên khi user hiện tại có quyền quản lý project.
  async updateMember(projectId, userId, patch = {}) {
    if (!(await this.canManageProject(projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    await updateDoc(
      doc(db, COLLECTIONS.projectMembers, memberDocumentId(projectId, userId)),
      { role: safeRole(patch.role) }
    );
  }

  // removeProjectMember xóa thành viên khỏi project nhưng không cho xóa owner.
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

  // createTask tạo task ở trạng thái chờ AI phân tích và Leader duyệt assignment.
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

  // updateTaskAIAnalysis lưu requiredSkills và tối đa 3 đề xuất AI vào task.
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

  // markTaskAIAnalysisFailed ghi trạng thái lỗi AI nhưng vẫn giữ task để Leader xử lý.
  async markTaskAIAnalysisFailed(taskId, reason) {
    const task = await this.getTask(taskId);
    if (!task || !(await this.canManageProject(task.projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    await updateDoc(doc(db, COLLECTIONS.tasks, String(taskId)), {
      aiAnalysisStatus: 'failed',
      noEligibleCandidateReason: String(reason || 'AI analysis failed; task was preserved.').slice(0, 1000),
      updatedAt: serverTimestamp()
    });
  }

  // getTask đọc một task theo id.
  async getTask(taskId) {
    if (!taskId) return null;
    const snapshot = await getDoc(doc(db, COLLECTIONS.tasks, String(taskId)));
    return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
  }

  // getTasks đọc task theo project hoặc gom task từ các project user có quyền xem.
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

  // subscribeTasks theo dõi realtime task của một project.
  subscribeTasks(callback, { projectId } = {}, onError) {
    requireSignedIn();
    if (!projectId) throw new Error('subscribeTasks requires projectId');
    return onSnapshot(
      query(collection(db, COLLECTIONS.tasks), where('projectId', '==', String(projectId))),
      (snapshot) => callback(sortNewest(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))),
      onError
    );
  }

  // updateTask cho phép manager hoặc assignee cập nhật status vận hành của task.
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

  // approveTask duyệt một ứng viên nằm trong đề xuất AI ban đầu.
  async approveTask(taskId, selectedUserId) {
    return this._decideAssignment(taskId, selectedUserId, {
      decision: 'approved_ai',
      assignmentMethod: 'ai_approved',
      reason: null
    });
  }

  // overrideTask cho phép Leader chọn người khác và bắt buộc lưu lý do override.
  async overrideTask(taskId, selectedUserId, reason) {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new Error('Vui lòng nhập lý do Override.');
    return this._decideAssignment(taskId, selectedUserId, {
      decision: 'overridden_by_leader',
      assignmentMethod: 'leader_override',
      reason: cleanReason.slice(0, 1000)
    });
  }

  // _decideAssignment ghi assignment và bản ghi audit decision trong cùng transaction.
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

  // deleteTask xóa task khi user hiện tại có quyền quản lý project chứa task đó.
  async deleteTask(projectIdOrTaskId, maybeTaskId) {
    const taskId = maybeTaskId || projectIdOrTaskId;
    const task = await this.getTask(taskId);
    if (!task || !(await this.canManageProject(task.projectId))) throw new Error('PROJECT_MANAGER_REQUIRED');
    await deleteDoc(doc(db, COLLECTIONS.tasks, String(taskId)));
  }

  // getAssignmentDecisions đọc lịch sử duyệt/override của một task để audit.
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

// Xuất helper tạo id membership để test và rule liên quan dùng lại.
export { memberDocumentId };
