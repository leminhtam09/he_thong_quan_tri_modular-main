document.addEventListener("DOMContentLoaded", () => {
    renderHeader();
    renderSidebar();
});

function renderHeader() {
    const headerEl = document.getElementById("shared-header");
    if (!headerEl) return;
    headerEl.className = "bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between shrink-0";
    headerEl.innerHTML = `
        <div class="flex items-center gap-3">
            <div class="bg-gradient-to-tr from-indigo-500 to-cyan-400 p-2 rounded-lg text-slate-950 font-black">
                <i class="fa-solid fa-brain text-xl"></i>
            </div>
            <div>
                <h1 class="text-lg font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                    TASK_AI ENGINE
                </h1>
                <p class="text-xs text-slate-400">Hệ Thống Phân Công Tự Động Real-time</p>
            </div>
        </div>
        <div class="flex items-center gap-3">
            <div class="flex items-center gap-3 bg-slate-950 px-4 py-2 rounded-full border border-slate-800">
            <span class="relative flex h-2 w-2">
	                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
	                <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span class="text-xs text-slate-300 font-medium">Chế độ: <strong class="text-amber-400">LocalStorage Độc Lập</strong></span>
            </div>
            <button id="shared-logout" type="button" class="bg-slate-950 border border-slate-800 hover:border-rose-500/50 hover:text-rose-300 text-slate-300 font-bold py-2 px-3 rounded-lg text-xs transition-all">
                Dang xuat
            </button>
        </div>
	    `;
	    const modeBadge = headerEl.querySelector('strong');
	    if (modeBadge) {
	        modeBadge.textContent = 'Firestore Secure';
	        modeBadge.className = 'text-emerald-400';
	    }
	}

function renderSidebar() {
    const sidebarEl = document.getElementById("shared-sidebar");
    if (!sidebarEl) return;
    
    const path = window.location.pathname;
    const page = path.split("/").pop() || "index.html";

    sidebarEl.className = "w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between p-4 shrink-0";
    
    const getLinkClass = (targetPage) => {
        if (page === targetPage || (page === "" && targetPage === "index.html")) {
            return "w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-semibold transition-all bg-indigo-600/10 text-indigo-400 border border-indigo-500/20";
        }
        return "w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-semibold transition-all text-slate-400 hover:bg-slate-800 hover:text-slate-100";
    };

    sidebarEl.innerHTML = `
        <nav class="space-y-1">
            <a href="index.html" class="${getLinkClass('index.html')}">
                <i class="fa-solid fa-chart-pie text-lg"></i>
                <span>Bảng Điều Khiển</span>
            </a>
            <a href="projects.html" class="${getLinkClass('projects.html')}">
                <i class="fa-solid fa-folder-open text-lg"></i>
                <span>Quản Lý Dự Án</span>
            </a>
            <a href="members.html" class="${getLinkClass('members.html')}">
                <i class="fa-solid fa-user-group text-lg"></i>
                <span>Quản Lý Nhân Sự</span>
            </a>
            <a href="tasks.html" class="${getLinkClass('tasks.html')}">
                <i class="fa-solid fa-list-check text-lg"></i>
                <span>Quản Lý Công Việc</span>
            </a>
            <a href="analytics.html" class="${getLinkClass('analytics.html')}">
                <i class="fa-solid fa-chart-line text-lg"></i>
                <span>Phân Tích Dự Án</span>
            </a>
        </nav>
        <div class="bg-slate-950 p-4 rounded-xl border border-slate-800">
            <div class="flex items-center gap-2 mb-2">
                <i class="fa-solid fa-circle-info text-indigo-400 text-sm"></i>
                <span class="text-xs text-slate-300 font-bold uppercase">Cơ Chế Modular</span>
            </div>
            <p class="text-[11px] text-slate-400 leading-relaxed">
                Các trang dùng chung LocalStorage giúp đồng bộ hóa dữ liệu tức thì.
            </p>
        </div>
	    `;
	    const sidebarNote = sidebarEl.querySelector('.bg-slate-950 p');
	    if (sidebarNote) {
	        sidebarNote.textContent = 'Firestore la nguon du lieu chinh; localStorage chi dung lam cache/draft.';
	    }
	}

window.toggleModal = function(modalId, isShow) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    if (isShow) modal.classList.remove("hidden");
    else modal.classList.add("hidden");
};
