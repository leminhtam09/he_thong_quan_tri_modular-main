import FirestoreService from './FirestoreService.js';

const fs = new FirestoreService();

export function TaskService() {
  return {
    createTask: async (payload) => fs.createTask(payload),
    getTasks: async (opts) => fs.getTasks(opts),
    autoAssignTasks: async (projectId) => fs.autoAssignTasks(projectId),
    updateTask: async (...args) => fs.updateTask(...args),
    deleteTask: async (...args) => fs.deleteTask(...args),

    // realtime
    subscribeTasks: (cb, opts, onError) => fs.subscribeTasks(cb, opts, onError)
  };
}

