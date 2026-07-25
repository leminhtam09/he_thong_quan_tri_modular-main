// Khi DOM sẵn sàng, dựng header và sidebar dùng chung cho các trang nghiệp vụ.
document.addEventListener('DOMContentLoaded', () => {
  renderHeader();
  renderSidebar();
});

// renderHeader tạo thanh trên cùng, trạng thái realtime và nút đăng xuất dùng chung.
function renderHeader() {
  const header = document.getElementById('shared-header');
  if (!header) return;
  header.className = 'bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between shrink-0';
  header.innerHTML = `
    <div class="flex items-center gap-3">
      <div class="bg-gradient-to-tr from-indigo-500 to-cyan-400 p-2 rounded-lg text-slate-950 font-black">
        <i class="fa-solid fa-brain text-xl"></i>
      </div>
      <div>
        <h1 class="text-lg font-bold tracking-tight">TASK_AI ENGINE</h1>
        <p class="text-xs text-slate-400">Phân công minh bạch theo kỹ năng và tải công việc</p>
      </div>
    </div>
    <div class="flex items-center gap-3">
      <span class="text-xs text-emerald-400 font-semibold"><i class="fa-solid fa-cloud mr-1"></i>Firestore realtime</span>
      <button id="shared-logout" type="button" class="bg-slate-950 border border-slate-800 hover:border-rose-500/50 hover:text-rose-300 text-slate-300 font-bold py-2 px-3 rounded-lg text-xs transition-all">
        Đăng xuất
      </button>
    </div>`;
}

// renderSidebar tạo menu điều hướng và đánh dấu trang hiện tại.
function renderSidebar() {
  const sidebar = document.getElementById('shared-sidebar');
  if (!sidebar) return;
  const page = window.location.pathname.split('/').pop() || 'index.html';
  const links = [
    ['index.html', 'fa-chart-pie', 'Bảng điều khiển'],
    ['projects.html', 'fa-folder-open', 'Dự án'],
    ['members.html', 'fa-user-group', 'Nhân sự'],
    ['tasks.html', 'fa-list-check', 'Công việc'],
    ['analytics.html', 'fa-chart-line', 'Phân tích'],
    ['profile.html', 'fa-id-card', 'Hồ sơ & kỹ năng']
  ];
  const linkClass = (target) =>
    `w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-semibold transition-all ${
      page === target
        ? 'bg-indigo-600/10 text-indigo-400 border border-indigo-500/20'
        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
    }`;

  sidebar.className = 'w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between p-4 shrink-0';
  sidebar.innerHTML = `
    <nav class="space-y-1">
      ${links.map(([href, icon, label]) => `<a href="${href}" class="${linkClass(href)}"><i class="fa-solid ${icon} text-lg"></i><span>${label}</span></a>`).join('')}
    </nav>
    <div class="bg-slate-950 p-4 rounded-xl border border-slate-800">
      <p class="text-[11px] text-slate-400 leading-relaxed">Firebase Auth xác thực người dùng; Firestore là nguồn dữ liệu nghiệp vụ duy nhất.</p>
    </div>`;
}

// toggleModal mở hoặc đóng modal theo id, để page module gọi trực tiếp.
window.toggleModal = function toggleModal(modalId, show) {
  document.getElementById(modalId)?.classList.toggle('hidden', !show);
};
