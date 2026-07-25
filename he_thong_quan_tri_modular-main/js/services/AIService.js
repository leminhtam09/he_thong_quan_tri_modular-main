import {
  analyzeRequiredSkills,
  explainNoEligibleCandidate,
  normalizeRequiredSkills,
  recommendCandidates
} from './internal/aiCore.js';

// AIService là lớp bao mỏng cho thuật toán nhận diện skill và xếp hạng ứng viên.
export function AIService() {
  return {
    // analyzeTask suy ra requiredSkills chuẩn hóa từ tiêu đề và mô tả task.
    analyzeTask(task) {
      return normalizeRequiredSkills(analyzeRequiredSkills(task));
    },
    // recommendTop3 trả tối đa 3 thành viên phù hợp nhất theo skill và workload.
    recommendTop3({ task, members, users, tasks }) {
      return recommendCandidates({ task, members, users, tasks });
    },
    explainNoEligibleCandidate
  };
}
