/* ═══════════════════════════════════════════
   Tasks — CRUD, Render, Filter, Pagination
   ═══════════════════════════════════════════ */

let globalData = [];
let currentPage = 1;
const PAGE_SIZE = 15;
let currentStatusFilter = 'all';

function getTaskAssignees(row) {
    return String(row?.[7] || '').split(',').map(s => normalizeStaffName(s)).filter(Boolean);
}

function parseTaskDate(value) {
    if (typeof parseLocalDate === 'function') return parseLocalDate(value);
    if (!value) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const raw = String(value).trim();
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/);
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function renderTaskSkeletons(count = 6) {
    const tbody = document.getElementById('taskBody');
    if (!tbody) return;
    tbody.innerHTML = Array.from({ length: count }).map(() => `
        <tr>
            <td class="text-center"><div class="skeleton mx-auto" style="height:14px;width:24px"></div></td>
            <td>
                <div class="skeleton mb-1" style="height:14px;width:72%"></div>
                <div class="skeleton" style="height:10px;width:36%"></div>
            </td>
            <td class="text-center"><div class="skeleton mx-auto" style="height:20px;width:46px;border-radius:999px"></div></td>
            <td><div class="skeleton" style="height:10px;width:100%"></div></td>
            <td><div class="skeleton" style="height:24px;width:54px;border-radius:8px"></div></td>
            <td><div class="skeleton" style="height:20px;width:74px;border-radius:6px"></div></td>
            <td><div class="skeleton" style="height:22px;width:78px;border-radius:999px"></div></td>
            <td class="text-center"><div class="skeleton mx-auto" style="height:28px;width:64px;border-radius:999px"></div></td>
        </tr>`).join('');
}

async function loadTaskList(silent = false) {
    if (!silent && globalData.length === 0) {
        renderTaskSkeletons();
    }
    try {
        const res = await apiFetch(null);
        globalData = res.data || [];
        if (typeof checkTaskNotifications === 'function') checkTaskNotifications(globalData);
        populateFilter();
        renderTasks();
        if (typeof currentView !== 'undefined' && currentView === 'kanban' && typeof renderKanban === 'function') {
            renderKanban();
        }
        if (typeof currentView !== 'undefined' && currentView === 'calendar' && typeof renderTaskCalendar === 'function') {
            renderTaskCalendar();
        }
    } catch (err) {
        if (!silent) {
            showToast("Lỗi tải công việc: " + err.message, 'danger');
            const tbody = document.getElementById('taskBody');
            if (tbody && globalData.length === 0) {
                tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5">
                    <i class="bi bi-wifi-off fs-2 text-danger d-block mb-2"></i>
                    <div class="fw-semibold mb-1">Không tải được danh sách công việc</div>
                    <div class="text-muted small mb-3">${escapeHtml(err.message)}</div>
                    <button type="button" class="btn btn-sm btn-primary-custom btn-rounded px-3" onclick="loadTaskList()">
                        <i class="bi bi-arrow-clockwise me-1"></i>Thử lại
                    </button>
                </td></tr>`;
            }
        }
    }
}

function getBaseFilteredData() {
    const today = getToday();
    const searchVal = (document.getElementById('searchInput')?.value || '').toLowerCase();
    const groupVal = document.getElementById('filterGroup')?.value || '';
    const assigneeVal = document.getElementById('filterAssignee')?.value || '';
    const diffVal = document.getElementById('filterDifficulty')?.value || '';
    const monthVal = document.getElementById('filterMonth')?.value || '';
    const quickFilterMode = document.getElementById('quickFilterMode')?.value || '';

    return globalData.filter(r => {
        const dlRaw = r[9] || r[4];
        const dlDate = parseTaskDate(dlRaw);

        if (quickFilterMode === '7days' || quickFilterMode === '30days') {
            if (!dlDate) return false;
            const rangeEnd = new Date(today);
            rangeEnd.setDate(rangeEnd.getDate() + (quickFilterMode === '7days' ? 7 : 30));
            if (dlDate < today || dlDate > rangeEnd) return false;
        }

        // Month filter
        if (monthVal && !dlDate) return false;
        if (monthVal && dlDate) {
            const dlMonth = `${dlDate.getFullYear()}-${String(dlDate.getMonth() + 1).padStart(2, '0')}`;
            if (dlMonth !== monthVal) return false;
        }

        // Text search
        if (searchVal) {
            const text = [r[1], r[5], r[7], r[11]].join(' ').toLowerCase();
            if (!text.includes(searchVal)) return false;
        }

        // Dropdown filters
        const rowGroupNorm = typeof normalizeGroupName === 'function' ? normalizeGroupName(r[11]) : String(r[11] || '').trim();
        const filterGroupNorm = typeof normalizeGroupName === 'function' ? normalizeGroupName(groupVal) : groupVal;
        if (filterGroupNorm && rowGroupNorm !== filterGroupNorm) return false;
        if (assigneeVal && !getTaskAssignees(r).includes(assigneeVal)) return false;
        if (diffVal && String(r[12]) !== diffVal) return false;

        return true;
    });
}

function getFilteredData() {
    const today = getToday();
    const statusVal = document.getElementById('filterStatus')?.value || '';

    return getBaseFilteredData().filter(r => {
        const rawSt = String(r[2]).trim();
        const status = getEffectiveStatus(rawSt, r[6]);
        const dlRaw = r[9] || r[4];
        const dlDate = parseTaskDate(dlRaw);
        const isOverdue = dlDate && dlDate < today && status !== 'Done' && status !== 'Waiting';

        // Status tab filter
        if (currentStatusFilter === 'doing' && (status !== 'Doing' || isOverdue)) return false;
        if (currentStatusFilter === 'done' && status !== 'Done') return false;
        if (currentStatusFilter === 'waiting' && status !== 'Waiting') return false;
        if (currentStatusFilter === 'overdue' && !isOverdue) return false;
        if (currentStatusFilter === 'todo' && status !== 'Todo') return false;

        // Dropdown status filter
        if (statusVal === 'Doing' && (status !== 'Doing' || isOverdue)) return false;
        if (statusVal === 'Done' && status !== 'Done') return false;
        if (statusVal === 'Waiting' && status !== 'Waiting') return false;
        if (statusVal === 'Overdue' && !isOverdue) return false;
        if (statusVal === 'NewTask' && status !== 'Todo') return false;

        return true;
    });
}

function stripStaffNameOnly(rawName) {
    if (typeof splitStaffNameAndPosition === 'function') {
        return splitStaffNameAndPosition(rawName).name;
    }
    const raw = String(rawName || '').normalize('NFKC').trim();
    if (!raw) return '';
    const match = raw.match(/^(.*?)\s+[-–]\s+(.+)$/);
    return (match ? match[1] : raw).replace(/\s+/g, ' ').trim();
}

/**
 * Chuẩn hóa tên đọc từ sheet về họ tên chuẩn trong ALL_STAFF (tách riêng chức vụ).
 * Giải quyết trường hợp sheet ghi "Mạnh Toàn" hoặc "Kiều Mạnh Toàn - Tổ trưởng TTB".
 */
function normalizeStaffName(rawName) {
    const baseName = stripStaffNameOnly(rawName);
    if (!baseName) return '';
    const needle = baseName.toLowerCase();
    const staff = typeof ALL_STAFF !== 'undefined' ? ALL_STAFF : [];
    const matched = staff.find(canonical => {
        const c = stripStaffNameOnly(canonical).toLowerCase();
        return c === needle || c.endsWith(' ' + needle);
    });
    return matched ? stripStaffNameOnly(matched) : baseName;
}

function populateFilter() {
    const sGrp = document.getElementById('filterGroup');
    const sAsgn = document.getElementById('filterAssignee');
    const prevGrp = sGrp ? sGrp.value : '';
    const prevAsgn = sAsgn ? sAsgn.value : '';

    if (sGrp) sGrp.innerHTML = '<option value="">Tất cả</option>';
    if (sAsgn) sAsgn.innerHTML = '<option value="">Tất cả</option>';

    let g = [], a = [];
    if (typeof GROUP_LIST !== 'undefined' && Array.isArray(GROUP_LIST)) {
        g.push(...GROUP_LIST);
    }
    if (typeof ALL_GROUPS_LABEL !== 'undefined') {
        g.push(ALL_GROUPS_LABEL);
    }
    if (typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF)) {
        a.push(...ALL_STAFF.map(n => normalizeStaffName(n)).filter(Boolean));
    }
    globalData.forEach(r => {
        if (r[11]) {
            const normG = typeof normalizeGroupName === 'function' ? normalizeGroupName(r[11]) : String(r[11]).trim();
            if (normG) g.push(normG);
        }
        if (r[7]) a.push(...String(r[7]).split(',').map(v => normalizeStaffName(v)).filter(Boolean));
    });

    if (sGrp) [...new Set(g)].sort((x, y) => x.localeCompare(y, 'vi')).forEach(n => {
        if (!n) return;
        sGrp.appendChild(new Option(n, n));
    });
    if (sAsgn) [...new Set(a)].sort((x, y) => x.localeCompare(y, 'vi')).forEach(n => {
        if (!n) return;
        sAsgn.appendChild(new Option(n, n));
    });

    if (sGrp && prevGrp) sGrp.value = prevGrp;
    if (sAsgn && prevAsgn) sAsgn.value = prevAsgn;
}

function refreshActiveTaskViews() {
    renderTasks();
    if (typeof currentView !== 'undefined' && currentView === 'kanban' && typeof renderKanban === 'function') {
        renderKanban();
    }
    if (typeof currentView !== 'undefined' && currentView === 'calendar' && typeof renderTaskCalendar === 'function') {
        renderTaskCalendar();
    }
}

function applyFilters() {
    currentPage = 1;
    refreshActiveTaskViews();
    if (typeof syncSidebarMonthHighlight === 'function') {
        syncSidebarMonthHighlight();
    }
}

function syncSearch(val) {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.value = val;
    applyFilters();
}

function syncStatusDropdownToTab() {
    const statusVal = document.getElementById('filterStatus')?.value || '';
    const map = { '': 'all', 'Doing': 'doing', 'Done': 'done', 'Waiting': 'waiting', 'Overdue': 'overdue', 'NewTask': 'todo' };
    currentStatusFilter = map[statusVal] || 'all';
    document.querySelectorAll('.status-tab').forEach(t => {
        t.classList.toggle('active', t.dataset?.status === currentStatusFilter);
    });
    const overdueChip = document.querySelector('.chip-btn.chip-danger');
    if (overdueChip) overdueChip.classList.toggle('active', currentStatusFilter === 'overdue');
    applyFilters();
}

function filterByStatus(status, btn) {
    currentStatusFilter = status || 'all';
    currentPage = 1;

    const statusSelect = document.getElementById('filterStatus');
    const reverseMap = { all: '', doing: 'Doing', done: 'Done', waiting: 'Waiting', overdue: 'Overdue', todo: 'NewTask' };
    if (statusSelect) statusSelect.value = reverseMap[currentStatusFilter] ?? '';

    document.querySelectorAll('.status-tab').forEach(t => {
        const isMatch = btn ? t === btn : t.dataset?.status === currentStatusFilter;
        t.classList.toggle('active', isMatch);
    });

    const overdueChip = document.querySelector('.chip-btn.chip-danger');
    if (overdueChip) overdueChip.classList.toggle('active', currentStatusFilter === 'overdue');

    refreshActiveTaskViews();
}

function renderTasks() {
    const today = getToday();
    const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
    const nextWeek = new Date(today); nextWeek.setDate(nextWeek.getDate() + 7);

    const filtered = getFilteredData();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * PAGE_SIZE;
    const pageData = filtered.slice(start, start + PAGE_SIZE);

    // Update status counts
    updateStatusCounts();

    const tbody = document.getElementById('taskBody');
    if (!tbody) return;

    if (pageData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-5">
            <i class="bi bi-inbox fs-1 d-block mb-2 opacity-25"></i>Không có công việc nào</td></tr>`;
        updatePagination(0, 0);
        return;
    }

    tbody.innerHTML = pageData.map((r, i) => {
        const id = r[0], name = r[1], rawSt = String(r[2]).trim();
        const note = r[5], assignee = r[7], prog = parseProgress(r[8]);
        const dlRaw = r[9] || r[4];
        const dlDate = parseTaskDate(dlRaw);
        const group = r[11] ? (typeof normalizeGroupName === 'function' ? normalizeGroupName(r[11]) : r[11]) : '';
        const appendixList = typeof parseTaskAppendixList === 'function' ? parseTaskAppendixList(r[14]) : [];
        const appendixBadge = appendixList.length > 0
            ? `<span class="badge bg-info-subtle text-info border border-info-subtle ms-1" style="font-size:0.64rem" title="Có ${appendixList.length} tài liệu phụ lục đính kèm"><i class="bi bi-paperclip"></i> ${appendixList.length}</span>`
            : '';
        const difficulty = r[12] || '2';
        const status = getEffectiveStatus(rawSt, r[6]);

        const isOverdue = dlDate && dlDate < today && status !== 'Done' && status !== 'Waiting';

        // Status badge
        let statusBadge = '';
        if (status === 'Done') statusBadge = '<span class="status-badge bg-done">Hoàn thành</span>';
        else if (status === 'Waiting') statusBadge = '<span class="status-badge bg-waiting">Chờ duyệt</span>';
        else if (isOverdue) statusBadge = '<span class="status-badge bg-overdue">Quá hạn</span>';
        else if (status === 'Todo') statusBadge = `<span class="status-badge bg-todo" style="cursor:pointer" title="Bấm để bắt đầu làm" onclick="event.stopPropagation();startTask(${jsArg(id)})">Mới tạo ▶</span>`;
        else statusBadge = '<span class="status-badge bg-doing">Đang làm</span>';

        // Deadline display
        let dlDisplay = '<i class="bi bi-infinity text-muted"></i>';
        if (dlDate) {
            const dlStr = dlDate.toLocaleDateString('vi-VN');
            let dlClass = '';
            if (isOverdue) dlClass = 'date-overdue';
            else if (dlDate.toDateString() === today.toDateString()) dlClass = 'date-today';
            else if (dlDate <= tomorrow) dlClass = 'date-tomorrow';
            else if (dlDate <= nextWeek) dlClass = 'date-week';
            dlDisplay = `<span class="date-badge ${dlClass}">${escapeHtml(dlStr)}</span>`;
        }

        // Progress bar
        let progColor = '#10b981';
        if (prog < 30) progColor = '#ef4444';
        else if (prog < 70) progColor = '#f59e0b';

        // Assignee avatars
        const assignees = getTaskAssignees(r);
        const avatarHtml = assignees.slice(0, 3).map(n => {
            const c = getRandomColor(n);
            return `<div title="${escapeHtml(n)}" style="width:26px;height:26px;border-radius:8px;background:${c};color:white;display:inline-flex;align-items:center;justify-content:center;font-size:0.55rem;font-weight:700;margin-right:-6px;border:2px solid var(--surface)">${escapeHtml(getInitials(n))}</div>`;
        }).join('');

        // Priority
        const priorityLabel = { '1': 'Thấp', '2': 'TB', '3': 'Cao', '4': 'Khẩn' }[difficulty] || 'TB';

        // Action Buttons Logic
        const currentNormName = currentUser ? normalizeStaffName(currentUser.name) : '';
        let isOwner = currentUser && (isAdminUser(currentUser) || assignees.includes(currentNormName));
        let fileUrl = r[13] || "";

        let actionBtns = '';
        let attachLink = (fileUrl && currentUser && isAdminUser(currentUser)) 
            ? `<button onclick="event.stopPropagation();openReviewModal(${jsArg(id)})" class="btn btn-sm btn-white border shadow-sm text-primary" title="Xem báo cáo"><i class="bi bi-file-earmark-text-fill"></i></button>` 
            : '';

        if (status === 'Done') {
            actionBtns = '<span class="text-success" title="Đã hoàn thành"><i class="bi bi-check-circle-fill fs-5"></i></span>';
        } else if (status === 'Waiting') {
            actionBtns = attachLink;
            if (currentUser && isAdminUser(currentUser)) {
                actionBtns += `
                <button class="btn btn-sm btn-success ms-1" onclick="event.stopPropagation();approveTask(${jsArg(id)})" title="Duyệt"><i class="bi bi-check-lg"></i></button>
                <button class="btn btn-sm btn-danger ms-1" onclick="event.stopPropagation();rejectTask(${jsArg(id)})" title="Từ chối"><i class="bi bi-x-lg"></i></button>`;
            } else {
                actionBtns += `<span class="text-muted small fst-italic">Đợi duyệt...</span>`;
            }
        } else {
            if (currentUser && isAdminUser(currentUser)) {
                actionBtns = `<button class="btn btn-sm btn-outline-success rounded-pill px-3" onclick="event.stopPropagation();approveTask(${jsArg(id)})">Duyệt ngay</button>`;
            } else if (isOwner) {
                actionBtns = `<button class="btn btn-sm btn-primary-custom py-1 px-2" style="font-size:0.8rem" onclick="event.stopPropagation();openReportModal(${jsArg(id)})" title="Gửi báo cáo hoàn thành"><i class="bi bi-send-fill"></i></button>`;
            } else {
                const disabledTip = currentUser
                    ? 'Chỉ người được giao hoặc Admin mới báo cáo được'
                    : 'Đăng nhập để gửi báo cáo công việc';
                actionBtns = `<span class="d-inline-block" title="${escapeAttr(disabledTip)}" onclick="event.stopPropagation()">
                    <button type="button" class="btn btn-sm btn-primary-custom py-1 px-2" style="font-size:0.8rem;opacity:0.45" disabled aria-label="${escapeAttr(disabledTip)}"><i class="bi bi-send-fill"></i></button>
                </span>`;
            }
        }

        return `<tr class="fade-in cursor-pointer" style="animation-delay:${i * 25}ms" onclick="openTaskDetail(${jsArg(id)})">
            <td class="fw-bold text-center" style="color:var(--text-light);font-size:0.75rem">${start + i + 1}</td>
            <td><div class="fw-bold d-flex align-items-center" style="font-size:0.85rem;max-width:270px"><span class="text-truncate">${escapeHtml(name)}</span>${appendixBadge}</div>
                ${group ? `<span style="font-size:0.68rem;color:var(--text-light)">${escapeHtml(group)}</span>` : ''}</td>
            <td><span class="priority-badge priority-${escapeAttr(difficulty)}">${escapeHtml(priorityLabel)}</span></td>
            <td style="min-width:100px">
                <div class="d-flex align-items-center gap-2">
                    <div class="progress" style="height:5px;flex:1;border-radius:4px;background:var(--border-color)">
                        <div class="progress-bar" style="width:${prog}%;background:${progColor};border-radius:4px"></div>
                    </div>
                    <span style="font-size:0.72rem;font-weight:700;min-width:28px;text-align:right">${prog}%</span>
                </div>
            </td>
            <td><div class="d-flex align-items-center">${avatarHtml}</div></td>
            <td>${dlDisplay}</td>
            <td>${statusBadge}</td>
            <td class="text-center">
                <div class="d-flex justify-content-center align-items-center gap-1">
                    ${actionBtns}
                </div>
            </td>
        </tr>`;
    }).join('');

    updatePagination(filtered.length, totalPages);
}

function updateStatusCounts() {
    const today = getToday();
    let counts = { all: 0, doing: 0, done: 0, waiting: 0, overdue: 0, todo: 0 };
    const scopedRows = getBaseFilteredData();

    scopedRows.forEach(r => {
        const rawSt = String(r[2]).trim();
        const status = getEffectiveStatus(rawSt, r[6]);
        const dlDate = parseTaskDate(r[9] || r[4]);
        const isOverdue = dlDate && dlDate < today && status !== 'Done' && status !== 'Waiting';

        counts.all++;
        if (status === 'Done') counts.done++;
        else if (status === 'Waiting') counts.waiting++;
        else if (isOverdue) counts.overdue++;
        else if (status === 'Todo') counts.todo++;
        else counts.doing++;
    });

    Object.keys(counts).forEach(k => {
        const el = document.getElementById(`count-${k}`);
        if (el) el.innerText = counts[k];
    });

    if (typeof updateOceanHeroSummary === 'function') {
        updateOceanHeroSummary(counts);
    }
}

function updatePagination(total, totalPages) {
    const info = document.getElementById('paginationInfo');
    const current = document.getElementById('paginationCurrent');
    const prevBtn = document.getElementById('btnPrevPage');
    const nextBtn = document.getElementById('btnNextPage');

    if (info) info.innerText = `${total} kết quả`;
    if (current) current.innerText = `${currentPage} / ${totalPages}`;
    if (prevBtn) prevBtn.disabled = currentPage <= 1;
    if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

function changePage(dir) {
    const filtered = getFilteredData();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    let newPage = currentPage + dir;
    if (newPage < 1) newPage = 1;
    if (newPage > totalPages) newPage = totalPages;
    currentPage = newPage;
    renderTasks();
}

let editingTaskExistingAppendix = [];

function renderTaskExistingAppendixList() {
    const wrap = document.getElementById('taskExistingAppendixList');
    if (!wrap) return;
    if (!editingTaskExistingAppendix.length) {
        wrap.innerHTML = '';
        return;
    }
    wrap.innerHTML = editingTaskExistingAppendix.map((f, idx) => `
        <span class="appendix-file-pill">
            <i class="bi ${typeof getFileIconClass === 'function' ? getFileIconClass(f.name, f.mimeType) : 'bi-paperclip'}"></i>
            <span>${escapeHtml(f.name || `Tài liệu ${idx + 1}`)}</span>
            <button type="button" class="appendix-file-remove" title="Gỡ file này" onclick="removeTaskExistingAppendix(${idx})"><i class="bi bi-x-lg"></i></button>
        </span>
    `).join('');
}

function removeTaskExistingAppendix(idx) {
    editingTaskExistingAppendix.splice(idx, 1);
    renderTaskExistingAppendixList();
}

function previewSelectedTaskAppendixFiles() {
    const input = document.getElementById('taskAppendixFiles');
    const preview = document.getElementById('taskNewAppendixPreview');
    if (!input || !preview) return;
    const files = Array.from(input.files || []);
    preview.innerHTML = files.length > 0
        ? files.map(f => `<i class="bi bi-paperclip me-1"></i>${escapeHtml(f.name)}`).join(' · ')
        : '';
}

function selectAllMembersOfCurrentGroup() {
    const groupVal = document.getElementById('groupSelect')?.value || '';
    if (!groupVal) return showToast('Vui lòng chọn Tổ phụ trách trước!', 'warning');
    const members = typeof getGroupMembers === 'function' ? getGroupMembers(groupVal) : [];
    if (members.length === 0) {
        return showToast(`Tổ "${groupVal}" chưa được phân công thành viên. Admin có thể phân tổ trong mục Nhân sự & Phân tổ.`, 'warning');
    }
    const memberSet = new Set(members.map(m => m.toLowerCase()));
    const hidden = document.getElementById('hiddenAssigneeSelect');
    const container = document.getElementById('checkboxContainer');
    let count = 0;
    if (hidden) {
        Array.from(hidden.options).forEach(opt => {
            const match = memberSet.has(opt.value.toLowerCase());
            opt.selected = match;
            if (match) count++;
        });
    }
    if (container) {
        container.querySelectorAll('input[type="checkbox"]').forEach(chk => {
            chk.checked = memberSet.has(chk.value.toLowerCase());
        });
    }
    updateAssigneeDisplay();
    showToast(`Đã chọn ${count} thành viên thuộc ${groupVal}.`, 'success');
}

/* ═══ Task CRUD ═══ */
function showTaskModal() {
    if (!currentUser || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền tạo!', 'warning');
    }
    const form = document.getElementById('taskForm');
    form?.reset();
    document.getElementById('taskModalLabel').innerText = 'Tạo công việc mới';
    if (form?.elements['editTaskId']) form.elements['editTaskId'].value = '';
    const submitBtn = document.getElementById('submitBtn');
    if (submitBtn) submitBtn.innerHTML = '<i class="bi bi-send-fill me-2"></i>Lưu công việc';

    editingTaskExistingAppendix = [];
    const fileInput = document.getElementById('taskAppendixFiles');
    if (fileInput) fileInput.value = '';
    const newPrev = document.getElementById('taskNewAppendixPreview');
    if (newPrev) newPrev.innerHTML = '';
    renderTaskExistingAppendixList();

    // Populate group select & assignee checkboxes
    populateGroupSelect();
    populateAssigneeCheckboxes();
    updateAssigneeDisplay();

    // Call toggleDeadline to sync UI state after reset
    if (typeof toggleDeadline === 'function') {
        toggleDeadline();
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('taskModal')).show();
}

function populateGroupSelect() {
    const groupSelect = document.getElementById('groupSelect');
    if (!groupSelect) return;
    const prev = groupSelect.value;
    const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
    groupSelect.innerHTML = `<option value="">-- Chọn tổ --</option><option value="${escapeAttr(allLabel)}">${escapeHtml(allLabel)}</option>`;
    GROUP_LIST.forEach(group => {
        const opt = document.createElement('option');
        opt.value = group;
        opt.textContent = group;
        groupSelect.appendChild(opt);
    });
    if (prev) groupSelect.value = prev;
}

function populateAssigneeCheckboxes() {
    const container = document.getElementById('checkboxContainer');
    const hidden = document.getElementById('hiddenAssigneeSelect');
    if (!container || !hidden) return;

    container.innerHTML = '';
    hidden.innerHTML = '';

    const allStaff = ALL_STAFF || [];
    allStaff.forEach((name, i) => {
        const position = typeof getStaffPosition === 'function' ? getStaffPosition(name) : '';
        hidden.add(new Option(name, name));

        const div = document.createElement('div');
        div.className = 'person-item';
        div.style.cssText = 'padding:9px 12px;border-bottom:1px solid var(--border-color);cursor:pointer;transition:background 0.15s;';
        div.onmouseover = function () { this.style.background = 'var(--bg-body)'; };
        div.onmouseout = function () { this.style.background = 'transparent'; };
        div.onclick = function (e) { e.stopPropagation(); };
        div.innerHTML = `<div class="form-check">
            <input class="form-check-input" type="checkbox" value="${escapeHtml(name)}" id="chkModal${i}">
            <label class="form-check-label w-100 fw-medium d-flex justify-content-between align-items-center" style="color:var(--text-main);cursor:pointer;font-size:0.88rem" for="chkModal${i}">
                <span>${escapeHtml(name)}</span>
                ${position ? `<span class="badge bg-light text-secondary border ms-2" style="font-size:0.7rem">${escapeHtml(position)}</span>` : ''}
            </label>
        </div>`;

        container.appendChild(div);
        div.querySelector('input').addEventListener('change', (e) => {
            hidden.options[i].selected = e.target.checked;
            updateAssigneeDisplay();
        });
    });
}

function updateAssigneeDisplay() {
    const s = document.getElementById('hiddenAssigneeSelect');
    const t = document.getElementById('selectedText');
    const c = document.getElementById('selectedCount');
    if (!s || !t || !c) return;

    let cnt = 0, names = [];
    Array.from(s.options).forEach(o => {
        if (o.selected) { cnt++; names.push(o.value); }
    });
    c.innerText = cnt;
    t.innerText = cnt === 0 ? '-- Chọn nhân sự --' : (cnt <= 2 ? names.join(', ') : `Đã chọn ${cnt} người`);
}

async function submitTask(btn) {
    const form = document.getElementById('taskForm');
    const editId = form.elements['editTaskId']?.value || '';
    const name = form.elements['taskName']?.value?.trim() || '';
    const deadline = form.elements['deadline']?.value || '';
    const note = form.elements['notes']?.value || '';
    const group = form.elements['group']?.value || '';
    const type = form.elements['type']?.value || 'Thường quy';
    const difficulty = form.elements['difficulty']?.value || '2';

    // Get selected assignees from hidden select
    const hiddenSelect = document.getElementById('hiddenAssigneeSelect');
    const assignees = hiddenSelect 
        ? Array.from(hiddenSelect.selectedOptions).map(o => o.value).join(', ')
        : '';

    if (!name) return showToast("Vui lòng nhập tên công việc!", 'warning');

    setBtnLoading(btn, true);
    try {
        const fileInput = document.getElementById('taskAppendixFiles');
        const appendixFiles = (fileInput && fileInput.files && fileInput.files.length > 0 && typeof readFilesAsUploadPayloads === 'function')
            ? await readFilesAsUploadPayloads(fileInput.files)
            : [];
        const action = editId ? 'edit_task' : 'add';
        const payload = {
            ...getAuthPayload(),
            id: editId || undefined,
            taskName: name,
            deadline, notes: note, assignee: assignees,
            group, type, taskType: type, difficulty,
            appendixFiles,
            existingAppendix: editId ? editingTaskExistingAppendix : undefined,
        };
        const res = await apiFetch(action, payload, appendixFiles.length > 0 ? 60000 : 45000);
        if (res.status === 'error') throw new Error(res.message || 'Lỗi không xác định từ server');
        showToast(res.message || (editId ? 'Đã cập nhật!' : 'Đã tạo công việc!'), 'success');
        bootstrap.Modal.getInstance(document.getElementById('taskModal'))?.hide();
        // Reset form và assignee checkboxes
        form.reset();
        editingTaskExistingAppendix = [];
        if (fileInput) fileInput.value = '';
        renderTaskExistingAppendixList();
        const newPrev = document.getElementById('taskNewAppendixPreview');
        if (newPrev) newPrev.innerHTML = '';
        if (form.elements['editTaskId']) form.elements['editTaskId'].value = '';
        const container = document.getElementById('checkboxContainer');
        if (container) container.querySelectorAll('input[type="checkbox"]').forEach(c => c.checked = false);
        const hidden = document.getElementById('hiddenAssigneeSelect');
        if (hidden) Array.from(hidden.options).forEach(o => o.selected = false);
        updateAssigneeDisplay();
        loadTaskList();
    } catch (err) {
        showToast("Lỗi: " + err.message, 'danger');
    } finally {
        setBtnLoading(btn, false, '<i class="bi bi-send-fill me-2"></i>Lưu công việc');
    }
}

function openEditTask(id) {
    const task = globalData.find(r => r[0] == id);
    if (!task) return;

    document.getElementById('taskModalLabel').innerText = 'Chỉnh sửa công việc';
    const form = document.getElementById('taskForm');
    form.elements['editTaskId'].value = id;
    form.elements['taskName'].value = task[1] || '';
    form.elements['deadline'].value = toDateInputValue(task[9] || task[4] || '');
    form.elements['notes'].value = task[5] || '';
    if (form.elements['type']) form.elements['type'].value = task[10] || 'Thường quy';
    if (form.elements['difficulty']) form.elements['difficulty'].value = task[12] || '2';

    populateGroupSelect();
    if (form.elements['group']) {
        const normGrp = typeof normalizeGroupName === 'function' ? normalizeGroupName(task[11] || '') : (task[11] || '');
        form.elements['group'].value = normGrp;
    }

    editingTaskExistingAppendix = typeof parseTaskAppendixList === 'function' ? parseTaskAppendixList(task[14]) : [];
    const fileInput = document.getElementById('taskAppendixFiles');
    if (fileInput) fileInput.value = '';
    const newPrev = document.getElementById('taskNewAppendixPreview');
    if (newPrev) newPrev.innerHTML = '';
    renderTaskExistingAppendixList();

    populateAssigneeCheckboxes();
    const assigneeNames = getTaskAssignees(task);
    const hiddenSelect = document.getElementById('hiddenAssigneeSelect');
    if (hiddenSelect) {
        Array.from(hiddenSelect.options).forEach(opt => {
            opt.selected = assigneeNames.includes(opt.value);
        });
        // Check corresponding checkboxes
        const container = document.getElementById('checkboxContainer');
        if (container) {
            container.querySelectorAll('input[type="checkbox"]').forEach(chk => {
                chk.checked = assigneeNames.includes(chk.value);
            });
        }
        updateAssigneeDisplay();
    }

    const submitBtn = document.getElementById('submitBtn');
    if (submitBtn) submitBtn.innerHTML = '<i class="bi bi-check2-circle me-2"></i>Cập nhật công việc';

    // Call toggleDeadline to sync UI state for edit mode
    if (typeof toggleDeadline === 'function') {
        toggleDeadline();
    }

    new bootstrap.Modal(document.getElementById('taskModal')).show();
}

async function startTask(id) {
    const task = globalData.find(r => r[0] == id);
    if (!task) return;
    const assignees = getTaskAssignees(task);
    const currentNormName = currentUser ? normalizeStaffName(currentUser.name) : '';
    if (currentUser && !isAdminUser(currentUser) && !assignees.includes(currentNormName)) {
        return showToast('⛔ Không phải việc của bạn!', 'warning');
    }
    try {
        const res = await apiFetch('update_progress', { ...getAuthPayload(), id, progress: 1 });
        if (res.status === 'error') throw new Error(res.message || 'Không thể cập nhật tiến độ');
        showToast('Đã chuyển sang Đang làm!', 'success');
        loadTaskList();
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    }
}

async function updateProgress(id) {
    const val = typeof appPrompt === 'function'
        ? await appPrompt("Nhập tiến độ mới (0-100):", "", { title: "Cập nhật tiến độ", inputType: "number", placeholder: "0 - 100" })
        : prompt("Nhập tiến độ mới (0-100):", "");
    if (val === null) return;
    const prog = parseInt(val, 10);
    if (isNaN(prog) || prog < 0 || prog > 100) return showToast("Giá trị không hợp lệ!", 'warning');

    try {
        const res = await apiFetch('update_progress', {
            ...getAuthPayload(),
            id, progress: prog
        });
        if (res.status === 'error') throw new Error(res.message || 'Không thể cập nhật tiến độ');
        showToast("Đã cập nhật tiến độ!", 'success');
        loadTaskList();
    } catch (err) {
        showToast("Lỗi: " + err.message, 'danger');
    }
}

async function approveDone(id) {
    const ok = typeof appConfirm === 'function'
        ? await appConfirm("Duyệt hoàn thành công việc này?", { title: "Duyệt hoàn thành", confirmText: "Duyệt xong", variant: "success" })
        : confirm("Duyệt hoàn thành công việc này?");
    if (!ok) return;
    try {
        const res = await apiFetch('approve_done', { ...getAuthPayload(), id });
        if (res.status === 'error') throw new Error(res.message || 'Không thể duyệt hoàn thành');
        showToast("Đã duyệt hoàn thành!", 'success');
        loadTaskList();
    } catch (err) {
        showToast("Lỗi: " + err.message, 'danger');
    }
}

function resetFilters() {
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal('searchInput', '');
    setVal('filterGroup', '');
    setVal('filterAssignee', '');
    setVal('filterStatus', '');
    setVal('filterDifficulty', '');
    setVal('filterMonth', '');
    setVal('quickFilterMode', '');
    document.querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
    currentStatusFilter = 'all';
    document.querySelectorAll('.status-tab').forEach(t => t.classList.remove('active'));
    document.querySelector('.status-tab[data-status="all"]')?.classList.add('active');
    currentPage = 1;
    refreshActiveTaskViews();
    if (typeof syncSidebarMonthHighlight === 'function') {
        syncSidebarMonthHighlight();
    }
}

/**
 * Quick Filter: 7 days / 30 days / overdue (toggleable)
 */
function applyQuickFilter(mode, btn) {
    const wasActive = btn ? btn.classList.contains('active') : false;
    document.querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));

    const monthInput = document.getElementById('filterMonth');
    const quickFilterInput = document.getElementById('quickFilterMode');
    const statusSelect = document.getElementById('filterStatus');

    if (wasActive) {
        if (quickFilterInput) quickFilterInput.value = '';
        if (mode === 'overdue') {
            currentStatusFilter = 'all';
            if (statusSelect) statusSelect.value = '';
            document.querySelectorAll('.status-tab').forEach(t => {
                t.classList.toggle('active', t.dataset?.status === 'all');
            });
        }
        currentPage = 1;
        refreshActiveTaskViews();
        if (typeof syncSidebarMonthHighlight === 'function') syncSidebarMonthHighlight();
        return;
    }

    if (btn) btn.classList.add('active');
    if (monthInput) monthInput.value = '';
    if (quickFilterInput) quickFilterInput.value = '';

    if (mode === 'overdue') {
        currentStatusFilter = 'overdue';
        if (statusSelect) statusSelect.value = 'Overdue';
        document.querySelectorAll('.status-tab').forEach(t => {
            t.classList.toggle('active', t.dataset?.status === 'overdue');
        });
    } else {
        currentStatusFilter = 'all';
        if (statusSelect) statusSelect.value = '';
        document.querySelectorAll('.status-tab').forEach(t => {
            t.classList.toggle('active', t.dataset?.status === 'all');
        });
        if (mode === '7days' && quickFilterInput) quickFilterInput.value = '7days';
        if (mode === '30days' && quickFilterInput) quickFilterInput.value = '30days';
    }

    currentPage = 1;
    refreshActiveTaskViews();
    if (typeof syncSidebarMonthHighlight === 'function') {
        syncSidebarMonthHighlight();
    }
}
