// PROJECT_SKILL_LEVELS là các level hợp lệ cho Skill Matrix riêng của project.
export const PROJECT_SKILL_LEVELS = Object.freeze(['Junior', 'Middle', 'Intermediate', 'Senior']);
// MAX_PROJECT_SKILLS giới hạn số skill để form và rule nghiệp vụ dễ kiểm soát.
export const MAX_PROJECT_SKILLS = 8;

// createSkillId tạo id ổn định từ tên skill, dùng fallback theo thời gian nếu tên rỗng.
function createSkillId(skillName) {
  const slug = String(skillName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (slug) return `custom-${slug}`;
  return `custom-skill-${Date.now().toString(36)}`;
}

// normalizeProjectSkill làm sạch một skill project độc lập với catalog kỹ năng cá nhân.
export function normalizeProjectSkill(skillData = {}) {
  const skillName = String(skillData.skillName || skillData.name || '').trim().slice(0, 120);
  if (!skillName) throw new Error('Vui lòng nhập tên skill.');

  const level = String(skillData.level || skillData.requiredLevel || '').trim();
  if (!PROJECT_SKILL_LEVELS.includes(level)) {
    throw new Error('Vui lòng chọn level: Junior, Middle hoặc Senior.');
  }

  return {
    skillId: String(skillData.skillId || '').trim() || createSkillId(skillName),
    skillName,
    level,
    description: String(skillData.description || '').trim().slice(0, 500)
  };
}

// normalizeProjectSkillMatrix kiểm tra số lượng, chống trùng tên/id và chuẩn hóa toàn bộ matrix.
export function normalizeProjectSkillMatrix(skills = []) {
  if (!Array.isArray(skills)) throw new Error('Skill Matrix phải là một danh sách.');
  if (skills.length > MAX_PROJECT_SKILLS) {
    throw new Error(`Project chỉ được có tối đa ${MAX_PROJECT_SKILLS} skill.`);
  }

  const seenIds = new Set();
  const seenNames = new Set();
  return skills.map((skill) => {
    const normalized = normalizeProjectSkill(skill);
    const nameKey = normalized.skillName.toLocaleLowerCase();
    if (seenNames.has(nameKey)) {
      throw new Error('Skill này đã tồn tại trong project.');
    }
    seenNames.add(nameKey);

    const baseId = normalized.skillId;
    let skillId = baseId;
    let suffix = 2;
    while (seenIds.has(skillId)) skillId = `${baseId}-${suffix++}`;
    seenIds.add(skillId);
    return { ...normalized, skillId };
  });
}

// canManageProjectSkillMatrix dùng ở UI để ẩn/hiện quyền sửa theo owner, leader hoặc admin.
export function canManageProjectSkillMatrix(project, currentUser) {
  if (!project || !currentUser?.uid) return false;
  return project.ownerId === currentUser.uid
    || currentUser.role === 'leader'
    || currentUser.role === 'admin'
    || currentUser.projectRole === 'leader';
}
