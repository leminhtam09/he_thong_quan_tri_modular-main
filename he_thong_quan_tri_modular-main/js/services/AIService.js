import {
  analyzeRequiredSkills,
  explainNoEligibleCandidate,
  normalizeRequiredSkills,
  recommendCandidates
} from './internal/aiCore.js';

export function AIService() {
  return {
    analyzeTask(task) {
      return normalizeRequiredSkills(analyzeRequiredSkills(task));
    },
    recommendTop3({ task, members, users, tasks }) {
      return recommendCandidates({ task, members, users, tasks });
    },
    explainNoEligibleCandidate
  };
}
