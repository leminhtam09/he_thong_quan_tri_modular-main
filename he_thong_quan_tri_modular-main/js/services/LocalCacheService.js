const CACHE_PREFIX = 'ai_pm_cache:';
const DRAFT_PREFIX = 'ai_pm_draft:';
const LEGACY_DB_KEY = 'task_ai_db';

function safeParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function readCache(key, fallback = null) {
  const payload = safeParse(localStorage.getItem(CACHE_PREFIX + key), null);
  return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : fallback;
}

export function writeCache(key, data) {
  localStorage.setItem(
    CACHE_PREFIX + key,
    JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      data
    })
  );
}

export function clearCache(key) {
  localStorage.removeItem(CACHE_PREFIX + key);
}

export function readDraft(key, fallback = null) {
  return safeParse(localStorage.getItem(DRAFT_PREFIX + key), fallback);
}

export function writeDraft(key, data) {
  localStorage.setItem(
    DRAFT_PREFIX + key,
    JSON.stringify({
      savedAt: new Date().toISOString(),
      data
    })
  );
}

export function clearDraft(key) {
  localStorage.removeItem(DRAFT_PREFIX + key);
}

export function readLegacyDatabase() {
  return safeParse(localStorage.getItem(LEGACY_DB_KEY), null);
}

export function writeLegacyDatabase(data) {
  localStorage.setItem(LEGACY_DB_KEY, JSON.stringify(data));
}

function upsertById(items, item) {
  if (!item?.id) return Array.isArray(items) ? items : [];

  const list = Array.isArray(items) ? items : [];
  const next = list.filter((entry) => String(entry?.id) !== String(item.id));
  return [item, ...next];
}

function removeById(items, id) {
  const list = Array.isArray(items) ? items : [];
  return list.filter((entry) => String(entry?.id) !== String(id));
}

export function upsertProjectInLocalStorage(project) {
  if (!project?.id) return;

  // Cache moi dung cho cac module Firestore.
  const cachedProjects = readCache('projects', []);
  writeCache('projects', upsertById(cachedProjects, project));

  // Dong bo them legacy key de cac man hinh cu khong bi lech du lieu.
  const legacy = readLegacyDatabase() || { projects: [], members: [], tasks: [] };
  writeLegacyDatabase({
    ...legacy,
    projects: upsertById(legacy.projects, project)
  });
}

export function removeProjectFromLocalStorage(projectId) {
  if (!projectId) return;

  // Cache moi dung cho cac module Firestore.
  const cachedProjects = readCache('projects', []);
  writeCache('projects', removeById(cachedProjects, projectId));

  // Dong bo them legacy key de cac man hinh cu khong bi lech du lieu.
  const legacy = readLegacyDatabase() || { projects: [], members: [], tasks: [] };
  writeLegacyDatabase({
    ...legacy,
    projects: removeById(legacy.projects, projectId)
  });
}

export function markLegacyMigrated() {
  localStorage.setItem('ai_pm_legacy_firestore_migrated', new Date().toISOString());
}

export function isLegacyMigrated() {
  return !!localStorage.getItem('ai_pm_legacy_firestore_migrated');
}

export async function hydrateWithCache({ key, loadRemote, onData, onError }) {
  const cached = readCache(key);
  if (cached && onData) onData(cached, { fromCache: true });

  try {
    const fresh = await loadRemote();
    writeCache(key, fresh);
    if (onData) onData(fresh, { fromCache: false });
    return fresh;
  } catch (error) {
    if (onError) onError(error);
    if (cached) return cached;
    throw error;
  }
}
