import FirestoreService from './FirestoreService.js';

const firestore = new FirestoreService();

// Các helper export trực tiếp để page cũ có thể gọi mà không cần tạo service object.
export const getCurrentUserProfile = (uid) => firestore.getCurrentUserProfile(uid);
export const saveUserSkills = (uid, skills) => firestore.saveUserSkills(uid, skills);
export const updateUserProfile = (uid, profileData) => firestore.updateUserProfile(uid, profileData);
export const hasCompletedOnboarding = (uid) => firestore.hasCompletedOnboarding(uid);

// UserService gom các thao tác hồ sơ user và subscription danh sách tài khoản.
export function UserService() {
  return {
    createUser: (user) => firestore.createUser(user),
    getCurrentUserProfile,
    getUser: (uid) => firestore.getUser(uid),
    getUsers: () => firestore.getUsers(),
    subscribeUsers: (callback, onError) => firestore.subscribeUsers(callback, onError),
    saveUserSkills,
    updateUserProfile,
    hasCompletedOnboarding,
    findUserByEmail: (email) => firestore.findUserByEmail(email)
  };
}
