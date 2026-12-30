/* ═══════════════════════════════════════════
   App — Main Orchestrator
   ═══════════════════════════════════════════ */

// ── Theme ──
(function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    document.documentElement.setAttribute('data-bs-theme', savedTheme);
})();

function updateThemeControls(theme) {
    const icon = document.getElementById('themeIcon');
    const label = document.getElementById('themeLabel');
    if (icon) icon.className = theme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
    if (label) label.textContent = theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối';
}

function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const newTheme = isDark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    document.documentElement.setAttribute('data-bs-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateThemeControls(newTheme);
    const reportPane = document.getElementById('pills-report');
    if (reportPane && !reportPane.classList.contains('d-none') && typeof updateReport === 'function') {
        updateReport();
    }
    if (typeof currentView !== 'undefined' && currentView === 'calendar' && typeof renderTaskCalendar === 'function') {
        renderTaskCalendar();
    }
    showToast(newTheme === 'dark' ? 'Đã bật chế độ tối 🌙' : 'Đã bật chế độ sáng ☀️', 'primary');
}

// ── Oceanic Header Date & Sidebar T1–T12 Quick Selector ──
let sidebarSelectedYear = new Date().getFullYear();

function getActiveTabId() {
    const visible = document.querySelector('.tab-pane-custom:not(.d-none)');
    return visible ? visible.id : 'pills-list';
}

function updateHeaderDateDisplay() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const formatted = `${dd}/${mm}/${yyyy}`;

    const todayEl = document.getElementById('headerTodayDate');
    if (todayEl) todayEl.textContent = formatted;

    const heroDatePill = document.getElementById('heroDatePill');
    if (heroDatePill) {
        heroDatePill.innerHTML = `<i class="bi bi-activity"></i> Tính đến ngày ${formatted} · Khoa Dược`;
    }

    const yearBadge = document.getElementById('headerYearBadge');
    const sidebarYear = document.getElementById('sidebarYearLabel');
    if (yearBadge) yearBadge.textContent = String(sidebarSelectedYear);
    if (sidebarYear) sidebarYear.textContent = String(sidebarSelectedYear);
}

function syncSidebarMonthHighlight() {
    const activeTab = getActiveTabId();
    let monthVal = '';
    if (activeTab === 'pills-report') {
        monthVal = document.getElementById('reportMonthSelect')?.value || '';
    } else if (activeTab === 'pills-briefing') {
        monthVal = document.getElementById('briefingFilterMonth')?.value || '';
    } else {
        monthVal = document.getElementById('filterMonth')?.value || '';
    }

    let activeMonthNum = 0;
    if (/^\d{4}-\d{2}$/.test(monthVal)) {
        const [y, m] = monthVal.split('-').map(Number);
        if (y) sidebarSelectedYear = y;
        activeMonthNum = m;
    }

    const yearBadge = document.getElementById('headerYearBadge');
    const sidebarYear = document.getElementById('sidebarYearLabel');
    if (yearBadge) yearBadge.textContent = String(sidebarSelectedYear);
    if (sidebarYear) sidebarYear.textContent = String(sidebarSelectedYear);

    document.querySelectorAll('#sidebarMonthGrid .sidebar-month-btn').forEach(btn => {
        const m = Number(btn.dataset.month);
        btn.classList.toggle('active', m === activeMonthNum);
    });

    const clearBtn = document.getElementById('btnClearSidebarMonth');
    if (clearBtn) {
        const showReset = activeTab !== 'pills-report' && Boolean(activeMonthNum);
        clearBtn.classList.toggle('d-none', !showReset);
    }
}

function selectSidebarMonth(monthNum) {
    const ym = `${sidebarSelectedYear}-${String(monthNum).padStart(2, '0')}`;
    let activeTab = getActiveTabId();

    const reportMonthEl = document.getElementById('reportMonthSelect');
    if (reportMonthEl) reportMonthEl.value = ym;

    if (activeTab === 'pills-compliance' || activeTab === 'pills-staff' || activeTab === 'pills-appendix') {
        switchTab('pills-list', document.querySelector('#sidebar .nav-link-custom[onclick*="pills-list"]'));
        activeTab = 'pills-list';
        showToast(`Đã chuyển sang Danh sách công việc để lọc tháng T${monthNum}/${sidebarSelectedYear}`, 'primary');
    }

    if (activeTab === 'pills-report') {
        if (typeof updateReport === 'function') updateReport();
    } else if (activeTab === 'pills-briefing') {
        const bMonth = document.getElementById('briefingFilterMonth');
        if (bMonth) {
            bMonth.value = bMonth.value === ym ? '' : ym;
            if (typeof renderBriefings === 'function') renderBriefings();
        }
    } else {
        const filterMonthEl = document.getElementById('filterMonth');
        if (filterMonthEl) {
            filterMonthEl.value = filterMonthEl.value === ym ? '' : ym;
            if (typeof applyFilters === 'function') applyFilters();
        }
    }

    syncSidebarMonthHighlight();
}

function changeSidebarYear(delta) {
    sidebarSelectedYear = Math.max(2020, Math.min(2035, sidebarSelectedYear + Number(delta || 0)));
    const activeTab = getActiveTabId();

    const updateYearOnInput = (id) => {
        const el = document.getElementById(id);
        if (el && /^\d{4}-\d{2}$/.test(el.value)) {
            const monthPart = el.value.split('-')[1];
            el.value = `${sidebarSelectedYear}-${monthPart}`;
            return true;
        }
        return false;
    };

    const reportUpdated = updateYearOnInput('reportMonthSelect');
    const taskUpdated = updateYearOnInput('filterMonth');
    const briefingUpdated = updateYearOnInput('briefingFilterMonth');

    if (activeTab === 'pills-report' && reportUpdated && typeof updateReport === 'function') {
        updateReport();
    } else if (activeTab === 'pills-briefing' && briefingUpdated && typeof renderBriefings === 'function') {
        renderBriefings();
    } else if (taskUpdated && typeof applyFilters === 'function') {
        applyFilters();
    }

    syncSidebarMonthHighlight();
}

function clearSidebarMonthFilter() {
    const activeTab = getActiveTabId();
    if (activeTab === 'pills-briefing') {
        const bMonth = document.getElementById('briefingFilterMonth');
        if (bMonth) bMonth.value = '';
        if (typeof renderBriefings === 'function') renderBriefings();
    } else {
        const filterMonthEl = document.getElementById('filterMonth');
        if (filterMonthEl) filterMonthEl.value = '';
        if (typeof applyFilters === 'function') applyFilters();
    }
    syncSidebarMonthHighlight();
}

function jumpToTodayMonth() {
    const now = new Date();
    sidebarSelectedYear = now.getFullYear();
    const ym = `${sidebarSelectedYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let activeTab = getActiveTabId();

    const reportMonthEl = document.getElementById('reportMonthSelect');
    if (reportMonthEl) reportMonthEl.value = ym;

    if (activeTab === 'pills-compliance' || activeTab === 'pills-staff' || activeTab === 'pills-appendix') {
        switchTab('pills-list', document.querySelector('#sidebar .nav-link-custom[onclick*="pills-list"]'));
        activeTab = 'pills-list';
    }

    if (activeTab === 'pills-report') {
        if (typeof updateReport === 'function') updateReport();
    } else if (activeTab === 'pills-briefing') {
        const bMonth = document.getElementById('briefingFilterMonth');
        if (bMonth) bMonth.value = ym;
        if (typeof renderBriefings === 'function') renderBriefings();
    } else {
        const filterMonthEl = document.getElementById('filterMonth');
        if (filterMonthEl) filterMonthEl.value = ym;
        if (typeof applyFilters === 'function') applyFilters();
    }

    syncSidebarMonthHighlight();
    showToast(`Đang xem dữ liệu tháng ${now.getMonth() + 1}/${sidebarSelectedYear}`, 'primary');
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
    // Theme icon & label
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-bs-theme', savedTheme);
    updateThemeControls(savedTheme);

    // Restore desktop sidebar collapsed state
    if (window.innerWidth >= 992 && localStorage.getItem('sidebarCollapsed') === '1') {
        const sidebar = document.getElementById('sidebar');
        const icon = document.getElementById('sidebarCollapseIcon');
        const toggle = document.querySelector('.sidebar-collapse-btn');
        if (sidebar && !sidebar.classList.contains('collapsed')) {
            sidebar.classList.add('collapsed');
            if (icon) icon.className = 'bi bi-chevron-bar-right';
            if (toggle) {
                toggle.setAttribute('aria-expanded', 'false');
                toggle.setAttribute('aria-label', 'Mở rộng thanh điều hướng');
                toggle.setAttribute('title', 'Mở rộng');
            }
        }
    }

    // Online / Offline indicator banner
    const updateOnlineStatus = () => {
        const banner = document.getElementById('offlineBanner');
        if (!banner) return;
        banner.classList.toggle('d-none', navigator.onLine !== false);
    };
    window.addEventListener('online', () => {
        updateOnlineStatus();
        showToast('Đã khôi phục kết nối mạng.', 'success');
    });
    window.addEventListener('offline', updateOnlineStatus);
    updateOnlineStatus();

    // Global Escape key: close Lily chat box or mobile sidebar drawer
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const chatBox = document.getElementById('chatBox');
        if (chatBox && chatBox.classList.contains('open')) {
            if (typeof toggleChat === 'function') toggleChat();
            return;
        }
        const sidebar = document.getElementById('sidebar');
        if (window.innerWidth < 992 && sidebar && sidebar.classList.contains('active')) {
            toggleSidebar();
        }
    });

    // Header date & sidebar T1-T12 grid
    updateHeaderDateDisplay();

    // Session
    checkSession();

    // Filters
    populateFilters();
    syncSidebarMonthHighlight();

    // Guard against browser password manager autofilling search bars on load
    ['searchInput', 'briefingSearchInput', 'staffSearchInput', 'groupSearchInput', 'appendixSearchInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    // Search debounce
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        let debounce;
        searchInput.addEventListener('input', () => {
            clearTimeout(debounce);
            debounce = setTimeout(() => {
                if (typeof applyFilters === 'function') applyFilters();
            }, 300);
        });
    }

    // Filter change listeners
    ['filterGroup', 'filterAssignee', 'filterDifficulty', 'filterMonth'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', applyFilters);
    });
    const filterStatusEl = document.getElementById('filterStatus');
    if (filterStatusEl) {
        filterStatusEl.addEventListener('change', () => {
            if (typeof syncStatusDropdownToTab === 'function') {
                syncStatusDropdownToTab();
            } else {
                applyFilters();
            }
        });
    }

    // Notifications
    updateNotificationUI();

    // Load initial data
    if (typeof loadGroupsDirectory === 'function') {
        loadGroupsDirectory(true);
    }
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
    'pills-appendix': 'Phụ lục giao việc chung',
    'pills-report': 'Báo cáo & Thống kê',
    'pills-compliance': 'Nội quy',
    'pills-briefing': 'Biên bản giao ban',
    'pills-staff': 'Nhân sự & Phân tổ',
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
            link.removeAttribute('aria-current');
        });
        navTarget.classList.add('active');
        navTarget.setAttribute('aria-current', 'page');
    }

    if (tabId === 'pills-list' && typeof currentView !== 'undefined') {
        document.querySelectorAll('.view-toggle-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === currentView);
        });
    }

    syncSidebarMonthHighlight();

    if (window.innerWidth < 992) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar && sidebar.classList.contains('active')) {
            toggleSidebar();
        }
    }
};
