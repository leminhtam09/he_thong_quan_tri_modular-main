import FirestoreService from './FirestoreService.js';
import { auth } from '../firebase.js';
import {
  removeProjectFromLocalStorage,
  upsertProjectInLocalStorage
} from './LocalCacheService.js';

const fs = new FirestoreService();

function requireCurrentUser() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Bạn cần đăng nhập trước khi thao tác với dự án.');
  }
  return user;
}

function notify(message) {
  if (typeof window === 'undefined') return;

  if (typeof window.showToast === 'function') {
    window.showToast(message);
    return;
  }

  window.alert(message);
}

function notifyAndRethrow(error, fallbackMessage) {
  const message =
    error?.code === 'permission-denied'
      ? 'Không đủ quyền thao tác với dự án này.'
      : error?.message || fallbackMessage;

  notify(message);
  if (error && typeof error === 'object') error.userNotified = true;
  throw error;
}

export async function createNewProject(projectData = {}) {
  try {
    // Buoc 1: Kiem tra user da dang nhap.
    const user = requireCurrentUser();

    // Buoc 2: Tao document Firestore va gan ownerId bang uid hien tai.
    const project = await fs.createProject({
      ...projectData,
      ownerId: user.uid
    });

    // Buoc 3: Chi cap nhat Local Storage sau khi Firestore tao thanh cong.
    upsertProjectInLocalStorage(project);

    // Buoc 4: Thong bao thanh cong.
    notify('Tạo dự án thành công');
    return project;
  } catch (error) {
    console.error('createNewProject failed:', error);
    return notifyAndRethrow(error, 'Tạo dự án thất bại.');
  }
}

export async function deleteProject(projectId) {
  try {
    requireCurrentUser();

    // Buoc 1: Xoa document tren Firestore truoc.
    await fs.deleteProject(projectId);

    // Buoc 2: Firestore thanh cong moi filter va luu lai Local Storage.
    removeProjectFromLocalStorage(projectId);

    // Buoc 3: Thong bao thanh cong.
    notify('Đã xóa dự án');
  } catch (error) {
    console.error('deleteProject failed:', error);
    return notifyAndRethrow(error, 'Xóa dự án thất bại.');
  }
}

export function ProjectService() {
  return {
    createNewProject,
    createProject: createNewProject,
    getProject: async (projectId) => fs.getProject(projectId),
    getProjects: async (opts) => fs.getProjects(opts),
    updateProject: async (projectId, patch) => fs.updateProject(projectId, patch),
    deleteProject,

    subscribeProjects: (cb, onError) => fs.subscribeProjects(cb, onError)
  };
}

