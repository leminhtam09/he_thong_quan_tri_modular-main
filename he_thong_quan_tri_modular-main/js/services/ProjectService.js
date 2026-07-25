import FirestoreService from './FirestoreService.js';
export { canManageProjectSkillMatrix, normalizeProjectSkill, normalizeProjectSkillMatrix } from './ProjectSkillMatrixService.js';

const firestore = new FirestoreService();

// ProjectService gom API project, quyền quản lý và Skill Matrix của từng project.
export function ProjectService() {
  return {
    createProject: (project) => firestore.createProject(project),
    getProject: (projectId) => firestore.getProject(projectId),
    getProjects: () => firestore.getProjects(),
    subscribeProjects: (callback, onError) => firestore.subscribeProjects(callback, onError),
    canManageProject: (projectId) => firestore.canManageProject(projectId),
    canManageProjectSkillMatrix: (projectId) => firestore.canManageProjectSkillMatrix(projectId),
    getProjectSkillMatrix: (projectId) => firestore.getProjectSkillMatrix(projectId),
    addProjectSkill: (projectId, skillData, currentUser) => firestore.addProjectSkill(projectId, skillData, currentUser),
    updateProjectSkill: (projectId, skillId, skillData, currentUser) => firestore.updateProjectSkill(projectId, skillId, skillData, currentUser),
    deleteProjectSkill: (projectId, skillId, currentUser) => firestore.deleteProjectSkill(projectId, skillId, currentUser),
    updateProject: (projectId, patch) => firestore.updateProject(projectId, patch),
    deleteProject: (projectId) => firestore.deleteProject(projectId)
  };
}

// Các export hàm lẻ giữ tương thích với code cũ từng import trực tiếp.
export const createNewProject = (project) => firestore.createProject(project);
export const deleteProject = (projectId) => firestore.deleteProject(projectId);
export const addProjectSkill = (projectId, skillData, currentUser) => firestore.addProjectSkill(projectId, skillData, currentUser);
export const updateProjectSkill = (projectId, skillId, skillData, currentUser) => firestore.updateProjectSkill(projectId, skillId, skillData, currentUser);
export const deleteProjectSkill = (projectId, skillId, currentUser) => firestore.deleteProjectSkill(projectId, skillId, currentUser);
export const getProjectSkillMatrix = (projectId) => firestore.getProjectSkillMatrix(projectId);
