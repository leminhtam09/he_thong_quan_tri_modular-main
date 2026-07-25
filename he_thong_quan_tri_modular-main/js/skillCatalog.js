// SKILL_LEVELS là danh sách level hợp lệ cho kỹ năng cá nhân.
export const SKILL_LEVELS = Object.freeze(['Junior', 'Middle', 'Senior']);

// SKILL_LEVEL_SCORES quy đổi level thành điểm để AI so sánh năng lực.
export const SKILL_LEVEL_SCORES = Object.freeze({
  Junior: 1,
  Middle: 2,
  Senior: 3
});

// SKILL_CATALOG là danh mục kỹ năng chuẩn mà hồ sơ cá nhân được chọn.
export const SKILL_CATALOG = Object.freeze([
  { skillId: 'javascript', name: 'JavaScript', category: 'Frontend' },
  { skillId: 'react', name: 'ReactJS', category: 'Frontend' },
  { skillId: 'nodejs', name: 'NodeJS', category: 'Backend' },
  { skillId: 'firebase', name: 'Firebase', category: 'Backend' },
  { skillId: 'figma', name: 'Figma', category: 'Design' },
  { skillId: 'uiux', name: 'UI/UX Design', category: 'Design' },
  { skillId: 'sql', name: 'SQL', category: 'Database' },
  { skillId: 'testing', name: 'Software Testing', category: 'QA' }
]);

// CATALOG_BY_ID giúp tra cứu skill theo id nhanh khi chuẩn hóa dữ liệu.
const CATALOG_BY_ID = new Map(SKILL_CATALOG.map((skill) => [skill.skillId, skill]));

// getCatalogSkill trả thông tin skill trong catalog, hoặc null nếu id không hợp lệ.
export function getCatalogSkill(skillId) {
  return CATALOG_BY_ID.get(String(skillId || '').trim().toLowerCase()) || null;
}

// normalizeSkills làm sạch danh sách skill, bỏ level sai, skill lạ và skill trùng.
export function normalizeSkills(skills = []) {
  const uniqueSkills = new Map();

  for (const candidate of Array.isArray(skills) ? skills : []) {
    const catalogSkill = getCatalogSkill(candidate?.skillId);
    const level = SKILL_LEVELS.includes(candidate?.level) ? candidate.level : null;
    if (!catalogSkill || !level || uniqueSkills.has(catalogSkill.skillId)) continue;

    uniqueSkills.set(catalogSkill.skillId, {
      skillId: catalogSkill.skillId,
      name: catalogSkill.name,
      level,
      levelScore: SKILL_LEVEL_SCORES[level]
    });
  }

  return [...uniqueSkills.values()];
}

// hasValidSkills kiểm tra hồ sơ có ít nhất một kỹ năng hợp lệ.
export function hasValidSkills(profile) {
  return normalizeSkills(profile?.skills).length > 0;
}

// hasCompletedProfileOnboarding xác nhận user đã hoàn tất onboarding và có skill hợp lệ.
export function hasCompletedProfileOnboarding(profile) {
  return Boolean(profile?.onboardingCompleted === true && hasValidSkills(profile));
}
