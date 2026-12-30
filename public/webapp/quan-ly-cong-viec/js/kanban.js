/* ═══════════════════════════════════════════
   Kanban — Board View with Drag & Drop
   ═══════════════════════════════════════════ */

let currentView = 'table';

function switchView(view, btn) {
    currentView = view;
    document.querySelectorAll('.view-toggle-btn[data-view]').forEach(b => {
        b.classList.toggle('active', btn ? b === btn : b.dataset.view === view);
    });

    const tableContainer = document.getElementById('tableViewContainer');
    const kanbanContainer = document.getElementById('kanbanViewContainer');
    const calendarContainer = document.getElementById('calendarViewContainer');

    if (tableContainer) tableContainer.style.display = view === 'table' ? '' : 'none';
    if (kanbanContainer) kanbanContainer.style.display = view === 'kanban' ? '' : 'none';
    if (calendarContainer) calendarContainer.style.display = view === 'calendar' ? '' : 'none';

    if (view === 'kanban') {
        renderKanban();
    } else if (view === 'calendar' && typeof renderTaskCalendar === 'function') {
        renderTaskCalendar();
    }
}

function renderKanban() {
    const today = getToday();
    const columns = { Todo: [], Doing: [], Waiting: [], Done: [] };
    const sourceData = typeof getFilteredData === 'function' ? getFilteredData() : globalData;

    sourceData.forEach(r => {
        const rawSt = String(r[2]).trim();
        const status = getEffectiveStatus(rawSt, r[6]);
        const dlRaw = r[9] || r[4];
        const isOverdue = dlRaw && new Date(dlRaw) < today && status !== 'Done' && status !== 'Waiting';

        let col = 'Doing';
        if (status === 'Done') col = 'Done';
        else if (status === 'Waiting') col = 'Waiting';
        else if (status === 'Todo') col = 'Todo';
        else if (isOverdue) col = 'Doing';

        if (columns[col]) columns[col].push(r);
    });

    Object.keys(columns).forEach(key => {
        const containerId = `kanban-${key.toLowerCase()}`;
        const countId = `kanban-count-${key.toLowerCase()}`;
        const container = document.getElementById(containerId);
        const countEl = document.getElementById(countId);
        if (!container) return;

        countEl.innerText = columns[key].length;

        if (columns[key].length === 0) {
            container.innerHTML = `<div class="empty-state" style="padding:30px 10px"><i class="bi bi-inbox" style="font-size:1.5rem"></i><p style="font-size:0.75rem">Trống</p></div>`;
            return;
        }

        container.innerHTML = columns[key].map(r => {
            const id = r[0], name = r[1], assignee = r[7], prog = parseProgress(r[8]);
            const dlRaw = r[9] || r[4];
            const difficulty = r[12] || '2';
            const assignees = typeof getTaskAssignees === 'function'
                ? getTaskAssignees(r)
                : String(assignee).split(',').map(s => s.trim()).filter(Boolean);
            const firstAssignee = assignees[0] || 'N/A';
            const color = getRandomColor(firstAssignee);
            const initials = getInitials(firstAssignee);
            const dlDate = typeof parseTaskDate === 'function' ? parseTaskDate(dlRaw) : (dlRaw ? new Date(dlRaw) : null);
            const dlDisp = dlDate ? dlDate.toLocaleDateString('vi-VN') : '';
            const isOverdue = dlDate && dlDate < today && key !== 'Done' && key !== 'Waiting';
            const priorityLabel = { '1': 'Thấp', '2': 'TB', '3': 'Cao', '4': 'Khẩn' }[difficulty] || 'TB';

            let barColor = '#10b981';
            if (prog < 30) barColor = '#ef4444';
            else if (prog < 70) barColor = '#f59e0b';

            const currentNormName = typeof currentUser !== 'undefined' && currentUser
                ? (typeof normalizeStaffName === 'function' ? normalizeStaffName(currentUser.name) : currentUser.name)
                : '';
            const isAdmin = typeof currentUser !== 'undefined' && currentUser && typeof isAdminUser === 'function' && isAdminUser(currentUser);
            const canMove = Boolean(typeof currentUser !== 'undefined' && currentUser && (isAdmin || assignees.includes(currentNormName)));

            let quickMoveHtml = '';
            if (canMove && key !== 'Done') {
                quickMoveHtml = `
                    <div class="kanban-card-quick-move" onclick="event.stopPropagation()">
                        <select class="kanban-move-select" aria-label="Chuyển trạng thái công việc" onchange="event.stopPropagation(); handleKanbanQuickMove(${jsArg(id)}, this.value, ${jsArg(key)})">
                            <option value="Todo" ${key === 'Todo' ? 'selected' : ''}>Cần làm</option>
                            <option value="Doing" ${key === 'Doing' ? 'selected' : ''}>Đang làm</option>
                            ${key === 'Waiting' ? '<option value="Waiting" selected disabled>Chờ duyệt</option>' : ''}
                            ${isAdmin ? `<option value="Done" ${key === 'Done' ? 'selected' : ''}>Duyệt xong</option>` : ''}
                        </select>
                    </div>`;
            }

            return `<div class="kanban-card" draggable="true" data-id="${escapeAttr(id)}"
                ondragstart="onDragStart(event)" ondragend="onDragEnd(event)"
                onclick="openTaskDetail(${jsArg(id)})">
                <div class="d-flex align-items-start justify-content-between gap-2 mb-1">
                    <span class="priority-badge priority-${escapeAttr(difficulty)}">${escapeHtml(priorityLabel)}</span>
                    ${isOverdue ? '<span class="date-badge date-overdue" style="font-size:0.6rem">Quá hạn</span>' : ''}
                </div>
                <div class="kanban-card-title">${escapeHtml(name)}</div>
                <div class="kanban-card-meta">
                    <div class="d-flex align-items-center gap-2">
                        <div class="kanban-card-avatar" style="background:${color}">${escapeHtml(initials)}</div>
                        <span style="font-size:0.7rem;color:var(--text-secondary)">${escapeHtml(firstAssignee)}</span>
                    </div>
                    <span class="kanban-card-date">${dlDisp ? '<i class="bi bi-calendar3 me-1"></i>' + escapeHtml(dlDisp) : '<i class="bi bi-infinity"></i>'}</span>
                </div>
                <div class="kanban-card-progress">
                    <div class="kanban-card-progress-fill" style="width:${prog}%;background:${barColor}"></div>
                </div>
                ${quickMoveHtml}
            </div>`;
        }).join('');
    });

    setupDragDrop();
}

function setupDragDrop() {
    document.querySelectorAll('.kanban-col-body').forEach(zone => {
        if (zone.dataset.dropBound === 'true') return;
        zone.dataset.dropBound = 'true';
        zone.addEventListener('dragover', e => {
            e.preventDefault();
            zone.classList.add('drop-highlight');
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('drop-highlight'));
        zone.addEventListener('drop', e => {
            e.preventDefault();
            zone.classList.remove('drop-highlight');
            const id = e.dataTransfer.getData('text/plain');
            const newStatus = zone.closest('.kanban-column').dataset.status;
            updateTaskStatusFromKanban(id, newStatus);
        });
    });
}

function onDragStart(e) {
    e.target.classList.add('dragging');
    e.dataTransfer.setData('text/plain', e.target.dataset.id);
    e.dataTransfer.effectAllowed = 'move';
}

function onDragEnd(e) {
    e.target.classList.remove('dragging');
    document.querySelectorAll('.drop-highlight').forEach(el => el.classList.remove('drop-highlight'));
}

function handleKanbanQuickMove(id, newStatus, currentStatus) {
    if (!newStatus || newStatus === currentStatus) return;
    updateTaskStatusFromKanban(id, newStatus);
}

async function updateTaskStatusFromKanban(id, newStatus) {
    if (!currentUser) return showToast("Vui lòng đăng nhập!", 'warning');

    // ── Kiểm tra quyền: chỉ Admin hoặc người được giao việc mới được kéo ──
    const task = globalData.find(r => r[0] == id);
    if (task) {
        const assignees = getTaskAssignees(task);
        const currentNormName = typeof normalizeStaffName === 'function' ? normalizeStaffName(currentUser.name) : currentUser.name;
        if (!isAdminUser(currentUser) && !assignees.includes(currentNormName)) {
            return showToast('⛔ Không phải việc của bạn!', 'warning');
        }
    }

    const progressMap = { 'Todo': 0, 'Doing': 10, 'Waiting': 100, 'Done': 100 };
    const newProgress = progressMap[newStatus] || 0;

    try {
        if (newStatus === 'Done' && isAdminUser(currentUser)) {
            const res = await apiFetch('approve_done', { ...getAuthPayload(), id });
            if (res.status === 'error') throw new Error(res.message || 'Không thể duyệt công việc');
        } else if (newStatus === 'Waiting') {
            return showToast("Vui lòng dùng nút Báo cáo và tải minh chứng để gửi duyệt.", 'warning');
        } else {
            const res = await apiFetch('update_progress', {
                ...getAuthPayload(),
                id, progress: newProgress
            });
            if (res.status === 'error') throw new Error(res.message || 'Không thể cập nhật trạng thái');
        }
        showToast("Đã cập nhật trạng thái!", 'success');
        loadTaskList();
    } catch (err) {
        showToast("Lỗi: " + err.message, 'danger');
    }
}

/* ═══════════════════════════════════════════
   Task Detail Modal + Checklist
   ═══════════════════════════════════════════ */

let taskChecklists = JSON.parse(localStorage.getItem('taskChecklists') || '{}');
let currentDetailTaskId = null;

function openTaskDetail(id) {
    const task = globalData.find(r => r[0] == id);
    if (!task) return;
    currentDetailTaskId = id;

    const status = getEffectiveStatus(String(task[2]).trim(), task[6]);
    const difficulty = task[12] || '2';
    const dlRaw = task[9] || task[4];
    const prog = parseProgress(task[8]);
    const today = getToday();
    const isOverdue = dlRaw && new Date(dlRaw) < today && status !== 'Done';

    const idx = globalData.indexOf(task);
    document.getElementById('detailTaskId').innerText = `CV-${String(idx + 1).padStart(3, '0')}`;
    document.getElementById('detailTaskName').innerText = task[1];

    const statusMap = {
        'Done': '<span class="status-badge bg-done">Hoàn thành</span>',
        'Waiting': '<span class="status-badge bg-waiting">Chờ duyệt</span>',
        'Doing': isOverdue ? '<span class="status-badge bg-overdue">Quá hạn</span>' : '<span class="status-badge bg-doing">Đang làm</span>',
        'Todo': '<span class="status-badge bg-todo">Mới tạo</span>'
    };
    document.getElementById('detailStatus').innerHTML = statusMap[status] || statusMap['Todo'];

    const priorityMap = {
        '1': '<span class="priority-badge priority-1">Thấp</span>',
        '2': '<span class="priority-badge priority-2">Trung bình</span>',
        '3': '<span class="priority-badge priority-3">Cao</span>',
        '4': '<span class="priority-badge priority-4">Khẩn cấp</span>'
    };
    document.getElementById('detailPriority').innerHTML = priorityMap[difficulty] || priorityMap['2'];

    if (dlRaw) {
        const dl = new Date(dlRaw);
        const dlStr = dl.toLocaleDateString('vi-VN');
        let cls = '';
        if (isOverdue) cls = 'date-overdue';
        else if (dl.toDateString() === today.toDateString()) cls = 'date-today';
        document.getElementById('detailDeadline').innerHTML = `<span class="date-badge ${cls}">${escapeHtml(dlStr)}</span>`;
    } else {
        document.getElementById('detailDeadline').innerHTML = '<span class="text-muted"><i class="bi bi-infinity"></i> Thường quy</span>';
    }

    const assignees = typeof getTaskAssignees === 'function'
        ? getTaskAssignees(task)
        : String(task[7]).split(',').map(s => s.trim()).filter(Boolean);

    const progColor = prog >= 100 ? '#10b981' : prog >= 50 ? '#f59e0b' : '#ef4444';
    const currentNormName = typeof normalizeStaffName === 'function' ? normalizeStaffName(currentUser?.name) : currentUser?.name;
    const canEdit = currentUser && (isAdminUser(currentUser) || assignees.includes(currentNormName));
    document.getElementById('detailProgress').innerHTML = `
        <div class="d-flex align-items-center gap-2">
            <input type="range" min="0" max="100" value="${prog}" step="5"
                id="progressSlider"
                ${canEdit ? '' : 'disabled'}
                style="flex:1;accent-color:${progColor};cursor:${canEdit ? 'pointer' : 'default'}"
                oninput="document.getElementById('progressSliderVal').innerText=this.value+'%'"
            >
            <span class="fw-bold small" id="progressSliderVal" style="color:var(--text-main);min-width:36px">${prog}%</span>
            ${canEdit ? `<button class="btn btn-sm btn-primary-custom btn-rounded px-2 py-0" onclick="saveProgressFromSlider(${jsArg(id)})"><i class="bi bi-check2"></i></button>` : ''}
        </div>`;
    document.getElementById('detailAssignee').innerHTML = assignees.map(n => {
        const color = getRandomColor(n);
        return `<div class="d-flex align-items-center gap-2 px-2 py-1 rounded-pill" style="background:var(--bg-body)">
            <div style="width:22px;height:22px;border-radius:6px;background:${color};color:white;display:flex;align-items:center;justify-content:center;font-size:0.55rem;font-weight:700">${escapeHtml(getInitials(n))}</div>
            <span style="font-size:0.8rem;font-weight:600">${escapeHtml(n)}</span>
        </div>`;
    }).join('');

    document.getElementById('detailNotes').innerText = task[5] || 'Không có ghi chú';

    const appSection = document.getElementById('detailAppendixSection');
    const appListEl = document.getElementById('detailAppendixList');
    if (appSection && appListEl) {
        const appendixItems = typeof parseTaskAppendixList === 'function' ? parseTaskAppendixList(task[14]) : [];
        if (appendixItems.length > 0) {
            appSection.classList.remove('d-none');
            appListEl.innerHTML = appendixItems.map((f, idx) => `
                <a href="${escapeAttr(f.url)}" target="_blank" rel="noopener noreferrer" class="appendix-file-pill">
                    <i class="bi ${typeof getFileIconClass === 'function' ? getFileIconClass(f.name, f.mimeType) : 'bi-paperclip'}"></i>
                    <span>${escapeHtml(f.name || `Tài liệu ${idx + 1}`)}</span>
                    <i class="bi bi-box-arrow-up-right" style="font-size:0.68rem"></i>
                </a>
            `).join('');
        } else {
            appSection.classList.add('d-none');
            appListEl.innerHTML = '';
        }
    }
    renderChecklist(id);

    const timeline = document.getElementById('detailTimeline');
    const created = task[6] ? new Date(task[6]).toLocaleDateString('vi-VN') : '?';
    let items = [`<div class="timeline-item"><div class="timeline-time">${escapeHtml(created)}</div>Công việc được tạo</div>`];
    if (status === 'Done') items.push(`<div class="timeline-item"><div class="timeline-time">Đã xong</div>Công việc hoàn thành ✅</div>`);
    else if (status === 'Waiting') items.push(`<div class="timeline-item"><div class="timeline-time">Chờ duyệt</div>Báo cáo đã gửi, đang chờ Admin duyệt</div>`);
    timeline.innerHTML = items.join('');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('taskDetailModal')).show();
}

function renderChecklist(taskId) {
    const items = taskChecklists[taskId] || [];
    const container = document.getElementById('checklistContainer');
    const addWrap = document.getElementById('checklistAddWrap');
    const canEditChecklist = Boolean(typeof currentUser !== 'undefined' && currentUser);
    if (addWrap) addWrap.classList.toggle('d-none', !canEditChecklist);

    const doneCount = items.filter(i => i.done).length;
    const progressEl = document.getElementById('checklistProgress');
    if (progressEl) progressEl.innerText = `${doneCount}/${items.length}`;

    if (!container) return;

    if (items.length === 0) {
        container.innerHTML = canEditChecklist
            ? '<div class="text-muted small py-2">Chưa có checklist cá nhân. Thêm đầu việc nhỏ bên dưới.</div>'
            : '<div class="text-muted small py-2">Chưa có checklist. Đăng nhập để thêm ghi chú cá nhân.</div>';
        return;
    }

    container.innerHTML = items.map((item, i) => `
        <div class="checklist-item ${item.done ? 'checked' : ''}">
            <input type="checkbox" ${item.done ? 'checked' : ''} ${canEditChecklist ? `onchange="toggleChecklistItem(${i})"` : 'disabled'}>
            <label ${canEditChecklist ? `onclick="toggleChecklistItem(${i})"` : ''}>${escapeHtml(item.text)}</label>
            ${canEditChecklist ? `<button type="button" class="delete-btn" aria-label="Xóa mục checklist" title="Xóa" onclick="deleteChecklistItem(${i})"><i class="bi bi-x-lg"></i></button>` : ''}
        </div>
    `).join('');
}

async function saveProgressFromSlider(id) {
    const slider = document.getElementById('progressSlider');
    if (!slider) return;
    const prog = parseInt(slider.value);
    try {
        const res = await apiFetch('update_progress', { ...getAuthPayload(), id, progress: prog });
        if (res.status === 'error') throw new Error(res.message || 'Không thể lưu tiến độ');
        showToast('Đã lưu tiến độ ' + prog + '%!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('taskDetailModal'))?.hide();
        loadTaskList();
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    }
}

function addChecklistItem() {
    const input = document.getElementById('newChecklistItem');
    const text = input.value.trim();
    if (!text || !currentDetailTaskId) return;

    if (!taskChecklists[currentDetailTaskId]) taskChecklists[currentDetailTaskId] = [];
    taskChecklists[currentDetailTaskId].push({ text, done: false });
    localStorage.setItem('taskChecklists', JSON.stringify(taskChecklists));
    input.value = '';
    renderChecklist(currentDetailTaskId);
}

function toggleChecklistItem(index) {
    if (!currentDetailTaskId) return;
    const items = taskChecklists[currentDetailTaskId] || [];
    if (items[index]) {
        items[index].done = !items[index].done;
        localStorage.setItem('taskChecklists', JSON.stringify(taskChecklists));
        renderChecklist(currentDetailTaskId);
    }
}

function deleteChecklistItem(index) {
    if (!currentDetailTaskId) return;
    const items = taskChecklists[currentDetailTaskId] || [];
    items.splice(index, 1);
    localStorage.setItem('taskChecklists', JSON.stringify(taskChecklists));
    renderChecklist(currentDetailTaskId);
}
