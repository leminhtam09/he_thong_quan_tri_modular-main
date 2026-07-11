import FirestoreService from './FirestoreService.js';

const fs = new FirestoreService();

export function UserService() {
  return {
    createUser: async (payload) => fs.createUser(payload),
    getUser: async (uid) => fs.getUser(uid),
    getUsers: async () => fs.getUsers(),
    findUserByEmail: async (email) => fs.findUserByEmail(email),
    updateUserProfile: async (uid, profile) => fs.updateUserProfile(uid, profile)
  };
}

