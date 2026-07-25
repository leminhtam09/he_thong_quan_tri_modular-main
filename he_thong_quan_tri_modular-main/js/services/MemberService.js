import FirestoreService from './FirestoreService.js';

const firestore = new FirestoreService();

// MemberService gom API thêm, đọc, theo dõi và xóa thành viên trong project.
export function MemberService() {
  return {
    addProjectMemberByEmail: (projectId, email, role) =>
      firestore.addProjectMemberByEmail(projectId, email, role),
    addProjectMemberByUid: (projectId, userId, role) =>
      firestore.addProjectMemberByUid(projectId, userId, role),
    getProjectMember: (projectId, userId) => firestore.getProjectMember(projectId, userId),
    getMembersByProject: (projectId) => firestore.getMembersByProject(projectId),
    subscribeProjectMembers: (projectId, callback, onError) =>
      firestore.subscribeProjectMembers(projectId, callback, onError),
    updateMember: (projectId, userId, patch) => firestore.updateMember(projectId, userId, patch),
    removeProjectMember: (projectId, userId) => firestore.removeProjectMember(projectId, userId),
    deleteMember: (projectId, userId) => firestore.removeProjectMember(projectId, userId)
  };
}
