import FirestoreService from './FirestoreService.js';

const firestore = new FirestoreService();

export function ProjectService() {
  return {
    createProject: (project) => firestore.createProject(project),
    getProject: (projectId) => firestore.getProject(projectId),
    getProjects: () => firestore.getProjects(),
    subscribeProjects: (callback, onError) => firestore.subscribeProjects(callback, onError),
    canManageProject: (projectId) => firestore.canManageProject(projectId),
    updateProject: (projectId, patch) => firestore.updateProject(projectId, patch),
    deleteProject: (projectId) => firestore.deleteProject(projectId)
  };
}

export const createNewProject = (project) => firestore.createProject(project);
export const deleteProject = (projectId) => firestore.deleteProject(projectId);
