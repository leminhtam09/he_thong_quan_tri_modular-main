import { requireAuth } from '../authGuard.js';
import { ProjectService } from '../services/ProjectService.js';
import { MemberService } from '../services/MemberService.js';
import { TaskService } from '../services/TaskService.js';

const projectService = ProjectService();
const memberService = MemberService();
const taskService = TaskService();

let projects = [];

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

function assignedEmail(task) {
  const value = task.assignee || task.assignedTo;
  return value && value !== 'None' ? normalizeEmail(value) : '';
}

function ensureAnalyticsControls() {
  if (document.getElementById('analytics-project-select')) return;

  const main = document.querySelector('main');
  const heading = main?.firstElementChild;
  if (!main || !heading) return;

  heading.insertAdjacentHTML(
    'afterend',
    `
      <div class="flex items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-4">
        <div>
          <label class="block text-xs font-bold uppercase text-slate-400 mb-1.5">Project</label>
          <select id="analytics-project-select" class="bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500 min-w-[260px]"></select>
        </div>
        <div id="analytics-project-meta" class="text-right text-xs text-slate-400"></div>
      </div>
    `
  );

  const barsContainer = document.getElementById('analytics-bars-container');
  barsContainer?.insertAdjacentHTML('afterend', '<div id="analytics-report-container" class="mt-5 space-y-3"></div>');
}

function populateProjectSelect(selectedProjectId) {
  const select = document.getElementById('analytics-project-select');
  if (!select) return;

  select.innerHTML = '';
  projects.forEach((project) => {
    const option = document.createElement('option');
    option.value = project.id;
    option.textContent = project.name || project.title || project.code || project.id;
    select.appendChild(option);
  });

  if (selectedProjectId && projects.some((project) => project.id === selectedProjectId)) {
    select.value = selectedProjectId;
  }
}

function calculateCompletionRate(tasks) {
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((task) => task.status === 'Done').length;
  return totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
}

function analyzeMemberPerformance(tasks, members) {
  const byEmail = new Map();

  members.forEach((member) => {
    const email = normalizeEmail(member.email);
    if (!email) return;
    byEmail.set(email, {
      member,
      todo: 0,
      inProgress: 0,
      done: 0,
      total: 0,
      score: 0
    });
  });

  // Performance analysis groups all project tasks by assignee email, then counts
  // each task status. The score rewards completed and active work while reducing
  // confidence for large To-Do backlogs.
  tasks.forEach((task) => {
    const email = assignedEmail(task);
    if (!email || !byEmail.has(email)) return;

    const item = byEmail.get(email);
    item.total += 1;
    if (task.status === 'Done') item.done += 1;
    else if (task.status === 'In Progress') item.inProgress += 1;
    else item.todo += 1;
  });

  return [...byEmail.values()].map((item) => ({
    ...item,
    score: item.done * 2 + item.inProgress - item.todo * 0.5,
    isHighlyActive: item.done + item.inProgress >= 2 && item.done + item.inProgress >= item.todo,
    isInactive: item.total === 0 || item.todo > item.done + item.inProgress
  }));
}

function renderCompletionChart(percent) {
  const percentEl = document.getElementById('analytics-chart-percent');
  const chartEl = document.getElementById('analytics-conic-chart');
  if (percentEl) percentEl.textContent = `${percent}%`;
  if (chartEl) {
    chartEl.style.background = `conic-gradient(#4f46e5 0% ${percent}%, #1e293b ${percent}% 100%)`;
  }
}

function renderPerformanceBars(performance) {
  const container = document.getElementById('analytics-bars-container');
  if (!container) return;

  if (!performance.length) {
    container.innerHTML = '<p class="text-sm text-slate-400">No project members found.</p>';
    return;
  }

  container.innerHTML = performance
    .map((item) => {
      const active = item.done + item.inProgress;
      const ratio = item.total > 0 ? Math.round((active / item.total) * 100) : 0;
      const tone = item.isHighlyActive ? 'bg-emerald-500' : item.isInactive ? 'bg-rose-500' : 'bg-indigo-500';
      const email = item.member.email;
      return `
        <div class="space-y-1.5">
          <div class="flex justify-between gap-3 text-xs font-semibold">
            <span class="text-slate-300">${escapeHtml(item.member.displayName || email)}</span>
            <span class="text-slate-400">${item.done} Done / ${item.inProgress} In Progress / ${item.todo} To-Do</span>
          </div>
          <div class="flex items-center gap-3">
            <div class="flex-1 bg-slate-800 h-3.5 rounded overflow-hidden">
              <div class="h-full ${tone} transition-all duration-700" style="width: ${ratio}%"></div>
            </div>
            <span class="text-xs font-mono font-bold w-10 text-right text-slate-300">${ratio}%</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderSummary(performance) {
  const container = document.getElementById('analytics-report-container');
  if (!container) return;

  const highlyActive = performance.filter((item) => item.isHighlyActive);
  const inactive = performance.filter((item) => item.isInactive);

  const activeText = highlyActive.length
    ? highlyActive.map((item) => item.member.displayName || item.member.email).join(', ')
    : 'No standout member yet';
  const inactiveText = inactive.length
    ? inactive.map((item) => item.member.displayName || item.member.email).join(', ')
    : 'No inactive member detected';

  container.innerHTML = `
    <div class="border border-emerald-500/20 bg-emerald-500/10 rounded-xl p-3">
      <div class="text-xs font-bold uppercase text-emerald-300 mb-1">Highly active</div>
      <p class="text-sm text-slate-200">${escapeHtml(activeText)}</p>
    </div>
    <div class="border border-rose-500/20 bg-rose-500/10 rounded-xl p-3">
      <div class="text-xs font-bold uppercase text-rose-300 mb-1">Needs attention</div>
      <p class="text-sm text-slate-200">${escapeHtml(inactiveText)}</p>
    </div>
  `;
}

async function renderAnalytics(projectId) {
  const selectedProject = projects.find((project) => project.id === projectId) || projects[0];
  if (!selectedProject) {
    renderCompletionChart(0);
    renderPerformanceBars([]);
    renderSummary([]);
    return;
  }

  populateProjectSelect(selectedProject.id);

  const [tasks, members] = await Promise.all([
    taskService.getTasks({ projectId: selectedProject.id }),
    memberService.getMembersByProject(selectedProject.id)
  ]);

  const completionRate = calculateCompletionRate(tasks);
  const performance = analyzeMemberPerformance(tasks, members);

  document.getElementById('analytics-project-meta').innerHTML = `
    <div class="font-semibold text-slate-200">${escapeHtml(selectedProject.createdBy || selectedProject.ownerEmail || '')}</div>
    <div>${tasks.length} task(s), ${members.length} member(s)</div>
  `;

  renderCompletionChart(completionRate);
  renderPerformanceBars(performance);
  renderSummary(performance);
}

async function init() {
  await requireAuth();
  ensureAnalyticsControls();

  projects = await projectService.getProjects();
  populateProjectSelect(projects[0]?.id);
  await renderAnalytics(projects[0]?.id);

  document.getElementById('analytics-project-select')?.addEventListener('change', async (event) => {
    await renderAnalytics(event.target.value);
  });
}

init().catch((error) => {
  console.error('Analytics page init failed:', error);
  renderCompletionChart(0);
  const container = document.getElementById('analytics-bars-container');
  if (container) container.innerHTML = '<p class="text-sm text-rose-300">Khong tai duoc du lieu analytics.</p>';
});
