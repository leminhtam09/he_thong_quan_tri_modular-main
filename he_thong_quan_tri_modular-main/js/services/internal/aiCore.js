import {
  SKILL_CATALOG,
  SKILL_LEVEL_SCORES,
  getCatalogSkill,
  normalizeSkills
} from '../../skillCatalog.js';

// SKILL_RULES map keyword trong tiêu đề/mô tả task sang skill catalog tương ứng.
const SKILL_RULES = Object.freeze({
  javascript: ['javascript', 'js', 'ecmascript', 'frontend', 'web'],
  react: ['react', 'reactjs', 'jsx', 'component', 'hook', 'redux'],
  nodejs: ['node', 'nodejs', 'express', 'api', 'backend', 'server'],
  firebase: ['firebase', 'firestore', 'authentication', 'cloud function', 'security rules'],
  figma: ['figma', 'prototype', 'wireframe', 'mockup'],
  uiux: ['ui/ux', 'ui ux', 'user experience', 'giao dien', 'trai nghiem', 'design system'],
  sql: ['sql', 'database', 'query', 'postgres', 'mysql', 'schema'],
  testing: ['test', 'testing', 'qa', 'quality assurance', 'unit test', 'integration test', 'e2e']
});

// ACTIVE_STATUSES là các trạng thái được tính vào workload hiện tại của thành viên.
const ACTIVE_STATUSES = new Set([
  'assigned',
  'in_progress',
  'in progress',
  'pending',
  'to-do',
  'todo'
]);

// clamp ép điểm số vào khoảng min-max để tránh score âm hoặc vượt 100.
function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

// searchableText chuẩn hóa text về dạng không dấu và chữ thường để dò keyword.
function searchableText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// requiredLevelFor suy ra level tối thiểu dựa trên tín hiệu độ khó trong mô tả task.
function requiredLevelFor(text, skillId) {
  const seniorSignals = ['architecture', 'migration', 'security', 'performance', 'lead', 'kien truc', 'bao mat'];
  const juniorSignals = ['simple', 'basic', 'small fix', 'minor', 'co ban'];
  if (seniorSignals.some((signal) => text.includes(signal))) return 'Senior';
  if (juniorSignals.some((signal) => text.includes(signal))) return 'Junior';
  if (skillId === 'testing' && text.includes('unit test')) return 'Junior';
  return 'Middle';
}

// analyzeRequiredSkills nhận diện danh sách kỹ năng bắt buộc từ title và description của task.
export function analyzeRequiredSkills(task = {}) {
  const text = searchableText(`${task.title || task.name || ''} ${task.description || ''}`);
  const matches = [];

  for (const catalogSkill of SKILL_CATALOG) {
    const aliases = SKILL_RULES[catalogSkill.skillId] || [];
    const matchedAlias = aliases.find((alias) => text.includes(searchableText(alias)));
    if (!matchedAlias) continue;

    const minimumLevel = requiredLevelFor(text, catalogSkill.skillId);
    matches.push({
      skillId: catalogSkill.skillId,
      name: catalogSkill.name,
      minimumLevel,
      reason: `Nội dung công việc có tín hiệu “${matchedAlias}”, cần ${catalogSkill.name} tối thiểu cấp ${minimumLevel}.`
    });
  }

  return matches;
}

// assignedUserId lấy user đang được giao, hỗ trợ cả field cũ assigneeId.
function assignedUserId(task = {}) {
  return String(task.assignedTo || task.assigneeId || '').trim();
}

// isActiveTask xác định task còn tạo tải công việc cho người được giao.
function isActiveTask(task = {}) {
  return ACTIVE_STATUSES.has(String(task.status || '').trim().toLowerCase());
}

// workloadFor tính số task đang làm, tổng giờ ước tính và deadline gần nhất của một user.
function workloadFor(userId, tasks = [], now = Date.now()) {
  const activeTasks = tasks.filter(
    (task) => assignedUserId(task) === userId && isActiveTask(task)
  );
  const estimatedHours = activeTasks.reduce(
    (total, task) => total + Math.max(0, Number(task.estimatedHours || task.workloadWeight || 0)),
    0
  );
  const deadlines = activeTasks
    .map((task) => new Date(task.deadline || '').getTime())
    .filter((value) => Number.isFinite(value) && value >= now)
    .sort((a, b) => a - b);
  const nearestDeadline = deadlines[0] || null;

  return {
    activeTaskCount: activeTasks.length,
    estimatedHours,
    nearestDeadline
  };
}

// skillEvaluation so sánh skill cá nhân với requiredSkills và trả điểm phù hợp.
function skillEvaluation(profileSkills, requiredSkills) {
  const normalized = normalizeSkills(profileSkills);
  const byId = new Map(normalized.map((skill) => [skill.skillId, skill]));
  const matchedSkills = [];
  let total = 0;
  let eligible = requiredSkills.length > 0;

  for (const requirement of requiredSkills) {
    const memberSkill = byId.get(requirement.skillId);
    const requiredScore = SKILL_LEVEL_SCORES[requirement.minimumLevel] || 2;
    const actualScore = memberSkill?.levelScore || 0;
    if (!memberSkill || actualScore < requiredScore) eligible = false;

    const ratio = actualScore === 0 ? 0 : Math.min(1, actualScore / requiredScore);
    total += ratio * 100;
    if (memberSkill) {
      matchedSkills.push({
        skillId: memberSkill.skillId,
        name: memberSkill.name,
        level: memberSkill.level,
        minimumLevel: requirement.minimumLevel
      });
    }
  }

  return {
    eligible,
    matchedSkills,
    score: requiredSkills.length ? total / requiredSkills.length : 0
  };
}

// recommendCandidates chấm thành viên theo skill, khả dụng, cân bằng tải và trả top 3.
export function recommendCandidates({ task = {}, members = [], users = [], tasks = [], now = Date.now() }) {
  const requiredSkills = Array.isArray(task.requiredSkills) ? task.requiredSkills : [];
  if (!requiredSkills.length) return [];

  const userMap = new Map(
    users.map((user) => [String(user.uid || user.id || ''), user])
  );
  const seenUserIds = new Set();
  const candidates = [];

  for (const membership of members) {
    const userId = String(membership.userId || membership.uid || '').trim();
    if (!userId || seenUserIds.has(userId)) continue;
    seenUserIds.add(userId);

    const profile = userMap.get(userId) || membership.profile || membership;
    const skills = normalizeSkills(profile.skills);
    if (!skills.length) continue;

    const skill = skillEvaluation(skills, requiredSkills);
    if (!skill.eligible) continue;

    const workload = workloadFor(userId, tasks, now);
    const hoursRatio = Math.min(1, workload.estimatedHours / 40);
    const deadlinePressure = workload.nearestDeadline && workload.nearestDeadline - now < 3 * 86400000 ? 15 : 0;
    const availabilityScore = clamp(100 - workload.activeTaskCount * 12 - hoursRatio * 45 - deadlinePressure);
    const workloadBalanceScore = clamp(100 - hoursRatio * 100 - workload.activeTaskCount * 5);
    const finalScore = clamp(
      skill.score * 0.55 + availabilityScore * 0.25 + workloadBalanceScore * 0.2
    );

    const reasons = [
      `Đáp ứng ${skill.matchedSkills.length}/${requiredSkills.length} kỹ năng bắt buộc.`,
      `Đang xử lý ${workload.activeTaskCount} task, tổng tải ${workload.estimatedHours} giờ.`,
      `Điểm kỹ năng ${Math.round(skill.score)}, khả dụng ${Math.round(availabilityScore)}, cân bằng tải ${Math.round(workloadBalanceScore)}.`
    ];

    candidates.push({
      userId,
      displayName: profile.displayName || profile.name || profile.email || userId,
      avatar: profile.avatar || null,
      matchScore: Math.round(finalScore),
      matchedSkills: skill.matchedSkills,
      currentWorkload: {
        activeTaskCount: workload.activeTaskCount,
        estimatedHours: workload.estimatedHours
      },
      scoreBreakdown: {
        skillMatchScore: Math.round(skill.score),
        availabilityScore: Math.round(availabilityScore),
        workloadBalanceScore: Math.round(workloadBalanceScore)
      },
      reasons
    });
  }

  return candidates
    .sort((a, b) => b.matchScore - a.matchScore || a.currentWorkload.estimatedHours - b.currentWorkload.estimatedHours)
    .slice(0, 3);
}

// explainNoEligibleCandidate tạo thông báo ngắn khi AI không thể đề xuất ứng viên.
export function explainNoEligibleCandidate(requiredSkills = [], members = []) {
  if (!requiredSkills.length) {
    return 'Không nhận diện được kỹ năng bắt buộc từ tiêu đề và mô tả. Leader cần bổ sung mô tả chi tiết hơn.';
  }
  if (!members.length) return 'Dự án chưa có thành viên để AI đánh giá.';
  return 'Không có thành viên nào trong dự án đồng thời đáp ứng đủ kỹ năng và trình độ tối thiểu.';
}

// normalizeRequiredSkills làm sạch requiredSkills trước khi ghi hoặc dùng để chấm điểm.
export function normalizeRequiredSkills(requiredSkills = []) {
  const seen = new Set();
  return requiredSkills.flatMap((requirement) => {
    const skill = getCatalogSkill(requirement?.skillId);
    const minimumLevel = ['Junior', 'Middle', 'Senior'].includes(requirement?.minimumLevel)
      ? requirement.minimumLevel
      : null;
    if (!skill || !minimumLevel || seen.has(skill.skillId)) return [];
    seen.add(skill.skillId);
    return [{
      skillId: skill.skillId,
      name: skill.name,
      minimumLevel,
      reason: String(requirement.reason || '').trim().slice(0, 500)
    }];
  });
}
