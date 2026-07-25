import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { setActiveProject } from '../projectSession.js';
import { SKILL_CATALOG } from '../skillCatalog.js';
import {
  PROJECT_SKILL_LEVELS,
  normalizeProjectSkill,
  normalizeProjectSkillMatrix
} from '../services/ProjectSkillMatrixService.js';

const projectsApi = ProjectService();
const membersApi = MemberService();
let projects = [];
let activeProject = null;
let unsubscribeMembers = null;
let projectSkillDraft = [];

// escapeHtml bảo vệ dữ liệu project/member trước khi render bằng innerHTML.
function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

// showError hiển thị hoặc ẩn thông báo lỗi theo id phần tử.
function showError(id, message = '') {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('hidden', !message);
}

// populateSkillSuggestions nạp gợi ý tên skill từ catalog và một số skill tự do.
function populateSkillSuggestions() {
  const datalist = document.getElementById('project-skill-suggestions');
  if (!datalist) return;
  const suggestions = [...new Set([
    ...SKILL_CATALOG.map((skill) => skill.name),
    'Python', 'Streamlit', 'SQLite', 'Unity', 'C#', 'Game Design', 'AI Prompt Engineering'
  ])];
  datalist.innerHTML = suggestions.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('');
}

// renderProjectSkillDraft vẽ danh sách skill sẽ lưu khi tạo project mới.
function renderProjectSkillDraft() {
  const list = document.getElementById('project-skill-draft-list');
  if (!list) return;
  list.innerHTML = projectSkillDraft.length
    ? projectSkillDraft.map((skill) => `
      <article class="flex items-start justify-between gap-3 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3">
        <div class="min-w-0"><p class="font-semibold text-sm">${escapeHtml(skill.skillName)} <span class="text-cyan-300">· ${escapeHtml(skill.level)}</span></p><p class="text-xs text-slate-400 mt-1">${escapeHtml(skill.description || 'Không có mô tả')}</p></div>
        <button type="button" class="project-draft-skill-remove text-rose-400 p-1" data-skill-id="${escapeHtml(skill.skillId)}" title="Xóa skill"><i class="fa-solid fa-trash"></i></button>
      </article>`).join('')
    : '<p class="text-xs text-slate-500">Chưa thêm skill nào.</p>';
}

// addProjectSkillToDraft kiểm tra input rồi thêm skill vào bản nháp Skill Matrix.
function addProjectSkillToDraft() {
  const skillName = document.getElementById('project-skill-name').value;
  const level = document.getElementById('project-skill-level').value;
  const description = document.getElementById('project-skill-description').value;
  showError('project-form-error');
  try {
    if (!skillName.trim()) throw new Error('Vui lòng nhập tên skill.');
    if (!level) throw new Error('Vui lòng chọn level.');
    const skill = normalizeProjectSkill({ skillName, level, description });
    if (projectSkillDraft.some((item) => item.skillName.toLocaleLowerCase() === skill.skillName.toLocaleLowerCase())) {
      throw new Error('Skill này đã tồn tại trong project.');
    }
    if (projectSkillDraft.length >= 8) throw new Error('Project chỉ được có tối đa 8 skill.');
    projectSkillDraft = [...projectSkillDraft, skill];
    document.getElementById('project-skill-name').value = '';
    document.getElementById('project-skill-level').value = '';
    document.getElementById('project-skill-description').value = '';
    renderProjectSkillDraft();
  } catch (error) {
    showError('project-form-error', error.message);
  }
}

// resetProjectSkillDraft xóa bản nháp skill và reset form nhập skill.
function resetProjectSkillDraft() {
  projectSkillDraft = [];
  document.getElementById('project-skill-name').value = '';
  document.getElementById('project-skill-level').value = '';
  document.getElementById('project-skill-description').value = '';
  renderProjectSkillDraft();
}

// renderProjects vẽ bảng project cùng các hành động theo quyền quản lý.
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
        <button class="project-details text-emerald-400 p-2" data-id="${project.id}" title="Chi tiết và Skill Matrix"><i class="fa-solid fa-eye"></i></button>
        <button class="project-tasks text-cyan-400 p-2" data-id="${project.id}" title="Mở công việc"><i class="fa-solid fa-list-check"></i></button>
        <button class="project-members text-indigo-400 p-2" data-id="${project.id}" title="Thành viên"><i class="fa-solid fa-users"></i></button>
        ${project._canManage ? `<button class="project-delete text-rose-400 p-2" data-id="${project.id}" title="Xóa"><i class="fa-regular fa-trash-can"></i></button>` : ''}
      </td>
    </tr>`).join('');
}

// enrichAndRender bổ sung cờ _canManage cho từng project trước khi render.
async function enrichAndRender(nextProjects) {
  projects = await Promise.all(nextProjects.map(async (project) => ({
    ...project,
    _canManage: await projectsApi.canManageProject(project.id)
  })));
  renderProjects();
}

// renderMembers vẽ danh sách thành viên của project đang mở.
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

// openMembers mở modal thành viên và subscribe realtime membership của project.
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

// renderProjectSkillMatrix vẽ Skill Matrix chi tiết, gồm chế độ xem và chế độ chỉnh sửa.
function renderProjectSkillMatrix() {
  const list = document.getElementById('project-skill-matrix-list');
  if (!list || !activeProject) return;
  let skills = [];
  try { skills = normalizeProjectSkillMatrix(activeProject.skillMatrix || []); }
  catch (error) { list.innerHTML = `<p class="text-sm text-rose-300">${escapeHtml(error.message)}</p>`; return; }

  document.getElementById('project-details-title').textContent = `${activeProject.code || ''} · ${activeProject.name}`;
  document.getElementById('project-details-description').textContent = activeProject.description || 'Không có mô tả.';
  const addForm = document.getElementById('project-skill-detail-add-form');
  addForm.classList.toggle('hidden', !activeProject._canManage);

  if (!skills.length) {
    list.innerHTML = '<div class="rounded-xl border border-dashed border-slate-700 p-8 text-center"><p class="font-semibold">Project này chưa có Skill Matrix</p><p class="text-sm text-slate-500 mt-1">Hãy thêm kỹ năng để mô tả yêu cầu của dự án.</p></div>';
    return;
  }

  list.innerHTML = skills.map((skill) => {
    if (!activeProject._canManage) {
      return `<article class="rounded-xl border border-slate-800 bg-slate-950 p-4"><div class="flex items-center justify-between gap-3"><p class="font-bold">${escapeHtml(skill.skillName)}</p><span class="rounded-full bg-indigo-500/10 border border-indigo-500/30 px-3 py-1 text-xs font-semibold text-indigo-300">${escapeHtml(skill.level)}</span></div><p class="text-sm text-slate-400 mt-2">${escapeHtml(skill.description || 'Không có mô tả')}</p></article>`;
    }
    return `<form class="project-skill-edit-form rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3" data-skill-id="${escapeHtml(skill.skillId)}">
      <div class="grid md:grid-cols-[1fr_160px] gap-3"><input name="skillName" list="project-skill-suggestions" maxlength="120" value="${escapeHtml(skill.skillName)}" class="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2" required><select name="level" class="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2">${PROJECT_SKILL_LEVELS.map((level) => `<option value="${level}" ${level === skill.level ? 'selected' : ''}>${level}</option>`).join('')}</select></div>
      <textarea name="description" rows="2" maxlength="500" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2">${escapeHtml(skill.description)}</textarea>
      <div class="flex justify-end gap-2"><button type="button" class="project-skill-delete border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 px-3 py-2 rounded-lg" data-skill-id="${escapeHtml(skill.skillId)}">Xóa</button><button type="submit" class="bg-indigo-600 hover:bg-indigo-500 px-3 py-2 rounded-lg font-semibold">Lưu thay đổi</button></div>
    </form>`;
  }).join('');
}

// refreshProjectDetails tải lại project đang mở sau khi thêm/sửa/xóa skill.
async function refreshProjectDetails() {
  if (!activeProject?.id) return;
  try {
    const project = await projectsApi.getProject(activeProject.id);
    if (!project) throw new Error('Không tìm thấy project này.');
    activeProject = { ...project, _canManage: await projectsApi.canManageProjectSkillMatrix(project.id) };
    renderProjectSkillMatrix();
  } catch (error) {
    document.getElementById('project-skill-matrix-list').innerHTML = `<p class="text-sm text-rose-300">${escapeHtml(error.message || 'Không thể tải Skill Matrix.')}</p>`;
  }
}

// openProjectDetails mở modal chi tiết project rồi nạp Skill Matrix mới nhất.
async function openProjectDetails(projectId) {
  const project = projects.find((item) => item.id === projectId);
  activeProject = project || { id: projectId, name: 'Project' };
  document.getElementById('project-skill-matrix-list').innerHTML = '<p class="text-sm text-slate-500">Đang tải Skill Matrix...</p>';
  window.toggleModal('modal-project-details', true);
  await refreshProjectDetails();
}

// bindEvents gắn toàn bộ hành vi tạo project, sửa skill, quản lý thành viên và điều hướng task.
function bindEvents() {
  // Điều khiển modal mở/đóng các hộp thoại chung của trang project.
  document.querySelectorAll('[data-open-modal]').forEach((button) => button.addEventListener('click', () => window.toggleModal(button.dataset.openModal, true)));
  document.querySelectorAll('[data-close-modal]').forEach((button) => button.addEventListener('click', () => window.toggleModal(button.dataset.closeModal, false)));

  // Form tạo project lưu thông tin cơ bản kèm Skill Matrix bản nháp.
  document.getElementById('form-project').addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('project-form-error');
    const submitButton = event.submitter || event.target.querySelector('[type="submit"]');
    try {
      submitButton.disabled = true;
      const createdProject = await projectsApi.createProject({
        code: document.getElementById('project-code').value,
        name: document.getElementById('project-name').value,
        description: document.getElementById('project-description').value,
        skillMatrix: projectSkillDraft
      });
      event.target.reset();
      resetProjectSkillDraft();
      window.toggleModal('modal-project', false);
      await openProjectDetails(createdProject.id);
    } catch (error) {
      showError('project-form-error', error.message || 'Không thể tạo dự án.');
    } finally {
      submitButton.disabled = false;
    }
  });

  // Khối draft Skill Matrix cho phép thêm/xóa skill trước khi tạo project.
  document.getElementById('project-skill-add').addEventListener('click', addProjectSkillToDraft);
  document.getElementById('project-skill-draft-list').addEventListener('click', (event) => {
    const button = event.target.closest('.project-draft-skill-remove');
    if (!button) return;
    projectSkillDraft = projectSkillDraft.filter((skill) => skill.skillId !== button.dataset.skillId);
    renderProjectSkillDraft();
  });

  // Bảng project xử lý mở chi tiết, mở thành viên, mở task và xóa project.
  document.getElementById('projects-table-body').addEventListener('click', async (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.classList.contains('project-details')) openProjectDetails(target.dataset.id);
    if (target.classList.contains('project-members')) openMembers(target.dataset.id);
    if (target.classList.contains('project-tasks')) {
      setActiveProject(target.dataset.id);
      window.location.href = 'tasks.html';
    }
    if (target.classList.contains('project-delete') && confirm('Xóa dự án và toàn bộ dữ liệu liên quan?')) {
      try { await projectsApi.deleteProject(target.dataset.id); } catch (error) { alert(error.message); }
    }
  });

  // Form chi tiết thêm skill trực tiếp vào project đang mở.
  document.getElementById('project-skill-detail-add-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = event.submitter || event.target.querySelector('[type="submit"]');
    showError('project-detail-form-error');
    try {
      submitButton.disabled = true;
      await projectsApi.addProjectSkill(activeProject.id, {
        skillName: document.getElementById('project-detail-skill-name').value,
        level: document.getElementById('project-detail-skill-level').value,
        description: document.getElementById('project-detail-skill-description').value
      });
      event.target.reset();
      await refreshProjectDetails();
    } catch (error) {
      showError('project-detail-form-error', error.message || 'Không thể thêm skill.');
    } finally {
      submitButton.disabled = false;
    }
  });

  // Form edit trong danh sách Skill Matrix cập nhật từng skill theo id.
  document.getElementById('project-skill-matrix-list').addEventListener('submit', async (event) => {
    const form = event.target.closest('.project-skill-edit-form');
    if (!form) return;
    event.preventDefault();
    const submitButton = event.submitter || form.querySelector('[type="submit"]');
    try {
      submitButton.disabled = true;
      await projectsApi.updateProjectSkill(activeProject.id, form.dataset.skillId, {
        skillId: form.dataset.skillId,
        skillName: form.elements.skillName.value,
        level: form.elements.level.value,
        description: form.elements.description.value
      });
      await refreshProjectDetails();
    } catch (error) {
      alert(error.message || 'Không thể cập nhật skill.');
    } finally {
      submitButton.disabled = false;
    }
  });

  // Nút xóa skill trong modal chi tiết gọi API deleteProjectSkill.
  document.getElementById('project-skill-matrix-list').addEventListener('click', async (event) => {
    const button = event.target.closest('.project-skill-delete');
    if (!button || !confirm('Xóa skill này khỏi project?')) return;
    try {
      await projectsApi.deleteProjectSkill(activeProject.id, button.dataset.skillId);
      await refreshProjectDetails();
    } catch (error) {
      alert(error.message || 'Không thể xóa skill.');
    }
  });

  // Form thêm thành viên bằng email và role vào project hiện tại.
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

  // Danh sách thành viên cho phép đổi role hoặc xóa member khỏi project.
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

// init bảo vệ trang, dựng dữ liệu phụ trợ và subscribe realtime projects.
async function init() {
  if (!(await requireAuth())) return;
  populateSkillSuggestions();
  renderProjectSkillDraft();
  bindEvents();
  projectsApi.subscribeProjects(enrichAndRender, (error) => {
    console.error(error);
    document.getElementById('projects-table-body').innerHTML = `<tr><td colspan="5" class="p-6 text-rose-300">${escapeHtml(error.message)}</td></tr>`;
  });
}

init().catch(console.error);
