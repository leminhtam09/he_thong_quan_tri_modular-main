import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { TaskService } from '../services/TaskService.js';

const projectsApi = ProjectService();
const membersApi = MemberService();
const tasksApi = TaskService();
let projects = [];
let tasks = [];
let members = [];
let unsubscribeTasks = null;
let unsubscribeMembers = null;

// escapeHtml làm sạch tên project/member trước khi đưa vào HTML.
function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

// render cập nhật biểu đồ hoàn thành task và thanh workload theo member.
function render() {
  const completed = tasks.filter((task) => task.status === 'completed').length;
  const percent = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
  document.getElementById('analytics-conic-chart').style.background = `conic-gradient(#4f46e5 0% ${percent}%, #334155 ${percent}% 100%)`;
  document.getElementById('analytics-chart-percent').textContent = `${percent}%`;
  document.getElementById('analytics-task-summary').textContent = `${completed}/${tasks.length} công việc đã hoàn thành`;
  const active = new Set(['assigned', 'in_progress']);
  document.getElementById('analytics-bars-container').innerHTML = members.length ? members.map((member) => {
    const assigned = tasks.filter((task) => task.assignedTo === member.userId && active.has(task.status));
    const hours = assigned.reduce((sum, task) => sum + Number(task.estimatedHours || 0), 0);
    return `<div><div class="flex justify-between text-sm mb-2"><span class="font-semibold">${escapeHtml(member.displayName)}</span><span class="text-slate-400">${assigned.length} task · ${hours} giờ</span></div><div class="h-3 bg-slate-950 rounded-full overflow-hidden"><div class="h-full ${hours > 40 ? 'bg-rose-500' : 'bg-gradient-to-r from-indigo-500 to-cyan-400'}" style="width:${Math.min(100, hours / 40 * 100)}%"></div></div></div>`;
  }).join('') : '<p class="text-sm text-slate-500">Dự án chưa có thành viên.</p>';
}

// selectProject đổi project đang phân tích và làm mới subscription task/member.
function selectProject(projectId) {
  unsubscribeTasks?.();
  unsubscribeMembers?.();
  if (!projectId) { tasks = []; members = []; render(); return; }
  unsubscribeTasks = tasksApi.subscribeTasks((value) => { tasks = value; render(); }, { projectId }, console.error);
  unsubscribeMembers = membersApi.subscribeProjectMembers(projectId, (value) => { members = value; render(); }, console.error);
}

// syncProjects đổ dữ liệu vào dropdown và giữ lựa chọn cũ nếu còn tồn tại.
function syncProjects(nextProjects) {
  projects = nextProjects;
  const select = document.getElementById('analytics-project-select');
  const previous = select.value;
  select.innerHTML = projects.map((project) => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('');
  if (projects.some((project) => project.id === previous)) select.value = previous;
  selectProject(select.value);
}

// init bảo vệ trang rồi gắn sự kiện chọn project và realtime projects.
async function init() {
  if (!(await requireAuth())) return;
  document.getElementById('analytics-project-select').addEventListener('change', (event) => selectProject(event.target.value));
  projectsApi.subscribeProjects(syncProjects, console.error);
}

init().catch(console.error);
