export const SKILL_LEVELS = Object.freeze(['Junior', 'Middle', 'Senior']);

export const SKILL_LEVEL_SCORES = Object.freeze({
  Junior: 1,
  Middle: 2,
  Senior: 3
});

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

const CATALOG_BY_ID = new Map(SKILL_CATALOG.map((skill) => [skill.skillId, skill]));

export function getCatalogSkill(skillId) {
  return CATALOG_BY_ID.get(String(skillId || '').trim().toLowerCase()) || null;
}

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

export function hasValidSkills(profile) {
  return normalizeSkills(profile?.skills).length > 0;
}

export function hasCompletedProfileOnboarding(profile) {
  return Boolean(profile?.onboardingCompleted === true && hasValidSkills(profile));
}
