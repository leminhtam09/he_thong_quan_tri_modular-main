import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { setActiveProject } from '../projectSession.js';

const projectsApi = ProjectService();
const membersApi = MemberService();
let projects = [];
let activeProject = null;
let unsubscribeMembers = null;

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

function showError(id, message = '') {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('hidden', !message);
}

function renderProjects() {
  const body = document.getElementById('projects-table-body');
  if (!projects.length) {
    body.innerHTML = '<tr><td colspan="5" class="p-8 text-center text-slate-500">Chưa có dự án nào.</td></tr>';
    return;
  }
  body.innerHTML = projects.map((project) => `
    <tr class="border-b border-slate-800/70 hover:bg-slate-800/20">
      <td class="p-4 pl-6 font-mono text-cyan-400">${escapeHtml(project.code || project.id.slice(0, 8))}</td>
      <td class="p-4"><p class="font-bold">${escapeHtml(project.name)}</p><p class="text-xs text-slate-500 mt-1">${escapeHtml(project.description || 'Không có mô tả')}</p></td>
      <td class="p-4"><span class="px-2 py-1 rounded bg-emerald-500/10 text-emerald-300 text-xs">${escapeHtml(project.status || 'active')}</span></td>
      <td class="p-4 text-sm text-slate-300">${project._canManage ? 'Leader / Owner / Admin' : 'Member'}</td>
      <td class="p-4 pr-6 text-right whitespace-nowrap">
        <button class="project-tasks text-cyan-400 p-2" data-id="${project.id}" title="Mở công việc"><i class="fa-solid fa-list-check"></i></button>
        <button class="project-members text-indigo-400 p-2" data-id="${project.id}" title="Thành viên"><i class="fa-solid fa-users"></i></button>
        ${project._canManage ? `<button class="project-delete text-rose-400 p-2" data-id="${project.id}" title="Xóa"><i class="fa-regular fa-trash-can"></i></button>` : ''}
      </td>
    </tr>`).join('');
}

async function enrichAndRender(nextProjects) {
  projects = await Promise.all(nextProjects.map(async (project) => ({
    ...project,
    _canManage: await projectsApi.canManageProject(project.id)
  })));
  renderProjects();
}

function renderMembers(members) {
  const list = document.getElementById('project-members-list');
  if (!members.length) {
    list.innerHTML = '<p class="text-sm text-slate-500">Chưa có thành viên.</p>';
    return;
  }
  list.innerHTML = members.map((member) => `
    <article class="flex items-center justify-between gap-4 p-4 bg-slate-950 border border-slate-800 rounded-xl">
      <div class="min-w-0"><p class="font-semibold truncate">${escapeHtml(member.displayName)}</p><p class="text-xs text-slate-500 truncate">${escapeHtml(member.email)}</p><div class="flex flex-wrap gap-1 mt-2">${member.skills.map((skill) => `<span class="text-[11px] px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300">${escapeHtml(skill.name)} · ${skill.level}</span>`).join('')}</div></div>
      <div class="flex items-center gap-2 shrink-0">
        ${activeProject?._canManage ? `<select class="member-role bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-sm" data-user-id="${member.userId}" ${activeProject.ownerId === member.userId ? 'disabled' : ''}><option value="member" ${member.role === 'member' ? 'selected' : ''}>Member</option><option value="leader" ${member.role === 'leader' ? 'selected' : ''}>Leader</option></select>${activeProject.ownerId !== member.userId ? `<button class="member-remove text-rose-400 p-2" data-user-id="${member.userId}"><i class="fa-solid fa-user-minus"></i></button>` : ''}` : `<span class="text-xs text-slate-400">${member.role}</span>`}
      </div>
    </article>`).join('');
}

function openMembers(projectId) {
  activeProject = projects.find((project) => project.id === projectId);
  if (!activeProject) return;
  document.getElementById('project-members-title').textContent = `${activeProject.code || ''} · ${activeProject.name}`;
  document.getElementById('project-member-add-form').classList.toggle('hidden', !activeProject._canManage);
  showError('project-member-error');
  unsubscribeMembers?.();
  unsubscribeMembers = membersApi.subscribeProjectMembers(projectId, renderMembers, (error) => showError('project-member-error', error.message));
  window.toggleModal('modal-project-members', true);
}

function bindEvents() {
  document.querySelectorAll('[data-open-modal]').forEach((button) => button.addEventListener('click', () => window.toggleModal(button.dataset.openModal, true)));
  document.querySelectorAll('[data-close-modal]').forEach((button) => button.addEventListener('click', () => window.toggleModal(button.dataset.closeModal, false)));

  document.getElementById('form-project').addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('project-form-error');
    try {
      event.submitter.disabled = true;
      await projectsApi.createProject({
        code: document.getElementById('project-code').value,
        name: document.getElementById('project-name').value,
        description: document.getElementById('project-description').value
      });
      event.target.reset();
      window.toggleModal('modal-project', false);
    } catch (error) {
      showError('project-form-error', error.message || 'Không thể tạo dự án.');
    } finally {
      event.submitter.disabled = false;
    }
  });

  document.getElementById('projects-table-body').addEventListener('click', async (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.classList.contains('project-members')) openMembers(target.dataset.id);
    if (target.classList.contains('project-tasks')) {
      setActiveProject(target.dataset.id);
      window.location.href = 'tasks.html';
    }
    if (target.classList.contains('project-delete') && confirm('Xóa dự án và toàn bộ dữ liệu liên quan?')) {
      try { await projectsApi.deleteProject(target.dataset.id); } catch (error) { alert(error.message); }
    }
  });

  document.getElementById('project-member-add-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('project-member-error');
    try {
      event.submitter.disabled = true;
      await membersApi.addProjectMemberByEmail(
        activeProject.id,
        document.getElementById('project-member-email').value,
        document.getElementById('project-member-role').value
      );
      event.target.reset();
    } catch (error) {
      showError('project-member-error', error.message || 'Không thể thêm thành viên.');
    } finally {
      event.submitter.disabled = false;
    }
  });

  document.getElementById('project-members-list').addEventListener('change', async (event) => {
    if (!event.target.classList.contains('member-role')) return;
    try { await membersApi.updateMember(activeProject.id, event.target.dataset.userId, { role: event.target.value }); }
    catch (error) { alert(error.message); }
  });
  document.getElementById('project-members-list').addEventListener('click', async (event) => {
    const button = event.target.closest('.member-remove');
    if (!button || !confirm('Xóa thành viên khỏi dự án?')) return;
    try { await membersApi.removeProjectMember(activeProject.id, button.dataset.userId); }
    catch (error) { alert(error.message); }
  });
}

async function init() {
  if (!(await requireAuth())) return;
  bindEvents();
  projectsApi.subscribeProjects(enrichAndRender, (error) => {
    console.error(error);
    document.getElementById('projects-table-body').innerHTML = `<tr><td colspan="5" class="p-6 text-rose-300">${escapeHtml(error.message)}</td></tr>`;
  });
}

init().catch(console.error);
