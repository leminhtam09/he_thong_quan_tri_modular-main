import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

// filesUnder duyệt source runtime, bỏ node_modules/.git/tests để kiểm invariant app.
function filesUnder(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (name === 'node_modules' || name === '.git' || name === 'tests') return [];
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

// runtimeFiles là tập file app được quét để đảm bảo kiến trúc không bị lệch.
const runtimeFiles = filesUnder(root).filter((path) => /\.(?:js|jsx|html)$/.test(path));

test('Firebase chỉ được khởi tạo trong js/firebase.js', () => {
  const initializer = ['initialize', 'App'].join('');
  const matches = runtimeFiles.filter((path) => readFileSync(path, 'utf8').includes(initializer));
  assert.deepEqual(matches.map((path) => relative(root, path).replaceAll('\\', '/')), ['js/firebase.js']);
});

test('Không còn database.js và API lưu dữ liệu nghiệp vụ trong browser storage', () => {
  const forbidden = [
    ['load', 'Database'].join(''),
    ['save', 'Database'].join(''),
    ['INITIAL', '_DATA'].join(''),
    ['local', 'Storage'].join('')
  ];
  const violations = runtimeFiles.flatMap((path) => {
    const source = readFileSync(path, 'utf8');
    return forbidden.some((token) => source.includes(token)) ? [relative(root, path)] : [];
  });
  assert.deepEqual(violations, []);
});

test('Các trang nghiệp vụ dùng module Firestore mới và form task không chọn assignee', () => {
  const expectedModules = {
    'index.html': 'js/pages/dashboardPage.js',
    'projects.html': 'js/pages/projectsPage.js',
    'members.html': 'js/pages/membersPage.js',
    'tasks.html': 'js/pages/tasksPage.js',
    'analytics.html': 'js/pages/analyticsPage.js',
    'profile.html': 'js/pages/profilePage.js',
    'onboarding.html': 'js/pages/onboardingPage.js'
  };
  for (const [file, module] of Object.entries(expectedModules)) {
    assert.match(readFileSync(join(root, file), 'utf8'), new RegExp(module.replaceAll('/', '\\/')));
  }
  assert.doesNotMatch(readFileSync(join(root, 'tasks.html'), 'utf8'), /task-assigned-to/);
});

test('Security Rules bảo vệ onboarding, member skill và assignment decisions', () => {
  const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
  for (const token of ['hasValidProfile', 'canManageProject', 'validAssignmentTarget', 'assignmentDecisions', 'existsAfter']) {
    assert.ok(rules.includes(token), `Missing rule guard: ${token}`);
  }
  assert.match(rules, /allow update, delete: if false/);
});
