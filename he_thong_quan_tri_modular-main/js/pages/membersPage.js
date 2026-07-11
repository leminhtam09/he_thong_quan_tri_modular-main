import { requireAuth } from '../authGuard.js';
import { UserService } from '../services/UserService.js';

const userService = UserService();
const SKILL_LEVELS = ['Junior', 'Mid', 'Senior'];

let currentUser = null;
let users = [];
let editingUser = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function parseStrengths(value) {
  return [
    ...new Set(
      String(value || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    )
  ];
}

function userProfile(user = {}) {
  const profile = user.profile && typeof user.profile === 'object' ? user.profile : {};
  return {
    email: normalizeEmail(profile.email || user.email),
    strengths: Array.isArray(profile.strengths)
      ? profile.strengths
      : Array.isArray(user.strengths)
        ? user.strengths
        : [],
    skillLevel: SKILL_LEVELS.includes(profile.skillLevel || user.skillLevel)
      ? profile.skillLevel || user.skillLevel
      : 'Mid',
    mainTasks: String(profile.mainTasks || user.mainTasks || '').trim()
  };
}

function isCurrentUser(user) {
  return !!currentUser && String(user.uid || user.id) === currentUser.uid;
}

function validateProfileForm({ email, strengths, skillLevel, mainTasks }) {
  const errors = [];

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push('Invalid Gmail address.');
  }

  if (!SKILL_LEVELS.includes(skillLevel)) {
    errors.push('Skill level must be Junior, Mid, or Senior.');
  }

  if (strengths.length > 20) {
    errors.push('Strengths can contain at most 20 tags.');
  }

  if (strengths.some((item) => item.length > 40)) {
    errors.push('Each strength must be 40 characters or fewer.');
  }

  if (mainTasks.length > 500) {
    errors.push('Main tasks must be 500 characters or fewer.');
  }

  return errors;
}

function setFormError(message = '') {
  const error = document.getElementById('profile-form-error');
  if (!error) return;

  error.textContent = message;
  error.classList.toggle('hidden', !message);
}

function renderStrengthTags(strengths) {
  if (!strengths.length) {
    return '<span class="text-xs text-slate-500">Not configured</span>';
  }

  return strengths
    .map((strength) => `<span class="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-[11px] font-bold text-indigo-300">${escapeHtml(strength)}</span>`)
    .join('');
}

function renderUsers() {
  const body = document.getElementById('registered-users-table');
  const summary = document.getElementById('members-summary');
  if (!body) return;

  if (summary) {
    summary.innerHTML = `
      <div class="font-bold text-slate-200">${users.length}</div>
      <div class="text-xs">registered account(s)</div>
    `;
  }

  if (!users.length) {
    body.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-slate-400">No registered accounts found.</td></tr>';
    return;
  }

  body.innerHTML = users
    .map((user) => {
      const profile = userProfile(user);
      const canEdit = isCurrentUser(user);

      return `
        <tr class="hover:bg-slate-900/40 transition-colors text-sm">
          <td class="p-4 pl-6">
            <div class="font-semibold text-slate-100">${escapeHtml(profile.email || user.email || user.id)}</div>
            <div class="text-[11px] text-slate-500">${canEdit ? 'Current account' : 'Registered account'}</div>
          </td>
          <td class="p-4">
            <div class="flex flex-wrap gap-1.5">${renderStrengthTags(profile.strengths)}</div>
          </td>
          <td class="p-4">
            <span class="px-2.5 py-1 text-xs rounded-full border border-slate-700 bg-slate-950 text-slate-300 font-bold">${escapeHtml(profile.skillLevel)}</span>
          </td>
          <td class="p-4 max-w-md">
            <p class="text-sm text-slate-300 line-clamp-2">${escapeHtml(profile.mainTasks || 'Not configured')}</p>
          </td>
          <td class="p-4 pr-6 text-right">
            ${
              canEdit
                ? `<button class="btn-edit-profile bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2 px-3 rounded-lg text-xs transition-all" data-user-id="${escapeHtml(user.uid || user.id)}">Edit Profile</button>`
                : '<span class="text-xs text-slate-600">Read only</span>'
            }
          </td>
        </tr>
      `;
    })
    .join('');
}

function openProfileModal(userId) {
  editingUser = users.find((user) => String(user.uid || user.id) === String(userId));
  if (!editingUser || !isCurrentUser(editingUser)) return;

  const profile = userProfile(editingUser);
  document.getElementById('profile-modal-email').textContent = profile.email;
  document.getElementById('profile-strengths').value = profile.strengths.join(', ');
  document.getElementById('profile-skill-level').value = profile.skillLevel;
  document.getElementById('profile-main-tasks').value = profile.mainTasks;
  setFormError('');
  window.toggleModal('modal-user-profile', true);
}

function closeProfileModal() {
  editingUser = null;
  setFormError('');
  window.toggleModal('modal-user-profile', false);
}

async function loadUsers() {
  const body = document.getElementById('registered-users-table');
  if (body) {
    body.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-slate-400">Dang tai danh sach tai khoan...</td></tr>';
  }

  // Fetching logic: users are read from Firestore `/users`, which is populated
  // only when a real Firebase Auth account signs in. No manual member creation
  // path is used on this page.
  users = await userService.getUsers();
  renderUsers();
}

async function saveProfile(event) {
  event.preventDefault();
  if (!editingUser || !isCurrentUser(editingUser)) return;

  const profile = {
    email: normalizeEmail(currentUser.email),
    strengths: parseStrengths(document.getElementById('profile-strengths')?.value),
    skillLevel: document.getElementById('profile-skill-level')?.value || 'Mid',
    mainTasks: document.getElementById('profile-main-tasks')?.value.trim() || ''
  };

  const errors = validateProfileForm(profile);
  if (errors.length) {
    setFormError(errors.join(' '));
    return;
  }

  const submit = event.target.querySelector('button[type="submit"]');
  try {
    if (submit) submit.disabled = true;

    // Updating logic: only profile fields are sent back for the current
    // Firebase Auth uid. Firestore rules enforce self-update only.
    await userService.updateUserProfile(currentUser.uid, profile);
    closeProfileModal();
    await loadUsers();
    alert('Profile updated.');
  } catch (error) {
    console.error('Update user profile failed:', error);
    setFormError(error.message || 'Could not update profile.');
  } finally {
    if (submit) submit.disabled = false;
  }
}

function bindEvents() {
  document.getElementById('registered-users-table')?.addEventListener('click', (event) => {
    const button = event.target.closest('.btn-edit-profile');
    if (!button) return;
    openProfileModal(button.dataset.userId);
  });

  document.getElementById('btn-close-profile-modal')?.addEventListener('click', closeProfileModal);
  document.getElementById('btn-cancel-profile-modal')?.addEventListener('click', closeProfileModal);
  document.getElementById('form-user-profile')?.addEventListener('submit', saveProfile);
}

async function init() {
  currentUser = await requireAuth();
  if (!currentUser) return;

  bindEvents();
  await loadUsers();
}

init().catch((error) => {
  console.error('Members page init failed:', error);
  const body = document.getElementById('registered-users-table');
  if (body) {
    body.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-rose-300">Khong tai duoc danh sach tai khoan.</td></tr>';
  }
});
