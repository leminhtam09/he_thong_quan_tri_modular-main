const KEY = 'ai_pm_active_project_id';

// setActiveProject lưu project đang chọn vào sessionStorage để trang task mở đúng ngữ cảnh.
export function setActiveProject(projectOrId) {
  const projectId = typeof projectOrId === 'string' ? projectOrId : projectOrId?.id;
  if (projectId) sessionStorage.setItem(KEY, String(projectId));
}

// getActiveProject đọc project đang chọn trong phiên trình duyệt hiện tại.
export function getActiveProject() {
  const projectId = sessionStorage.getItem(KEY);
  return projectId ? { projectId } : null;
}

// clearActiveProject xóa project đang chọn khỏi sessionStorage.
export function clearActiveProject() {
  sessionStorage.removeItem(KEY);
}
