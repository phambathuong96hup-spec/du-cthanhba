/* ═══════════════════════════════════════════
   Utils — Shared Helpers
   ═══════════════════════════════════════════ */

/**
 * Fetch wrapper with timeout + auto-retry + error handling.
 *
 * Tại sao timeout 45s?
 *   Google Apps Script (GAS) chạy trên cold-start container: khi script chưa được
 *   gọi trong ~5 phút, lần gọi tiếp theo GAS cần khởi động lại VM (~15-30 giây)
 *   trước khi xử lý. Timeout cũ 20s bị abort ngay trong giai đoạn này.
 *
 * Tại sao retry 1 lần?
 *   Cold-start chỉ xảy ra ở request đầu tiên. Nếu lần đầu timeout vì cold-start,
 *   lần thứ hai GAS đã sẵn sàng và trả lời ngay.
 */
async function apiFetch(action, data = null, timeout = 45000) {
    const MAX_RETRIES = 1; // Tự động thử lại 1 lần nếu timeout
    let lastError;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);
        try {
            const url = action ? `${SCRIPT_URL}?action=${action}` : SCRIPT_URL;
            const opts = data
                ? { method: 'POST', body: JSON.stringify(data), signal: controller.signal }
                : { signal: controller.signal };
            const res = await fetch(url, opts);
            const text = await res.text();
            try {
                return JSON.parse(text);
            } catch {
                throw new Error('Phản hồi không hợp lệ từ server');
            }
        } catch (err) {
            lastError = err;
            if (err.name === 'AbortError' && attempt < MAX_RETRIES) {
                // Cold-start timeout — thử lại lần 2 (không cần delay, GAS đã warm)
                continue;
            }
            if (err.name === 'AbortError') {
                throw new Error('Máy chủ phản hồi chậm. Vui lòng thử lại.');
            }
            throw err;
        } finally {
            clearTimeout(timer);
        }
    }
    throw lastError;
}

/**
 * Show toast notification
 */
function showToast(message, type = 'primary') {
    const container = document.querySelector('.toast-container');
    if (!container) return;

    const iconMap = {
        'success': 'bi-check-circle-fill',
        'danger': 'bi-exclamation-octagon-fill',
        'warning': 'bi-exclamation-triangle-fill',
        'primary': 'bi-info-circle-fill'
    };

    const colorMap = {
        'success': { border: '#10b981', bg: '#ecfdf5', text: '#15803d' },
        'danger': { border: '#ef4444', bg: '#fef2f2', text: '#b91c1c' },
        'warning': { border: '#f59e0b', bg: '#fffbeb', text: '#92400e' },
        'primary': { border: '#3b82f6', bg: '#eff6ff', text: '#1d4ed8' },
    };

    const icon = iconMap[type] || 'bi-bell-fill';
    const colors = colorMap[type] || colorMap.primary;

    const toastEl = document.createElement('div');
    toastEl.className = 'toast align-items-center border-0 shadow-lg mb-2';
    toastEl.setAttribute('role', 'alert');
    toastEl.innerHTML = `
        <div class="d-flex rounded-3" style="background:${colors.bg}; border-left:4px solid ${colors.border}; color:${colors.text};">
            <div class="toast-body d-flex align-items-center gap-2 fw-medium" style="font-size:0.88rem;">
                <i class="bi ${icon} fs-5"></i>
                <div>${escapeHtml(message)}</div>
            </div>
            <button type="button" class="btn-close me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>`;

    container.appendChild(toastEl);
    const toast = new bootstrap.Toast(toastEl, { delay: 3500 });
    toast.show();
    toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

/**
 * Normalize role checks to avoid case/spacing issues from backend values
 */
function normalizeRole(role) {
    return String(role ?? '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, '')
        .toLowerCase();
}

function isAdminUser(user = currentUser) {
    const role = normalizeRole(user?.role);
    return role === 'admin' || role.includes('admin');
}

function getAuthPayload() {
    return {
        username: currentUser?.username || '',
        user_fullname: currentUser?.name || '',
        role: currentUser?.role || '',
        token: currentUser?.token || ''
    };
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text) {
    if (text == null) return "";
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

/**
 * Escape text used inside HTML attributes.
 */
function escapeAttr(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Allow only external URLs that are safe to open from generated links.
 */
function safeExternalUrl(url) {
    try {
        const parsed = new URL(String(url || '').trim());
        return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
    } catch {
        return '';
    }
}

/**
 * Serialize a value for inline event handlers embedded in generated HTML.
 */
function jsArg(value) {
    return escapeAttr(JSON.stringify(String(value ?? '')));
}

/**
 * Parse progress value from various formats
 */
function parseProgress(val) {
    if (!val) return 0;
    let s = String(val).replace(/^'/, '').replace('%', '').trim();
    let n = parseFloat(s);
    if (isNaN(n)) return 0;
    if (n <= 1 && n > 0 && s.includes('.')) return Math.round(n * 100);
    return Math.round(Math.min(100, Math.max(0, n)));
}

/**
 * Get today at midnight for comparison
 */
function getToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}

/**
 * Get effective status (Todo that's past creation date → Doing)
 */
function getEffectiveStatus(rawStatus, createdStr) {
    const today = getToday();
    let created = createdStr ? new Date(createdStr) : new Date();
    created.setHours(0, 0, 0, 0);
    if (rawStatus === 'Todo' && created < today) return 'Doing';
    return rawStatus;
}

/**
 * Set button loading state
 */
function setBtnLoading(btn, loading, originalText) {
    if (loading) {
        btn.dataset.originalText = btn.innerHTML;
        btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> Đang xử lý...';
        btn.disabled = true;
    } else {
        btn.innerHTML = originalText || btn.dataset.originalText || 'OK';
        btn.disabled = false;
    }
}

/**
 * Animate counter from 0 to target value
 */
function animateCounter(el, target, duration = 600) {
    if (!el) return;
    const start = parseInt(el.innerText) || 0;
    const diff = target - start;
    if (diff === 0) { el.innerText = target; return; }
    const startTime = performance.now();
    function step(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
        el.innerText = Math.round(start + diff * eased);
        if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
}

/* ── Avatar helpers ── */
function getRandomColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    const h = Math.abs(hash % 360);
    return `hsl(${h}, 55%, 50%)`;
}

function getInitials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length-1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
}

/* ── Sidebar toggle desktop ── */
function toggleSidebarDesktop() {
    const sidebar = document.getElementById('sidebar');
    const icon = document.getElementById('sidebarCollapseIcon');
    const toggle = document.querySelector('.sidebar-collapse-btn');
    if (!sidebar) return;
    sidebar.classList.toggle('collapsed');
    const isCollapsed = sidebar.classList.contains('collapsed');
    try { localStorage.setItem('sidebarCollapsed', isCollapsed ? '1' : '0'); } catch (_err) { /* ignore */ }
    if (isCollapsed) {
        if (icon) icon.className = 'bi bi-chevron-bar-right';
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'false');
            toggle.setAttribute('aria-label', 'Mở rộng thanh điều hướng');
            toggle.setAttribute('title', 'Mở rộng');
        }
    } else {
        if (icon) icon.className = 'bi bi-chevron-bar-left';
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'true');
            toggle.setAttribute('aria-label', 'Thu gọn thanh điều hướng');
            toggle.setAttribute('title', 'Thu gọn');
        }
    }
}

/**
 * Custom Oceanic confirm / prompt modal replacing native browser confirm()/prompt().
 */
function openAppDialog({
    mode = 'confirm',
    title = 'Xác nhận thao tác',
    message = '',
    defaultValue = '',
    placeholder = '',
    inputType = 'text',
    confirmText = 'Xác nhận',
    cancelText = 'Hủy',
    variant = 'primary',
} = {}) {
    const modalEl = typeof document !== 'undefined' ? document.getElementById('appDialogModal') : null;
    if (!modalEl || typeof bootstrap === 'undefined' || !bootstrap.Modal) {
        if (mode === 'prompt') {
            return Promise.resolve(typeof prompt === 'function' ? prompt(message, defaultValue) : null);
        }
        return Promise.resolve(typeof confirm === 'function' ? confirm(message) : false);
    }

    const headerEl = document.getElementById('appDialogHeader');
    const iconEl = document.getElementById('appDialogIcon');
    const titleEl = document.getElementById('appDialogTitleText');
    const msgEl = document.getElementById('appDialogMessage');
    const inputWrap = document.getElementById('appDialogInputWrap');
    const inputEl = document.getElementById('appDialogInput');
    const confirmBtn = document.getElementById('appDialogConfirmBtn');
    const cancelBtn = document.getElementById('appDialogCancelBtn');

    const variantHeader = {
        danger: 'modal-header modal-header-danger',
        success: 'modal-header modal-header-success',
        warning: 'modal-header modal-header-primary',
        primary: 'modal-header modal-header-primary',
    };
    const variantBtn = {
        danger: 'btn btn-sm btn-danger btn-rounded px-3 fw-semibold',
        success: 'btn btn-sm btn-success btn-rounded px-3 fw-semibold',
        warning: 'btn btn-sm btn-warning text-dark btn-rounded px-3 fw-semibold',
        primary: 'btn btn-sm btn-primary-custom btn-rounded px-3',
    };
    const variantIcon = {
        danger: 'bi bi-exclamation-triangle-fill',
        success: 'bi bi-check-circle-fill',
        warning: 'bi bi-exclamation-circle-fill',
        primary: 'bi bi-question-circle-fill',
    };

    if (headerEl) headerEl.className = variantHeader[variant] || variantHeader.primary;
    if (iconEl) iconEl.className = variantIcon[variant] || variantIcon.primary;
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = String(message || '');
    if (confirmBtn) {
        confirmBtn.className = variantBtn[variant] || variantBtn.primary;
        confirmBtn.textContent = confirmText;
    }
    if (cancelBtn) cancelBtn.textContent = cancelText;

    if (inputWrap && inputEl) {
        if (mode === 'prompt') {
            inputWrap.classList.remove('d-none');
            inputEl.type = inputType || 'text';
            inputEl.value = defaultValue ?? '';
            inputEl.placeholder = placeholder || '';
        } else {
            inputWrap.classList.add('d-none');
            inputEl.value = '';
        }
    }

    return new Promise((resolve) => {
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        let settled = false;
        let resultValue = mode === 'prompt' ? null : false;

        const finish = (val) => {
            if (settled) return;
            settled = true;
            resultValue = val;
            modal.hide();
        };

        const onConfirm = () => {
            finish(mode === 'prompt' ? (inputEl ? inputEl.value : '') : true);
        };
        const onCancel = () => {
            finish(mode === 'prompt' ? null : false);
        };
        const onKeydown = (e) => {
            if (mode === 'prompt' && e.key === 'Enter') {
                e.preventDefault();
                onConfirm();
            }
        };
        const onShown = () => {
            if (mode === 'prompt' && inputEl) {
                inputEl.focus();
                inputEl.select();
            } else if (confirmBtn) {
                confirmBtn.focus();
            }
        };
        const onHidden = () => {
            confirmBtn?.removeEventListener('click', onConfirm);
            cancelBtn?.removeEventListener('click', onCancel);
            inputEl?.removeEventListener('keydown', onKeydown);
            modalEl.removeEventListener('shown.bs.modal', onShown);
            modalEl.removeEventListener('hidden.bs.modal', onHidden);
            resolve(resultValue);
        };

        confirmBtn?.addEventListener('click', onConfirm);
        cancelBtn?.addEventListener('click', onCancel);
        inputEl?.addEventListener('keydown', onKeydown);
        modalEl.addEventListener('shown.bs.modal', onShown);
        modalEl.addEventListener('hidden.bs.modal', onHidden);
        modal.show();
    });
}

function appConfirm(message, options = {}) {
    return openAppDialog({
        mode: 'confirm',
        title: options.title || 'Xác nhận thao tác',
        message,
        confirmText: options.confirmText || 'Xác nhận',
        cancelText: options.cancelText || 'Hủy',
        variant: options.variant || 'primary',
    });
}

function appPrompt(message, defaultValue = '', options = {}) {
    return openAppDialog({
        mode: 'prompt',
        title: options.title || 'Nhập thông tin',
        message,
        defaultValue,
        placeholder: options.placeholder || '',
        inputType: options.inputType || 'text',
        confirmText: options.confirmText || 'Lưu',
        cancelText: options.cancelText || 'Hủy',
        variant: options.variant || 'primary',
    });
}

/**
 * Parse date string/value to local midnight Date safely.
 */
function parseLocalDate(value) {
    if (!value) return null;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const raw = String(value).trim();
    if (!raw) return null;

    // YYYY-MM-DD (avoid UTC midnight day-shift)
    const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/);
    if (isoMatch) {
        const y = Number(isoMatch[1]);
        const m = Number(isoMatch[2]) - 1;
        const d = Number(isoMatch[3]);
        const parsed = new Date(y, m, d);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    // DD/MM/YYYY
    const vnMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (vnMatch) {
        const parsed = new Date(Number(vnMatch[3]), Number(vnMatch[2]) - 1, Number(vnMatch[1]));
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    const fallback = new Date(raw);
    if (Number.isNaN(fallback.getTime())) return null;
    return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
}

/**
 * Format date to dd/mm/yyyy
 */
function formatDateVN(value) {
    const d = parseLocalDate(value);
    if (!d) return '';
    return d.toLocaleDateString('vi-VN');
}

/**
 * Convert date value to YYYY-MM-DD for date inputs
 */
function toDateInputValue(value) {
    if (!value) return '';
    
    // Check if value is in DD/MM/YYYY format
    if (typeof value === 'string') {
        const parts = value.trim().split('/');
        if (parts.length === 3) {
            const day = parseInt(parts[0], 10);
            const month = parseInt(parts[1], 10) - 1;
            const year = parseInt(parts[2], 10);
            const d = new Date(year, month, day);
            if (!isNaN(d.getTime())) {
                const yyyy = d.getFullYear();
                const mm = String(d.getMonth() + 1).padStart(2, '0');
                const dd = String(d.getDate()).padStart(2, '0');
                return `${yyyy}-${mm}-${dd}`;
            }
        }
    }
    
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    
    // Adjust for local timezone offset
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
}

