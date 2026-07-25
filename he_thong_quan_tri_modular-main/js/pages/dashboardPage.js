import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { TaskService } from '../services/TaskService.js';

const projectsApi = ProjectService();
const membersApi = MemberService();
const tasksApi = TaskService();
let projects = [];
const tasksByProject = new Map();
const membersByProject = new Map();
const unsubscribers = new Map();

// escapeHtml bảo vệ nội dung realtime trước khi render bằng innerHTML.
function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

// render tổng hợp số liệu dashboard, workload member và task chờ duyệt.
function render() {
  const tasks = [...tasksByProject.values()].flat();
  const uniqueMembers = new Map([...membersByProject.values()].flat().map((member) => [member.userId, member]));
  document.getElementById('stat-projects').textContent = projects.length;
  document.getElementById('stat-members').textContent = uniqueMembers.size;
  document.getElementById('stat-pending').textContent = tasks.filter((task) => task.status === 'pending_approval').length;
  document.getElementById('stat-completed').textContent = tasks.filter((task) => task.status === 'completed').length;

  const activeStatuses = new Set(['assigned', 'in_progress']);
  const workload = [...uniqueMembers.values()].map((member) => {
    const active = tasks.filter((task) => task.assignedTo === member.userId && activeStatuses.has(task.status));
    return { member, count: active.length, hours: active.reduce((sum, task) => sum + Number(task.estimatedHours || 0), 0) };
  }).sort((a, b) => b.hours - a.hours);
  document.getElementById('dashboard-members-workload').innerHTML = workload.length ? workload.map((item) => `
    <div><div class="flex justify-between text-sm mb-1"><span class="font-semibold">${escapeHtml(item.member.displayName)}</span><span class="text-slate-400">${item.count} task · ${item.hours} giờ</span></div><div class="h-2 bg-slate-950 rounded-full overflow-hidden"><div class="h-full bg-gradient-to-r from-indigo-500 to-cyan-400" style="width:${Math.min(100, item.hours / 40 * 100)}%"></div></div></div>`).join('') : '<p class="text-sm text-slate-500">Chưa có dữ liệu tải công việc.</p>';
  const pending = tasks.filter((task) => task.status === 'pending_approval').slice(0, 8);
  document.getElementById('dashboard-pending-tasks').innerHTML = pending.length ? pending.map((task) => `<a href="tasks.html" class="block p-3 bg-slate-950 border border-slate-800 rounded-xl"><p class="text-sm font-semibold">${escapeHtml(task.title)}</p><p class="text-xs text-slate-500 mt-1">${task.aiSuggestions?.length || 0} đề xuất AI</p></a>`).join('') : '<p class="text-sm text-slate-500">Không có task chờ duyệt.</p>';
}

// syncProjects cập nhật subscription task/member cho từng project user được xem.
function syncProjects(nextProjects) {
  projects = nextProjects;
  const ids = new Set(projects.map((project) => project.id));
  unsubscribers.forEach((pair, projectId) => {
    if (ids.has(projectId)) return;
    pair.forEach((unsubscribe) => unsubscribe());
    unsubscribers.delete(projectId);
    tasksByProject.delete(projectId);
    membersByProject.delete(projectId);
  });
  projects.forEach((project) => {
    if (unsubscribers.has(project.id)) return;
    const taskUnsubscribe = tasksApi.subscribeTasks((tasks) => { tasksByProject.set(project.id, tasks); render(); }, { projectId: project.id }, console.error);
    const memberUnsubscribe = membersApi.subscribeProjectMembers(project.id, (members) => { membersByProject.set(project.id, members); render(); }, console.error);
    unsubscribers.set(project.id, [taskUnsubscribe, memberUnsubscribe]);
  });
  render();
}

// init kiểm tra đăng nhập rồi bắt đầu nghe realtime danh sách project.
async function init() {
  if (!(await requireAuth())) return;
  projectsApi.subscribeProjects(syncProjects, console.error);
}

init().catch(console.error);
