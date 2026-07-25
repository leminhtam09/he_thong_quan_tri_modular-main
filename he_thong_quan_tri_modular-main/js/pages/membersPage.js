import { requireAuth } from '../authGuard.js';
import { UserService } from '../services/UserService.js';

const usersApi = UserService();
let currentUser = null;

// escapeHtml bảo vệ thông tin user trước khi render bảng bằng innerHTML.
function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

// render hiển thị danh sách tài khoản, role và Skill Matrix cá nhân.
function render(users) {
  document.getElementById('members-summary').textContent = `${users.length} tài khoản`;
  const body = document.getElementById('registered-users-table');
  body.innerHTML = users.map((user) => `
    <tr class="border-b border-slate-800/70">
      <td class="p-4 pl-6"><div class="flex items-center gap-3">${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="" class="w-9 h-9 rounded-full object-cover">` : '<span class="w-9 h-9 rounded-full bg-indigo-500/10 text-indigo-300 flex items-center justify-center"><i class="fa-solid fa-user"></i></span>'}<div><p class="font-semibold">${escapeHtml(user.displayName || 'Chưa đặt tên')}</p><p class="text-xs text-slate-500">${escapeHtml(user.email)}</p></div></div></td>
      <td class="p-4"><span class="text-xs uppercase px-2 py-1 rounded bg-slate-950 border border-slate-800">${escapeHtml(user.role || 'member')}</span></td>
      <td class="p-4"><div class="flex flex-wrap gap-1.5">${(user.skills || []).length ? user.skills.map((skill) => `<span class="text-xs px-2 py-1 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">${escapeHtml(skill.name)} · ${escapeHtml(skill.level)}</span>`).join('') : '<span class="text-xs text-rose-300">Chưa hoàn tất kỹ năng</span>'}</div></td>
      <td class="p-4 pr-6 text-right">${user.uid === currentUser.uid ? '<a href="profile.html" class="text-indigo-300 hover:text-indigo-200 text-sm font-semibold">Chỉnh sửa</a>' : '<span class="text-xs text-slate-600">Chỉ chủ hồ sơ được sửa</span>'}</td>
    </tr>`).join('');
}

// init lấy user hiện tại rồi subscribe realtime danh sách users.
async function init() {
  currentUser = await requireAuth();
  if (!currentUser) return;
  usersApi.subscribeUsers(render, (error) => {
    document.getElementById('registered-users-table').innerHTML = `<tr><td colspan="4" class="p-6 text-rose-300">${escapeHtml(error.message)}</td></tr>`;
  });
}

init().catch(console.error);
