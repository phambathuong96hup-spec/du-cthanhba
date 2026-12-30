/* ═══════════════════════════════════════════
   Appendices — Phụ lục giao việc cho các tổ chung (có upload file)
   ═══════════════════════════════════════════ */

let globalAppendices = [];
let editingAppendixExistingFiles = [];

const MAX_APPENDIX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB tổng dung lượng mỗi lần tải

function getAppendixMimeType(fileName) {
    const ext = String(fileName || '').split('.').pop().toLowerCase();
    const map = {
        pdf: 'application/pdf',
        doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xls: 'application/vnd.ms-excel',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ppt: 'application/vnd.ms-powerpoint',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
    };
    return map[ext] || 'application/octet-stream';
}

function getFileIconClass(fileName, mimeType = '') {
    const ext = String(fileName || '').split('.').pop().toLowerCase();
    if (ext === 'pdf' || String(mimeType).includes('pdf')) return 'bi-filetype-pdf text-danger';
    if (['doc', 'docx'].includes(ext)) return 'bi-file-earmark-word text-primary';
    if (['xls', 'xlsx', 'csv'].includes(ext)) return 'bi-file-earmark-excel text-success';
    if (['ppt', 'pptx'].includes(ext)) return 'bi-file-earmark-ppt text-warning';
    if (['jpg', 'jpeg', 'png', 'webp'].includes(ext) || String(mimeType).startsWith('image/')) return 'bi-file-earmark-image text-info';
    return 'bi-file-earmark-text text-secondary';
}

function formatFileSizeShort(bytes) {
    const n = Number(bytes || 0);
    if (!n || n <= 0) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

async function readFilesAsUploadPayloads(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return [];

    let totalSize = 0;
    for (let i = 0; i < files.length; i++) totalSize += files[i].size || 0;
    if (totalSize > MAX_APPENDIX_UPLOAD_BYTES) {
        throw new Error('Tổng dung lượng file vượt quá 10MB. Vui lòng chọn ít file hơn hoặc nén nhỏ lại.');
    }

    const payloads = [];
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = () => reject(new Error(`Không đọc được file "${file.name}"`));
            reader.readAsDataURL(file);
        });
        payloads.push({
            fileName: file.name,
            mimeType: file.type || getAppendixMimeType(file.name),
            size: file.size || 0,
            fileData: base64,
        });
    }
    return payloads;
}

function parseTaskAppendixList(rawValue) {
    if (!rawValue) return [];
    if (Array.isArray(rawValue)) return rawValue.filter(Boolean);
    const trimmed = String(rawValue).trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                return parsed
                    .map((item, idx) => ({
                        fileId: String(item?.fileId || ''),
                        name: String(item?.name || item?.fileName || `Tài liệu ${idx + 1}`),
                        mimeType: String(item?.mimeType || ''),
                        size: Number(item?.size || 0),
                        url: typeof safeExternalUrl === 'function' ? safeExternalUrl(item?.url) : String(item?.url || ''),
                    }))
                    .filter(item => item.url);
            }
        } catch (_err) { /* fallback below */ }
    }
    return trimmed
        .split('\n')
        .map(s => (typeof safeExternalUrl === 'function' ? safeExternalUrl(s) : s.trim()))
        .filter(Boolean)
        .map((url, idx) => ({ fileId: '', name: `Phụ lục ${idx + 1}`, mimeType: '', size: 0, url }));
}

function populateAppendixGroupFilter() {
    const sel = document.getElementById('appendixFilterGroup');
    if (!sel) return;
    const prev = sel.value;
    const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
    const groups = typeof GROUP_LIST !== 'undefined' ? GROUP_LIST : [];
    sel.innerHTML = `<option value="">Tất cả các tổ</option><option value="${escapeAttr(allLabel)}">${escapeHtml(allLabel)}</option>`;
    groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g;
        opt.textContent = g;
        sel.appendChild(opt);
    });
    if (prev) sel.value = prev;
}

async function loadAppendices(silent = false) {
    populateAppendixGroupFilter();
    const container = document.getElementById('appendixListContainer');
    if (!silent && container && globalAppendices.length === 0) {
        container.innerHTML = `<div class="card-modern p-4 text-center text-muted small"><div class="spinner-border spinner-border-sm text-primary me-2"></div>Đang tải phụ lục giao việc...</div>`;
    }

    try {
        const res = await apiFetch('read_appendices', {});
        if (res?.message === 'Action not found') {
            globalAppendices = [];
            renderAppendices();
            if (!silent) {
                showToast('Apps Script chưa cập nhật chức năng Phụ lục giao việc. Vui lòng dán gas/GAS_Code.gs mới và Deploy lại Web App.', 'warning');
            }
            return;
        }
        if (res?.status === 'error') throw new Error(res.message || 'Không thể tải phụ lục giao việc');
        const rawList = Array.isArray(res?.data) ? res.data : [];
        globalAppendices = rawList.filter(item => item && typeof item === 'object' && !Array.isArray(item) && ('title' in item || 'targetGroups' in item));
        renderAppendices();
    } catch (err) {
        if (!silent) {
            showToast('Lỗi tải phụ lục giao việc: ' + err.message, 'danger');
            if (container && globalAppendices.length === 0) {
                container.innerHTML = `<div class="card-modern p-5 text-center">
                    <i class="bi bi-wifi-off fs-2 text-danger d-block mb-2"></i>
                    <div class="fw-semibold mb-1">Không tải được danh sách phụ lục</div>
                    <div class="text-muted small mb-3">${escapeHtml(err.message)}</div>
                    <button type="button" class="btn btn-sm btn-primary-custom btn-rounded px-3" onclick="loadAppendices()">
                        <i class="bi bi-arrow-clockwise me-1"></i>Thử lại
                    </button>
                </div>`;
            }
        }
    }
}

function filterAppendicesData(list, { groupFilter = '', statusFilter = '', search = '' } = {}) {
    const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
    const normGroupFilter = typeof normalizeGroupName === 'function' ? normalizeGroupName(groupFilter) : groupFilter;
    const q = String(search || '').trim().toLowerCase();

    return (list || []).filter(item => {
        if (statusFilter && String(item.status || 'Active') !== statusFilter) return false;
        if (normGroupFilter) {
            const targets = (Array.isArray(item.targetGroups) ? item.targetGroups : []).map(g =>
                typeof normalizeGroupName === 'function' ? normalizeGroupName(g) : g
            );
            const isAll = targets.includes(allLabel);
            if (normGroupFilter === allLabel) {
                if (!isAll) return false;
            } else if (!isAll && !targets.includes(normGroupFilter)) {
                return false;
            }
        }
        if (q) {
            const fileNames = (item.files || []).map(f => f.name || '').join(' ');
            const hay = [item.id, item.title, item.description, (item.targetGroups || []).join(' '), item.createdBy, fileNames].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });
}

function getFilteredAppendices() {
    return filterAppendicesData(globalAppendices, {
        groupFilter: document.getElementById('appendixFilterGroup')?.value || '',
        statusFilter: document.getElementById('appendixFilterStatus')?.value || '',
        search: document.getElementById('appendixSearchInput')?.value || '',
    });
}

function getAppendixStatusBadge(status) {
    if (status === 'Completed') return '<span class="status-badge bg-done">Đã hoàn thành</span>';
    if (status === 'Archived') return '<span class="status-badge bg-draft">Lưu trữ</span>';
    return '<span class="status-badge bg-doing">Đang áp dụng</span>';
}

function renderAppendices() {
    const totalEl = document.getElementById('appendixStatTotal');
    const activeEl = document.getElementById('appendixStatActive');
    const filesEl = document.getElementById('appendixStatFiles');

    const total = globalAppendices.length;
    const active = globalAppendices.filter(a => (a.status || 'Active') === 'Active').length;
    const totalFiles = globalAppendices.reduce((sum, a) => sum + (Array.isArray(a.files) ? a.files.length : 0), 0);

    if (typeof animateCounter === 'function') {
        animateCounter(totalEl, total);
        animateCounter(activeEl, active);
        animateCounter(filesEl, totalFiles);
    }

    const container = document.getElementById('appendixListContainer');
    if (!container) return;

    const list = getFilteredAppendices();
    const isAdmin = typeof currentUser !== 'undefined' && currentUser && typeof isAdminUser === 'function' && isAdminUser(currentUser);

    if (list.length === 0) {
        container.innerHTML = `<div class="card-modern p-5 text-center text-muted" style="grid-column:1/-1">
            <i class="bi bi-folder2-open fs-1 d-block mb-2 opacity-25"></i>
            <div class="fw-semibold mb-1">Chưa có phụ lục giao việc chung nào</div>
            <div class="small">${isAdmin ? 'Bấm nút "Thêm phụ lục giao việc" để tạo mới và đính kèm file cho các tổ.' : 'Khi Admin ban hành phụ lục giao việc cho các tổ chung, danh sách và tài liệu đính kèm sẽ hiển thị tại đây.'}</div>
        </div>`;
        return;
    }

    container.innerHTML = list.map((item, idx) => {
        const groups = Array.isArray(item.targetGroups) && item.targetGroups.length > 0
            ? item.targetGroups
            : [typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)'];
        const groupChips = groups.map(g => `<span class="staff-group-pill"><i class="bi bi-diagram-3 me-1"></i>${escapeHtml(g)}</span>`).join('');

        const files = Array.isArray(item.files) ? item.files : [];
        const filesHtml = files.length > 0
            ? `<div class="d-flex flex-wrap gap-2">
                ${files.map(f => {
                    const safeUrl = typeof safeExternalUrl === 'function' ? safeExternalUrl(f.url) : '';
                    const iconCls = getFileIconClass(f.name, f.mimeType);
                    const sizeText = formatFileSizeShort(f.size);
                    if (!safeUrl) return '';
                    return `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="appendix-file-pill" title="${escapeAttr(f.name)}${sizeText ? ' (' + sizeText + ')' : ''}">
                        <i class="bi ${iconCls}"></i>
                        <span>${escapeHtml(f.name)}</span>
                        ${sizeText ? `<small class="opacity-75">${escapeHtml(sizeText)}</small>` : ''}
                        <i class="bi bi-box-arrow-up-right" style="font-size:0.68rem"></i>
                    </a>`;
                }).join('')}
               </div>`
            : '<div class="text-muted small fst-italic"><i class="bi bi-paperclip me-1"></i>Không có file đính kèm</div>';

        const dueText = item.dueDate && typeof formatDateVN === 'function' ? formatDateVN(item.dueDate) : (item.dueDate || '');
        const adminBtns = isAdmin
            ? `<div class="d-inline-flex gap-1">
                <button type="button" class="btn btn-sm btn-outline-primary" title="Sửa phụ lục" onclick="openAppendixModal(${jsArg(item.id)})"><i class="bi bi-pencil-square"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger" title="Xóa phụ lục" onclick="deleteAppendix(${jsArg(item.id)}, ${jsArg(item.title)})"><i class="bi bi-trash3"></i></button>
               </div>`
            : '';

        return `<article class="appendix-card fade-in" style="animation-delay:${idx * 25}ms">
            <div class="d-flex justify-content-between align-items-start gap-2">
                <div>
                    <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
                        ${getAppendixStatusBadge(item.status)}
                        ${dueText ? `<span class="date-badge date-week"><i class="bi bi-calendar3 me-1"></i>Hạn: ${escapeHtml(dueText)}</span>` : ''}
                    </div>
                    <h5 class="fw-bold mb-0" style="font-size:0.98rem;color:var(--text-main)">${escapeHtml(item.title)}</h5>
                    <div class="text-muted" style="font-size:0.74rem">Mã: ${escapeHtml(item.id)} · Ban hành: ${escapeHtml(item.createdBy || 'Admin')}</div>
                </div>
                ${adminBtns}
            </div>
            <div>${groupChips}</div>
            ${item.description ? `<div class="appendix-desc">${escapeHtml(item.description)}</div>` : ''}
            <div>
                <div class="small fw-bold mb-1" style="color:var(--text-secondary)"><i class="bi bi-paperclip me-1"></i>Tài liệu phụ lục (${files.length})</div>
                ${filesHtml}
            </div>
        </article>`;
    }).join('');
}

function renderAppendixGroupsPicker(selectedGroups = []) {
    const wrap = document.getElementById('appendixGroupsPicker');
    if (!wrap) return;
    const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
    const normSelected = selectedGroups.map(g => (typeof normalizeGroupName === 'function' ? normalizeGroupName(g) : g));
    const options = [allLabel, ...(typeof GROUP_LIST !== 'undefined' ? GROUP_LIST : [])];

    wrap.innerHTML = options.map((g, idx) => {
        const checked = normSelected.includes(g) ? 'checked' : '';
        return `<label class="group-chip-option" for="appGrpChk_${idx}">
            <input type="checkbox" class="form-check-input m-0" id="appGrpChk_${idx}" value="${escapeAttr(g)}" ${checked} onchange="onAppendixGroupChipToggle(this)">
            <span>${escapeHtml(g)}</span>
        </label>`;
    }).join('');
}

function onAppendixGroupChipToggle(chk) {
    const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
    const wrap = document.getElementById('appendixGroupsPicker');
    if (!wrap || !chk) return;
    const inputs = [...wrap.querySelectorAll('input[type="checkbox"]')];
    if (chk.value === allLabel && chk.checked) {
        inputs.forEach(i => { if (i.value !== allLabel) i.checked = false; });
    } else if (chk.value !== allLabel && chk.checked) {
        inputs.forEach(i => { if (i.value === allLabel) i.checked = false; });
    }
}

function selectAppendixAllGroups() {
    const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
    const wrap = document.getElementById('appendixGroupsPicker');
    if (!wrap) return;
    wrap.querySelectorAll('input[type="checkbox"]').forEach(i => {
        i.checked = i.value === allLabel;
    });
}

function renderAppendixExistingFiles() {
    const wrap = document.getElementById('appendixExistingFilesWrap');
    if (!wrap) return;
    if (editingAppendixExistingFiles.length === 0) {
        wrap.innerHTML = '';
        return;
    }
    wrap.innerHTML = `<div class="small fw-semibold mb-1 text-muted">File đã tải lên trước đó (${editingAppendixExistingFiles.length}):</div>
        <div class="d-flex flex-wrap gap-2">
            ${editingAppendixExistingFiles.map((f, idx) => `
                <span class="appendix-file-pill">
                    <i class="bi ${getFileIconClass(f.name, f.mimeType)}"></i>
                    <span>${escapeHtml(f.name)}</span>
                    <button type="button" class="appendix-file-remove" title="Gỡ file này" aria-label="Gỡ file" onclick="removeExistingAppendixFile(${idx})"><i class="bi bi-x-lg"></i></button>
                </span>
            `).join('')}
        </div>`;
}

function removeExistingAppendixFile(idx) {
    editingAppendixExistingFiles.splice(idx, 1);
    renderAppendixExistingFiles();
}

function previewAppendixSelectedFiles() {
    const input = document.getElementById('appendixFileInput');
    const preview = document.getElementById('appendixNewFilesPreview');
    const errEl = document.getElementById('appendixFileError');
    if (errEl) { errEl.textContent = ''; errEl.classList.add('d-none'); }
    if (!input || !preview) return;
    const files = Array.from(input.files || []);
    if (files.length === 0) {
        preview.innerHTML = '';
        return;
    }
    const total = files.reduce((s, f) => s + (f.size || 0), 0);
    if (total > MAX_APPENDIX_UPLOAD_BYTES && errEl) {
        errEl.textContent = `Tổng dung lượng ${formatFileSizeShort(total)} vượt quá giới hạn 10MB.`;
        errEl.classList.remove('d-none');
    }
    preview.innerHTML = files.map(f => `<div><i class="bi ${getFileIconClass(f.name, f.type)} me-1"></i>${escapeHtml(f.name)} <span class="opacity-75">(${formatFileSizeShort(f.size)})</span></div>`).join('');
}

function openAppendixModal(id = null) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền thêm/sửa phụ lục giao việc!', 'warning');
    }
    const form = document.getElementById('appendixForm');
    form?.reset();
    const fileInput = document.getElementById('appendixFileInput');
    if (fileInput) fileInput.value = '';
    const preview = document.getElementById('appendixNewFilesPreview');
    if (preview) preview.innerHTML = '';
    const errEl = document.getElementById('appendixFileError');
    if (errEl) { errEl.textContent = ''; errEl.classList.add('d-none'); }

    const label = document.getElementById('appendixModalLabel');
    const editIdEl = document.getElementById('appendixEditId');
    const titleEl = document.getElementById('appendixTitleInput');
    const dueEl = document.getElementById('appendixDueDateInput');
    const statusEl = document.getElementById('appendixStatusSelect');
    const descEl = document.getElementById('appendixDescInput');

    const record = id ? globalAppendices.find(a => String(a.id) === String(id)) : null;
    if (record) {
        if (label) label.textContent = `Chỉnh sửa phụ lục (${record.id})`;
        if (editIdEl) editIdEl.value = record.id;
        if (titleEl) titleEl.value = record.title || '';
        if (dueEl) dueEl.value = typeof toDateInputValue === 'function' ? toDateInputValue(record.dueDate) : (record.dueDate || '');
        if (statusEl) statusEl.value = record.status || 'Active';
        if (descEl) descEl.value = record.description || '';
        editingAppendixExistingFiles = (Array.isArray(record.files) ? record.files : []).map(f => ({ ...f }));
        renderAppendixGroupsPicker(record.targetGroups || []);
    } else {
        const allLabel = typeof ALL_GROUPS_LABEL !== 'undefined' ? ALL_GROUPS_LABEL : 'Toàn khoa (Các tổ chung)';
        if (label) label.textContent = 'Thêm phụ lục giao việc cho các tổ chung';
        if (editIdEl) editIdEl.value = '';
        if (statusEl) statusEl.value = 'Active';
        editingAppendixExistingFiles = [];
        renderAppendixGroupsPicker([allLabel]);
    }

    renderAppendixExistingFiles();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('appendixModal')).show();
}

async function submitAppendixForm(btn) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền lưu phụ lục giao việc!', 'warning');
    }
    const id = document.getElementById('appendixEditId')?.value || '';
    const title = (document.getElementById('appendixTitleInput')?.value || '').trim();
    const dueDate = document.getElementById('appendixDueDateInput')?.value || '';
    const status = document.getElementById('appendixStatusSelect')?.value || 'Active';
    const description = document.getElementById('appendixDescInput')?.value || '';
    const selectedGroups = [...document.querySelectorAll('#appendixGroupsPicker input[type="checkbox"]:checked')].map(el => el.value);

    if (!title) return showToast('Vui lòng nhập tiêu đề phụ lục!', 'warning');
    if (selectedGroups.length === 0) return showToast('Vui lòng chọn ít nhất 1 tổ hoặc Toàn khoa!', 'warning');

    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);
    try {
        const fileInput = document.getElementById('appendixFileInput');
        const newFiles = await readFilesAsUploadPayloads(fileInput?.files || []);

        const res = await apiFetch('save_appendix', {
            ...getAuthPayload(),
            id,
            title,
            targetGroups: selectedGroups,
            dueDate,
            status,
            description,
            existingFiles: editingAppendixExistingFiles,
            files: newFiles,
        }, 60000);

        if (res?.message === 'Action not found') {
            throw new Error('Backend Apps Script chưa cập nhật chức năng Phụ lục giao việc. Vui lòng dán gas/GAS_Code.gs mới và Deploy lại Web App.');
        }
        if (res?.status === 'error') throw new Error(res.message || 'Không thể lưu phụ lục giao việc');

        showToast(res.message || 'Đã lưu phụ lục giao việc!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('appendixModal'))?.hide();
        await loadAppendices(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            setBtnLoading(btn, false, '<i class="bi bi-cloud-check-fill me-1"></i>Lưu phụ lục &amp; Tải file');
        }
    }
}

async function deleteAppendix(id, title) {
    if (!currentUser || typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền xóa phụ lục!', 'warning');
    }
    const ok = typeof appConfirm === 'function'
        ? await appConfirm(`Xóa phụ lục giao việc "${title || id}" cùng các file đính kèm?`, { title: 'Xóa phụ lục giao việc', confirmText: 'Xóa', variant: 'danger' })
        : confirm(`Xóa phụ lục "${title || id}"?`);
    if (!ok) return;

    try {
        const res = await apiFetch('delete_appendix', { ...getAuthPayload(), id });
        if (res?.status === 'error') throw new Error(res.message || 'Không thể xóa phụ lục');
        showToast(res.message || 'Đã xóa phụ lục giao việc!', 'success');
        await loadAppendices(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    }
}

function exportAppendicesList(format) {
    const list = getFilteredAppendices();
    const stamp = new Date().toISOString().slice(0, 10);
    const headers = ['STT', 'Mã phụ lục', 'Tiêu đề', 'Các tổ áp dụng', 'Hạn thực hiện', 'Trạng thái', 'Nội dung', 'File đính kèm', 'Người ban hành'];
    const rows = list.map((a, idx) => [
        idx + 1,
        a.id || '',
        a.title || '',
        (a.targetGroups || []).join(', '),
        a.dueDate && typeof formatDateVN === 'function' ? formatDateVN(a.dueDate) : (a.dueDate || ''),
        a.status === 'Completed' ? 'Đã hoàn thành' : (a.status === 'Archived' ? 'Lưu trữ' : 'Đang áp dụng'),
        a.description || '',
        (a.files || []).map(f => `${f.name}: ${f.url}`).join('\n'),
        a.createdBy || '',
    ]);

    if (format === 'xlsx') {
        return exportXlsxSheets(`PhuLucGiaoViec_${stamp}.xlsx`, [{ name: 'PhuLucGiaoViec', rows: rowsToObjectArray(headers, rows) }]);
    }
    if (format === 'csv') return exportCsvFile(`PhuLucGiaoViec_${stamp}.csv`, headers, rows);
    if (format === 'json') return exportJsonFile(`PhuLucGiaoViec_${stamp}.json`, { exportedAt: new Date().toISOString(), items: list });

    const bodyHtml = `
        <h2 style="text-align:center">PHỤ LỤC GIAO VIỆC CHO CÁC TỔ CHUNG — KHOA DƯỢC</h2>
        <p style="text-align:center;color:#475569">Ngày xuất: ${escapeExportHtml(new Date().toLocaleDateString('vi-VN'))} | Tổng số: ${rows.length} phụ lục</p>
        ${buildHtmlTable(headers, rows)}
    `;
    if (format === 'doc') return exportWordHtmlFile(`PhuLucGiaoViec_${stamp}.doc`, 'Phụ lục giao việc chung Khoa Dược', bodyHtml);
    if (format === 'pdf') return openPrintPdfView('Phụ lục giao việc chung Khoa Dược', bodyHtml);
}
