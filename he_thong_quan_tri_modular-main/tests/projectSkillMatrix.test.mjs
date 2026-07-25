import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageProjectSkillMatrix,
  normalizeProjectSkill,
  normalizeProjectSkillMatrix
} from '../js/services/ProjectSkillMatrixService.js';

// Bộ test này kiểm tra Skill Matrix riêng của project và quyền sửa trên frontend.
test('Project Skill Matrix chuẩn hóa skill độc lập và hỗ trợ level Intermediate', () => {
  assert.deepEqual(normalizeProjectSkill({
    skillName: 'ReactJS',
    level: 'Intermediate',
    description: 'Biết component, props và routing'
  }), {
    skillId: 'custom-reactjs',
    skillName: 'ReactJS',
    level: 'Intermediate',
    description: 'Biết component, props và routing'
  });
});

test('Project Skill Matrix cho phép skill mới không có trong hồ sơ cá nhân', () => {
  const python = normalizeProjectSkill({
    skillName: 'Python',
    requiredLevel: 'Middle',
    description: 'Xây dựng data app'
  });
  assert.equal(python.skillName, 'Python');
  assert.equal(python.level, 'Middle');
  assert.equal(python.skillId, 'custom-python');
});

test('Project Skill Matrix chặn skill rỗng, level sai và skill trùng', () => {
  assert.throws(() => normalizeProjectSkill({ level: 'Junior' }), /nhập tên skill/);
  assert.throws(() => normalizeProjectSkill({ skillId: 'react', skillName: 'ReactJS', level: 'Expert' }), /chọn level/);
  assert.throws(() => normalizeProjectSkillMatrix([
    { skillId: 'react', skillName: 'ReactJS', level: 'Junior' },
    { skillId: 'react-2', skillName: 'reactjs', level: 'Senior' }
  ]), /đã tồn tại/);
});

test('Frontend permission chỉ bật edit cho owner, leader hoặc admin', () => {
  const project = { ownerId: 'owner-1' };
  assert.equal(canManageProjectSkillMatrix(project, { uid: 'owner-1', role: 'member' }), true);
  assert.equal(canManageProjectSkillMatrix(project, { uid: 'leader-1', role: 'member', projectRole: 'leader' }), true);
  assert.equal(canManageProjectSkillMatrix(project, { uid: 'admin-1', role: 'admin' }), true);
  assert.equal(canManageProjectSkillMatrix(project, { uid: 'member-1', role: 'member' }), false);
});
