import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { TaskService } from '../services/TaskService.js';
import { getActiveProject, setActiveProject } from '../projectSession.js';

const projectsApi = ProjectService();
const membersApi = MemberService();
const tasksApi = TaskService();
let currentUser = null;
let projects = [];
let tasks = [];
let activeTask = null;
const membersByProject = new Map();
const taskSubscriptions = new Map();

// escapeHtml bảo vệ dữ liệu task/project/member trước khi render bằng innerHTML.
function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

// projectName đổi projectId thành tên project để hiển thị trong bảng task.
function projectName(projectId) {
  return projects.find((project) => project.id === projectId)?.name || projectId;
}

// memberName đổi userId thành tên thành viên trong phạm vi project.
function memberName(projectId, userId) {
  if (!userId) return 'Chưa giao';
  return membersByProject.get(projectId)?.find((member) => member.userId === userId)?.displayName || userId;
}

// showMessage hiển thị thông báo thành công/lỗi cho các form và modal.
function showMessage(id, message = '', error = false) {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('hidden', !message);
  element.classList.toggle('text-rose-300', error);
}

// currentFilter trả project filter hiện tại của bảng task.
function currentFilter() {
  return document.getElementById('task-project-filter')?.value || 'all';
}

// renderTasks vẽ bảng task, trạng thái, requiredSkills và nút review/delete theo quyền.
function renderTasks() {
  const filtered = currentFilter() === 'all' ? tasks : tasks.filter((task) => task.projectId === currentFilter());
  const body = document.getElementById('tasks-table-body');
  if (!filtered.length) {
    body.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-500">Chưa có công việc trong phạm vi đã chọn.</td></tr>';
    return;
  }
  body.innerHTML = filtered.map((task) => {
    const project = projects.find((item) => item.id === task.projectId);
    const canUpdateStatus = task.assignedTo === currentUser.uid || project?._canManage;
    return `
      <tr class="border-b border-slate-800/70 hover:bg-slate-800/20">
        <td class="p-4 pl-6"><p class="font-bold">${escapeHtml(task.title)}</p><p class="text-xs text-slate-500 mt-1">${escapeHtml(task.priority)} · ${Number(task.estimatedHours || 0)} giờ</p></td>
        <td class="p-4 text-sm">${escapeHtml(projectName(task.projectId))}</td>
        <td class="p-4"><div class="flex flex-wrap gap-1">${(task.requiredSkills || []).length ? task.requiredSkills.map((skill) => `<span class="text-[11px] px-2 py-1 rounded bg-cyan-500/10 text-cyan-300">${escapeHtml(skill.name)} · ${escapeHtml(skill.minimumLevel)}</span>`).join('') : `<span class="text-xs ${task.aiAnalysisStatus === 'processing' ? 'text-amber-300' : 'text-slate-500'}">${task.aiAnalysisStatus === 'processing' ? 'AI đang phân tích…' : 'Chưa nhận diện'}</span>`}</div></td>
        <td class="p-4 text-sm ${task.assignedTo ? 'text-slate-200' : 'text-amber-300'}">${escapeHtml(memberName(task.projectId, task.assignedTo))}</td>
        <td class="p-4">${task.status === 'pending_approval' || !canUpdateStatus ? `<span class="text-xs px-2 py-1 rounded bg-purple-500/10 text-purple-300">${escapeHtml(task.status)}</span>` : `<select class="task-status bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs" data-task-id="${task.id}"><option value="assigned" ${task.status === 'assigned' ? 'selected' : ''}>Assigned</option><option value="in_progress" ${task.status === 'in_progress' ? 'selected' : ''}>In progress</option><option value="completed" ${task.status === 'completed' ? 'selected' : ''}>Completed</option><option value="cancelled" ${task.status === 'cancelled' ? 'selected' : ''}>Cancelled</option></select>`}</td>
        <td class="p-4 pr-6 text-right"><button class="task-review text-indigo-300 p-2" data-task-id="${task.id}"><i class="fa-solid fa-eye"></i></button>${project?._canManage ? `<button class="task-delete text-rose-400 p-2" data-task-id="${task.id}"><i class="fa-regular fa-trash-can"></i></button>` : ''}</td>
      </tr>`;
  }).join('');
}

// renderProjectSelects cập nhật dropdown lọc task và dropdown tạo task.
function renderProjectSelects() {
  const filter = document.getElementById('task-project-filter');
  const create = document.getElementById('task-project-select');
  const activeId = getActiveProject()?.projectId;
  const priorFilter = filter.value;
  filter.innerHTML = `<option value="all">Tất cả dự án</option>${projects.map((project) => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('')}`;
  if (projects.some((project) => project.id === priorFilter)) filter.value = priorFilter;
  else if (projects.some((project) => project.id === activeId)) filter.value = activeId;
  const manageable = projects.filter((project) => project._canManage);
  create.innerHTML = manageable.map((project) => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('');
  document.getElementById('open-task-modal').disabled = !manageable.length;
}

// syncProjectState làm giàu quyền project, nạp member và subscribe task theo từng project.
async function syncProjectState(nextProjects) {
  projects = await Promise.all(nextProjects.map(async (project) => ({ ...project, _canManage: await projectsApi.canManageProject(project.id) })));
  const nextIds = new Set(projects.map((project) => project.id));
  taskSubscriptions.forEach((unsubscribe, projectId) => {
    if (nextIds.has(projectId)) return;
    unsubscribe();
    taskSubscriptions.delete(projectId);
    membersByProject.delete(projectId);
  });

  await Promise.all(projects.map(async (project) => {
    membersByProject.set(project.id, await membersApi.getMembersByProject(project.id));
    if (taskSubscriptions.has(project.id)) return;
    const unsubscribe = tasksApi.subscribeTasks((projectTasks) => {
      tasks = [...tasks.filter((task) => task.projectId !== project.id), ...projectTasks];
      renderTasks();
    }, { projectId: project.id }, (error) => showMessage('tasks-message', error.message, true));
    taskSubscriptions.set(project.id, unsubscribe);
  }));
  tasks = tasks.filter((task) => nextIds.has(task.projectId));
  renderProjectSelects();
  renderTasks();
}

// renderReview mở modal duyệt task, hiển thị skill bắt buộc, đề xuất AI và form override.
function renderReview(task) {
  activeTask = task;
  const project = projects.find((item) => item.id === task.projectId);
  const canManage = Boolean(project?._canManage);
  document.getElementById('review-task-title').textContent = task.title;
  document.getElementById('review-task-meta').textContent = `${projectName(task.projectId)} · ${task.status} · ${task.estimatedHours || 0} giờ`;
  document.getElementById('review-task-description').textContent = task.description || 'Không có mô tả.';
  document.getElementById('review-required-skills').innerHTML = (task.requiredSkills || []).length
    ? task.requiredSkills.map((skill) => `<article class="bg-slate-950 border border-slate-800 rounded-xl p-3"><p class="font-semibold text-cyan-300">${escapeHtml(skill.name)} · ${escapeHtml(skill.minimumLevel)}</p><p class="text-xs text-slate-400 mt-1">${escapeHtml(skill.reason)}</p></article>`).join('')
    : '<p class="text-sm text-slate-500">AI chưa xác định được kỹ năng bắt buộc.</p>';
  document.getElementById('review-ai-suggestions').innerHTML = (task.aiSuggestions || []).map((suggestion) => `
    <article class="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
      <div class="flex items-center gap-3">${suggestion.avatar ? `<img src="${escapeHtml(suggestion.avatar)}" alt="" class="w-10 h-10 rounded-full object-cover">` : '<span class="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-300"><i class="fa-solid fa-user"></i></span>'}<div><p class="font-bold">${escapeHtml(suggestion.displayName)}</p><p class="text-2xl font-black text-emerald-300">${suggestion.matchScore}%</p></div></div>
      <div class="flex flex-wrap gap-1">${(suggestion.matchedSkills || []).map((skill) => `<span class="text-[11px] px-2 py-1 rounded bg-cyan-500/10 text-cyan-300">${escapeHtml(skill.name)} · ${escapeHtml(skill.level)}</span>`).join('')}</div>
      <p class="text-xs text-slate-400">${suggestion.currentWorkload?.activeTaskCount || 0} task · ${suggestion.currentWorkload?.estimatedHours || 0} giờ</p>
      <ul class="text-xs text-slate-400 space-y-1">${(suggestion.reasons || []).map((reason) => `<li>• ${escapeHtml(reason)}</li>`).join('')}</ul>
      ${canManage && task.status === 'pending_approval' ? `<button class="approve-ai mt-auto bg-emerald-600 hover:bg-emerald-500 py-2 rounded-lg font-bold" data-user-id="${suggestion.userId}">Approve</button>` : ''}
    </article>`).join('');
  const noCandidate = document.getElementById('review-no-candidate');
  noCandidate.textContent = task.noEligibleCandidateReason || '';
  noCandidate.classList.toggle('hidden', Boolean((task.aiSuggestions || []).length) || !task.noEligibleCandidateReason);
  const overrideForm = document.getElementById('override-form');
  overrideForm.classList.toggle('hidden', !canManage || task.status !== 'pending_approval');
  const eligibleMembers = (membersByProject.get(task.projectId) || []).filter((member) => member.skills?.length);
  document.getElementById('override-member').innerHTML = eligibleMembers.map((member) => `<option value="${member.userId}">${escapeHtml(member.displayName)} · ${member.skills.map((skill) => `${skill.name} ${skill.level}`).join(', ')}</option>`).join('');
  showMessage('review-error');
  window.toggleModal('modal-task-review', true);
}

// bindEvents gắn hành vi tạo task, lọc task, cập nhật status và duyệt assignment.
function bindEvents() {
  // Modal và filter giúp mở form tạo task và lọc bảng theo project.
  document.querySelectorAll('[data-close-modal]').forEach((button) => button.addEventListener('click', () => window.toggleModal(button.dataset.closeModal, false)));
  document.getElementById('open-task-modal').addEventListener('click', () => window.toggleModal('modal-task', true));
  document.getElementById('task-project-filter').addEventListener('change', (event) => {
    if (event.target.value !== 'all') setActiveProject(event.target.value);
    renderTasks();
  });
  // Form tạo task chỉ nhận thông tin công việc; AI sẽ phân tích assignment sau khi lưu.
  document.getElementById('form-task').addEventListener('submit', async (event) => {
    event.preventDefault();
    showMessage('task-form-error');
    try {
      event.submitter.disabled = true;
      await tasksApi.createTask({
        projectId: document.getElementById('task-project-select').value,
        title: document.getElementById('task-title').value,
        description: document.getElementById('task-description').value,
        priority: document.getElementById('task-priority').value,
        deadline: document.getElementById('task-deadline').value,
        estimatedHours: document.getElementById('task-estimated-hours').value
      });
      event.target.reset();
      window.toggleModal('modal-task', false);
    } catch (error) {
      showMessage('task-form-error', error.message || 'Không thể tạo task.', true);
    } finally {
      event.submitter.disabled = false;
    }
  });
  // Bảng task xử lý mở review hoặc xóa task khi user có quyền quản lý.
  document.getElementById('tasks-table-body').addEventListener('click', async (event) => {
    const review = event.target.closest('.task-review');
    if (review) renderReview(tasks.find((task) => task.id === review.dataset.taskId));
    const remove = event.target.closest('.task-delete');
    if (remove && confirm('Xóa công việc này?')) {
      try { await tasksApi.deleteTask(remove.dataset.taskId); } catch (error) { alert(error.message); }
    }
  });
  // Select status cho phép manager hoặc assignee cập nhật tiến độ task.
  document.getElementById('tasks-table-body').addEventListener('change', async (event) => {
    if (!event.target.classList.contains('task-status')) return;
    try { await tasksApi.updateTask(event.target.dataset.taskId, { status: event.target.value }); }
    catch (error) { alert(error.message); }
  });
  // Nút approve chấp nhận một ứng viên thuộc danh sách đề xuất AI.
  document.getElementById('review-ai-suggestions').addEventListener('click', async (event) => {
    const button = event.target.closest('.approve-ai');
    if (!button) return;
    try {
      button.disabled = true;
      await tasksApi.approveTask(activeTask.id, button.dataset.userId);
      window.toggleModal('modal-task-review', false);
    } catch (error) {
      showMessage('review-error', error.message, true);
      button.disabled = false;
    }
  });
  // Form override cho phép Leader chọn thành viên khác và bắt buộc nhập lý do.
  document.getElementById('override-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      event.submitter.disabled = true;
      await tasksApi.overrideTask(activeTask.id, document.getElementById('override-member').value, document.getElementById('override-reason').value);
      event.target.reset();
      window.toggleModal('modal-task-review', false);
    } catch (error) {
      showMessage('review-error', error.message, true);
      event.submitter.disabled = false;
    }
  });
}

// init xác thực user, gắn event UI và subscribe realtime project/task.
async function init() {
  currentUser = await requireAuth();
  if (!currentUser) return;
  bindEvents();
  projectsApi.subscribeProjects(syncProjectState, (error) => showMessage('tasks-message', error.message, true));
}

init().catch(console.error);
