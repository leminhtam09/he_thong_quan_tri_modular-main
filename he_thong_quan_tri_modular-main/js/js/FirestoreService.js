// FirestoreService.js
// Clean-ish wrapper for Firestore CRUD used by domain services.
// NOTE: No component/HTML should import Firebase SDK directly.

import {
  db
} from './firebase.js';

import {
  collection,
  addDoc,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

const COLLECTIONS = {
  users: 'users',
  projects: 'projects',
  projectMembers: 'projectMembers',
  tasks: 'tasks'
};

function toTimestampIfDate(value) {
  // For now, leave as-is if caller provides Firestore Timestamp/Date.
  // Firestore can usually serialize Date.
  if (!value) return undefined;
  return value;
}

export default class FirestoreService {
  // USER
  async createUser(user) {
    // user: { uid, name, email, avatar, role, skills, createdAt }
    if (!user?.uid) throw new Error('createUser: missing uid');

    const ref = doc(db, COLLECTIONS.users, String(user.uid));
    const payload = {
      name: user.name ?? '',
      email: user.email ?? '',
      avatar: user.avatar ?? '',
      role: user.role ?? 'member',
      skills: Array.isArray(user.skills) ? user.skills : [],
      createdAt: user.createdAt ?? serverTimestamp()
    };

    await setDoc(ref, payload, { merge: true });
    return { id: user.uid };
  }

  async getUser(uid) {
    if (!uid) return null;
    const ref = doc(db, COLLECTIONS.users, String(uid));
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  }

  // PROJECTS
  async createProject(project) {
    // project can be called by legacy code or by the projects.html UI.
    // Supported inputs:
    // - Legacy: { title, description, ownerId, status, createdAt }
    // - UI: { id, code, projectName/name, isSecret, password, allowedManagers, projectMembers, status, createdAt, ownerId/createdBy }

    const code = project.code ?? project.projectCode ?? '';
    const name = project.name ?? project.projectName ?? project.title ?? '';

    const payload = {
      // existing fields
      title: project.title ?? name,
      description: project.description ?? '',
      ownerId: project.ownerId ?? project.createdBy ?? project.createdById ?? project.owner ?? '',
      status: project.status ?? 'Planning',
      createdAt: toTimestampIfDate(project.createdAt) ?? serverTimestamp(),

      // UI/stealth fields (schema sync)
      code: code,
      name: name,
      isSecret: !!project.isSecret,
      password: project.isSecret ? (project.password ?? null) : null,
      allowedManagers: Array.isArray(project.allowedManagers) ? project.allowedManagers : [],

      // projectMembers is normalized into the separate collection `projectMembers`
      // BUT we accept legacy array for backward compatibility.
      projectMembers: Array.isArray(project.projectMembers) ? project.projectMembers : []
    };

    // Prefer deterministic id if provided (migration/upsert use-case). Otherwise addDoc.
    if (project.id) {
      const ref = doc(db, COLLECTIONS.projects, String(project.id));
      await setDoc(ref, payload, { merge: true });
      return { id: ref.id, ...payload };
    }

    const docRef = await addDoc(collection(db, COLLECTIONS.projects), payload);
    return { id: docRef.id, ...payload };
  }

  async getProjects({ ownerId, whereField, whereOp, whereValue } = {}) {
    const colRef = collection(db, COLLECTIONS.projects);
    let q;

    if (ownerId) {
      q = query(colRef, where('ownerId', '==', ownerId), orderBy('createdAt', 'desc'));
    } else if (whereField) {
      q = query(colRef, where(whereField, whereOp ?? '==', whereValue), orderBy('createdAt', 'desc'));
    } else {
      q = query(colRef, orderBy('createdAt', 'desc'));
    }

    const snaps = await getDocs(q);
    return snaps.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  async updateProject(projectId, patch) {
    if (!projectId) throw new Error('updateProject: missing projectId');
    const ref = doc(db, COLLECTIONS.projects, String(projectId));
    await updateDoc(ref, {
      ...patch,
    });
  }

  async deleteProject(projectId) {
    if (!projectId) throw new Error('deleteProject: missing projectId');
    const ref = doc(db, COLLECTIONS.projects, String(projectId));
    await deleteDoc(ref);
  }

  // PROJECT MEMBERS
  async createMember(member) {
    // member: { projectId, userId, role, joinedAt }
    const payload = {
      projectId: member.projectId,
      userId: member.userId,
      role: member.role ?? 'member',
      joinedAt: member.joinedAt ?? serverTimestamp()
    };

    const docRef = await addDoc(collection(db, COLLECTIONS.projectMembers), payload);
    return { id: docRef.id, ...payload };
  }

  async getMembersByProject(projectId) {
    if (!projectId) return [];
    const q = query(
      collection(db, COLLECTIONS.projectMembers),
      where('projectId', '==', String(projectId)),
      orderBy('joinedAt', 'desc')
    );
    const snaps = await getDocs(q);
    return snaps.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  async updateMember(projectMemberId, patch) {
    const ref = doc(db, COLLECTIONS.projectMembers, String(projectMemberId));
    await updateDoc(ref, {
      ...patch,
    });
  }

  async deleteMember(projectMemberId) {
    const ref = doc(db, COLLECTIONS.projectMembers, String(projectMemberId));
    await deleteDoc(ref);
  }

  // TASKS
  async createTask(task) {
    // task: { projectId, title, description, priority, deadline, requiredSkills, assignedTo, status, createdAt }
    const payload = {
      projectId: task.projectId,
      title: task.title ?? '',
      description: task.description ?? '',
      priority: task.priority ?? 'Trung Bình',
      deadline: task.deadline ?? null,
      requiredSkills: Array.isArray(task.requiredSkills) ? task.requiredSkills : [],
      assignedTo: task.assignedTo ?? null,
      status: task.status ?? 'To-Do',
      createdAt: task.createdAt ?? serverTimestamp()
    };

    const docRef = await addDoc(collection(db, COLLECTIONS.tasks), payload);
    return { id: docRef.id, ...payload };
  }

  async getTasks({ projectId } = {}) {
    const colRef = collection(db, COLLECTIONS.tasks);
    let q;
    if (projectId) {
      q = query(colRef, where('projectId', '==', String(projectId)), orderBy('createdAt', 'desc'));
    } else {
      q = query(colRef, orderBy('createdAt', 'desc'));
    }
    const snaps = await getDocs(q);
    return snaps.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  async updateTask(taskId, patch) {
    if (!taskId) throw new Error('updateTask: missing taskId');
    const ref = doc(db, COLLECTIONS.tasks, String(taskId));
    await updateDoc(ref, {
      ...patch,
    });
  }

  async deleteTask(taskId) {
    if (!taskId) throw new Error('deleteTask: missing taskId');
    const ref = doc(db, COLLECTIONS.tasks, String(taskId));
    await deleteDoc(ref);
  }

  // REALTIME helpers
  subscribeProjects(cb) {
    const q = query(collection(db, COLLECTIONS.projects), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      cb(data);
    });
  }

  subscribeProjectMembers(projectId, cb) {
    if (!projectId) {
      return onSnapshot(collection(db, COLLECTIONS.projectMembers), (snap) => {
        cb(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      });
    }

    const q = query(
      collection(db, COLLECTIONS.projectMembers),
      where('projectId', '==', String(projectId)),
      orderBy('joinedAt', 'desc')
    );
    return onSnapshot(q, (snap) => {
      cb(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  }

  subscribeTasks(cb, { projectId } = {}) {
    const colRef = collection(db, COLLECTIONS.tasks);
    const q = projectId
      ? query(colRef, where('projectId', '==', String(projectId)), orderBy('createdAt', 'desc'))
      : query(colRef, orderBy('createdAt', 'desc'));

    return onSnapshot(q, (snap) => {
      cb(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  }
}

