import FirestoreService from './FirestoreService.js';

const firestore = new FirestoreService();

export const getCurrentUserProfile = (uid) => firestore.getCurrentUserProfile(uid);
export const saveUserSkills = (uid, skills) => firestore.saveUserSkills(uid, skills);
export const updateUserProfile = (uid, profileData) => firestore.updateUserProfile(uid, profileData);
export const hasCompletedOnboarding = (uid) => firestore.hasCompletedOnboarding(uid);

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
