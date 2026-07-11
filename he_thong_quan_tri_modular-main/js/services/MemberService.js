import FirestoreService from './FirestoreService.js';

const fs = new FirestoreService();

export function MemberService() {
  return {
    createMember: async (payload) => fs.createMember(payload),
    addProjectMemberByEmail: async (projectId, email, role, profile) => fs.addProjectMemberByEmail(projectId, email, role, profile),
    addProjectMemberByUid: async (projectId, userId, role, profile) => fs.addProjectMemberByUid(projectId, userId, role, profile),
    getMembersByProject: async (projectId) => fs.getMembersByProject(projectId),
    updateMember: async (projectId, userId, patch) => fs.updateMember(projectId, userId, patch),
    updateProjectMemberProfile: async (projectId, userId, profile) => fs.updateMember(projectId, userId, profile),
    deleteMember: async (projectId, userId) => fs.deleteMember(projectId, userId),
    removeProjectMember: async (projectId, userId) => fs.removeProjectMember(projectId, userId),

    // realtime
    subscribeProjectMembers: (projectId, cb, onError) => fs.subscribeProjectMembers(projectId, cb, onError)
  };
}

