import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { clearDraft, readCache, writeCache, writeDraft } from '../services/LocalCacheService.js';
import { setActiveProject } from '../projectSession.js';

const projectService = ProjectService();
const memberService = MemberService();

let currentUser = null;
let projects = [];
let activeProject = null;
let activeMembers = [];
let unsubscribeMembers = null;
let editingMember = null;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function isOwner(project) {
  return !!project && !!currentUser && project.ownerId === currentUser.uid;
}

function normalizeStrengthsInput(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function statusBadgeClass(status) {
  return status === 'done' || status === 'Done'
    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
    : 'bg-blue-500/10 text-blue-400 border border-blue-500/20';
}

function setTableMessage(message, tone = 'muted') {
  const body = document.getElementById('projects-table-body');
  if (!body) return;
  const color = tone === 'error' ? 'text-rose-300' : 'text-slate-400';
  body.innerHTML = `<tr><td colspan="5" class="p-6 text-center ${color}">${escapeHtml(message)}</td></tr>`;
}

function normalizeProject(project) {
  return {
    ...project,
    code: project.code || project.projectCode || '',
    name: project.name || project.projectName || project.title || 'Untitled project',
    status: project.status || 'active',
    memberCount: Number(project.memberCount || project.memberIds?.length || 0)
  };
}

function renderProjects(nextProjects = projects) {
  const body = document.getElementById('projects-table-body');
  if (!body) return;

  projects = (nextProjects || []).map(normalizeProject);
  body.innerHTML = '';

  if (projects.length === 0) {
    setTableMessage('Chua co du an nao. Hay tao du an dau tien.');
    return;
  }

  projects.forEach((project) => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-900/40 transition-all text-sm';
    tr.innerHTML = `
      <td class="p-4 pl-6 font-mono text-xs font-bold text-indigo-400">${escapeHtml(project.code || project.id)}</td>
      <td class="p-4 font-semibold text-slate-100">
        <div>${escapeHtml(project.name)}</div>
        <div class="text-[11px] text-slate-500 font-normal">Owner: ${escapeHtml(project.ownerEmail || project.ownerDisplayName || project.ownerId)}</div>
      </td>
      <td class="p-4">
        <span class="px-2.5 py-1 text-xs rounded-full font-bold ${statusBadgeClass(project.status)}">
          ${escapeHtml(project.status)}
        </span>
      </td>
      <td class="p-4 text-center">
        <span class="text-xs font-semibold text-slate-300">${project.memberCount} member(s)</span>
      </td>
      <td class="p-4 pr-6 text-right space-x-3">
        <button class="text-slate-500 hover:text-cyan-300 transition-all text-sm btn-open-tasks" data-project-id="${project.id}">
          <i class="fa-solid fa-list-check"></i> Tasks
        </button>
        <button class="text-slate-500 hover:text-cyan-300 transition-all text-sm btn-manage-members" data-project-id="${project.id}">
          <i class="fa-solid fa-user-gear"></i> Members
        </button>
        ${
          isOwner(project)
            ? `<button class="text-slate-500 hover:text-rose-400 transition-all text-sm btn-delete" data-project-id="${project.id}"><i class="fa-regular fa-trash-can"></i> Xoa</button>`
            : `<span class="text-xs text-slate-600">Member</span>`
        }
      </td>
    `;
    body.appendChild(tr);
  });
}

function hideLegacySecretFields() {
  const checkbox = document.getElementById('project-secret-checkbox');
  checkbox?.closest('.pt-1')?.classList.add('hidden');
  document.getElementById('secret-project-fields')?.classList.add('hidden');

  ['project-secret-password', 'project-secret-managers'].forEach((id) => {
    const field = document.getElementById(id);
    if (!field) return;
    field.required = false;
    field.disabled = true;
  });
}

function ensureMemberEmailInput() {
  const title = document.getElementById('project-members-title');
  if (!title || document.getElementById('project-member-email')) return;

  title.insertAdjacentHTML(
    'afterend',
    `
      <div id="project-member-add-box" class="space-y-2">
        <label class="block text-xs font-bold uppercase text-slate-400">Them thanh vien bang email</label>
        <input id="project-member-email" type="email" placeholder="user@example.com" class="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500" />
        <p id="project-member-error" class="hidden text-xs text-rose-400 font-semibold"></p>
      </div>
    `
  );
}

function ensureMemberProfileModal() {
  if (document.getElementById('modal-member-profile')) return;

  const modal = document.createElement('div');
  modal.id = 'modal-member-profile';
  modal.className = 'fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[60] hidden';
  modal.innerHTML = `
    <div class="bg-slate-900 border border-slate-800 w-full max-w-md p-6 rounded-2xl space-y-5">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-lg font-bold">Member profile</h3>
          <p id="member-profile-email" class="text-xs text-slate-400"></p>
        </div>
        <button id="btn-close-member-profile" class="text-slate-400 hover:text-white" type="button">
          <i class="fa-solid fa-xmark text-lg"></i>
        </button>
      </div>
      <form id="form-member-profile" class="space-y-4">
        <div>
          <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Main role</label>
          <input id="member-main-role" type="text" placeholder="Frontend, Backend, Tester" class="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500" />
        </div>
        <div>
          <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Strengths / tags</label>
          <input id="member-strengths" type="text" placeholder="React, UI/UX, Bug fixing" class="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500" />
          <p class="text-[11px] text-slate-500 mt-1">Separate tags with commas.</p>
        </div>
        <div>
          <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Skill level</label>
          <select id="member-skill-level" class="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500">
            <option value="Junior">Junior</option>
            <option value="Mid">Mid</option>
            <option value="Senior">Senior</option>
          </select>
        </div>
        <div class="flex gap-4 pt-2">
          <button type="button" id="btn-cancel-member-profile" class="flex-1 bg-slate-800 hover:bg-slate-700 py-2.5 px-4 rounded-xl text-sm font-bold transition-all">Cancel</button>
          <button type="submit" class="flex-1 bg-indigo-600 hover:bg-indigo-500 py-2.5 px-4 rounded-xl text-sm font-bold text-white transition-all">Save profile</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);

  const close = () => {
    editingMember = null;
    modal.classList.add('hidden');
  };

  document.getElementById('btn-close-member-profile')?.addEventListener('click', close);
  document.getElementById('btn-cancel-member-profile')?.addEventListener('click', close);

  document.getElementById('form-member-profile')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeProject || !editingMember) return;

    const submit = event.target.querySelector('button[type="submit"]');
    const profile = {
      mainRole: document.getElementById('member-main-role')?.value.trim() || '',
      strengths: normalizeStrengthsInput(document.getElementById('member-strengths')?.value),
      skillLevel: document.getElementById('member-skill-level')?.value || 'Mid'
    };

    try {
      if (submit) submit.disabled = true;
      await memberService.updateProjectMemberProfile(activeProject.id, editingMember.userId, profile);
      close();
    } catch (err) {
      console.error('Update member profile failed:', err);
      alert(err.message || 'Khong cap nhat duoc profile thanh vien.');
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

function openMemberProfileModal(member) {
  if (!member || !isOwner(activeProject)) return;
  ensureMemberProfileModal();
  editingMember = member;

  document.getElementById('member-profile-email').textContent = member.email || member.userId || '';
  document.getElementById('member-main-role').value = member.mainRole || '';
  document.getElementById('member-strengths').value = Array.isArray(member.strengths) ? member.strengths.join(', ') : '';
  document.getElementById('member-skill-level').value = member.skillLevel || 'Mid';

  window.toggleModal('modal-member-profile', true);
}

function renderMemberList(members) {
  const wrap = document.getElementById('project-members-checkboxes');
  if (!wrap) return;
  activeMembers = Array.isArray(members) ? members : [];

  if (!activeMembers.length) {
    wrap.innerHTML = '<p class="text-sm text-slate-400">Chua co thanh vien nao.</p>';
    return;
  }

  wrap.innerHTML = activeMembers
    .map((member) => {
      const canRemove = isOwner(activeProject) && member.role !== 'owner';
      const canEdit = isOwner(activeProject);
      const strengths = Array.isArray(member.strengths) ? member.strengths : [];
      return `
        <div class="bg-slate-950/40 border border-slate-800 rounded-xl px-3 py-3 space-y-3">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-sm font-semibold text-slate-200">${escapeHtml(member.displayName || member.email || member.userId)}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(member.email || member.userId)} - ${escapeHtml(member.role || 'member')}</div>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-bold px-2 py-0.5 rounded border border-slate-700 text-slate-300">${escapeHtml(member.skillLevel || 'Mid')}</span>
              ${
                canEdit
                  ? `<button type="button" class="btn-edit-member text-xs text-cyan-300 hover:text-cyan-200 font-bold" data-user-id="${escapeHtml(member.userId || member.id)}">Edit</button>`
                  : ''
              }
              ${
                canRemove
                  ? `<button type="button" class="btn-remove-member text-xs text-rose-400 hover:text-rose-300 font-bold" data-user-id="${escapeHtml(member.userId || member.id)}">Remove</button>`
                  : ''
              }
            </div>
          </div>
          <div>
            <div class="text-xs text-slate-400">
              Main role: <span class="font-semibold text-slate-200">${escapeHtml(member.mainRole || 'Not set')}</span>
            </div>
            <div class="flex flex-wrap gap-1.5 mt-2">
              ${
                strengths.length
                  ? strengths.map((strength) => `<span class="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-[11px] font-bold text-indigo-300">${escapeHtml(strength)}</span>`).join('')
                  : '<span class="text-[11px] text-slate-500">No strengths configured</span>'
              }
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

function openMembersModal(projectId) {
  activeProject = projects.find((project) => project.id === projectId);
  if (!activeProject) return;

  ensureMemberEmailInput();
  ensureMemberProfileModal();
  const title = document.getElementById('project-members-title');
  const addBox = document.getElementById('project-member-add-box');
  const saveButton = document.getElementById('btn-save-project-members');
  const error = document.getElementById('project-member-error');

  if (title) {
    title.innerHTML = `
      <span class="block font-semibold text-slate-200">Du an: ${escapeHtml(activeProject.code || activeProject.id)} - ${escapeHtml(activeProject.name)}</span>
      <span class="block text-xs text-slate-500 mt-1">Creator: ${escapeHtml(activeProject.createdBy || activeProject.ownerEmail || activeProject.ownerId)}</span>
    `;
  }
  if (error) {
    error.textContent = '';
    error.classList.add('hidden');
  }
  if (saveButton) {
    saveButton.textContent = 'Them thanh vien';
    saveButton.classList.toggle('hidden', !isOwner(activeProject));
  }
  addBox?.classList.toggle('hidden', !isOwner(activeProject));

  if (unsubscribeMembers) unsubscribeMembers();
  unsubscribeMembers = memberService.subscribeProjectMembers(
    projectId,
    renderMemberList,
    (err) => {
      console.error('Load project members failed:', err);
      const wrap = document.getElementById('project-members-checkboxes');
      if (wrap) wrap.innerHTML = '<p class="text-sm text-rose-300">Khong tai duoc danh sach thanh vien.</p>';
    }
  );

  window.toggleModal('modal-project-members', true);
}

async function addMemberFromModal() {
  if (!activeProject || !isOwner(activeProject)) return;

  const input = document.getElementById('project-member-email');
  const error = document.getElementById('project-member-error');
  const email = input?.value.trim();

  if (!email) return;

  try {
    await memberService.addProjectMemberByEmail(activeProject.id, email, 'member');
    input.value = '';
    if (error) {
      error.textContent = '';
      error.classList.add('hidden');
    }
  } catch (err) {
    console.error('Add member failed:', err);
    if (error) {
      error.textContent = err.message || 'Khong them duoc thanh vien.';
      error.classList.remove('hidden');
    }
  }
}

async function removeMember(projectId, userId) {
  if (!projectId || !userId) return;
  if (!confirm('Go thanh vien nay khoi du an?')) return;
  try {
    await memberService.removeProjectMember(projectId, userId);
  } catch (err) {
    console.error('Remove member failed:', err);
    alert(err.message || 'Khong the go thanh vien.');
  }
}

async function deleteProject(projectId) {
  const project = projects.find((item) => item.id === projectId);
  if (!project || !isOwner(project)) return;
  if (!confirm('Xoa du an nay? Hanh dong nay chi nen dung khi ban da backup du lieu con.')) return;

  try {
    await projectService.deleteProject(projectId);
  } catch (err) {
    console.error('Delete project failed:', err);
    if (!err?.userNotified) alert(err.message || 'Khong the xoa du an.');
  }
}

function bindEvents() {
  const form = document.getElementById('form-project');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const submit = form.querySelector('button[type="submit"]');
    const code = document.getElementById('project-code')?.value.trim().toUpperCase();
    const name = document.getElementById('project-name')?.value.trim();

    if (!name) return;

    const payload = {
      code,
      name,
      projectName: name,
      status: 'active'
    };

    try {
      if (submit) submit.disabled = true;
      const project = await projectService.createProject(payload);
      clearDraft('project:create');
      setActiveProject({ projectId: project.id, projectName: name });
      form.reset();
      window.toggleModal('modal-project', false);
    } catch (err) {
      console.error('Create project failed:', err);
      writeDraft('project:create', payload);
      if (!err?.userNotified) {
        alert(err.message || 'Khong the tao du an. Draft da duoc luu tam tren localStorage.');
      }
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  document.getElementById('projects-table-body')?.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;

    const projectId = button.dataset.projectId;
    if (button.classList.contains('btn-manage-members')) openMembersModal(projectId);
    if (button.classList.contains('btn-delete')) deleteProject(projectId);
    if (button.classList.contains('btn-open-tasks')) {
      const project = projects.find((item) => item.id === projectId);
      setActiveProject({ projectId, projectName: project?.name || '' });
      window.location.href = 'tasks.html';
    }
  });

  document.getElementById('btn-save-project-members')?.addEventListener('click', addMemberFromModal);

  document.getElementById('project-members-checkboxes')?.addEventListener('click', (event) => {
    const editButton = event.target.closest('.btn-edit-member');
    if (editButton && activeProject) {
      const userId = editButton.dataset.userId;
      const member = activeMembers.find((item) => String(item.userId || item.id) === String(userId));
      openMemberProfileModal(member);
      return;
    }

    const button = event.target.closest('.btn-remove-member');
    if (!button || !activeProject) return;
    removeMember(activeProject.id, button.dataset.userId);
  });
}

function startProjectSubscription() {
  const cached = readCache('projects', []);
  if (cached.length) renderProjects(cached);
  else setTableMessage('Dang tai du an...');

  return projectService.subscribeProjects(
    (items) => {
      writeCache('projects', items);
      renderProjects(items);
    },
    (err) => {
      console.error('Project subscription failed:', err);
      const fallback = readCache('projects', []);
      if (fallback.length) {
        renderProjects(fallback);
      } else {
        setTableMessage('Khong tai duoc du an. Hay kiem tra Firestore Rules hoac ket noi mang.', 'error');
      }
    }
  );
}

async function init() {
  currentUser = await requireAuth();
  if (!currentUser) return;

  hideLegacySecretFields();
  bindEvents();
  startProjectSubscription();
}

init().catch((error) => {
  console.error('Projects page init failed:', error);
  setTableMessage('Khong khoi tao duoc trang du an.', 'error');
});
