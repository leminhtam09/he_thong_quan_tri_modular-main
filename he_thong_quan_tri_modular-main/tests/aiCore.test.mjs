import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeRequiredSkills,
  normalizeRequiredSkills,
  recommendCandidates
} from '../js/services/internal/aiCore.js';
import { normalizeSkills } from '../js/skillCatalog.js';

// Bộ test này kiểm tra chuẩn hóa skill và thuật toán AI đề xuất người phù hợp.
test('Skill Catalog loại skill không hợp lệ và không cho trùng skillId', () => {
  const skills = normalizeSkills([
    { skillId: 'react', level: 'Middle' },
    { skillId: 'react', level: 'Senior' },
    { skillId: 'not-in-catalog', level: 'Senior' }
  ]);
  assert.deepEqual(skills, [
    { skillId: 'react', name: 'ReactJS', level: 'Middle', levelScore: 2 }
  ]);
});

test('AI suy ra requiredSkills có cấu trúc từ title và description', () => {
  const required = normalizeRequiredSkills(analyzeRequiredSkills({
    title: 'Xây dựng React dashboard',
    description: 'Tích hợp Firebase Authentication và Firestore security rules'
  }));
  assert.ok(required.some((skill) => skill.skillId === 'react'));
  assert.ok(required.some((skill) => skill.skillId === 'firebase'));
  assert.ok(required.every((skill) => ['Junior', 'Middle', 'Senior'].includes(skill.minimumLevel)));
});

test('AI chỉ chọn project members đủ skill và workload ảnh hưởng thứ hạng', () => {
  const requiredSkills = [{
    skillId: 'react',
    name: 'ReactJS',
    minimumLevel: 'Middle',
    reason: 'Cần React'
  }];
  const users = [
    { uid: 'busy-senior', displayName: 'Busy', skills: [{ skillId: 'react', level: 'Senior' }] },
    { uid: 'free-middle', displayName: 'Free', skills: [{ skillId: 'react', level: 'Middle' }] },
    { uid: 'no-skills', displayName: 'No skills', skills: [] },
    { uid: 'outside-project', displayName: 'Outside', skills: [{ skillId: 'react', level: 'Senior' }] }
  ];
  const members = [
    { userId: 'busy-senior' },
    { userId: 'free-middle' },
    { userId: 'no-skills' }
  ];
  const tasks = [
    { assignedTo: 'busy-senior', status: 'in_progress', estimatedHours: 30 },
    { assignedTo: 'busy-senior', status: 'assigned', estimatedHours: 10 },
    { assignedTo: 'free-middle', status: 'completed', estimatedHours: 50 }
  ];
  const result = recommendCandidates({
    task: { requiredSkills },
    members,
    users,
    tasks,
    now: new Date('2026-01-01').getTime()
  });

  assert.equal(result.length, 2);
  assert.equal(result[0].userId, 'free-middle');
  assert.ok(result[0].matchScore > result[1].matchScore);
  assert.ok(!result.some((candidate) => candidate.userId === 'outside-project'));
  assert.ok(!result.some((candidate) => candidate.userId === 'no-skills'));
  assert.ok(result.length <= 3);
});

test('AI không đề xuất khi task chưa có kỹ năng bắt buộc', () => {
  assert.deepEqual(recommendCandidates({ task: {}, members: [], users: [], tasks: [] }), []);
});
