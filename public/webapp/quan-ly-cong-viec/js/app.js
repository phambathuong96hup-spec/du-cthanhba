/* ═══════════════════════════════════════════
   App — Main Orchestrator
   ═══════════════════════════════════════════ */

// ── Theme ──
(function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
})();

function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const newTheme = isDark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    document.getElementById('themeIcon').className = newTheme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
    showToast(newTheme === 'dark' ? 'Đã bật chế độ tối 🌙' : 'Đã bật chế độ sáng ☀️', 'primary');
}

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const toggle = document.getElementById('mobileSidebarToggle');
    sidebar?.classList.toggle('active');
    document.querySelector('.overlay')?.classList.toggle('active');
    if (toggle && sidebar) {
        toggle.setAttribute('aria-expanded', String(sidebar.classList.contains('active')));
    }
}



// ── Deadline Toggle ──
function toggleDeadline() {
    const type = document.getElementById('taskTypeSelect');
    const dl = document.getElementById('deadlineInput');
    const req = document.getElementById('deadlineRequired');
    if (!type || !dl) return;
    if (type.value === 'Thường quy') {
        dl.value = '';
        dl.disabled = true;
        dl.required = false;
        if (req) req.style.display = 'none';
    } else {
        dl.disabled = false;
        dl.required = true;
        if (req) req.style.display = 'inline';
    }
}

// ── Populate Filter Dropdowns ──
function populateFilters() {
    // Assignee filter
    const assigneeSelect = document.getElementById('filterAssignee');
    if (assigneeSelect) {
        const prevVal = assigneeSelect.value;
        assigneeSelect.innerHTML = '<option value="">Tất cả</option>';
        [...new Set(ALL_STAFF)].sort((a, b) => a.localeCompare(b, 'vi')).forEach(name => {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            assigneeSelect.appendChild(opt);
        });
        if (prevVal) assigneeSelect.value = prevVal;
    }

    // Group filter
    const groupSelect = document.getElementById('filterGroup');
    if (groupSelect) {
        const prevGrp = groupSelect.value;
        groupSelect.innerHTML = '<option value="">Tất cả</option>';
        GROUP_LIST.forEach(g => {
            const opt = document.createElement('option');
            opt.value = g;
            opt.textContent = g;
            groupSelect.appendChild(opt);
        });
        if (prevGrp) groupSelect.value = prevGrp;
    }

    // Compliance name dropdown
    const compName = document.getElementById('compliancePerson');
    if (compName) {
        const prevComp = compName.value;
        compName.innerHTML = '';
        [...new Set(ALL_STAFF)].sort((a, b) => a.localeCompare(b, 'vi')).forEach(name => {
            const pos = typeof getStaffPosition === 'function' ? getStaffPosition(name) : '';
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = pos ? `${name} (${pos})` : name;
            compName.appendChild(opt);
        });
        if (prevComp) compName.value = prevComp;
    }

    // Report month selector default
    const monthSelect = document.getElementById('reportMonthSelect');
    if (monthSelect && !monthSelect.value) {
        const now = new Date();
        monthSelect.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }
}

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
    // Theme icon
    const savedTheme = localStorage.getItem('theme') || 'light';
    const icon = document.getElementById('themeIcon');
    if (icon) icon.className = savedTheme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';

    // Session
    checkSession();

    // Filters
    populateFilters();

    // Search debounce
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        let debounce;
        searchInput.addEventListener('input', () => {
            clearTimeout(debounce);
            debounce = setTimeout(() => { currentPage = 1; renderTasks(); }, 300);
        });
    }

    // Filter change listeners
    ['filterGroup', 'filterAssignee', 'filterStatus', 'filterDifficulty', 'filterMonth'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', applyFilters);
    });

    // Notifications
    updateNotificationUI();

    // Load initial data
    if (typeof loadStaffDirectory === 'function') {
        loadStaffDirectory(true);
    }
    loadTaskList();

    // Start polling
    startPolling(60000);
});

// ── UI Navigation ──
const TAB_TITLES = {
    'pills-list': 'Danh sách công việc',
    'pills-report': 'Báo cáo & Thống kê',
    'pills-compliance': 'Nội quy',
    'pills-briefing': 'Biên bản giao ban',
    'pills-staff': 'Quản lý nhân sự',
};

window.switchTab = function(tabId, element) {
    document.querySelectorAll('.tab-pane-custom').forEach(tab => {
        tab.classList.add('d-none');
    });
    const targetTab = document.getElementById(tabId);
    if (targetTab) {
        targetTab.classList.remove('d-none');
    }

    const pageTitle = document.getElementById('pageTitle');
    if (pageTitle && TAB_TITLES[tabId]) {
        pageTitle.textContent = TAB_TITLES[tabId];
    }

    const navTarget = element && element.classList?.contains('nav-link-custom')
        ? element
        : document.querySelector(`#sidebar .nav-link-custom[onclick*="${tabId}"]`);
    if (navTarget) {
        document.querySelectorAll('#sidebar .nav-link-custom').forEach(link => {
            link.classList.remove('active');
        });
        navTarget.classList.add('active');
    }

    if (tabId === 'pills-list' && typeof currentView !== 'undefined') {
        document.querySelectorAll('.view-toggle-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === currentView);
        });
    }

    if (window.innerWidth < 992) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar && sidebar.classList.contains('active')) {
            toggleSidebar();
        }
    }
};
