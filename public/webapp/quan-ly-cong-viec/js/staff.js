/* ═══════════════════════════════════════════
   Staff — Quản lý Thành viên & Chức vụ (Admin)
   ═══════════════════════════════════════════ */

let globalStaffUsers = [];
let staffModalSignatureState = {
    dataUrl: '',
    hasExistingServerSig: false,
    clearSignature: false,
    rawImage: null,
};

function refreshAllStaffDropdowns() {
    if (typeof populateFilters === 'function') populateFilters();
    if (typeof populateFilter === 'function') populateFilter();
    if (typeof populateAssigneeCheckboxes === 'function') populateAssigneeCheckboxes();
}

async function loadStaffDirectory(silent = true) {
    try {
        const res = await apiFetch('read_staff_directory');
        if (res?.status === 'success' && Array.isArray(res.data) && res.data.length > 0) {
            if (typeof syncStaffDirectory === 'function') {
                syncStaffDirectory(res.data);
                refreshAllStaffDropdowns();
            }
        }
    } catch (err) {
        if (!silent) console.warn('Không tải được danh bạ nhân sự từ server:', err.message);
    }
}

function onStaffAuthChanged() {
    const pane = document.getElementById('pills-staff');
    if (pane && !pane.classList.contains('d-none')) {
        loadStaffManagement();
    }
}

async function loadStaffManagement(silent = false) {
    const gate = document.getElementById('staffAdminGate');
    const main = document.getElementById('staffMainArea');
    const isAdmin = typeof currentUser !== 'undefined' && currentUser && typeof isAdminUser === 'function' && isAdminUser(currentUser);

    if (!isAdmin) {
        gate?.classList.remove('d-none');
        main?.classList.add('d-none');
        globalStaffUsers = [];
        return;
    }

    gate?.classList.add('d-none');
    main?.classList.remove('d-none');

    try {
        const res = await apiFetch('read_users', getAuthPayload());
        if (res?.message === 'Action not found') {
            if (!silent) {
                showToast('Backend Apps Script chưa cập nhật action quản lý thành viên. Cần dán gas/GAS_Code.gs mới và Deploy lại Web App.', 'warning');
            }
            globalStaffUsers = (typeof STAFF_DIRECTORY !== 'undefined' ? STAFF_DIRECTORY : []).map(item => ({
                username: '—',
                name: item.name,
                position: item.position || '',
                role: item.role || 'User',
                email: ''
            }));
            renderStaffTable();
            return;
        }
        if (res?.status === 'error') {
            throw new Error(res.message || 'Không thể tải danh sách thành viên');
        }
        globalStaffUsers = Array.isArray(res.data) ? res.data : [];
        if (typeof syncStaffDirectory === 'function' && globalStaffUsers.length > 0) {
            syncStaffDirectory(globalStaffUsers);
            refreshAllStaffDropdowns();
        }
        renderStaffTable();
    } catch (err) {
        if (!silent) showToast('Lỗi tải danh sách nhân sự: ' + err.message, 'danger');
    }
}

function getFilteredStaffUsers() {
    const search = (document.getElementById('staffSearchInput')?.value || '').trim().toLowerCase();
    const roleFilter = document.getElementById('staffRoleFilter')?.value || '';
    return (globalStaffUsers || []).filter(u => {
        if (roleFilter && String(u.role) !== roleFilter) return false;
        if (search) {
            const hay = [u.username, u.name, u.position, u.email, u.role].join(' ').toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });
}

function renderStaffTable() {
    const totalEl = document.getElementById('staffStatTotal');
    const adminEl = document.getElementById('staffStatAdmin');
    const userEl = document.getElementById('staffStatUser');

    const total = globalStaffUsers.length;
    const admins = globalStaffUsers.filter(u => String(u.role).trim() === 'Admin').length;
    const users = total - admins;

    if (typeof animateCounter === 'function') {
        animateCounter(totalEl, total);
        animateCounter(adminEl, admins);
        animateCounter(userEl, users);
    }

    const tbody = document.getElementById('staffBody');
    if (!tbody) return;

    const rows = getFilteredStaffUsers();
    if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-5">
            <i class="bi bi-people fs-1 d-block mb-2 opacity-25"></i>Chưa có thành viên nào</td></tr>`;
        return;
    }

    const currentUsername = String(currentUser?.username || '').trim().toLowerCase();

    tbody.innerHTML = rows.map((u, idx) => {
        const isSelf = u.username !== '—' && u.username.toLowerCase() === currentUsername;
        const isRowAdmin = String(u.role).trim() === 'Admin';
        const roleBadge = isRowAdmin
            ? '<span class="status-badge bg-signed">Admin</span>'
            : '<span class="status-badge bg-doing">Thành viên</span>';
        const canEditServer = u.username && u.username !== '—';
        const escFn = typeof escapeHtml === 'function' ? escapeHtml : (v => String(v ?? ''));
        const attrFn = typeof escapeAttr === 'function' ? escapeAttr : escFn;
        const argFn = typeof jsArg === 'function' ? jsArg : (v => JSON.stringify(String(v ?? '')));

        const rawSigUrl = String(u.signatureDataUrl || '').trim();
        const safeSigDataUrl = /^data:image\/[a-z0-9+.-]+;base64,[a-z0-9+/=]+$/i.test(rawSigUrl) ? rawSigUrl : '';
        const hasSig = !!(u.hasSignature || safeSigDataUrl || u.signatureFileUrl);
        let sigCellHtml = '<span class="text-muted small">—</span>';
        if (isRowAdmin) {
            if (safeSigDataUrl) {
                sigCellHtml = `<div class="d-inline-flex align-items-center gap-1">
                    <img src="${attrFn(safeSigDataUrl)}" alt="Chữ ký" style="max-height:24px;max-width:70px;object-fit:contain;border:1px solid #e2e8f0;border-radius:4px;background:#fff;padding:1px">
                    <span class="badge bg-success-subtle text-success border border-success-subtle">Đã cài</span>
                </div>`;
            } else if (hasSig) {
                sigCellHtml = '<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="bi bi-check-circle me-1"></i>Đã cài</span>';
            } else {
                sigCellHtml = '<span class="badge bg-warning-subtle text-dark border border-warning-subtle">Chưa cài</span>';
            }
        }

        return `<tr class="fade-in" style="animation-delay:${idx * 20}ms">
            <td class="fw-bold text-center" style="color:var(--text-light)">${idx + 1}</td>
            <td><code>${escFn(u.username)}</code>${isSelf ? ' <span class="badge bg-info text-dark ms-1">Bạn</span>' : ''}</td>
            <td class="fw-semibold">${escFn(u.name)}</td>
            <td>${u.position ? `<span class="badge bg-light text-dark border">${escFn(u.position)}</span>` : '<span class="text-muted small">—</span>'}</td>
            <td>${roleBadge}</td>
            <td class="small text-muted">${escFn(u.email || '—')}</td>
            <td>${sigCellHtml}</td>
            <td class="text-end">
                <div class="d-inline-flex gap-1">
                    <button type="button" class="btn btn-sm btn-outline-primary" ${canEditServer ? '' : 'disabled'} title="Sửa thành viên" onclick="openStaffModal(${argFn(u.username)})">
                        <i class="bi bi-pencil-square"></i>
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger" ${(!canEditServer || isSelf) ? 'disabled' : ''} title="Xóa thành viên" onclick="deleteStaffMember(${argFn(u.username)}, ${argFn(u.name)})">
                        <i class="bi bi-trash3"></i>
                    </button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function populatePositionSuggestionsDatalist() {
    const dl = document.getElementById('positionSuggestionsList');
    if (!dl) return;
    const suggestions = typeof POSITION_SUGGESTIONS !== 'undefined' ? POSITION_SUGGESTIONS : [];
    const dynamicPositions = (globalStaffUsers || []).map(u => u.position).filter(Boolean);
    const merged = [...new Set([...suggestions, ...dynamicPositions])];
    const escFn = typeof escapeAttr === 'function' ? escapeAttr : (v => String(v ?? ''));
    dl.innerHTML = merged.map(p => `<option value="${escFn(p)}">`).join('');
}

function toggleStaffSignatureField() {
    const section = document.getElementById('staffSignatureSection');
    const roleSelect = document.querySelector('#staffForm select[name="role"]');
    if (!section || !roleSelect) return;
    const isAdminRole = String(roleSelect.value || '').trim() === 'Admin';
    section.classList.toggle('d-none', !isAdminRole);
}

function renderStaffModalSignaturePreview() {
    const box = document.getElementById('staffSignaturePreviewBox');
    const img = document.getElementById('staffSignaturePreviewImg');
    const empty = document.getElementById('staffSignatureEmptyHint');
    const clearBtn = document.getElementById('btnClearStaffSignature');
    if (!box || !img) return;

    const dataUrl = staffModalSignatureState.dataUrl || '';
    const hasServerOnly = !dataUrl && staffModalSignatureState.hasExistingServerSig && !staffModalSignatureState.clearSignature;

    if (dataUrl) {
        img.src = dataUrl;
        box.classList.remove('d-none');
        if (empty) empty.classList.add('d-none');
        if (clearBtn) clearBtn.classList.remove('d-none');
    } else {
        img.src = '';
        box.classList.add('d-none');
        if (empty) {
            empty.classList.remove('d-none');
            empty.textContent = hasServerOnly
                ? 'Admin này đã lưu chữ ký trên Google Drive. Tải ảnh mới nếu muốn thay hoặc bấm Xóa chữ ký.'
                : 'Chưa cài chữ ký. Có thể tải lên ngay để Admin này ký biên bản 1 chạm.';
        }
        if (clearBtn) clearBtn.classList.toggle('d-none', !hasServerOnly);
    }
}

function handleStaffSignatureUpload(input) {
    const file = input?.files?.[0];
    if (!file) return;
    const removeBg = document.getElementById('staffSignatureRemoveBgCheckbox')?.checked ?? true;
    if (typeof readSignatureFileAsProcessedDataUrl === 'function') {
        readSignatureFileAsProcessedDataUrl(file, removeBg, (processed, img) => {
            staffModalSignatureState.rawImage = img;
            staffModalSignatureState.dataUrl = processed;
            staffModalSignatureState.clearSignature = false;
            renderStaffModalSignaturePreview();
        });
    }
}

function reprocessStaffSignatureBg() {
    if (!staffModalSignatureState.rawImage || typeof processLoadedSignatureImage !== 'function') return;
    const removeBg = document.getElementById('staffSignatureRemoveBgCheckbox')?.checked ?? true;
    staffModalSignatureState.dataUrl = processLoadedSignatureImage(staffModalSignatureState.rawImage, removeBg);
    staffModalSignatureState.clearSignature = false;
    renderStaffModalSignaturePreview();
}

function clearStaffModalSignature() {
    staffModalSignatureState.dataUrl = '';
    staffModalSignatureState.rawImage = null;
    staffModalSignatureState.hasExistingServerSig = false;
    staffModalSignatureState.clearSignature = true;
    const sigInput = document.getElementById('staffSignatureInput');
    if (sigInput) sigInput.value = '';
    renderStaffModalSignaturePreview();
}

function openStaffModal(username = null) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền quản lý thành viên!', 'warning');
    }

    const form = document.getElementById('staffForm');
    form?.reset();
    populatePositionSuggestionsDatalist();

    const label = document.getElementById('staffModalLabel');
    const pinInput = document.getElementById('staffPinInput');
    const pinHint = document.getElementById('staffPinHint');
    const origInput = document.getElementById('staffOriginalUsername');
    const sigInput = document.getElementById('staffSignatureInput');
    if (sigInput) sigInput.value = '';

    if (username) {
        const user = globalStaffUsers.find(u => u.username === username);
        if (!user) return showToast('Không tìm thấy thành viên!', 'warning');
        if (label) label.textContent = `Sửa thành viên: ${user.name}`;
        if (origInput) origInput.value = user.username;
        form.elements['username'].value = user.username;
        form.elements['name'].value = user.name || '';
        form.elements['position'].value = user.position || '';
        form.elements['role'].value = user.role === 'Admin' ? 'Admin' : 'User';
        form.elements['email'].value = user.email || '';
        if (pinInput) {
            pinInput.value = '';
            pinInput.required = false;
            pinInput.placeholder = 'Để trống nếu giữ nguyên mã PIN cũ';
        }
        if (pinHint) pinHint.textContent = '(Để trống nếu không đổi PIN)';
        staffModalSignatureState = {
            dataUrl: String(user.signatureDataUrl || '').trim(),
            hasExistingServerSig: !!(user.hasSignature || user.signatureFileUrl),
            clearSignature: false,
            rawImage: null,
        };
    } else {
        if (label) label.textContent = 'Thêm thành viên mới';
        if (origInput) origInput.value = '';
        form.elements['role'].value = 'User';
        if (pinInput) {
            pinInput.value = '';
            pinInput.required = true;
            pinInput.placeholder = 'Nhập mã PIN đăng nhập...';
        }
        if (pinHint) pinHint.textContent = '*';
        staffModalSignatureState = {
            dataUrl: '',
            hasExistingServerSig: false,
            clearSignature: false,
            rawImage: null,
        };
    }

    toggleStaffSignatureField();
    renderStaffModalSignaturePreview();
    new bootstrap.Modal(document.getElementById('staffModal')).show();
}

async function submitStaffMember(btn) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền lưu thành viên!', 'warning');
    }

    const form = document.getElementById('staffForm');
    const originalUsername = (document.getElementById('staffOriginalUsername')?.value || '').trim();
    const newUsername = (form.elements['username']?.value || '').trim();
    const pin = (form.elements['pin']?.value || '').trim();
    const rawName = (form.elements['name']?.value || '').trim();
    const position = (form.elements['position']?.value || '').trim();
    const role = form.elements['role']?.value || 'User';
    const email = (form.elements['email']?.value || '').trim();

    const cleanName = typeof splitStaffNameAndPosition === 'function'
        ? splitStaffNameAndPosition(rawName, position).name
        : rawName;

    if (!newUsername || !cleanName) {
        return showToast('Vui lòng nhập Tên đăng nhập và Họ và tên!', 'warning');
    }
    if (!originalUsername && !pin) {
        return showToast('Vui lòng nhập Mã PIN cho thành viên mới!', 'warning');
    }

    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);
    try {
        const action = originalUsername ? 'update_user' : 'add_user';
        const payload = {
            ...getAuthPayload(),
            originalUsername,
            newUsername,
            pin,
            name: cleanName,
            position,
            role,
            email,
        };
        if (role === 'Admin' && staffModalSignatureState.dataUrl) {
            payload.signatureDataUrl = staffModalSignatureState.dataUrl;
        } else if (staffModalSignatureState.clearSignature || role !== 'Admin') {
            payload.clearSignature = true;
        }

        const res = await apiFetch(action, payload);
        if (res?.message === 'Action not found') {
            throw new Error('Backend Apps Script chưa deploy action quản lý thành viên.');
        }
        if (res?.status === 'error') throw new Error(res.message || 'Không thể lưu thành viên');

        const curUname = String(currentUser?.username || '').trim().toLowerCase();
        if (curUname && (newUsername.toLowerCase() === curUname || originalUsername.toLowerCase() === curUname)) {
            if (typeof updateCurrentUserSignatureState === 'function') {
                if (payload.clearSignature) {
                    updateCurrentUserSignatureState(null);
                } else if (res?.signature || payload.signatureDataUrl) {
                    updateCurrentUserSignatureState(res?.signature || { dataUrl: payload.signatureDataUrl });
                }
            }
        }

        showToast(res.message || 'Đã lưu thành viên!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('staffModal'))?.hide();
        await loadStaffManagement(true);
        await loadStaffDirectory(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            setBtnLoading(btn, false, '<i class="bi bi-save me-1"></i>Lưu thành viên');
        }
    }
}

async function deleteStaffMember(username, name) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền xóa thành viên!', 'warning');
    }
    if (!username || username === '—') return;
    const ok = typeof appConfirm === 'function'
        ? await appConfirm(`Bạn chắc chắn muốn xóa thành viên "${name}" (${username})?`, { title: 'Xóa thành viên', confirmText: 'Xóa', variant: 'danger' })
        : confirm(`Bạn chắc chắn muốn xóa thành viên "${name}" (${username})?`);
    if (!ok) return;

    try {
        const res = await apiFetch('delete_user', {
            ...getAuthPayload(),
            targetUsername: username,
        });
        if (res?.message === 'Action not found') {
            throw new Error('Backend Apps Script chưa deploy action delete_user.');
        }
        if (res?.status === 'error') throw new Error(res.message || 'Không thể xóa thành viên');
        showToast(res.message || 'Đã xóa thành viên!', 'success');
        await loadStaffManagement(true);
        await loadStaffDirectory(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    }
}

function exportStaffSection(format) {
    const list = getFilteredStaffUsers();
    const stamp = new Date().toISOString().slice(0, 10);
    const headers = ['STT', 'Tên đăng nhập', 'Họ và tên', 'Chức vụ', 'Vai trò', 'Email', 'Chữ ký'];
    const rows = list.map((u, idx) => [
        idx + 1,
        u.username || '',
        u.name || '',
        u.position || '',
        u.role === 'Admin' ? 'Admin' : 'Thành viên',
        u.email || '',
        u.role === 'Admin'
            ? ((u.hasSignature || u.signatureDataUrl || u.signatureFileUrl) ? 'Đã cài chữ ký' : 'Chưa cài')
            : '—'
    ]);

    if (format === 'xlsx') {
        return exportXlsxSheets(`DanhSachNhanSu_${stamp}.xlsx`, [
            { name: 'NhanSu', rows: rowsToObjectArray(headers, rows) }
        ]);
    }
    if (format === 'csv') {
        return exportCsvFile(`DanhSachNhanSu_${stamp}.csv`, headers, rows);
    }
    if (format === 'json') {
        return exportJsonFile(`DanhSachNhanSu_${stamp}.json`, { exportedAt: new Date().toISOString(), items: list });
    }
    const bodyHtml = `
        <h2 style="text-align:center">Danh sách thành viên Khoa Dược - VT - TBYT</h2>
        <p style="text-align:center;color:#475569">Ngày xuất: ${escapeExportHtml(new Date().toLocaleDateString('vi-VN'))} | Tổng số: ${rows.length} thành viên</p>
        ${buildHtmlTable(headers, rows)}
    `;
    if (format === 'doc') {
        return exportWordHtmlFile(`DanhSachNhanSu_${stamp}.doc`, 'Danh sách thành viên Khoa Dược', bodyHtml);
    }
    if (format === 'pdf') {
        return openPrintPdfView('Danh sách thành viên Khoa Dược', bodyHtml);
    }
}
