const KEY = 'ai_pm_active_project_id';

export function setActiveProject(projectOrId) {
  const projectId = typeof projectOrId === 'string' ? projectOrId : projectOrId?.id;
  if (projectId) sessionStorage.setItem(KEY, String(projectId));
}

export function getActiveProject() {
  const projectId = sessionStorage.getItem(KEY);
  return projectId ? { projectId } : null;
}

export function clearActiveProject() {
  sessionStorage.removeItem(KEY);
}
