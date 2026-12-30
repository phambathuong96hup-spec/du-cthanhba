/* ═══════════════════════════════════════════
   Auth — Login, Session, PIN
   ═══════════════════════════════════════════ */

let currentUser = null;

function normalizeUserSignatureObj(rawSig) {
    if (!rawSig) return null;
    if (typeof rawSig === 'string') {
        const trimmed = rawSig.trim();
        if (!trimmed) return null;
        if (trimmed.indexOf('data:image/') === 0) {
            return { fileId: '', fileUrl: '', updatedAt: '', dataUrl: trimmed };
        }
        return null;
    }
    if (typeof rawSig === 'object') {
        const fileId = String(rawSig.fileId || '').trim();
        const fileUrl = String(rawSig.fileUrl || '').trim();
        const updatedAt = String(rawSig.updatedAt || '').trim();
        const dataUrl = String(rawSig.dataUrl || '').trim();
        if (!fileId && !fileUrl && !dataUrl) return null;
        return { fileId, fileUrl, updatedAt, dataUrl };
    }
    return null;
}

function getSavedAdminSignatureDataUrl(user) {
    const target = user || (typeof currentUser !== 'undefined' ? currentUser : null);
    if (!target || !target.signature) return '';
    return String(target.signature.dataUrl || '').trim();
}

function hasSavedAdminSignature(user) {
    const target = user || (typeof currentUser !== 'undefined' ? currentUser : null);
    if (!target || !target.signature) return false;
    return !!(target.signature.dataUrl || target.signature.fileId || target.signature.fileUrl);
}

function persistUserSession(userObj) {
    if (typeof sessionStorage === 'undefined') return;
    if (!userObj) {
        try { sessionStorage.removeItem('user'); } catch (_err) { /* ignore */ }
        return;
    }
    try {
        sessionStorage.setItem('user', JSON.stringify(userObj));
    } catch (_err) {
        try {
            const slim = Object.assign({}, userObj);
            if (slim.signature && slim.signature.dataUrl) {
                slim.signature = Object.assign({}, slim.signature, { dataUrl: '' });
            }
            sessionStorage.setItem('user', JSON.stringify(slim));
        } catch (_err2) { /* ignore */ }
    }
}

function updateMySignatureButton() {
    if (typeof document === 'undefined') return;
    const isAdmin = typeof isAdminUser === 'function' ? isAdminUser(currentUser) : false;
    const hasSig = hasSavedAdminSignature(currentUser);

    const btn = document.getElementById('btnMySignature');
    if (btn) {
        if (!currentUser || !isAdmin) {
            btn.style.display = 'none';
        } else {
            btn.style.display = '';
            if (hasSig) {
                btn.className = 'btn btn-sm btn-outline-success w-100 admin-only';
                btn.innerHTML = '<i class="bi bi-pen-fill me-1"></i>Chữ ký của tôi (Đã cài)';
            } else {
                btn.className = 'btn btn-sm btn-outline-warning w-100 admin-only';
                btn.innerHTML = '<i class="bi bi-pen me-1"></i>Cài chữ ký của tôi';
            }
        }
    }

    const toolbarBtn = document.getElementById('btnBriefingMySignature');
    if (toolbarBtn) {
        if (!currentUser || !isAdmin) {
            toolbarBtn.style.display = 'none';
        } else {
            toolbarBtn.style.display = '';
            if (hasSig) {
                toolbarBtn.className = 'btn btn-sm btn-outline-success btn-rounded admin-only';
                toolbarBtn.innerHTML = '<i class="bi bi-pen-fill me-1"></i>Chữ ký Admin (Đã cài)';
            } else {
                toolbarBtn.className = 'btn btn-sm btn-warning text-dark btn-rounded admin-only';
                toolbarBtn.innerHTML = '<i class="bi bi-pen me-1"></i>Cài chữ ký Admin';
            }
        }
    }
}

function normalizeUserSessionObj(rawUser) {
    if (!rawUser || !rawUser.token) return null;
    const parsed = typeof splitStaffNameAndPosition === 'function'
        ? splitStaffNameAndPosition(rawUser.name, rawUser.position)
        : { name: String(rawUser.name || '').trim(), position: String(rawUser.position || '').trim() };
    return {
        username: rawUser.username,
        name: parsed.name,
        position: parsed.position,
        role: rawUser.role,
        token: rawUser.token || '',
        signature: normalizeUserSignatureObj(rawUser.signature)
    };
}

function checkSession() {
    const saved = sessionStorage.getItem('user');
    if (saved) {
        try {
            currentUser = normalizeUserSessionObj(JSON.parse(saved));
            if (!currentUser) {
                sessionStorage.removeItem('user');
                return;
            }
            applyLoginState();
        } catch { currentUser = null; }
    }
}

function applyLoginState() {
    const isLoggedIn = !!currentUser;
    const btnLogin = document.getElementById('btnLogin');
    const btnLogout = document.getElementById('btnLogout');
    const btnChangePin = document.getElementById('btnChangePin');
    const userDisplay = document.getElementById('userDisplay');
    const roleBadge = document.getElementById('userRoleBadge');

    if (btnLogin) btnLogin.style.display = isLoggedIn ? 'none' : 'block';
    if (btnLogout) btnLogout.style.display = isLoggedIn ? 'block' : 'none';
    if (btnChangePin) btnChangePin.style.display = isLoggedIn ? 'block' : 'none';
    if (userDisplay) {
        userDisplay.innerText = isLoggedIn
            ? (currentUser.position ? `${currentUser.name} (${currentUser.position})` : currentUser.name)
            : "Khách";
    }

    // Toggle admin visibility via body class — CSS handles the rest
    const isAdmin = isAdminUser(currentUser);
    if (roleBadge) {
        roleBadge.className = 'user-role-pill' + (isAdmin ? ' is-admin' : (isLoggedIn ? ' is-user' : ''));
        roleBadge.textContent = isAdmin ? 'Admin' : (isLoggedIn ? 'Thành viên' : 'Chế độ xem');
    }
    if (isAdmin) {
        document.body.classList.add('is-admin');
    } else {
        document.body.classList.remove('is-admin');
    }

    if (typeof renderTasks === 'function' && Array.isArray(globalData) && globalData.length > 0) {
        renderTasks();
    }
    if (typeof renderCompliance === 'function' && Array.isArray(globalCompliance) && globalCompliance.length > 0) {
        renderCompliance();
    }
    if (typeof onBriefingAuthChanged === 'function') {
        onBriefingAuthChanged();
    }
    if (typeof onStaffAuthChanged === 'function') {
        onStaffAuthChanged();
    }
    if (typeof renderAppendices === 'function') {
        renderAppendices();
    }
    updateMySignatureButton();
}

function showLoginModal() {
    new bootstrap.Modal(document.getElementById('loginModal')).show();
}

async function performLogin(btn) {
    const username = document.getElementById('loginUsername').value.trim();
    const pin = document.getElementById('loginPin').value.trim();

    if (!username || !pin) return showToast("Vui lòng nhập đầy đủ thông tin!", 'warning');

    setBtnLoading(btn, true);

    try {
        const res = await apiFetch('login', { username, pin });
        if (res.status === 'success') {
            currentUser = normalizeUserSessionObj(res);
            persistUserSession(currentUser);
            applyLoginState();
            bootstrap.Modal.getInstance(document.getElementById('loginModal'))?.hide();
            loadTaskList();
            showToast(`Chào mừng trở lại, ${currentUser.name}!`, 'success');
        } else {
            showToast(res.message || "Đăng nhập thất bại!", 'danger');
        }
    } catch (err) {
        showToast("Lỗi kết nối khi đăng nhập: " + err.message, 'danger');
    } finally {
        setBtnLoading(btn, false, 'Xác thực & Vào hệ thống');
    }
}

function logout() {
    sessionStorage.removeItem('user');
    currentUser = null;
    applyLoginState();
    location.reload();
}

function showChangePinModal() {
    new bootstrap.Modal(document.getElementById('changePinModal')).show();
}

async function submitChangePin() {
    const oldPin = document.getElementById('oldPin').value;
    const newPin = document.getElementById('newPin').value;
    const confirmPin = document.getElementById('confirmPin').value;

    if (!oldPin || !newPin) return showToast("Thiếu thông tin!", 'warning');
    if (newPin !== confirmPin) return showToast("PIN mới không khớp!", 'warning');

    try {
        const res = await apiFetch('change_pin', {
            username: currentUser.username, oldPin, newPin
        });
        showToast(res.message, res.status === 'success' ? 'success' : 'danger');
        if (res.status === 'success') {
            bootstrap.Modal.getInstance(document.getElementById('changePinModal'))?.hide();
            logout();
        }
    } catch (err) {
        showToast("Lỗi: " + err.message, 'danger');
    }
}
