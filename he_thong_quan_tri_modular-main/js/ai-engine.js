// Compatibility entry point for older imports. Business data is no longer read from browser storage.
export {
  analyzeRequiredSkills,
  explainNoEligibleCandidate,
  normalizeRequiredSkills,
  recommendCandidates
} from './services/internal/aiCore.js';
