const KEY = 'ai_pm_activeProject';

export function setActiveProject({ projectId, projectName } = {}) {
  if (!projectId) throw new Error('setActiveProject: missing projectId');
  sessionStorage.setItem(
    KEY,
    JSON.stringify({ projectId: String(projectId), projectName: projectName ? String(projectName) : '' })
  );
}

export function getActiveProject() {
  const raw = sessionStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed?.projectId) return null;
    return {
      projectId: String(parsed.projectId),
      projectName: parsed.projectName ? String(parsed.projectName) : ''
    };
  } catch {
    return null;
  }
}

export function clearActiveProject() {
  sessionStorage.removeItem(KEY);
}

