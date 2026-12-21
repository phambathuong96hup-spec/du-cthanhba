/* ═══════════════════════════════════════════
   Notifications — Real-time Updates
   ═══════════════════════════════════════════ */

let notifications = [];
let isFirstTaskLoad = true;
let isFirstComplianceLoad = true;
let lastTaskData = [];
let lastComplianceIds = new Set();
let pollTimer = null;

function startPolling(interval = 60000) {
    stopPolling();
    pollTimer = setInterval(() => refreshAll(), interval);
}

function stopPolling() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

function refreshAll() {
    if (typeof document !== 'undefined' && document.hidden) return;
    loadTaskList(true);
    loadCompliance(true);
}

function checkTaskNotifications(newData) {
    if (isFirstTaskLoad) {
        lastTaskData = newData;
        isFirstTaskLoad = false;
        return;
    }
    if (!newData) return;

    const oldIds = new Set(lastTaskData.map(r => r[0]));
    newData.forEach(row => {
        if (!oldIds.has(row[0])) {
            addNotification('task', 'Công việc mới', row[1]);
            showToast(`Công việc mới: ${row[1]}`, 'primary');
        }
    });
    lastTaskData = newData;
}

function checkComplianceNotifications(newData) {
    const rows = Array.isArray(newData) ? newData : [];
    const currentIds = new Set(rows.map((item, idx) => String(item?.[0] || `${item?.[1] || ''}_${item?.[2] || ''}_${idx}`)));
    if (isFirstComplianceLoad) {
        lastComplianceIds = currentIds;
        isFirstComplianceLoad = false;
        return;
    }
    rows.forEach((item, idx) => {
        const key = String(item?.[0] || `${item?.[1] || ''}_${item?.[2] || ''}_${idx}`);
        if (!lastComplianceIds.has(key)) {
            const hasExtraCol = item.length >= 6;
            const rawType = hasExtraCol ? item[3] : item[3];
            const type = String(rawType || '').includes("Khen") ? "Khen thưởng" : "Vi phạm";
            const title = type === "Khen thưởng" ? "🏆 Khen thưởng mới" : "⚠️ Vi phạm mới";
            const content = hasExtraCol ? item[4] : item[3];
            addNotification(
                type === "Khen thưởng" ? 'reward' : 'warn',
                title,
                `${item[2] || ''}: ${content || ''}`
            );
        }
    });
    lastComplianceIds = currentIds;
}

function addNotification(type, title, message) {
    const iconMap = {
        'task': '<i class="bi bi-briefcase-fill text-primary"></i>',
        'waiting': '<i class="bi bi-hourglass-split text-warning"></i>',
        'reward': '<i class="bi bi-trophy-fill text-warning"></i>',
        'warn': '<i class="bi bi-exclamation-triangle-fill text-danger"></i>'
    };

    notifications.unshift({
        icon: iconMap[type] || '<i class="bi bi-bell-fill"></i>',
        title, message,
        time: 'Vừa xong',
        read: false
    });

    updateNotificationUI();
}

function updateNotificationUI() {
    const list = document.getElementById('notificationList');
    const badge = document.getElementById('notiBadge');

    const unreadCount = notifications.filter(n => !n.read).length;
    badge.innerText = unreadCount;
    badge.style.display = unreadCount > 0 ? 'block' : 'none';

    if (notifications.length === 0) {
        list.innerHTML = '<li class="p-4 text-center text-muted small">Không có thông báo mới</li>';
        return;
    }

    list.innerHTML = notifications.slice(0, 10).map(n =>
        `<li class="noti-item ${!n.read ? 'unread' : ''}">
            <div class="d-flex gap-3">
                <div class="noti-icon bg-white border shadow-sm">${n.icon}</div>
                <div>
                    <div class="fw-bold small" style="color:var(--text-main)">${escapeHtml(n.title)}</div>
                    <div class="text-muted" style="font-size:0.78rem;line-height:1.3">${escapeHtml(n.message)}</div>
                    <div class="text-secondary" style="font-size:0.68rem;margin-top:3px">${escapeHtml(n.time)}</div>
                </div>
            </div>
        </li>`
    ).join('');
}

function markAllRead() {
    if (notifications.some(n => !n.read)) {
        notifications.forEach(n => n.read = true);
        setTimeout(updateNotificationUI, 800);
    }
}

function refreshNotifications() {
    refreshAll();
}
