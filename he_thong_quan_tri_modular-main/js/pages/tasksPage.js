import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { TaskService } from '../services/TaskService.js';
import { getActiveProject } from '../projectSession.js';

const projectService = ProjectService();
const memberService = MemberService();
const taskService = TaskService();

let projects = [];
let tasks = [];
let membersByProject = new Map();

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

function uniqueStrings(values) {
  return [...new Set((values || []).map((value) => String(value || '').trim()).filter(Boolean))];
}

function parseKeywordInput(value) {
  return uniqueStrings(String(value || '').split(','));
}

function priorityClass(priority) {
  if (priority === 'Cao' || priority === 'High') return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
  if (String(priority || '').startsWith('Trung') || priority === 'Medium') return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
  return 'text-blue-400 bg-blue-500/10 border-blue-500/20';
}

function getAssignedEmail(task) {
  const value = task.assignee || task.assignedTo;
  return value && value !== 'None' ? normalizeEmail(value) : '';
}

function taskKeywordList(task) {
  return uniqueStrings(
    [
      ...(Array.isArray(task.keywords) ? task.keywords : [task.keywords]),
      ...(Array.isArray(task.tags) ? task.tags : [task.tags]),
      ...(Array.isArray(task.requiredSkills) ? task.requiredSkills : [task.requiredSkills]),
      task.skill
    ].flatMap((value) => String(value || '').split(','))
  );
}

function projectName(projectId) {
  return projects.find((project) => project.id === projectId)?.name || 'N/A';
}

function memberName(projectId, emailOrId) {
  if (!emailOrId || emailOrId === 'None') return 'Chua duoc giao';

  const value = normalizeEmail(emailOrId);
  const members = membersByProject.get(projectId) || [];
  const member = members.find((item) => {
    return normalizeEmail(item.email) === value || String(item.userId || item.id) === String(emailOrId);
  });

  return member?.displayName || member?.email || emailOrId;
}

function setTaskMessage(message, tone = 'muted') {
  const body = document.getElementById('tasks-table-body');
  if (!body) return;
  const color = tone === 'error' ? 'text-rose-300' : 'text-slate-400';
  body.innerHTML = `<tr><td colspan="7" class="p-6 text-center ${color}">${escapeHtml(message)}</td></tr>`;
}

function ensureAutoAssignButton() {
  if (document.getElementById('btn-auto-assign-tasks')) return;

  const createButton = document.querySelector('button[onclick="toggleModal(\'modal-task\', true)"]');
  if (!createButton) return;

  const actions = document.createElement('div');
  actions.className = 'flex items-center gap-3';

  const autoButton = document.createElement('button');
  autoButton.id = 'btn-auto-assign-tasks';
  autoButton.type = 'button';
  autoButton.className = 'bg-cyan-600 hover:bg-cyan-500 text-white font-bold py-2 px-4 rounded-xl text-sm transition-all flex items-center gap-2';
  autoButton.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Auto-Assign Tasks';

  createButton.parentElement.insertBefore(actions, createButton);
  actions.appendChild(autoButton);
  actions.appendChild(createButton);
}

function relabelKeywordField() {
  const input = document.getElementById('task-skill');
  if (!input) return;
  const label = input.previousElementSibling;
  if (label) label.textContent = 'Keywords / Tags';
  input.placeholder = 'E.g., React, Backend, Bug fixing';
}

async function loadMembersForProjects() {
  const entries = await Promise.all(
    projects.map(async (project) => {
      try {
        return [project.id, await memberService.getMembersByProject(project.id)];
      } catch (error) {
        console.error('Load project members failed:', project.id, error);
        return [project.id, []];
      }
    })
  );

  membersByProject = new Map(entries);
}

function populateProjectSelect() {
  const select = document.getElementById('task-project-select');
  if (!select) return;

  const active = getActiveProject();
  select.innerHTML = '';

  projects.forEach((project) => {
    const option = document.createElement('option');
    option.value = project.id;
    option.textContent = project.name || project.title || project.code || project.id;
    select.appendChild(option);
  });

  if (active?.projectId && projects.some((project) => project.id === active.projectId)) {
    select.value = active.projectId;
  }
}

async function populateAssigneeSelect(projectId) {
  const select = document.getElementById('task-assigned-to');
  if (!select) return;

  const members = membersByProject.get(projectId) || [];
  select.innerHTML = '<option value="None" selected>Chua duoc giao</option>';

  members.forEach((member) => {
    const email = normalizeEmail(member.email);
    if (!email) return;

    const option = document.createElement('option');
    option.value = email;
    option.textContent = `${member.displayName || email} (${email})`;
    select.appendChild(option);
  });
}

function renderTasks() {
  const body = document.getElementById('tasks-table-body');
  if (!body) return;

  body.innerHTML = '';
  if (!tasks.length) {
    setTaskMessage('Chua co cong viec nao trong cac du an cua ban.');
    return;
  }

  tasks.forEach((task) => {
    const assignedEmail = getAssignedEmail(task);
    const unassigned = !assignedEmail;
    const keywords = taskKeywordList(task);
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-900/40 transition-all text-sm';
    tr.innerHTML = `
      <td class="p-4 pl-6 font-bold text-slate-200">${escapeHtml(task.title || task.name || '')}</td>
      <td class="p-4 text-slate-400">${escapeHtml(projectName(task.projectId))}</td>
      <td class="p-4"><span class="px-2 py-0.5 text-xs rounded border font-bold ${priorityClass(task.priority)}">${escapeHtml(task.priority || '')}</span></td>
      <td class="p-4">
        <div class="flex flex-wrap gap-1.5">
          ${
            keywords.length
              ? keywords.map((keyword) => `<span class="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-xs font-bold text-cyan-400 font-mono">${escapeHtml(keyword)}</span>`).join('')
              : '<span class="text-xs text-slate-500">No tags</span>'
          }
        </div>
      </td>
      <td class="p-4">
        <span class="font-semibold ${unassigned ? 'text-amber-400/80 italic' : 'text-slate-200'}">
          <i class="fa-solid ${unassigned ? 'fa-user-slash text-amber-500/50' : 'fa-circle-user text-indigo-400'} mr-1.5 text-xs"></i>
          ${escapeHtml(memberName(task.projectId, assignedEmail))}
        </span>
      </td>
      <td class="p-4">
        <select class="bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-300 font-semibold select-status" data-project-id="${task.projectId}" data-task-id="${task.id}">
          <option value="To-Do" ${task.status === 'To-Do' ? 'selected' : ''}>To-Do</option>
          <option value="In Progress" ${task.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
          <option value="Done" ${task.status === 'Done' ? 'selected' : ''}>Done</option>
        </select>
      </td>
      <td class="p-4 pr-6 text-right">
        <button class="text-slate-500 hover:text-rose-400 transition-all btn-delete-task" data-project-id="${task.projectId}" data-task-id="${task.id}">
          <i class="fa-regular fa-trash-can"></i>
        </button>
      </td>
    `;
    body.appendChild(tr);
  });
}

async function refresh() {
  setTaskMessage('Dang tai cong viec...');
  projects = (await projectService.getProjects()).map((project) => ({
    ...project,
    name: project.name || project.title || project.code || project.id
  }));

  populateProjectSelect();
  await loadMembersForProjects();

  const selectedProjectId = document.getElementById('task-project-select')?.value || projects[0]?.id;
  await populateAssigneeSelect(selectedProjectId);

  tasks = await taskService.getTasks();
  renderTasks();
}

async function autoAssignSelectedProject() {
  const projectId = document.getElementById('task-project-select')?.value || projects[0]?.id;
  if (!projectId) return;

  const button = document.getElementById('btn-auto-assign-tasks');
  try {
    if (button) button.disabled = true;
    const result = await taskService.autoAssignTasks(projectId);
    await refresh();
    alert(`Auto-assign complete: ${result.assignedCount} task(s) assigned, ${result.skippedCount} skipped.`);
  } catch (error) {
    console.error('Auto assign failed:', error);
    alert(error.message || 'Khong the tu dong giao viec.');
  } finally {
    if (button) button.disabled = false;
  }
}

function bindEvents() {
  document.getElementById('task-project-select')?.addEventListener('change', async (event) => {
    await populateAssigneeSelect(event.target.value);
  });

  document.getElementById('btn-auto-assign-tasks')?.addEventListener('click', autoAssignSelectedProject);

  document.getElementById('form-task')?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const projectId = document.getElementById('task-project-select')?.value;
    const title = document.getElementById('task-name')?.value.trim();
    const priority = document.getElementById('task-priority')?.value;
    const skill = document.getElementById('task-skill')?.value.trim();
    const keywords = parseKeywordInput(skill);
    const assignedRaw = document.getElementById('task-assigned-to')?.value;
    const assignee = assignedRaw && assignedRaw !== 'None' ? normalizeEmail(assignedRaw) : '';

    if (!projectId || !title) return;

    try {
      await taskService.createTask({
        projectId,
        title,
        name: title,
        priority,
        skill: keywords[0] || '',
        keywords,
        tags: keywords,
        assignee,
        assignedTo: assignee,
        status: assignee ? 'In Progress' : 'To-Do'
      });

      event.target.reset();
      window.toggleModal('modal-task', false);
      await refresh();
    } catch (error) {
      console.error('Create task failed:', error);
      alert(error.message || 'Khong the tao cong viec.');
    }
  });

  document.getElementById('tasks-table-body')?.addEventListener('change', async (event) => {
    if (!event.target.classList.contains('select-status')) return;

    try {
      await taskService.updateTask(event.target.dataset.projectId, event.target.dataset.taskId, {
        status: event.target.value
      });
      await refresh();
    } catch (error) {
      console.error('Update task failed:', error);
      alert(error.message || 'Khong the cap nhat cong viec.');
    }
  });

  document.getElementById('tasks-table-body')?.addEventListener('click', async (event) => {
    const button = event.target.closest('.btn-delete-task');
    if (!button) return;
    if (!confirm('Xoa cong viec nay?')) return;

    try {
      await taskService.deleteTask(button.dataset.projectId, button.dataset.taskId);
      await refresh();
    } catch (error) {
      console.error('Delete task failed:', error);
      alert(error.message || 'Khong the xoa cong viec.');
    }
  });
}

async function init() {
  await requireAuth();
  ensureAutoAssignButton();
  relabelKeywordField();
  bindEvents();
  await refresh();
}

init().catch((error) => {
  console.error('Tasks page init failed:', error);
  setTaskMessage('Khong khoi tao duoc trang cong viec.', 'error');
});
