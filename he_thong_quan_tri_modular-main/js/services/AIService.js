import { runAIForTaskWithMembers } from './internal/aiCore.js';

const api = {
  // task: { id, projectId, title, requiredSkills }
  // members: [{userId,...}] and users: [{id,...}]
  async recommendTop3({ task, members, users }) {
    return runAIForTaskWithMembers({ task, members, users });
  }
};

export function AIService() {
  return api;
}

