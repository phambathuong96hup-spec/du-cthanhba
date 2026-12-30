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
    if (typeof populateGroupSelect === 'function') populateGroupSelect();
    if (typeof populateAssigneeCheckboxes === 'function') populateAssigneeCheckboxes();
    if (typeof populateAppendixGroupFilter === 'function') populateAppendixGroupFilter();
    populateStaffGroupFilter();
}

async function loadGroupsDirectory(silent = true) {
    try {
        const res = await apiFetch('read_groups', {});
        const validGroups = Array.isArray(res?.data)
            ? res.data.filter(item => item && typeof item === 'object' && !Array.isArray(item) && item.name)
            : [];
        if (res?.status === 'success' && validGroups.length > 0) {
            if (typeof syncGroupsDirectory === 'function') {
                syncGroupsDirectory(validGroups);
                refreshAllStaffDropdowns();
            }
        } else if (res?.message === 'Action not found' && !silent) {
            showToast('Apps Script chưa cập nhật chức năng Phân nhóm (Các tổ). Đang hiển thị danh mục tổ chuẩn mặc định.', 'warning');
        }
    } catch (err) {
        if (!silent) showToast('Lỗi tải danh mục tổ: ' + err.message, 'danger');
    }
    renderGroupsGrid();
    updateStaffSubtabCounts();
}

function updateStaffSubtabCounts() {
    const mEl = document.getElementById('staffSubtabMemberCount');
    const gEl = document.getElementById('staffSubtabGroupCount');
    if (mEl) mEl.textContent = String(globalStaffUsers.length || (typeof ALL_STAFF !== 'undefined' ? ALL_STAFF.length : 0));
    if (gEl) gEl.textContent = String(typeof GROUPS_DIRECTORY !== 'undefined' ? GROUPS_DIRECTORY.length : 0);
}

function switchStaffSubtab(tab) {
    const isGroups = tab === 'groups';
    document.getElementById('staffMembersPane')?.classList.toggle('d-none', isGroups);
    document.getElementById('staffGroupsPane')?.classList.toggle('d-none', !isGroups);
    document.getElementById('btnSubtabMembers')?.classList.toggle('active', !isGroups);
    document.getElementById('btnSubtabGroups')?.classList.toggle('active', isGroups);
    if (isGroups) {
        renderGroupsGrid();
    }
}

function populateStaffGroupFilter() {
    const sel = document.getElementById('staffGroupFilter');
    if (!sel) return;
    const prev = sel.value;
    const groups = typeof GROUP_LIST !== 'undefined' ? GROUP_LIST : [];
    sel.innerHTML = '<option value="">Tất cả các tổ</option><option value="__UNASSIGNED__">Chưa phân tổ</option>';
    groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g;
        opt.textContent = g;
        sel.appendChild(opt);
    });
    if (prev) sel.value = prev;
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
        await loadGroupsDirectory(true);
        renderStaffTable();
        updateStaffSubtabCounts();
    } catch (err) {
        if (!silent) showToast('Lỗi tải danh sách nhân sự: ' + err.message, 'danger');
    }
}

function getFilteredStaffUsers() {
    const search = (document.getElementById('staffSearchInput')?.value || '').trim().toLowerCase();
    const roleFilter = document.getElementById('staffRoleFilter')?.value || '';
    const groupFilter = document.getElementById('staffGroupFilter')?.value || '';
    return (globalStaffUsers || []).filter(u => {
        if (roleFilter && String(u.role) !== roleFilter) return false;
        const userGroups = typeof getStaffGroups === 'function'
            ? getStaffGroups(u.name)
            : (Array.isArray(u.groups) ? u.groups : []);
        if (groupFilter === '__UNASSIGNED__' && userGroups.length > 0) return false;
        if (groupFilter && groupFilter !== '__UNASSIGNED__' && !userGroups.includes(groupFilter)) return false;
        if (search) {
            const hay = [u.username, u.name, u.position, u.email, u.role, userGroups.join(' ')].join(' ').toLowerCase();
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
    updateStaffSubtabCounts();

    const rows = getFilteredStaffUsers();
    if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-5">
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

        const userGroups = typeof getStaffGroups === 'function'
            ? getStaffGroups(u.name)
            : (Array.isArray(u.groups) ? u.groups : []);
        const groupsHtml = userGroups.length > 0
            ? userGroups.map(g => `<span class="staff-group-pill">${escFn(g)}</span>`).join('')
            : '<span class="text-muted small">Chưa phân tổ</span>';

        return `<tr class="fade-in" style="animation-delay:${idx * 20}ms">
            <td class="fw-bold text-center" style="color:var(--text-light)">${idx + 1}</td>
            <td><code>${escFn(u.username)}</code>${isSelf ? ' <span class="badge bg-info text-dark ms-1">Bạn</span>' : ''}</td>
            <td class="fw-semibold">${escFn(u.name)}</td>
            <td>${u.position ? `<span class="badge bg-light text-dark border">${escFn(u.position)}</span>` : '<span class="text-muted small">—</span>'}</td>
            <td>${groupsHtml}</td>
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

function populateStaffGroupCheckboxes(selectedGroups = []) {
    const wrap = document.getElementById('staffGroupsCheckboxes');
    if (!wrap) return;
    const groups = typeof GROUP_LIST !== 'undefined' ? GROUP_LIST : [];
    const normSel = selectedGroups.map(g => (typeof normalizeGroupName === 'function' ? normalizeGroupName(g) : g));
    wrap.innerHTML = groups.map((g, idx) => {
        const checked = normSel.includes(g) ? 'checked' : '';
        return `<label class="group-chip-option" for="staffGrpChk_${idx}">
            <input type="checkbox" class="form-check-input m-0" id="staffGrpChk_${idx}" value="${escapeAttr(g)}" ${checked}>
            <span>${escapeHtml(g)}</span>
        </label>`;
    }).join('');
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
        const currentGroups = typeof getStaffGroups === 'function' ? getStaffGroups(user.name) : (user.groups || []);
        populateStaffGroupCheckboxes(currentGroups);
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
        populateStaffGroupCheckboxes([]);
    }

    toggleStaffSignatureField();
    renderStaffModalSignaturePreview();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('staffModal')).show();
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

    const selectedGroups = [...document.querySelectorAll('#staffGroupsCheckboxes input[type="checkbox"]:checked')].map(el => el.value);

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
            groups: selectedGroups,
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

/* ═══════════════════════════════════════════
   ADMIN GROUP MANAGEMENT (PHÂN NHÓM CÁC TỔ)
   ═══════════════════════════════════════════ */
function renderGroupsGrid() {
    const container = document.getElementById('groupsGridContainer');
    if (!container) return;
    const search = (document.getElementById('groupSearchInput')?.value || '').trim().toLowerCase();
    const groups = (typeof GROUPS_DIRECTORY !== 'undefined' ? GROUPS_DIRECTORY : []).filter(g => {
        if (!search) return true;
        const members = typeof getGroupMembers === 'function' ? getGroupMembers(g.name) : (g.members || []);
        const hay = [g.name, g.leader, g.description, members.join(' ')].join(' ').toLowerCase();
        return hay.includes(search);
    });

    if (groups.length === 0) {
        container.innerHTML = `<div class="card-modern p-5 text-center text-muted" style="grid-column:1/-1">
            <i class="bi bi-diagram-3 fs-1 d-block mb-2 opacity-25"></i>Chưa có tổ nào khớp tìm kiếm</div>`;
        return;
    }

    container.innerHTML = groups.map((g, idx) => {
        const members = typeof getGroupMembers === 'function' ? getGroupMembers(g.name) : (g.members || []);
        const memberHtml = members.length > 0
            ? members.map(m => {
                const isLeader = g.leader && m.toLowerCase() === g.leader.toLowerCase();
                return `<span class="group-member-chip ${isLeader ? 'is-leader' : ''}">
                    ${isLeader ? '<i class="bi bi-star-fill"></i>' : '<i class="bi bi-person"></i>'}
                    ${escapeHtml(m)}
                </span>`;
            }).join('')
            : '<span class="text-muted small fst-italic">Chưa phân công thành viên</span>';

        return `<article class="group-card fade-in" style="animation-delay:${idx * 25}ms">
            <div class="group-card-head">
                <div class="group-card-title">
                    <span class="group-card-icon"><i class="bi bi-diagram-3-fill"></i></span>
                    <div>
                        <div>${escapeHtml(g.name)}</div>
                        <div class="text-muted fw-normal" style="font-size:0.74rem">${members.length} thành viên${g.leader ? ` · Tổ trưởng: ${escapeHtml(g.leader)}` : ''}</div>
                    </div>
                </div>
                <div class="d-inline-flex gap-1">
                    <button type="button" class="btn btn-sm btn-outline-primary" title="Sửa tổ &amp; phân thành viên" onclick="openGroupModal(${jsArg(g.id)})">
                        <i class="bi bi-pencil-square"></i>
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-danger" title="Xóa tổ" onclick="deleteGroup(${jsArg(g.id)}, ${jsArg(g.name)})">
                        <i class="bi bi-trash3"></i>
                    </button>
                </div>
            </div>
            ${g.description ? `<div class="small text-muted">${escapeHtml(g.description)}</div>` : ''}
            <div class="group-member-chips">${memberHtml}</div>
        </article>`;
    }).join('');
}

function updateGroupMemberSelectedCount() {
    const count = document.querySelectorAll('#groupMembersCheckboxes input[type="checkbox"]:checked').length;
    const el = document.getElementById('groupMemberSelectedCount');
    if (el) el.textContent = String(count);
}

function toggleAllGroupMemberCheckboxes(checked) {
    document.querySelectorAll('#groupMembersCheckboxes input[type="checkbox"]').forEach(chk => {
        chk.checked = !!checked;
    });
    updateGroupMemberSelectedCount();
}

function openGroupModal(groupId = null) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền phân nhóm (các tổ)!', 'warning');
    }
    const form = document.getElementById('groupForm');
    form?.reset();

    const grp = groupId && typeof GROUPS_DIRECTORY !== 'undefined'
        ? GROUPS_DIRECTORY.find(g => String(g.id) === String(groupId))
        : null;

    const label = document.getElementById('groupModalLabel');
    const editId = document.getElementById('groupEditId');
    const nameInput = document.getElementById('groupNameInput');
    const leaderSelect = document.getElementById('groupLeaderSelect');
    const descInput = document.getElementById('groupDescInput');
    const membersWrap = document.getElementById('groupMembersCheckboxes');

    const staffList = [...new Set(typeof ALL_STAFF !== 'undefined' ? ALL_STAFF : [])].sort((a, b) => a.localeCompare(b, 'vi'));
    if (leaderSelect) {
        leaderSelect.innerHTML = '<option value="">-- Chưa chọn tổ trưởng --</option>' +
            staffList.map(name => `<option value="${escapeAttr(name)}">${escapeHtml(name)}</option>`).join('');
    }

    const currentMembers = grp
        ? (typeof getGroupMembers === 'function' ? getGroupMembers(grp.name) : (grp.members || []))
        : [];
    const normSet = new Set(currentMembers.map(m => m.toLowerCase()));

    if (membersWrap) {
        membersWrap.innerHTML = staffList.map((name, idx) => {
            const pos = typeof getStaffPosition === 'function' ? getStaffPosition(name) : '';
            const checked = normSet.has(name.toLowerCase()) ? 'checked' : '';
            return `<label class="group-member-option" for="grpMemChk_${idx}">
                <input type="checkbox" class="form-check-input m-0" id="grpMemChk_${idx}" value="${escapeAttr(name)}" ${checked} onchange="updateGroupMemberSelectedCount()">
                <div class="min-w-0">
                    <div class="fw-semibold text-truncate">${escapeHtml(name)}</div>
                    ${pos ? `<div class="text-muted" style="font-size:0.7rem">${escapeHtml(pos)}</div>` : ''}
                </div>
            </label>`;
        }).join('');
    }

    if (grp) {
        if (label) label.textContent = `Phân nhóm: ${grp.name}`;
        if (editId) editId.value = grp.id || '';
        if (nameInput) nameInput.value = grp.name || '';
        if (leaderSelect) leaderSelect.value = grp.leader || '';
        if (descInput) descInput.value = grp.description || '';
    } else {
        if (label) label.textContent = 'Tạo tổ mới & phân công thành viên';
        if (editId) editId.value = '';
    }

    updateGroupMemberSelectedCount();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('groupModal')).show();
}

async function submitGroupForm(btn) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền phân nhóm!', 'warning');
    }
    const id = (document.getElementById('groupEditId')?.value || '').trim();
    const name = (document.getElementById('groupNameInput')?.value || '').trim();
    const leader = (document.getElementById('groupLeaderSelect')?.value || '').trim();
    const description = (document.getElementById('groupDescInput')?.value || '').trim();
    const members = [...document.querySelectorAll('#groupMembersCheckboxes input[type="checkbox"]:checked')].map(el => el.value);
    if (leader && !members.includes(leader)) members.unshift(leader);

    if (!name) return showToast('Vui lòng nhập tên tổ!', 'warning');

    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);
    try {
        const res = await apiFetch('save_group', {
            ...getAuthPayload(),
            id,
            name,
            leader,
            members,
            description,
        });
        if (res?.message === 'Action not found') {
            throw new Error('Backend Apps Script chưa cập nhật chức năng Phân nhóm (Các tổ). Vui lòng dán gas/GAS_Code.gs mới và Deploy lại Web App.');
        }
        if (res?.status === 'error') throw new Error(res.message || 'Không thể lưu tổ');

        showToast(res.message || `Đã lưu tổ "${name}"!`, 'success');
        bootstrap.Modal.getInstance(document.getElementById('groupModal'))?.hide();
        await loadGroupsDirectory(true);
        await loadStaffManagement(true);
        await loadStaffDirectory(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            setBtnLoading(btn, false, '<i class="bi bi-save me-1"></i>Lưu phân nhóm');
        }
    }
}

async function deleteGroup(id, name) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền xóa tổ!', 'warning');
    }
    const ok = typeof appConfirm === 'function'
        ? await appConfirm(`Bạn chắc chắn muốn xóa "${name}"?\nCác công việc cũ vẫn giữ nguyên lịch sử, thành viên sẽ được gỡ khỏi tổ này.`, { title: 'Xóa tổ', confirmText: 'Xóa tổ', variant: 'danger' })
        : confirm(`Xóa tổ "${name}"?`);
    if (!ok) return;

    try {
        const res = await apiFetch('delete_group', { ...getAuthPayload(), id });
        if (res?.status === 'error') throw new Error(res.message || 'Không thể xóa tổ');
        showToast(res.message || `Đã xóa tổ "${name}"!`, 'success');
        await loadGroupsDirectory(true);
        await loadStaffManagement(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    }
}

function exportStaffSection(format) {
    const list = getFilteredStaffUsers();
    const stamp = new Date().toISOString().slice(0, 10);
    const headers = ['STT', 'Tên đăng nhập', 'Họ và tên', 'Chức vụ', 'Tổ trực thuộc', 'Vai trò', 'Email', 'Chữ ký'];
    const rows = list.map((u, idx) => {
        const userGroups = typeof getStaffGroups === 'function' ? getStaffGroups(u.name) : (u.groups || []);
        return [
            idx + 1,
            u.username || '',
            u.name || '',
            u.position || '',
            userGroups.join(', '),
            u.role === 'Admin' ? 'Admin' : 'Thành viên',
            u.email || '',
            u.role === 'Admin'
                ? ((u.hasSignature || u.signatureDataUrl || u.signatureFileUrl) ? 'Đã cài chữ ký' : 'Chưa cài')
                : '—'
        ];
    });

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
