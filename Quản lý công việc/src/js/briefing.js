/* ═══════════════════════════════════════════
   Briefing — Biên bản Họp Giao ban Khoa Dược - VT - TBYT
   ═══════════════════════════════════════════ */

let globalBriefings = [];
let currentBriefingDraft = null;
let signatureCanvasState = {
    canvas: null,
    ctx: null,
    drawing: false,
    hasStroke: false,
    bound: false,
    signingId: null,
    mode: 'saved',
    uploadedDataUrl: '',
    rawUploadImage: null,
    autoCleanedSavedDataUrl: '',
};

let mySignatureModalState = {
    draftDataUrl: '',
    originalDataUrl: '',
    rawImage: null,
    returnToSignId: null,
};

function createEmptyBriefingPayload(dateStr = '') {
    const todayIso = dateStr || (typeof toDateInputValue === 'function' ? toDateInputValue(new Date()) : new Date().toISOString().slice(0, 10));
    const userFullName = typeof currentUser !== 'undefined' && currentUser?.name ? currentUser.name : '';
    const userPosition = typeof currentUser !== 'undefined' && currentUser?.position
        ? currentUser.position
        : (typeof getStaffPosition === 'function' && userFullName ? getStaffPosition(userFullName) : 'Dược sĩ');
    const chairDefault = 'Nguyễn Thị Hương Giang';
    const chairPosition = (typeof getStaffPosition === 'function' ? getStaffPosition(chairDefault) : '') || 'Trưởng Khoa';
    const totalStaff = typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) ? ALL_STAFF.length : 18;

    return {
        docType: 'briefing',
        admin: {
            chairName: chairDefault,
            chairTitle: chairPosition,
            secretaryName: userFullName,
            secretaryTitle: userPosition || 'Dược sĩ',
            attendedCount: String(totalStaff),
            totalCount: String(totalStaff),
            absentCount: '0',
            absentInfo: 'Không',
            absentReason: '',
            absentEntries: [],
            invitedGuests: '',
            meetingDate: todayIso,
            location: 'Phòng giao ban Khoa Dược',
            startTime: '07:30',
            endTime: '08:00',
            durationText: '30 phút/ 1 buổi',
        },
        sections: {
            kho: {
                reporter: '',
                outOfStock: ['', '', '', ''],
                nearExpiry: ['', '', '', ''],
                other: '',
                issues: '',
                solution: '',
            },
            cungUng: {
                reporter: '',
                deliveryStatus: 'Đầy đủ, đúng hạn',
                delayedItems: '',
                shortageItems: '',
                replacementPlan: '',
                issues: '',
                solution: '',
            },
            duocLamSang: {
                reporter: '',
                sampleTotal: '',
                sampleOutpatient: '',
                sampleInpatient: '',
                topDoctor: '',
                topDepartment: '',
                adrCount: '',
                adrNationalCount: '',
                roundTotal: '',
                roundIntervened: '',
                roundAgreed: '',
                interventionContent: '',
                consultCount: '',
                bulletinCount: '',
                bulletinContent: '',
                other: '',
                issues: '',
                solution: '',
            },
            thongKe: {
                reporter: '',
                reportTiming: 'Đúng hạn',
                hisReconcile: 'Khớp',
                hisNote: '',
                catalogUpdate: '',
                inventoryNote: '',
                issues: '',
                solution: '',
            },
            nhaThuoc: {
                reporter: '',
                customerFeedback: 'Không có góp ý',
                feedbackDetail: '',
                urgentItems: '',
                nearExpiryItems: '',
                invoiceStatus: 'Đầy đủ, khớp',
                invoiceNote: '',
                issues: '',
                solution: '',
            },
            namS: {
                reporter: '',
                result: 'Đạt',
                remindTarget: '',
                issues: '',
                solution: '',
            },
            truyenThong: {
                reporter: '',
                postCount: '',
                topics: '',
                scheduleStatus: 'Đúng tiến độ',
                delayReason: '',
                nextPlan: '',
                issues: '',
                solution: '',
            },
        },
        partB: '',
        partC: '',
        conclusion: {
            general: '',
            rewards: '',
            violations: '',
        },
    };
}

function calcAbsentCountFromAttendance(attendedCount, totalCount) {
    const att = parseInt(String(attendedCount ?? '').trim(), 10);
    const tot = parseInt(String(totalCount ?? '').trim(), 10);
    if (!Number.isFinite(att) || !Number.isFinite(tot) || tot < 0 || att < 0) return 0;
    return Math.max(0, tot - att);
}

function normalizeAbsentEntries(adm) {
    const raw = adm && typeof adm === 'object' ? adm : {};
    const expected = calcAbsentCountFromAttendance(raw.attendedCount, raw.totalCount);

    let list = [];
    if (Array.isArray(raw.absentEntries)) {
        list = raw.absentEntries.map(item => ({
            name: String(item?.name ?? '').trim(),
            reason: String(item?.reason ?? '').trim(),
        }));
    } else {
        const legacyInfo = String(raw.absentInfo ?? '').trim();
        const legacyReason = String(raw.absentReason ?? '').trim();
        const hasLegacyInfo = legacyInfo && legacyInfo.toLowerCase() !== 'không' && legacyInfo !== '0' && legacyInfo !== '—';
        if (hasLegacyInfo || legacyReason) {
            const names = hasLegacyInfo ? legacyInfo.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean) : [];
            const reasons = legacyReason ? legacyReason.split(/[;\n]+/).map(s => s.trim()).filter(Boolean) : [];
            const count = Math.max(names.length, reasons.length, expected);
            for (let i = 0; i < count; i++) {
                list.push({
                    name: names[i] || '',
                    reason: reasons[i] || (reasons.length === 1 && count > 1 ? reasons[0] : ''),
                });
            }
        }
    }

    while (list.length < expected) {
        list.push({ name: '', reason: '' });
    }
    return list;
}

function summarizeAbsentEntries(entries) {
    const list = Array.isArray(entries) ? entries : [];
    if (list.length === 0) {
        return { absentCount: '0', absentInfo: 'Không', absentReason: '' };
    }
    const named = list.map(e => String(e?.name || '').trim()).filter(Boolean);
    const reasonParts = list.map((e, idx) => {
        const n = String(e?.name || '').trim();
        const r = String(e?.reason || '').trim();
        if (n && r) return `${n} (${r})`;
        if (r) return `#${idx + 1}: ${r}`;
        return '';
    }).filter(Boolean);

    const absentInfo = named.length > 0
        ? `${list.length} đ/c: ${named.join(', ')}`
        : `${list.length} đ/c`;
    return {
        absentCount: String(list.length),
        absentInfo,
        absentReason: reasonParts.join('; '),
    };
}

function formatBriefingAbsentHtml(adm) {
    const entries = Array.isArray(adm?.absentEntries) ? adm.absentEntries : [];
    if (entries.length === 0) {
        return `- Vắng: ${escB(adm?.absentInfo || 'Không')}<br>- Lý do: ${escB(adm?.absentReason || '—')}`;
    }
    const lines = entries.map((item, idx) => {
        const name = String(item?.name || '').trim();
        const reason = String(item?.reason || '').trim();
        const namePart = name ? `<b>${escB(name)}</b>` : `<i>Người vắng #${idx + 1}</i>`;
        const reasonPart = reason ? ` — ${escB(reason)}` : '';
        return `<div style="margin-top:2px">${idx + 1}. ${namePart}${reasonPart}</div>`;
    }).join('');
    return `- Vắng: <b>${entries.length}</b> đồng chí${lines}`;
}

function getBriefingDocType(recordOrPayload) {
    if (!recordOrPayload) return 'briefing';
    const raw = recordOrPayload.docType || recordOrPayload.payload?.docType || '';
    if (raw === 'emulation') return 'emulation';
    if (raw === 'quick_briefing') return 'quick_briefing';
    return 'briefing';
}

function createEmptyQuickBriefingPayload(dateStr = '') {
    const todayIso = dateStr || (typeof toDateInputValue === 'function' ? toDateInputValue(new Date()) : new Date().toISOString().slice(0, 10));
    const userFullName = typeof currentUser !== 'undefined' && currentUser?.name ? currentUser.name : '';
    const userPosition = typeof currentUser !== 'undefined' && currentUser?.position
        ? currentUser.position
        : (typeof getStaffPosition === 'function' && userFullName ? getStaffPosition(userFullName) : 'Dược sĩ');
    const chairDefault = 'Nguyễn Thị Hương Giang';
    const chairPosition = (typeof getStaffPosition === 'function' ? getStaffPosition(chairDefault) : '') || 'Trưởng Khoa';
    const totalStaff = typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) ? ALL_STAFF.length : 18;

    return {
        docType: 'quick_briefing',
        admin: {
            chairName: chairDefault,
            chairTitle: chairPosition,
            secretaryName: userFullName,
            secretaryTitle: userPosition || 'Dược sĩ',
            attendedCount: String(totalStaff),
            totalCount: String(totalStaff),
            absentCount: '0',
            absentInfo: 'Không',
            absentReason: '',
            absentEntries: [],
            meetingDate: todayIso,
            location: 'Phòng giao ban Khoa Dược',
            startTime: '07:30',
            endTime: '08:00',
            durationText: '30 phút/ 1 buổi',
        },
        quickContent: '',
    };
}

function mergeQuickBriefingPayload(rawPayload, dateStr = '') {
    const base = createEmptyQuickBriefingPayload(dateStr);
    const p = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const mergedAdmin = { ...base.admin, ...(p.admin || {}) };
    mergedAdmin.absentEntries = normalizeAbsentEntries(mergedAdmin);
    const summary = summarizeAbsentEntries(mergedAdmin.absentEntries);
    mergedAdmin.absentCount = summary.absentCount;
    if (mergedAdmin.absentEntries.length > 0) {
        mergedAdmin.absentInfo = summary.absentInfo;
        mergedAdmin.absentReason = summary.absentReason;
    }

    return {
        docType: 'quick_briefing',
        admin: mergedAdmin,
        quickContent: String(p.quickContent ?? ''),
    };
}

function computeNextMonthYear(month, year) {
    const m = Math.max(1, Math.min(12, parseInt(String(month || 1), 10) || 1));
    const y = parseInt(String(year || new Date().getFullYear()), 10) || new Date().getFullYear();
    return m === 12 ? { month: 1, year: y + 1 } : { month: m + 1, year: y };
}

function getDefaultEmulationTexts(reviewMonth, reviewYear, attendedCount) {
    const m = String(reviewMonth || 1);
    const y = String(reviewYear || new Date().getFullYear());
    const att = String(attendedCount || 0);
    return {
        advantages: [
            'Về cơ bản khoa đã cung ứng đầy đủ kịp thời thuốc, vật tư y tế, hoá chất… để phục vụ công tác khám chữa bệnh cho bệnh nhân.',
            'Các thuốc và vật tư y tế đều được mua theo đúng qui định của Sở Y tế và qui định của Trung tâm.',
            'Công tác kho bảo quản thuốc, dược chính, dược lâm sàng và thông tin thuốc… đều được đảm bảo theo đúng qui định.',
            'Các vị trí cấp phát thuốc kho nội trú, ngoại trú tới tay người bệnh đảm bảo không để xảy ra sai sót nhầm lẫn thuốc. Tinh thần thái độ phục vụ bệnh nhân tốt.',
        ].join('\n'),
        difficulties: 'Còn thiếu nhân lực làm công tác dược lâm sàng.',
        directions: [
            'Cung cấp nhanh kịp thời về số lượng và chất lượng các thuốc, vật tư, hoá chất… nhằm đảm bảo cho công tác khám chữa bệnh.',
            'Thường xuyên cập nhật các văn bản chỉ đạo cấp trên đảm bảo chế độ báo cáo đầy đủ đúng qui định.',
            'Nâng cao tinh thần trách nhiệm và học hỏi kinh nghiệm làm việc, tự học hỏi kiến thức chuyên môn để nâng cao năng lực làm việc hoàn thành nhiệm vụ được phân công.',
            'Phân tích dữ liệu xuất toán thuốc.',
            'Công tác khác duy trì đảm bảo tham gia đầy đủ.',
        ].join('\n'),
        evaluationSummary: `Các thành viên trong khoa tự kiểm điểm bản thân trong hoàn thành công việc trong tháng ${m} năm ${y} về ngày công lao động và mức độ hoàn thành công việc. Đ/c Trưởng khoa nhận xét từng thành viên trong khoa trong thực hiện nhiệm vụ được, đảm bảo ngày công lao động, tinh thần hỗ trợ với đồng nghiệp trong thực hiện nhiệm vụ. Trong thực hiện quy tắc ứng xử, ý thức tổ chức kỷ luật, các lỗi vi phạm các qui định qui chế của đơn vị trong tháng. Hầu hết cán bộ khoa nghiêm túc thực hiện đúng chuyên môn, nội quy của đơn vị.( chi tiết có file đính kèm).`,
        consensusLine: `Cuộc họp thông qua và kết thúc nhất trí toàn khoa ${att}/${att} =100%.`,
    };
}

function createEmptyEmulationPayload(dateStr = '') {
    const todayIso = dateStr || (typeof toDateInputValue === 'function' ? toDateInputValue(new Date()) : new Date().toISOString().slice(0, 10));
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(todayIso)
        ? new Date(Number(todayIso.slice(0, 4)), Number(todayIso.slice(5, 7)) - 1, Number(todayIso.slice(8, 10)))
        : new Date();
    // Mặc định kỳ bình xét là tháng trước liền kề nếu họp đầu tháng, hoặc tháng hiện tại nếu họp cuối tháng
    let reviewMonth = refDate.getMonth() + 1;
    let reviewYear = refDate.getFullYear();
    if (refDate.getDate() <= 15) {
        if (reviewMonth === 1) { reviewMonth = 12; reviewYear -= 1; }
        else reviewMonth -= 1;
    }
    const nextPeriod = computeNextMonthYear(reviewMonth, reviewYear);

    const userRawName = typeof currentUser !== 'undefined' && currentUser?.name ? currentUser.name : '';
    const userFullName = typeof splitStaffNameAndPosition === 'function'
        ? splitStaffNameAndPosition(userRawName).name
        : userRawName;
    const chairDefault = 'Nguyễn Thị Hương Giang';
    const totalStaff = typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) && ALL_STAFF.length > 0 ? ALL_STAFF.length : 15;
    const defaults = getDefaultEmulationTexts(reviewMonth, reviewYear, totalStaff);

    return {
        docType: 'emulation',
        admin: {
            meetingDate: todayIso,
            meetingTime: '11h30p',
            location: 'Khoa Dược - Vật Tư- TBYT',
            chairName: chairDefault,
            chairTitle: 'Trưởng Khoa',
            secretaryName: userFullName || 'Hà Thị Thảo',
            secretaryTitle: 'Thư ký',
            totalCount: String(totalStaff),
            attendedCount: String(totalStaff),
            absentCount: '0',
            absentNote: '',
            absentInfo: 'Không',
            absentReason: '',
            absentEntries: [],
        },
        emulation: {
            reviewMonth: String(reviewMonth),
            reviewYear: String(reviewYear),
            nextMonth: String(nextPeriod.month),
            nextYear: String(nextPeriod.year),
            advantages: defaults.advantages,
            difficulties: defaults.difficulties,
            directions: defaults.directions,
            evaluationSummary: defaults.evaluationSummary,
            consensusLine: defaults.consensusLine,
        },
    };
}

function formatEmulationAbsentNoteFromEntries(entries, legacyNote = '') {
    const list = Array.isArray(entries) ? entries : [];
    if (list.length === 0) {
        return String(legacyNote || '').trim();
    }
    const pad2 = (n) => String(n).padStart(2, '0');
    const filled = list.filter(e => String(e?.name || '').trim() || String(e?.reason || '').trim());
    if (filled.length === 0) {
        return `${pad2(list.length)} đ/c`;
    }
    if (list.length === 1) {
        const n = String(list[0]?.name || '').trim();
        const r = String(list[0]?.reason || '').trim();
        if (n && r) return `01 đ/c: ${n} - ${r}`;
        if (r) return `01 đ/c ${r.charAt(0).toLowerCase() + r.slice(1)}`;
        return `01 đ/c: ${n}`;
    }
    const details = list.map((item, idx) => {
        const n = String(item?.name || '').trim();
        const r = String(item?.reason || '').trim();
        if (n && r) return `${n} (${r})`;
        if (n) return n;
        if (r) return `01 đ/c ${r.charAt(0).toLowerCase() + r.slice(1)}`;
        return `đ/c #${idx + 1}`;
    });
    return `${pad2(list.length)} đ/c: ${details.join('; ')}`;
}

function mergeEmulationPayload(rawPayload, dateStr = '') {
    const base = createEmptyEmulationPayload(dateStr);
    const p = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const mergedAdmin = { ...base.admin, ...(p.admin || {}) };
    const rawEmu = p.emulation && typeof p.emulation === 'object' ? p.emulation : {};
    const reviewMonth = String(rawEmu.reviewMonth || base.emulation.reviewMonth);
    const reviewYear = String(rawEmu.reviewYear || base.emulation.reviewYear);
    const computedNext = computeNextMonthYear(reviewMonth, reviewYear);
    const nextMonth = String(rawEmu.nextMonth || computedNext.month);
    const nextYear = String(rawEmu.nextYear || computedNext.year);

    const defaults = getDefaultEmulationTexts(reviewMonth, reviewYear, mergedAdmin.attendedCount);
    const mergedEmulation = {
        reviewMonth,
        reviewYear,
        nextMonth,
        nextYear,
        advantages: rawEmu.advantages !== undefined ? String(rawEmu.advantages) : defaults.advantages,
        difficulties: rawEmu.difficulties !== undefined ? String(rawEmu.difficulties) : defaults.difficulties,
        directions: rawEmu.directions !== undefined ? String(rawEmu.directions) : defaults.directions,
        evaluationSummary: rawEmu.evaluationSummary !== undefined ? String(rawEmu.evaluationSummary) : defaults.evaluationSummary,
        consensusLine: rawEmu.consensusLine !== undefined ? String(rawEmu.consensusLine) : defaults.consensusLine,
    };

    // Normalize absentEntries (compatible with both multi-row absentEntries and legacy absentNote)
    if (!Array.isArray(mergedAdmin.absentEntries) || mergedAdmin.absentEntries.length === 0) {
        const legacyNote = String(mergedAdmin.absentNote || '').trim();
        const expected = calcAbsentCountFromAttendance(mergedAdmin.attendedCount, mergedAdmin.totalCount);
        const generated = [];
        if (legacyNote) {
            generated.push({ name: '', reason: legacyNote.replace(/^\d+\s*đ\/c\s*[:\-]?\s*/i, '').trim() || legacyNote });
        }
        while (generated.length < expected) {
            generated.push({ name: '', reason: '' });
        }
        mergedAdmin.absentEntries = generated;
    } else {
        mergedAdmin.absentEntries = normalizeAbsentEntries(mergedAdmin);
    }

    const absentDiff = Math.max(
        calcAbsentCountFromAttendance(mergedAdmin.attendedCount, mergedAdmin.totalCount),
        mergedAdmin.absentEntries.length
    );
    mergedAdmin.absentCount = String(absentDiff);
    mergedAdmin.absentNote = formatEmulationAbsentNoteFromEntries(mergedAdmin.absentEntries, mergedAdmin.absentNote);
    const summary = summarizeAbsentEntries(mergedAdmin.absentEntries);
    mergedAdmin.absentInfo = mergedAdmin.absentNote || summary.absentInfo;
    mergedAdmin.absentReason = summary.absentReason || mergedAdmin.absentNote;

    return {
        docType: 'emulation',
        admin: mergedAdmin,
        emulation: mergedEmulation,
    };
}

function mergeBriefingPayload(rawPayload, dateStr = '') {
    if (rawPayload && rawPayload.docType === 'emulation') {
        return mergeEmulationPayload(rawPayload, dateStr);
    }
    if (rawPayload && rawPayload.docType === 'quick_briefing') {
        return mergeQuickBriefingPayload(rawPayload, dateStr);
    }
    const base = createEmptyBriefingPayload(dateStr);
    const p = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    const sec = p.sections || {};
    const mergedAdmin = { ...base.admin, ...(p.admin || {}) };
    mergedAdmin.absentEntries = normalizeAbsentEntries(mergedAdmin);
    const summary = summarizeAbsentEntries(mergedAdmin.absentEntries);
    mergedAdmin.absentCount = summary.absentCount;
    if (mergedAdmin.absentEntries.length > 0) {
        mergedAdmin.absentInfo = summary.absentInfo;
        mergedAdmin.absentReason = summary.absentReason;
    }

    return {
        docType: 'briefing',
        admin: mergedAdmin,
        sections: {
            kho: {
                ...base.sections.kho,
                ...(sec.kho || {}),
                outOfStock: normalizeListSize(sec.kho?.outOfStock, 4),
                nearExpiry: normalizeListSize(sec.kho?.nearExpiry, 4),
            },
            cungUng: { ...base.sections.cungUng, ...(sec.cungUng || {}) },
            duocLamSang: { ...base.sections.duocLamSang, ...(sec.duocLamSang || {}) },
            thongKe: { ...base.sections.thongKe, ...(sec.thongKe || {}) },
            nhaThuoc: { ...base.sections.nhaThuoc, ...(sec.nhaThuoc || {}) },
            namS: { ...base.sections.namS, ...(sec.namS || {}) },
            truyenThong: { ...base.sections.truyenThong, ...(sec.truyenThong || {}) },
        },
        partB: p.partB || '',
        partC: p.partC || '',
        conclusion: { ...base.conclusion, ...(p.conclusion || {}) },
    };
}

function normalizeListSize(arr, minLen) {
    const list = Array.isArray(arr) ? arr.map(v => String(v ?? '')) : [];
    while (list.length < minLen) list.push('');
    return list;
}

function computeBriefingDuration(startTime, endTime) {
    const m1 = String(startTime || '').match(/^(\d{1,2}):(\d{2})$/);
    const m2 = String(endTime || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m1 || !m2) return '';
    const mins1 = Number(m1[1]) * 60 + Number(m1[2]);
    const mins2 = Number(m2[1]) * 60 + Number(m2[2]);
    const diff = mins2 - mins1;
    return diff > 0 ? `${diff} phút/ 1 buổi` : '';
}

function escB(value) {
    if (typeof escapeHtml === 'function') return escapeHtml(value);
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escBAttr(value) {
    if (typeof escapeAttr === 'function') return escapeAttr(value);
    return escB(value);
}

function jsBArg(value) {
    if (typeof jsArg === 'function') return jsArg(value);
    return escBAttr(JSON.stringify(String(value ?? '')));
}

function getBriefingModalInstance(id) {
    if (typeof bootstrap === 'undefined' || !bootstrap.Modal) return null;
    const el = document.getElementById(id);
    if (!el) return null;
    if (typeof bootstrap.Modal.getOrCreateInstance === 'function') {
        return bootstrap.Modal.getOrCreateInstance(el);
    }
    return bootstrap.Modal.getInstance?.(el) || new bootstrap.Modal(el);
}

function showBriefingModal(id) {
    getBriefingModalInstance(id)?.show();
}

function hideBriefingModal(id) {
    if (typeof bootstrap === 'undefined' || !bootstrap.Modal) return;
    const el = document.getElementById(id);
    if (!el) return;
    bootstrap.Modal.getInstance?.(el)?.hide();
}

function formatBriefingDateVN(isoDate) {
    if (!isoDate) return '………/………/20……';
    const parts = String(isoDate).trim().slice(0, 10).split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return String(isoDate);
}

function onBriefingAuthChanged() {
    const pane = document.getElementById('pills-briefing');
    if (pane && !pane.classList.contains('d-none')) {
        loadBriefings();
    } else {
        renderBriefings();
    }
}

async function loadBriefings(silent = false) {
    const authGate = document.getElementById('briefingAuthGate');
    const mainArea = document.getElementById('briefingMainArea');

    if (typeof currentUser === 'undefined' || !currentUser || !currentUser.token) {
        if (authGate) authGate.classList.remove('d-none');
        if (mainArea) mainArea.classList.add('d-none');
        globalBriefings = [];
        return;
    }

    if (authGate) authGate.classList.add('d-none');
    if (mainArea) mainArea.classList.remove('d-none');

    try {
        const res = await apiFetch('read_briefings', getAuthPayload());
        if (res?.message === 'Action not found') {
            if (!silent) {
                showToast('Backend Apps Script chưa cập nhật chức năng Biên bản giao ban. Hãy dán gas/GAS_Code.gs mới và Deploy lại Web App.', 'warning');
            }
            globalBriefings = [];
            renderBriefings();
            return;
        }
        if (res.status === 'error') {
            throw new Error(res.message || 'Không thể tải danh sách biên bản');
        }
        globalBriefings = Array.isArray(res.data) ? res.data : [];
        renderBriefings();
    } catch (err) {
        if (!silent) showToast('Lỗi tải biên bản giao ban: ' + err.message, 'danger');
    }
}

function getFilteredBriefings() {
    const search = (document.getElementById('briefingSearchInput')?.value || '').trim().toLowerCase();
    const month = document.getElementById('briefingFilterMonth')?.value || '';
    const status = document.getElementById('briefingFilterStatus')?.value || '';
    const docTypeFilter = document.getElementById('briefingFilterType')?.value || '';

    return (globalBriefings || []).filter(item => {
        if (docTypeFilter && getBriefingDocType(item) !== docTypeFilter) return false;
        if (status && String(item.status) !== status) return false;
        if (month && !String(item.meetingDate || '').startsWith(month)) return false;
        if (search) {
            const hay = [item.id, item.title, item.chairName, item.secretaryName, item.meetingDate].join(' ').toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });
}

function getBriefingStatusBadge(status) {
    if (status === 'Signed') {
        return '<span class="status-badge bg-signed"><i class="bi bi-patch-check-fill"></i>Đã ký & lưu Drive</span>';
    }
    if (status === 'PendingSign') {
        return '<span class="status-badge bg-pending-sign"><i class="bi bi-pen"></i>Chờ Admin ký</span>';
    }
    return '<span class="status-badge bg-draft"><i class="bi bi-file-earmark"></i>Bản nháp</span>';
}

function renderBriefings() {
    const totalEl = document.getElementById('briefingStatTotal');
    const signedEl = document.getElementById('briefingStatSigned');
    const pendingEl = document.getElementById('briefingStatPending');
    const draftEl = document.getElementById('briefingStatDraft');

    const total = globalBriefings.length;
    const signed = globalBriefings.filter(b => b.status === 'Signed').length;
    const pending = globalBriefings.filter(b => b.status === 'PendingSign').length;
    const draft = globalBriefings.filter(b => b.status === 'Draft').length;

    if (typeof animateCounter === 'function') {
        animateCounter(totalEl, total);
        animateCounter(signedEl, signed);
        animateCounter(pendingEl, pending);
        animateCounter(draftEl, draft);
    }

    const tbody = document.getElementById('briefingBody');
    if (!tbody) return;

    const list = getFilteredBriefings();
    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-5">
            <i class="bi bi-journal-text fs-1 d-block mb-2 opacity-25"></i>Chưa có biên bản giao ban nào</td></tr>`;
        return;
    }

    const canAdmin = typeof isAdminUser === 'function' && isAdminUser(currentUser);

    tbody.innerHTML = list.map((b, idx) => {
        const safeDriveUrl = typeof safeExternalUrl === 'function' ? safeExternalUrl(b.driveFileUrl) : '';
        const driveCell = safeDriveUrl
            ? `<a href="${escBAttr(safeDriveUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-success rounded-pill px-2 py-1" onclick="event.stopPropagation()">
                <i class="bi bi-google me-1"></i>Mở Drive
               </a>`
            : '<span class="text-muted small">—</span>';

        const editBtn = b.status !== 'Signed'
            ? `<button type="button" class="btn btn-sm btn-outline-primary" title="Sửa biên bản" onclick="event.stopPropagation();openBriefingEditor(${jsBArg(b.id)})">
                <i class="bi bi-pencil-square"></i>
               </button>`
            : '';

        const signBtn = (canAdmin && b.status !== 'Signed')
            ? `<button type="button" class="btn btn-sm btn-success" title="Admin ký online" onclick="event.stopPropagation();openBriefingSignModal(${jsBArg(b.id)})">
                <i class="bi bi-pen-fill me-1"></i>Ký
               </button>`
            : '';

        const cloneBtn = `<button type="button" class="btn btn-sm btn-outline-secondary" title="Nhân bản kỳ mới" onclick="event.stopPropagation();cloneBriefing(${jsBArg(b.id)})">
            <i class="bi bi-copy"></i>
        </button>`;

        const deleteBtn = canAdmin
            ? `<button type="button" class="btn btn-sm btn-outline-danger" title="Xóa biên bản" onclick="event.stopPropagation();deleteBriefing(${jsBArg(b.id)})">
                <i class="bi bi-trash3"></i>
               </button>`
            : '';

        const exportDropdown = `
            <div class="dropdown d-inline-block" onclick="event.stopPropagation()">
                <button type="button" class="btn btn-sm btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" data-bs-popper-config='{"strategy":"fixed"}' title="Xuất nhiều định dạng">
                    <i class="bi bi-download"></i>
                </button>
                <ul class="dropdown-menu dropdown-menu-end export-dropdown-menu">
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(b.id)},'pdf')"><i class="bi bi-filetype-pdf text-danger"></i>PDF / In A4</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(b.id)},'doc')"><i class="bi bi-file-earmark-word text-primary"></i>Word (.doc)</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(b.id)},'xlsx')"><i class="bi bi-file-earmark-excel text-success"></i>Excel (.xlsx)</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(b.id)},'csv')"><i class="bi bi-filetype-csv text-info"></i>CSV (.csv)</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(b.id)},'html')"><i class="bi bi-filetype-html text-warning"></i>HTML độc lập</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(b.id)},'json')"><i class="bi bi-filetype-json text-secondary"></i>JSON (.json)</button></li>
                </ul>
            </div>`;

        const docType = getBriefingDocType(b);
        const typeBadge = docType === 'emulation'
            ? '<span class="briefing-type-badge is-emulation"><i class="bi bi-award-fill"></i>Bình xét thi đua</span>'
            : (docType === 'quick_briefing'
                ? '<span class="briefing-type-badge is-quick"><i class="bi bi-lightning-charge-fill"></i>Giao ban nhanh</span>'
                : '<span class="briefing-type-badge is-briefing"><i class="bi bi-journal-text"></i>Giao ban</span>');

        return `<tr class="fade-in cursor-pointer" style="animation-delay:${idx * 25}ms" onclick="openBriefingPreview(${jsBArg(b.id)})">
            <td class="fw-bold text-center" style="color:var(--text-light)">${idx + 1}</td>
            <td><span class="date-badge date-week">${escB(formatBriefingDateVN(b.meetingDate))}</span></td>
            <td>
                <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
                    ${typeBadge}
                    <span class="fw-bold" style="font-size:0.86rem">${escB(b.title)}</span>
                </div>
                <div class="text-muted" style="font-size:0.72rem">Mã: ${escB(b.id)}</div>
            </td>
            <td class="small">
                <div><b>Chủ trì:</b> ${escB(b.chairName || '—')}</div>
                <div class="text-muted"><b>Thư ký:</b> ${escB(b.secretaryName || '—')}</div>
            </td>
            <td>${getBriefingStatusBadge(b.status)}</td>
            <td class="text-center">${driveCell}</td>
            <td class="text-end">
                <div class="d-inline-flex align-items-center gap-1 flex-wrap justify-content-end">
                    <button type="button" class="btn btn-sm btn-outline-info" title="Xem biên bản" onclick="event.stopPropagation();openBriefingPreview(${jsBArg(b.id)})">
                        <i class="bi bi-eye"></i>
                    </button>
                    ${editBtn}
                    ${signBtn}
                    ${exportDropdown}
                    ${cloneBtn}
                    ${deleteBtn}
                </div>
            </td>
        </tr>`;
    }).join('');
}

function buildEmulationDocumentHtml(briefing) {
    const p = mergeEmulationPayload(briefing?.payload, briefing?.meetingDate);
    const adm = p.admin;
    const emu = p.emulation;

    const toParagraphs = (rawText) => {
        const lines = String(rawText || '')
            .split(/\r?\n/)
            .map(l => l.trim())
            .filter(Boolean);
        if (lines.length === 0) return '<p class="emu-p" style="color:#64748b"><i>Không có</i></p>';
        return lines.map(line => `<p class="emu-p">${escB(line)}</p>`).join('');
    };

    const sigMeta = briefing?.adminSignature || null;
    let sigVisualHtml = '<div style="height:82px"></div>';
    if (sigMeta) {
        const inlineImg = sigMeta.signatureDataUrl && /^data:image\/(png|jpeg|jpg);base64,/i.test(sigMeta.signatureDataUrl)
            ? sigMeta.signatureDataUrl
            : '';
        const sigLink = typeof safeExternalUrl === 'function' ? safeExternalUrl(sigMeta.signatureFileUrl) : '';
        const driveThumbUrl = sigMeta.signatureFileId
            ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(sigMeta.signatureFileId)}&sz=w400`
            : '';
        if (inlineImg) {
            sigVisualHtml = `<img class="sig-img" src="${escBAttr(inlineImg)}" alt="Chữ ký Trưởng khoa"/>`;
        } else if (driveThumbUrl) {
            sigVisualHtml = `<img class="sig-img" src="${escBAttr(driveThumbUrl)}" alt="Chữ ký Trưởng khoa" onerror="this.style.display='none'"/>`;
            if (sigLink) {
                sigVisualHtml += `<div style="font-size:8.5pt"><a href="${escBAttr(sigLink)}" target="_blank" rel="noopener noreferrer">Xem file chữ ký gốc</a></div>`;
            }
        } else if (sigLink) {
            sigVisualHtml = `<div style="margin:12px 0;font-size:9.5pt;color:#059669"><b>[Đã ký điện tử]</b> <a href="${escBAttr(sigLink)}" target="_blank" rel="noopener noreferrer">Xem chữ ký</a></div>`;
        }
        sigVisualHtml += `<div style="font-size:8.5pt;color:#059669;margin-bottom:4px"><i>Đã ký lúc: ${escB(sigMeta.signedAtDisplay || formatBriefingDateVN(sigMeta.signedAt))}</i></div>`;
    }

    const absentNoteText = formatEmulationAbsentNoteFromEntries(adm.absentEntries, adm.absentNote);
    const attendanceSuffix = absentNoteText ? ` (${escB(absentNoteText)})` : '';
    const secretaryClean = String(adm.secretaryName || briefing?.secretaryName || '').trim();
    const chairClean = String(adm.chairName || briefing?.chairName || 'Nguyễn Thị Hương Giang').trim();

    return `
        <div class="emulation-doc-paper">
            <div class="emu-national">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="emu-motto"><span>Độc lập – Tự do – Hạnh phúc</span></div>

            <div class="emu-title">
                TRÍCH BIÊN BẢN HỌP KHOA DƯỢC BÌNH XÉT THI ĐUA<br>
                THÁNG ${escB(emu.reviewMonth)} NĂM ${escB(emu.reviewYear)}
            </div>

            <div class="emu-heading">I. TỔ CHỨC:</div>
            <div class="emu-org-line">- Thời gian: ${escB(adm.meetingTime || '11h30p')} ngày ${escB(formatBriefingDateVN(adm.meetingDate || briefing?.meetingDate))}</div>
            <div class="emu-org-line">- Địa điểm: ${escB(adm.location || 'Khoa Dược - Vật Tư- TBYT')}</div>
            <div class="emu-org-line">- Chủ trì: đ/c ${escB(chairClean)}</div>
            <div class="emu-org-line">- Ghi chép: Đ/c ${escB(secretaryClean || '……………')}</div>
            <div class="emu-org-line">- Tổng số: ${escB(adm.totalCount || '0')} đồng chí. Có mặt: ${escB(adm.attendedCount || '0')}/${escB(adm.totalCount || '0')}${attendanceSuffix}</div>

            <div class="emu-heading">II. NỘI DUNG HỌP:</div>
            <div class="emu-heading">1. TỔNG KẾT CÔNG TÁC DƯỢC THÁNG ${escB(emu.reviewMonth)} NĂM ${escB(emu.reviewYear)}</div>
            <div class="emu-subheading">A. Những thuận lợi:</div>
            ${toParagraphs(emu.advantages)}

            <div class="emu-subheading">B. Về khó khăn:</div>
            ${toParagraphs(emu.difficulties)}

            <div class="emu-heading">2. PHƯƠNG HƯỚNG HOẠT ĐỘNG THÁNG ${escB(emu.nextMonth)} NĂM ${escB(emu.nextYear)}</div>
            ${toParagraphs(emu.directions)}

            <div class="emu-heading" style="margin-top:14px">III. ĐÁNH GIÁ VIÊN CHỨC TRONG KHOA THÁNG ${escB(emu.reviewMonth)} NĂM ${escB(emu.reviewYear)}</div>
            ${toParagraphs(emu.evaluationSummary)}
            ${emu.consensusLine ? `<div style="margin-top:8px">${toParagraphs(emu.consensusLine)}</div>` : ''}

            <table class="doc-noborder">
                <tr>
                    <td style="width:48%;text-align:center;vertical-align:top">
                        <b>THƯ KÝ</b>
                        <div style="height:82px"></div>
                        <b>${escB(secretaryClean)}</b>
                    </td>
                    <td style="width:52%;text-align:center;vertical-align:top">
                        <b>TRƯỞNG KHOA</b>
                        ${sigVisualHtml}
                        <b>${escB(sigMeta?.signedBy || chairClean)}</b>
                    </td>
                </tr>
            </table>
        </div>
    `;
}

function buildQuickBriefingDocumentHtml(briefing) {
    const p = mergeQuickBriefingPayload(briefing?.payload, briefing?.meetingDate);
    const adm = p.admin;
    const nl2br = (val) => escB(val || '').replace(/\n/g, '<br>');

    const sigMeta = briefing?.adminSignature || null;
    let sigVisualHtml = '<div style="height:68px"></div>';
    if (sigMeta) {
        const inlineImg = sigMeta.signatureDataUrl && /^data:image\/(png|jpeg|jpg);base64,/i.test(sigMeta.signatureDataUrl)
            ? sigMeta.signatureDataUrl
            : '';
        const sigLink = typeof safeExternalUrl === 'function' ? safeExternalUrl(sigMeta.signatureFileUrl) : '';
        const driveThumbUrl = sigMeta.signatureFileId
            ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(sigMeta.signatureFileId)}&sz=w400`
            : '';
        if (inlineImg) {
            sigVisualHtml = `<img class="sig-img" src="${escBAttr(inlineImg)}" alt="Chữ ký Chủ trì"/>`;
        } else if (driveThumbUrl) {
            sigVisualHtml = `<img class="sig-img" src="${escBAttr(driveThumbUrl)}" alt="Chữ ký Chủ trì" onerror="this.style.display='none'"/>`;
            if (sigLink) {
                sigVisualHtml += `<div style="font-size:8.5pt"><a href="${escBAttr(sigLink)}" target="_blank" rel="noopener noreferrer">Xem file chữ ký gốc</a></div>`;
            }
        } else if (sigLink) {
            sigVisualHtml = `<div style="margin:12px 0;font-size:9.5pt;color:#059669"><b>[Đã ký điện tử]</b> <a href="${escBAttr(sigLink)}" target="_blank" rel="noopener noreferrer">Xem chữ ký</a></div>`;
        }
        sigVisualHtml += `<div style="font-size:8.5pt;color:#059669;margin-bottom:4px"><i>Đã ký lúc: ${escB(sigMeta.signedAtDisplay || formatBriefingDateVN(sigMeta.signedAt))}</i></div>`;
    } else {
        sigVisualHtml = '<div style="height:62px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-style:italic;font-size:9pt">(Chưa ký online)</div>';
    }

    const durationDisplay = computeBriefingDuration(adm.startTime, adm.endTime) || adm.durationText || '30 phút/ 1 buổi';
    const contentText = String(p.quickContent || '').trim();
    const contentHtml = contentText
        ? nl2br(contentText)
        : '<span style="color:#64748b"><i>Chưa có nội dung giao ban</i></span>';

    return `
        <table class="doc-noborder">
            <tr>
                <td style="width:50%;text-align:center">
                    <b>TRUNG TÂM Y TẾ KHU VỰC THANH BA</b><br>
                    <b><u>KHOA DƯỢC - VT - TBYT</u></b>
                </td>
                <td style="width:50%;text-align:center">
                    <b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br>
                    <b><u>Độc lập - Tự do - Hạnh phúc</u></b>
                </td>
            </tr>
        </table>
        <div class="doc-title">BIÊN BẢN HỌP GIAO BAN NHANH</div>
        <div class="doc-subtitle">Ngày họp: <b>${escB(formatBriefingDateVN(adm.meetingDate || briefing?.meetingDate))}</b> — Thời gian: <b>${escB(adm.startTime || '07:30')} - ${escB(adm.endTime || '08:00')}</b> (${escB(durationDisplay)})</div>

        <table>
            <tr class="doc-sec-hdr"><td colspan="2"><b>I. THÔNG TIN CUỘC HỌP</b></td></tr>
            <tr>
                <td style="width:50%">
                    <b>Chủ trì:</b> ${escB(adm.chairName || briefing?.chairName || 'Nguyễn Thị Hương Giang')}${adm.chairTitle ? ` (${escB(adm.chairTitle)})` : ''}<br>
                    <b>Thư ký:</b> ${escB(adm.secretaryName || briefing?.secretaryName || '')}${adm.secretaryTitle ? ` (${escB(adm.secretaryTitle)})` : ''}
                </td>
                <td style="width:50%">
                    <b>Địa điểm:</b> ${escB(adm.location || 'Phòng giao ban Khoa Dược')}<br>
                    <b>Quân số:</b> Tham dự <b>${escB(adm.attendedCount || '0')}/${escB(adm.totalCount || '0')}</b><br>
                    ${formatBriefingAbsentHtml(adm)}
                </td>
            </tr>
        </table>

        <table>
            <tr class="doc-sec-hdr"><td><b>II. NỘI DUNG GIAO BAN</b></td></tr>
            <tr>
                <td style="padding:12px 14px;line-height:1.65;min-height:140px">${contentHtml}</td>
            </tr>
        </table>

        <table class="doc-noborder" style="margin-top:18px">
            <tr>
                <td style="width:50%;text-align:center">
                    <b>Thư ký</b><br><i>(Ký, ghi rõ họ tên)</i>
                    <div style="height:68px"></div>
                    <b>${escB(adm.secretaryName || briefing?.secretaryName || '')}</b>
                </td>
                <td style="width:50%;text-align:center">
                    <b>Chủ trì</b><br><i>(Chủ trì ký xác nhận)</i>
                    ${sigVisualHtml}
                    <b>${escB(sigMeta?.signedBy || adm.chairName || briefing?.chairName || 'Nguyễn Thị Hương Giang')}</b>
                </td>
            </tr>
        </table>
    `;
}

function buildBriefingDocumentHtml(briefing) {
    const docType = getBriefingDocType(briefing);
    if (docType === 'emulation') {
        return buildEmulationDocumentHtml(briefing);
    }
    if (docType === 'quick_briefing') {
        return buildQuickBriefingDocumentHtml(briefing);
    }
    const p = mergeBriefingPayload(briefing?.payload, briefing?.meetingDate);
    const adm = p.admin;
    const sec = p.sections;

    const chk = (val, expected) => (String(val || '') === expected ? '&#9745;' : '&#9744;');
    const nl2br = (val) => escB(val || '').replace(/\n/g, '<br>');
    const fmtList = (arr) => {
        const items = (Array.isArray(arr) ? arr : []).map(v => String(v || '').trim()).filter(Boolean);
        if (items.length === 0) return '<span style="color:#64748b"><i>Không có</i></span>';
        return items.map((v, i) => `${i + 1}. ${nl2br(v)}`).join('<br>');
    };

    const row = (tt, contentHtml, issues, solution) => `
        <tr>
            <td style="text-align:center;font-weight:700;width:38px">${escB(tt)}</td>
            <td style="width:52%">${contentHtml}</td>
            <td style="width:22%">${nl2br(issues) || '<span style="color:#94a3b8">—</span>'}</td>
            <td style="width:22%">${nl2br(solution) || '<span style="color:#94a3b8">—</span>'}</td>
        </tr>`;

    const kho = sec.kho;
    const cu = sec.cungUng;
    const dls = sec.duocLamSang;
    const tk = sec.thongKe;
    const nt = sec.nhaThuoc;
    const f5s = sec.namS;
    const tt = sec.truyenThong;

    const sigMeta = briefing?.adminSignature || null;
    let sigVisualHtml = '<div style="height:68px"></div>';
    if (sigMeta) {
        const inlineImg = sigMeta.signatureDataUrl && /^data:image\/(png|jpeg|jpg);base64,/i.test(sigMeta.signatureDataUrl)
            ? sigMeta.signatureDataUrl
            : '';
        const sigLink = typeof safeExternalUrl === 'function' ? safeExternalUrl(sigMeta.signatureFileUrl) : '';
        const driveThumbUrl = sigMeta.signatureFileId
            ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(sigMeta.signatureFileId)}&sz=w400`
            : '';
        if (inlineImg) {
            sigVisualHtml = `<img class="sig-img" src="${escBAttr(inlineImg)}" alt="Chữ ký Chủ trì"/>`;
        } else if (driveThumbUrl) {
            sigVisualHtml = `<img class="sig-img" src="${escBAttr(driveThumbUrl)}" alt="Chữ ký Chủ trì" onerror="this.style.display='none'"/>`;
            if (sigLink) {
                sigVisualHtml += `<div style="font-size:8.5pt"><a href="${escBAttr(sigLink)}" target="_blank" rel="noopener noreferrer">Xem file chữ ký gốc</a></div>`;
            }
        } else if (sigLink) {
            sigVisualHtml = `<div style="margin:12px 0;font-size:9.5pt;color:#059669"><b>[Đã ký điện tử]</b> <a href="${escBAttr(sigLink)}" target="_blank" rel="noopener noreferrer">Xem chữ ký</a></div>`;
        }
        sigVisualHtml += `<div style="font-size:8.5pt;color:#059669;margin-bottom:4px"><i>Đã ký lúc: ${escB(sigMeta.signedAtDisplay || formatBriefingDateVN(sigMeta.signedAt))}</i></div>`;
    } else {
        sigVisualHtml = '<div style="height:62px;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-style:italic;font-size:9pt">(Chưa ký online)</div>';
    }

    const durationDisplay = computeBriefingDuration(adm.startTime, adm.endTime) || adm.durationText || '28 - 30 phút/ 1 buổi';

    return `
        <table class="doc-noborder">
            <tr>
                <td style="width:50%;text-align:center">
                    <b>TRUNG TÂM Y TẾ KHU VỰC THANH BA</b><br>
                    <b><u>KHOA DƯỢC - VT - TBYT</u></b>
                </td>
                <td style="width:50%;text-align:center">
                    <b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br>
                    <b><u>Độc lập - Tự do - Hạnh phúc</u></b>
                </td>
            </tr>
        </table>
        <h2 style="text-align:center;font-size:13.5pt;margin:10px 0 12px;font-weight:800">BIÊN BẢN HỌP GIAO BAN KHOA DƯỢC - VT - TBYT</h2>

        <table>
            <tr class="doc-sec-hdr">
                <td colspan="2"><b>PHẦN I. HÀNH CHÍNH</b></td>
                <td style="text-align:right"><i>Thời gian thực hiện: 1 phút</i></td>
            </tr>
            <tr>
                <td style="width:45%">
                    - Chủ trì cuộc họp: <b>${escB(adm.chairName)}</b><br>
                    Chức vụ: ${escB(adm.chairTitle)}<br>
                    - Thư ký: <b>${escB(adm.secretaryName)}</b><br>
                    Chức vụ: ${escB(adm.secretaryTitle)}
                </td>
                <td style="width:27%">- Tham dự: <b>${escB(adm.attendedCount)}/${escB(adm.totalCount)}</b></td>
                <td style="width:28%">${formatBriefingAbsentHtml(adm)}</td>
            </tr>
            <tr>
                <td colspan="3">Thành phần mời tham dự khác (nếu có): ${nl2br(adm.invitedGuests) || 'Không'}</td>
            </tr>
            <tr>
                <td>Thời gian họp: Ngày <b>${escB(formatBriefingDateVN(adm.meetingDate || briefing?.meetingDate))}</b></td>
                <td colspan="2">Địa điểm họp: ${escB(adm.location || 'Phòng giao ban Khoa Dược')}</td>
            </tr>
            <tr>
                <td>Bắt đầu: <b>${escB(adm.startTime || '……')}</b></td>
                <td>Kết thúc: <b>${escB(adm.endTime || '……')}</b></td>
                <td>Tổng thời gian giao ban: <b>${escB(durationDisplay)}</b></td>
            </tr>
        </table>

        <table>
            <tr class="doc-sec-hdr">
                <td colspan="4"><b>PHẦN II. NỘI DUNG BÁO CÁO — A. CÔNG TÁC BÁO CÁO THƯỜNG QUY</b></td>
            </tr>
            <tr>
                <th>TT</th>
                <th>Nội dung báo cáo / số liệu</th>
                <th>Vấn đề tồn tại / Lý do</th>
                <th>Giải pháp / Chỉ đạo của Chủ trì</th>
            </tr>

            <tr class="doc-dept-row">
                <td style="text-align:center">1</td>
                <td colspan="3">Tổ Kho (Người báo cáo: ${escB(kho.reporter || '……………')}) — Thời gian báo cáo: 4 phút</td>
            </tr>
            ${row('', `
                <b>- Tình hình Nhập – Xuất – Tồn:</b><br>
                <b>+ Thuốc hết/sắp hết/dự trù nhưng chưa có hàng:</b><br>${fmtList(kho.outOfStock)}<br><br>
                <b>+ Thuốc/VT cận hạn, hết hạn/ít sử dụng:</b><br>${fmtList(kho.nearExpiry)}
                ${kho.other ? `<br><br><b>Vấn đề khác của kho:</b> ${nl2br(kho.other)}` : ''}
            `, kho.issues, kho.solution)}

            <tr class="doc-dept-row">
                <td style="text-align:center">2</td>
                <td colspan="3">Tổ Cung ứng và nghiệp vụ dược (Người báo cáo: ${escB(cu.reporter || '……………')}) — Thời gian báo cáo: 3 phút</td>
            </tr>
            ${row('', `
                <b>1. Tiến độ mua sắm, đấu thầu & Hợp đồng:</b><br>
                - Tình hình gọi hàng & giao hàng của NCC: ${chk(cu.deliveryStatus, 'Đầy đủ, đúng hạn')} Đầy đủ, đúng hạn &nbsp; ${chk(cu.deliveryStatus, 'Giao thiếu/chậm')} Giao thiếu/chậm
                ${cu.delayedItems ? `<br>(Mặt hàng: ${nl2br(cu.delayedItems)})` : ''}<br><br>
                <b>2. Thuốc/VTYT thiếu, nguy cơ thiếu & Phương án thay thế:</b><br>
                - Mặt hàng hết hàng / Đứt gãy nguồn cung: ${nl2br(cu.shortageItems) || 'Không'}<br>
                - Phương án thay thế, mua sắm bổ sung / điều phối: ${nl2br(cu.replacementPlan) || 'Không'}
            `, cu.issues, cu.solution)}

            <tr class="doc-dept-row">
                <td style="text-align:center">3</td>
                <td colspan="3">Tổ Dược lâm sàng (Người báo cáo: ${escB(dls.reporter || '……………')}) — Thời gian báo cáo: 5 phút</td>
            </tr>
            ${row('', `
                <b>1. Rà soát đơn/y lệnh:</b> Tổng cỡ mẫu: <b>${escB(dls.sampleTotal || '0')}</b> (Ngoại trú: ${escB(dls.sampleOutpatient || '0')} | Nội trú: ${escB(dls.sampleInpatient || '0')})<br>
                - Bác sĩ vi phạm nhiều nhất: ${nl2br(dls.topDoctor) || 'Không'} | Khoa: ${nl2br(dls.topDepartment) || 'Không'}<br>
                <b>2. Theo dõi ADR, Tương tác thuốc & Sai sót:</b> Báo cáo ADR trong kỳ: <b>${escB(dls.adrCount || '0')}</b> ca (Đã gửi báo cáo quốc gia: <b>${escB(dls.adrNationalCount || '0')}</b> ca)<br>
                <b>- Đi buồng lâm sàng:</b> Tổng số: ${escB(dls.roundTotal || '0')} ca | Số ca can thiệp: ${escB(dls.roundIntervened || '0')} ca | BS đồng thuận: ${escB(dls.roundAgreed || '0')} ca<br>
                Nội dung can thiệp chính: ${nl2br(dls.interventionContent) || '—'}<br>
                Hội chẩn chuyên môn & đi buồng cùng khoa LS: ${escB(dls.consultCount || '0')} lượt/tháng<br>
                <b>- Công tác thông tin thuốc:</b> Bản tin DLS / Cảnh báo đã phát hành: ${escB(dls.bulletinCount || '0')} bản (Nội dung: ${nl2br(dls.bulletinContent) || '—'})
                ${dls.other ? `<br><b>- Công tác thường quy khác:</b> ${nl2br(dls.other)}` : ''}
            `, dls.issues, dls.solution)}

            <tr class="doc-dept-row">
                <td style="text-align:center">4</td>
                <td colspan="3">Thống kê (Người báo cáo: ${escB(tk.reporter || '……………')}) — Thời gian báo cáo: 2 phút</td>
            </tr>
            ${row('', `
                - Tiến độ nộp báo cáo định kỳ: ${chk(tk.reportTiming, 'Đúng hạn')} Đúng hạn &nbsp; ${chk(tk.reportTiming, 'Chậm')} Chậm<br>
                - Đối chiếu dữ liệu HIS (Khoa Dược – Kho – TCKT / BHYT): ${chk(tk.hisReconcile, 'Khớp')} Khớp &nbsp; ${chk(tk.hisReconcile, 'Lệch')} Lệch
                ${tk.hisNote ? ` (${nl2br(tk.hisNote)})` : ''}<br>
                - Cập nhật danh mục thuốc/VTYT, giá thầu, ánh xạ mã BHYT: ${nl2br(tk.catalogUpdate) || '—'}<br>
                - Kiểm kê, kiểm nhập phát sinh: ${nl2br(tk.inventoryNote) || 'Không'}
            `, tk.issues, tk.solution)}

            <tr class="doc-dept-row">
                <td style="text-align:center">5</td>
                <td colspan="3">Nhà thuốc bệnh viện (Người báo cáo: ${escB(nt.reporter || '……………')}) — Thời gian báo cáo: 1 phút</td>
            </tr>
            ${row('', `
                <b>1. Hoạt động bán lẻ & Phục vụ người bệnh:</b> ${chk(nt.customerFeedback, 'Không có góp ý')} Không có góp ý &nbsp; ${chk(nt.customerFeedback, 'Có góp ý')} Có góp ý
                ${nt.feedbackDetail ? ` (${nl2br(nt.feedbackDetail)})` : ''}<br>
                - Mặt hàng hết, sắp hết cần bổ sung gấp: ${nl2br(nt.urgentItems) || 'Không'}<br>
                - Mặt hàng cận hạn (&lt; 6 tháng) cần đẩy mạnh tư vấn/luân chuyển: ${nl2br(nt.nearExpiryItems) || 'Không'}<br>
                - Cập nhật hóa đơn điện tử & kiểm kê tiền – hàng/báo cáo tháng: ${chk(nt.invoiceStatus, 'Đầy đủ, khớp')} Đầy đủ, khớp &nbsp; ${chk(nt.invoiceStatus, 'Vướng mắc')} Vướng mắc
                ${nt.invoiceNote ? ` (${nl2br(nt.invoiceNote)})` : ''}
            `, nt.issues, nt.solution)}

            <tr class="doc-dept-row">
                <td style="text-align:center">6</td>
                <td colspan="3">Thực hiện 5S (Người báo cáo: ${escB(f5s.reporter || '……………')}) — Thời gian báo cáo: 1 phút</td>
            </tr>
            ${row('', `
                - Kết quả kiểm tra 5S chung: ${chk(f5s.result, 'Đạt')} Đạt &nbsp; ${chk(f5s.result, 'Cần nhắc nhở')} Cần nhắc nhở
                ${f5s.remindTarget ? ` (Khu vực/DS: ${nl2br(f5s.remindTarget)})` : ''}
            `, f5s.issues, f5s.solution)}

            <tr class="doc-dept-row">
                <td style="text-align:center">7</td>
                <td colspan="3">Công tác truyền thông (Người báo cáo: ${escB(tt.reporter || '……………')}) — Thời gian báo cáo: 1 phút</td>
            </tr>
            ${row('', `
                - Số bài truyền thông đã đăng (Facebook/Website): <b>${escB(tt.postCount || '0')}</b> bài (Chủ đề: ${nl2br(tt.topics) || '—'})<br>
                - Tiến độ theo lịch phân công: ${chk(tt.scheduleStatus, 'Đúng tiến độ')} Đúng tiến độ &nbsp; ${chk(tt.scheduleStatus, 'Chậm/Chưa đăng')} Chậm/Chưa đăng
                ${tt.delayReason ? ` (Lý do: ${nl2br(tt.delayReason)})` : ''}<br>
                - Kế hoạch bài đăng kỳ tới / Đề xuất chuyên môn: ${nl2br(tt.nextPlan) || '—'}
            `, tt.issues, tt.solution)}
        </table>

        <table>
            <tr class="doc-sec-hdr">
                <td><b>B. TRIỂN KHAI CHỈ THỊ, NGHỊ QUYẾT CẤP TRÊN</b></td>
                <td style="width:90px;text-align:right"><i>5 phút</i></td>
            </tr>
            <tr><td colspan="2">${nl2br(p.partB) || '<i>Không có</i>'}</td></tr>
            <tr class="doc-sec-hdr">
                <td><b>C. Ý KIẾN ĐỀ XUẤT CÁC DƯỢC SĨ</b></td>
                <td style="text-align:right"><i>3 phút</i></td>
            </tr>
            <tr><td colspan="2">${nl2br(p.partC) || '<i>Không có</i>'}</td></tr>
            <tr class="doc-sec-hdr">
                <td><b>PHẦN III. KẾT LUẬN</b></td>
                <td style="text-align:right"><i>3 phút</i></td>
            </tr>
            <tr><td colspan="2"><b>1. KẾT LUẬN CHUNG:</b><br>${nl2br(p.conclusion.general) || '<i>Chưa có nội dung</i>'}</td></tr>
            <tr><td colspan="2"><b>2. KHEN THƯỞNG:</b><br>${nl2br(p.conclusion.rewards) || '<i>Không có</i>'}</td></tr>
            <tr><td colspan="2"><b>3. VI PHẠM:</b><br>${nl2br(p.conclusion.violations) || '<i>Không có</i>'}</td></tr>
        </table>

        <table class="doc-noborder" style="margin-top:16px">
            <tr>
                <td style="width:50%;text-align:center">
                    <b>Thư ký</b><br><i>(Ký, ghi rõ họ tên)</i>
                    <div style="height:68px"></div>
                    <b>${escB(adm.secretaryName || briefing?.secretaryName || '')}</b>
                </td>
                <td style="width:50%;text-align:center">
                    <b>Chủ trì</b><br><i>(Chủ trì ký xác nhận)</i>
                    ${sigVisualHtml}
                    <b>${escB(sigMeta?.signedBy || adm.chairName || briefing?.chairName || 'Nguyễn Thị Hương Giang')}</b>
                </td>
            </tr>
        </table>
    `;
}

function renderStaffSelectOptions(selectedVal) {
    const list = typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) ? ALL_STAFF : [];
    const cleanSelected = typeof splitStaffNameAndPosition === 'function'
        ? splitStaffNameAndPosition(selectedVal).name
        : String(selectedVal || '').trim();
    const options = ['<option value="">-- Chọn nhân sự --</option>'];
    const hasSelected = cleanSelected && list.includes(cleanSelected);
    if (cleanSelected && !hasSelected) {
        options.push(`<option value="${escBAttr(cleanSelected)}" selected>${escB(cleanSelected)}</option>`);
    }
    [...new Set(list)].sort((a, b) => a.localeCompare(b, 'vi')).forEach(name => {
        const pos = typeof getStaffPosition === 'function' ? getStaffPosition(name) : '';
        const label = pos ? `${name} (${pos})` : name;
        options.push(`<option value="${escBAttr(name)}" ${cleanSelected === name ? 'selected' : ''}>${escB(label)}</option>`);
    });
    return options.join('');
}

function parseBriefingReporters(rawVal) {
    const parts = Array.isArray(rawVal)
        ? rawVal
        : String(rawVal || '').split(/[,;\n]+/);
    const result = [];
    const seen = new Set();
    parts.forEach(item => {
        const cleaned = typeof splitStaffNameAndPosition === 'function'
            ? splitStaffNameAndPosition(item).name
            : String(item || '').trim();
        const finalName = String(cleaned || '').trim();
        if (!finalName) return;
        const key = finalName.toLocaleLowerCase('vi');
        if (!seen.has(key)) {
            seen.add(key);
            result.push(finalName);
        }
    });
    return result;
}

function buildReporterDropdownOptions(selectedNames) {
    const selectedKeys = new Set((selectedNames || []).map(n => String(n).toLocaleLowerCase('vi')));
    const list = typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) ? ALL_STAFF : [];
    const placeholder = selectedKeys.size > 0 ? '+ Thêm người báo cáo...' : '-- Chọn nhân sự (chọn nhiều) --';
    const options = [`<option value="">${escB(placeholder)}</option>`];
    [...new Set(list)].sort((a, b) => a.localeCompare(b, 'vi')).forEach(name => {
        if (selectedKeys.has(name.toLocaleLowerCase('vi'))) return;
        const pos = typeof getStaffPosition === 'function' ? getStaffPosition(name) : '';
        const label = pos ? `${name} (${pos})` : name;
        options.push(`<option value="${escBAttr(name)}">${escB(label)}</option>`);
    });
    return options.join('');
}

function renderReporterChipsHtml(selectedNames) {
    return (selectedNames || []).map(name => `
        <span class="briefing-reporter-chip" data-reporter-name="${escBAttr(name)}">
            <span>${escB(name)}</span>
            <button type="button" class="briefing-reporter-chip-del" onclick="removeBriefingReporter(this)" title="Bỏ ${escBAttr(name)}" aria-label="Bỏ ${escBAttr(name)}"><i class="bi bi-x"></i></button>
        </span>
    `).join('');
}

function renderMultiReporterPicker(briefPath, currentValue) {
    const selected = parseBriefingReporters(currentValue);
    return `
        <div class="briefing-reporter-picker" data-reporter-picker>
            <input type="hidden" data-brief="${escBAttr(briefPath)}" value="${escBAttr(selected.join(', '))}">
            <div class="briefing-reporter-chips">${renderReporterChipsHtml(selected)}</div>
            <select class="form-select form-select-sm form-select-custom briefing-reporter-select" onchange="addBriefingReporterFromSelect(this)" aria-label="Chọn người báo cáo">
                ${buildReporterDropdownOptions(selected)}
            </select>
        </div>
    `;
}

function syncReporterPickerDom(pickerEl, selectedNames) {
    if (!pickerEl) return;
    const normalized = parseBriefingReporters(selectedNames);
    const hiddenInput = pickerEl.querySelector('input[type="hidden"][data-brief]');
    const chipsWrap = pickerEl.querySelector('.briefing-reporter-chips');
    const selectEl = pickerEl.querySelector('.briefing-reporter-select');
    if (hiddenInput) hiddenInput.value = normalized.join(', ');
    if (chipsWrap) chipsWrap.innerHTML = renderReporterChipsHtml(normalized);
    if (selectEl) {
        selectEl.innerHTML = buildReporterDropdownOptions(normalized);
        selectEl.value = '';
    }
    if (typeof updateBriefingCompletionStatus === 'function') updateBriefingCompletionStatus();
    if (typeof scheduleBriefingAutosave === 'function') scheduleBriefingAutosave();
}

function addBriefingReporterFromSelect(selectEl) {
    const picked = String(selectEl?.value || '').trim();
    if (!picked) return;
    const pickerEl = selectEl.closest('[data-reporter-picker]');
    const hiddenInput = pickerEl?.querySelector('input[type="hidden"][data-brief]');
    const current = parseBriefingReporters(hiddenInput?.value || '');
    current.push(picked);
    syncReporterPickerDom(pickerEl, current);
}

function removeBriefingReporter(btn) {
    const chip = btn?.closest('.briefing-reporter-chip');
    const pickerEl = btn?.closest('[data-reporter-picker]');
    if (!chip || !pickerEl) return;
    const targetName = String(chip.dataset.reporterName || '').toLocaleLowerCase('vi');
    const hiddenInput = pickerEl.querySelector('input[type="hidden"][data-brief]');
    const remaining = parseBriefingReporters(hiddenInput?.value || '')
        .filter(n => n.toLocaleLowerCase('vi') !== targetName);
    syncReporterPickerDom(pickerEl, remaining);
}

function renderDynamicLinesHtml(groupKey, fieldKey, list) {
    const arr = normalizeListSize(list, 4);
    return arr.map((val, idx) => `
        <div class="briefing-dynamic-row" data-list-row>
            <span class="badge bg-light text-dark border" style="min-width:26px">${idx + 1}</span>
            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow"
                data-brief-list="${escBAttr(groupKey)}.${escBAttr(fieldKey)}"
                placeholder="Nhập mục ${idx + 1} (Enter để xuống dòng)...">${escB(val)}</textarea>
            ${arr.length > 1 ? `<button type="button" class="btn btn-sm btn-outline-danger" onclick="removeBriefingListRow(this)" title="Xóa dòng"><i class="bi bi-x"></i></button>` : ''}
        </div>
    `).join('');
}

function addBriefingListRow(containerId, groupKey, fieldKey) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const count = container.querySelectorAll('[data-list-row]').length + 1;
    const div = document.createElement('div');
    div.className = 'briefing-dynamic-row';
    div.setAttribute('data-list-row', '');
    div.innerHTML = `
        <span class="badge bg-light text-dark border" style="min-width:26px">${count}</span>
        <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow"
            data-brief-list="${escBAttr(groupKey)}.${escBAttr(fieldKey)}"
            placeholder="Nhập mục ${count} (Enter để xuống dòng)..."></textarea>
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeBriefingListRow(this)" title="Xóa dòng"><i class="bi bi-x"></i></button>
    `;
    container.appendChild(div);
    const ta = div.querySelector('textarea');
    if (ta) {
        autoResizeBriefingTextarea(ta);
        ta.focus();
    }
    scheduleBriefingAutosave();
}

function removeBriefingListRow(btn) {
    const row = btn.closest('[data-list-row]');
    const parent = row?.parentElement;
    if (!row || !parent) return;
    row.remove();
    parent.querySelectorAll('[data-list-row]').forEach((el, idx) => {
        const badge = el.querySelector('.badge');
        if (badge) badge.textContent = String(idx + 1);
    });
}

function openBriefingEditor(id = null, requestedDocType = 'briefing') {
    if (typeof currentUser === 'undefined' || !currentUser || !currentUser.token) {
        showToast('Vui lòng đăng nhập để soạn biên bản!', 'warning');
        if (typeof showLoginModal === 'function') showLoginModal();
        return;
    }

    let record = null;
    if (id) {
        record = globalBriefings.find(b => String(b.id) === String(id));
        if (!record) return showToast('Không tìm thấy biên bản!', 'warning');
        if (record.status === 'Signed') {
            showToast('Biên bản đã ký duyệt và lưu Drive, mở chế độ chỉ xem.', 'primary');
            return openBriefingPreview(id);
        }
    }

    const docType = record
        ? getBriefingDocType(record)
        : (requestedDocType === 'emulation'
            ? 'emulation'
            : (requestedDocType === 'quick_briefing' ? 'quick_briefing' : 'briefing'));
    const payload = docType === 'emulation'
        ? mergeEmulationPayload(record?.payload, record?.meetingDate)
        : (docType === 'quick_briefing'
            ? mergeQuickBriefingPayload(record?.payload, record?.meetingDate)
            : mergeBriefingPayload(record?.payload, record?.meetingDate));

    const defaultTitle = docType === 'emulation'
        ? `Trích biên bản họp Khoa Dược bình xét thi đua tháng ${payload.emulation.reviewMonth} năm ${payload.emulation.reviewYear}`
        : (docType === 'quick_briefing'
            ? `Giao ban nhanh ngày ${formatBriefingDateVN(payload.admin.meetingDate)}`
            : `Biên bản giao ban ngày ${formatBriefingDateVN(payload.admin.meetingDate)}`);

    currentBriefingDraft = {
        id: record ? record.id : '',
        docType,
        status: record ? record.status : 'Draft',
        title: record ? record.title : defaultTitle,
        payload,
    };

    renderBriefingEditorForm();
    showBriefingModal('briefingEditorModal');
}

function cloneBriefing(id) {
    const source = globalBriefings.find(b => String(b.id) === String(id));
    if (!source) return;
    const docType = getBriefingDocType(source);
    const todayIso = typeof toDateInputValue === 'function' ? toDateInputValue(new Date()) : new Date().toISOString().slice(0, 10);

    if (docType === 'emulation') {
        const clonedPayload = mergeEmulationPayload(source.payload, todayIso);
        const nextReview = computeNextMonthYear(clonedPayload.emulation.reviewMonth, clonedPayload.emulation.reviewYear);
        const nextPlan = computeNextMonthYear(nextReview.month, nextReview.year);
        const oldM = clonedPayload.emulation.reviewMonth;
        const oldY = clonedPayload.emulation.reviewYear;
        clonedPayload.admin.meetingDate = todayIso;
        clonedPayload.emulation.reviewMonth = String(nextReview.month);
        clonedPayload.emulation.reviewYear = String(nextReview.year);
        clonedPayload.emulation.nextMonth = String(nextPlan.month);
        clonedPayload.emulation.nextYear = String(nextPlan.year);
        clonedPayload.emulation.evaluationSummary = String(clonedPayload.emulation.evaluationSummary || '')
            .replace(new RegExp(`tháng\\s+${oldM}\\s+năm\\s+${oldY}`, 'gi'), `tháng ${nextReview.month} năm ${nextReview.year}`);

        currentBriefingDraft = {
            id: '',
            docType: 'emulation',
            status: 'Draft',
            title: `Trích biên bản họp Khoa Dược bình xét thi đua tháng ${nextReview.month} năm ${nextReview.year}`,
            payload: clonedPayload,
        };
    } else if (docType === 'quick_briefing') {
        const clonedPayload = mergeQuickBriefingPayload(source.payload, todayIso);
        clonedPayload.admin.meetingDate = todayIso;
        clonedPayload.admin.secretaryName = currentUser?.name || clonedPayload.admin.secretaryName;

        currentBriefingDraft = {
            id: '',
            docType: 'quick_briefing',
            status: 'Draft',
            title: `Giao ban nhanh ngày ${formatBriefingDateVN(todayIso)}`,
            payload: clonedPayload,
        };
    } else {
        const clonedPayload = mergeBriefingPayload(source.payload, todayIso);
        clonedPayload.admin.meetingDate = todayIso;
        clonedPayload.admin.secretaryName = currentUser?.name || clonedPayload.admin.secretaryName;

        currentBriefingDraft = {
            id: '',
            docType: 'briefing',
            status: 'Draft',
            title: `Biên bản giao ban ngày ${formatBriefingDateVN(todayIso)}`,
            payload: clonedPayload,
        };
    }

    renderBriefingEditorForm();
    showBriefingModal('briefingEditorModal');
    showToast('Đã tạo bản nháp mới kế thừa thông tin từ kỳ trước.', 'primary');
}

function renderQuickBriefingEditorForm() {
    const body = document.getElementById('briefingEditorBody');
    const titleEl = document.getElementById('briefingEditorModalLabel');
    const subEl = document.getElementById('briefingEditorModalSubtitle');
    const signAndSaveBtn = document.getElementById('btnBriefingSaveAndSign');
    if (!body || !currentBriefingDraft) return;

    const isAdmin = typeof isAdminUser === 'function' && isAdminUser(currentUser);
    if (titleEl) {
        titleEl.textContent = currentBriefingDraft.id
            ? `Chỉnh sửa Giao ban nhanh (${currentBriefingDraft.id})`
            : 'Giao ban nhanh (Nhập văn bản)';
    }
    if (subEl) {
        subEl.textContent = 'Ghi nhanh nội dung cuộc họp giao ban bằng văn bản tự do — bỏ qua các mục chi tiết từng tổ';
    }
    if (signAndSaveBtn) {
        signAndSaveBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    }

    const p = mergeQuickBriefingPayload(currentBriefingDraft.payload, currentBriefingDraft.payload?.admin?.meetingDate);
    currentBriefingDraft.payload = p;
    const adm = p.admin;

    const savedDraftMeta = getBriefingAutosaveDraft(currentBriefingDraft.id);
    const recoveryBannerHtml = (savedDraftMeta && getBriefingDocType(savedDraftMeta.payload) === 'quick_briefing') ? `
        <div class="briefing-recovery-banner mb-3" id="briefingRecoveryBanner">
            <div class="d-flex align-items-center gap-2">
                <i class="bi bi-clock-history text-warning fs-5"></i>
                <div class="small">
                    <b>Có bản nháp tự động lưu tạm</b> lúc ${escB(savedDraftMeta.savedAtDisplay || '')}. Bạn có muốn khôi phục không?
                </div>
            </div>
            <div class="d-flex gap-2 flex-shrink-0">
                <button type="button" class="btn btn-sm btn-warning fw-bold rounded-pill px-3" onclick="restoreBriefingAutosave()">Khôi phục</button>
                <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" onclick="dismissBriefingAutosave()">Bỏ qua</button>
            </div>
        </div>
    ` : '';

    body.innerHTML = `
        <div class="briefing-editor-sticky-bar mb-3">
            <div class="d-flex align-items-center gap-2 flex-wrap">
                <span class="briefing-type-badge is-quick"><i class="bi bi-lightning-charge-fill"></i>Giao ban nhanh</span>
                <span class="text-muted small">Chỉ nhập nội dung bằng văn bản — lược bỏ toàn bộ bảng mục chi tiết từng tổ</span>
            </div>
            <div class="briefing-editor-meta-pills">
                <span class="briefing-progress-pill" id="quickBriefingStatsPill">0 dòng · 0 từ</span>
                <span class="briefing-autosave-pill" id="briefingAutosaveStatus"><i class="bi bi-cloud-check"></i> Tự lưu tạm</span>
            </div>
        </div>
        ${recoveryBannerHtml}

        <div class="briefing-section-card mb-3">
            <div class="briefing-section-title">
                <span><i class="bi bi-info-circle me-1"></i>Thông tin chung buổi giao ban</span>
            </div>
            <div class="row g-2">
                <div class="col-md-5">
                    <label class="form-label-custom">Tiêu đề biên bản</label>
                    <input type="text" class="form-control form-control-sm form-control-custom" id="briefingTitleInput" value="${escBAttr(currentBriefingDraft.title)}" placeholder="Giao ban nhanh ngày ...">
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label-custom">Ngày họp</label>
                    <input type="date" class="form-control form-control-sm form-control-custom" data-brief="admin.meetingDate" value="${escBAttr(adm.meetingDate)}" onchange="syncBriefingTitleFromDate(this.value)">
                </div>
                <div class="col-3 col-md-1">
                    <label class="form-label-custom">Bắt đầu</label>
                    <input type="time" class="form-control form-control-sm form-control-custom" id="briefStartTimeInput" data-brief="admin.startTime" value="${escBAttr(adm.startTime)}" onchange="syncBriefingDuration()">
                </div>
                <div class="col-3 col-md-1">
                    <label class="form-label-custom">Kết thúc</label>
                    <input type="time" class="form-control form-control-sm form-control-custom" id="briefEndTimeInput" data-brief="admin.endTime" value="${escBAttr(adm.endTime)}" onchange="syncBriefingDuration()">
                </div>
                <div class="col-md-3">
                    <label class="form-label-custom">Địa điểm</label>
                    <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.location" value="${escBAttr(adm.location)}" placeholder="Phòng giao ban Khoa Dược">
                </div>

                <div class="col-md-3">
                    <label class="form-label-custom">Chủ trì</label>
                    <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.chairName" value="${escBAttr(adm.chairName)}">
                    <input type="hidden" data-brief="admin.chairTitle" value="${escBAttr(adm.chairTitle)}">
                </div>
                <div class="col-md-3">
                    <label class="form-label-custom">Thư ký ghi chép</label>
                    <select class="form-select form-select-sm form-control-custom" data-brief="admin.secretaryName" onchange="syncSecretaryTitleFromSelect(this.value)">
                        ${renderStaffSelectOptions(adm.secretaryName)}
                    </select>
                    <input type="hidden" id="briefSecretaryTitleInput" data-brief="admin.secretaryTitle" value="${escBAttr(adm.secretaryTitle)}">
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label-custom">Tham dự</label>
                    <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefAttendedCount" data-brief="admin.attendedCount" value="${escBAttr(adm.attendedCount)}" oninput="syncBriefingAbsentFromCounts()">
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label-custom">Tổng quân số</label>
                    <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefTotalCount" data-brief="admin.totalCount" value="${escBAttr(adm.totalCount)}" oninput="syncBriefingAbsentFromCounts()">
                </div>
                <div class="col-md-2">
                    <label class="form-label-custom">Số người vắng</label>
                    <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefAbsentCount" data-brief="admin.absentCount" value="${escBAttr(adm.absentCount || String((adm.absentEntries || []).length))}" oninput="syncBriefingAbsentFromAbsentInput()">
                </div>
                <input type="hidden" id="briefDurationInput" data-brief="admin.durationText" value="${escBAttr(adm.durationText)}">

                <div class="col-12 ${(adm.absentEntries || []).length > 0 ? '' : 'd-none'}" id="briefAbsentSection">
                    <div class="briefing-absent-box mt-1">
                        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                            <div class="small fw-bold" style="color:var(--text-main)">
                                <i class="bi bi-person-x me-1 text-warning"></i>Danh sách vắng (<span id="briefAbsentBadgeCount">${(adm.absentEntries || []).length}</span> người)
                            </div>
                            <button type="button" class="btn btn-sm btn-outline-primary rounded-pill px-2 py-0" onclick="addBriefingAbsentRow()">
                                <i class="bi bi-plus-lg me-1"></i>Thêm người vắng
                            </button>
                        </div>
                        <div id="briefAbsentRows">${renderBriefingAbsentRowsHtml(adm.absentEntries || [])}</div>
                    </div>
                </div>
            </div>
        </div>

        <div class="briefing-section-card">
            <div class="briefing-section-title">
                <span><i class="bi bi-file-earmark-text me-1"></i>Nội dung giao ban (văn bản)</span>
                <div class="d-flex align-items-center gap-2 flex-wrap">
                    <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0" onclick="insertQuickBriefingBullet()" title="Chèn gạch đầu dòng mới">
                        <i class="bi bi-list-ul me-1"></i>+ Gạch đầu dòng
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-primary rounded-pill px-2 py-0" onclick="appendNewLineToTextarea('quickBriefingContentInput')" title="Thêm dòng mới">
                        <i class="bi bi-arrow-return-left me-1"></i>Xuống dòng
                    </button>
                </div>
            </div>
            <textarea
                id="quickBriefingContentInput"
                class="form-control form-control-custom briefing-autogrow quick-briefing-textarea"
                rows="12"
                data-brief="quickContent"
                placeholder="Nhập trực tiếp nội dung buổi giao ban tại đây...&#10;&#10;Ví dụ:&#10;- Tình hình thuốc, vật tư, kho trong ngày: ...&#10;- Các vấn đề phát sinh cần xử lý ngay: ...&#10;- Kết luận và phân công của Chủ trì: ..."
            >${escB(p.quickContent)}</textarea>
            <div class="text-muted small mt-2">
                <i class="bi bi-keyboard me-1"></i>Mẹo: Nhấn <b>Enter</b> để xuống dòng (tự tiếp nối gạch đầu dòng <code>- </code> nếu đang gạch ý). Biên bản vẫn hỗ trợ <b>Ký online 1 chạm</b>, <b>Lưu Google Drive</b> và xuất đủ <b>PDF / Word / Excel / CSV / HTML / JSON</b>.
            </div>
        </div>
    `;

    initBriefingEditorUX();
}

function insertQuickBriefingBullet() {
    const el = document.getElementById('quickBriefingContentInput');
    if (!el) return;
    const val = String(el.value || '');
    const prefix = val.length === 0 ? '- ' : (val.endsWith('\n') ? '- ' : '\n- ');
    el.value = val + prefix;
    el.focus();
    el.selectionStart = el.selectionEnd = el.value.length;
    autoResizeBriefingTextarea(el);
    scheduleBriefingAutosave();
    updateBriefingCompletionStatus();
}

function renderBriefingEditorForm() {
    if (currentBriefingDraft) {
        const dt = getBriefingDocType(currentBriefingDraft);
        if (dt === 'emulation') return renderEmulationEditorForm();
        if (dt === 'quick_briefing') return renderQuickBriefingEditorForm();
    }
    const body = document.getElementById('briefingEditorBody');
    const titleEl = document.getElementById('briefingEditorModalLabel');
    const subEl = document.getElementById('briefingEditorModalSubtitle');
    const signAndSaveBtn = document.getElementById('btnBriefingSaveAndSign');
    if (!body || !currentBriefingDraft) return;

    const isAdmin = typeof isAdminUser === 'function' && isAdminUser(currentUser);
    if (titleEl) {
        titleEl.textContent = currentBriefingDraft.id ? `Chỉnh sửa Biên bản Giao ban (${currentBriefingDraft.id})` : 'Lập Biên bản Họp Giao ban Mới';
    }
    if (subEl) {
        subEl.textContent = 'Biên bản họp giao ban Khoa Dược - VT - TBYT (28 - 30 phút/buổi)';
    }
    if (signAndSaveBtn) {
        signAndSaveBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    }

    const p = currentBriefingDraft.payload;
    const adm = p.admin;
    const sec = p.sections;

    const deptIssuesBlock = (key, data) => `
        <div class="row g-2 mt-2">
            <div class="col-md-6">
                <label class="form-label-custom">Vấn đề tồn tại / Lý do</label>
                <textarea class="form-control form-control-sm form-control-custom briefing-autogrow" rows="2" data-brief="${escBAttr(key)}.issues" placeholder="Ghi vấn đề tồn tại hoặc lý do (Enter để xuống dòng)...">${escB(data.issues)}</textarea>
            </div>
            <div class="col-md-6">
                <label class="form-label-custom">Giải pháp / Chỉ đạo của Chủ trì</label>
                <textarea class="form-control form-control-sm form-control-custom briefing-autogrow" rows="2" data-brief="${escBAttr(key)}.solution" placeholder="Ghi giải pháp hoặc chỉ đạo của Chủ trì (Enter để xuống dòng)...">${escB(data.solution)}</textarea>
            </div>
        </div>
    `;

    const savedDraftMeta = getBriefingAutosaveDraft(currentBriefingDraft.id);
    const recoveryBannerHtml = savedDraftMeta ? `
        <div class="briefing-recovery-banner mb-3" id="briefingRecoveryBanner">
            <div class="d-flex align-items-center gap-2">
                <i class="bi bi-clock-history text-warning fs-5"></i>
                <div class="small">
                    <b>Có bản nháp tự động lưu tạm</b> lúc ${escB(savedDraftMeta.savedAtDisplay || '')}. Bạn có muốn khôi phục không?
                </div>
            </div>
            <div class="d-flex gap-2 flex-shrink-0">
                <button type="button" class="btn btn-sm btn-warning fw-bold rounded-pill px-3" onclick="restoreBriefingAutosave()">Khôi phục</button>
                <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" onclick="dismissBriefingAutosave()">Bỏ qua</button>
            </div>
        </div>
    ` : '';

    body.innerHTML = `
        <div class="briefing-editor-sticky-bar mb-3">
            <div class="briefing-nav-pills">
                <button type="button" class="briefing-nav-pill active" data-sec="briefSec1" onclick="scrollBriefingSection('briefSec1', this)">Phần I. Hành chính</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept1" data-dept-key="kho" onclick="scrollBriefingSection('briefDept1', this)">1. Tổ Kho</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept2" data-dept-key="cungUng" onclick="scrollBriefingSection('briefDept2', this)">2. Cung ứng</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept3" data-dept-key="duocLamSang" onclick="scrollBriefingSection('briefDept3', this)">3. Dược LS</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept4" data-dept-key="thongKe" onclick="scrollBriefingSection('briefDept4', this)">4. Thống kê</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept5" data-dept-key="nhaThuoc" onclick="scrollBriefingSection('briefDept5', this)">5. Nhà thuốc</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept6" data-dept-key="namS" onclick="scrollBriefingSection('briefDept6', this)">6. 5S</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefDept7" data-dept-key="truyenThong" onclick="scrollBriefingSection('briefDept7', this)">7. Truyền thông</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefSecBC" onclick="scrollBriefingSection('briefSecBC', this)">Phần II.B-C</button>
                <button type="button" class="briefing-nav-pill" data-sec="briefSec3" onclick="scrollBriefingSection('briefSec3', this)">Phần III. Kết luận</button>
            </div>
            <div class="briefing-editor-meta-bar">
                <span class="briefing-editor-tip"><i class="bi bi-arrow-return-left me-1"></i>Các ô nội dung tự giãn dòng khi bấm <b>Enter</b> (tự nối tiếp gạch đầu dòng <code>- </code>)</span>
                <div class="d-flex align-items-center gap-2 flex-wrap">
                    <span class="briefing-progress-pill" id="briefingDeptProgressPill">Đã điền 0/7 tổ</span>
                    <span class="briefing-autosave-pill" id="briefingAutosaveStatus"><i class="bi bi-cloud-check me-1"></i>Tự lưu tạm đang bật</span>
                </div>
            </div>
        </div>
        ${recoveryBannerHtml}

        <div class="mb-3">
            <label class="form-label-custom">Tiêu đề biên bản</label>
            <input type="text" class="form-control form-control-custom" id="briefingTitleInput" value="${escBAttr(currentBriefingDraft.title)}" required>
        </div>

        <!-- PHẦN I -->
        <div class="briefing-part-card" id="briefSec1">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title">Phần I. Hành chính</h6>
                <span class="briefing-timing-badge">Thời gian thực hiện: 1 phút</span>
            </div>
            <div class="p-3">
                <div class="row g-3">
                    <div class="col-md-4">
                        <label class="form-label-custom">Chủ trì cuộc họp</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.chairName" value="${escBAttr(adm.chairName)}">
                    </div>
                    <div class="col-md-2">
                        <label class="form-label-custom">Chức vụ</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.chairTitle" value="${escBAttr(adm.chairTitle)}">
                    </div>
                    <div class="col-md-4">
                        <label class="form-label-custom">Thư ký</label>
                        <select class="form-select form-select-sm form-select-custom" data-brief="admin.secretaryName" onchange="syncSecretaryTitleFromSelect(this.value)">${renderStaffSelectOptions(adm.secretaryName)}</select>
                    </div>
                    <div class="col-md-2">
                        <label class="form-label-custom">Chức vụ</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.secretaryTitle" id="briefSecretaryTitleInput" value="${escBAttr(adm.secretaryTitle)}">
                    </div>
                    <div class="col-md-3 col-4">
                        <label class="form-label-custom">Tham dự</label>
                        <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefAttendedInput" data-brief="admin.attendedCount" value="${escBAttr(adm.attendedCount)}" placeholder="VD: 15" oninput="syncBriefingAbsentFromCounts()">
                    </div>
                    <div class="col-md-3 col-4">
                        <label class="form-label-custom">Tổng quân số</label>
                        <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefTotalInput" data-brief="admin.totalCount" value="${escBAttr(adm.totalCount)}" placeholder="VD: 17" oninput="syncBriefingAbsentFromCounts()">
                    </div>
                    <div class="col-md-3 col-4">
                        <label class="form-label-custom">Số người vắng</label>
                        <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefAbsentCountInput" data-brief="admin.absentCount" value="${escBAttr(adm.absentEntries?.length || 0)}" placeholder="0" oninput="syncBriefingAbsentFromAbsentInput()">
                    </div>
                    <div class="col-md-3 d-flex align-items-end">
                        <button type="button" class="btn btn-sm btn-outline-success w-100 btn-rounded" onclick="addBriefingAbsentRow()">
                            <i class="bi bi-person-dash me-1"></i>Thêm dòng vắng
                        </button>
                    </div>
                    <div class="col-12">
                        <div class="briefing-absent-box" id="briefAbsentBox">
                            <div class="briefing-absent-head">
                                <span class="small fw-bold" style="color:var(--text-main)"><i class="bi bi-people me-1 text-warning"></i>Chi tiết người vắng &amp; lý do</span>
                                <span class="badge rounded-pill ${(adm.absentEntries?.length || 0) > 0 ? 'text-bg-warning' : 'text-bg-success'}" id="briefAbsentBadge">${(adm.absentEntries?.length || 0) > 0 ? `Vắng ${adm.absentEntries.length} người` : 'Đủ quân số (không có người vắng)'}</span>
                            </div>
                            <datalist id="briefAbsentStaffList">
                                ${(typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) ? [...new Set(ALL_STAFF)].sort((a, b) => a.localeCompare(b, 'vi')) : []).map(n => `<option value="${escBAttr(n)}"></option>`).join('')}
                            </datalist>
                            <datalist id="briefAbsentReasonList">
                                <option value="Nghỉ thai sản"></option>
                                <option value="Nghỉ phép"></option>
                                <option value="Đi công tác"></option>
                                <option value="Nghỉ bù trực"></option>
                                <option value="Nghỉ ốm"></option>
                                <option value="Đi học / Tập huấn"></option>
                                <option value="Việc riêng"></option>
                            </datalist>
                            <div id="briefAbsentRowsList" class="briefing-absent-rows">
                                ${renderBriefingAbsentRowsHtml(adm.absentEntries || [])}
                            </div>
                        </div>
                    </div>
                    <div class="col-12">
                        <label class="form-label-custom">Thành phần mời tham dự khác (nếu có)</label>
                        <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="admin.invitedGuests" placeholder="Nhập tên/chức vụ thành phần mời (Enter để xuống dòng nếu nhiều người)...">${escB(adm.invitedGuests)}</textarea>
                    </div>
                    <div class="col-md-3">
                        <label class="form-label-custom">Ngày họp</label>
                        <input type="date" class="form-control form-control-sm form-control-custom" data-brief="admin.meetingDate" id="briefMeetingDateInput" value="${escBAttr(adm.meetingDate)}" onchange="syncBriefingTitleFromDate(this.value)">
                    </div>
                    <div class="col-md-3">
                        <label class="form-label-custom">Địa điểm họp</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.location" value="${escBAttr(adm.location)}">
                    </div>
                    <div class="col-md-2 col-6">
                        <label class="form-label-custom">Bắt đầu</label>
                        <input type="time" class="form-control form-control-sm form-control-custom" data-brief="admin.startTime" id="briefStartTimeInput" value="${escBAttr(adm.startTime)}" onchange="syncBriefingDuration()">
                    </div>
                    <div class="col-md-2 col-6">
                        <label class="form-label-custom">Kết thúc</label>
                        <input type="time" class="form-control form-control-sm form-control-custom" data-brief="admin.endTime" id="briefEndTimeInput" value="${escBAttr(adm.endTime)}" onchange="syncBriefingDuration()">
                    </div>
                    <div class="col-md-2">
                        <label class="form-label-custom">Tổng thời gian</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.durationText" id="briefDurationInput" value="${escBAttr(adm.durationText)}">
                    </div>
                </div>
            </div>
        </div>

        <!-- PHẦN II.A -->
        <div class="briefing-part-card">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title">Phần II. Nội dung báo cáo — A. Công tác báo cáo thường quy</h6>
                <span class="briefing-timing-badge">Tổng chuẩn: 17 phút</span>
            </div>
            <div class="p-3">
                <!-- 1. Tổ Kho -->
                <div class="briefing-dept-block" id="briefDept1">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">1. Tổ Kho <span class="briefing-timing-badge ms-1">4 phút</span></div>
                        ${renderMultiReporterPicker('sections.kho.reporter', sec.kho.reporter)}
                    </div>
                    <div class="row g-3">
                        <div class="col-md-6">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <label class="form-label-custom mb-0">+ Thuốc hết / sắp hết / dự trù chưa có hàng</label>
                                <button type="button" class="btn btn-sm btn-outline-success py-0 px-2" onclick="addBriefingListRow('khoOutOfStockList','sections.kho','outOfStock')">+ Thêm</button>
                            </div>
                            <div id="khoOutOfStockList">${renderDynamicLinesHtml('sections.kho', 'outOfStock', sec.kho.outOfStock)}</div>
                        </div>
                        <div class="col-md-6">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <label class="form-label-custom mb-0">+ Thuốc/VT cận hạn, hết hạn / ít sử dụng</label>
                                <button type="button" class="btn btn-sm btn-outline-success py-0 px-2" onclick="addBriefingListRow('khoNearExpiryList','sections.kho','nearExpiry')">+ Thêm</button>
                            </div>
                            <div id="khoNearExpiryList">${renderDynamicLinesHtml('sections.kho', 'nearExpiry', sec.kho.nearExpiry)}</div>
                        </div>
                        <div class="col-12">
                            <label class="form-label-custom">Vấn đề khác của kho (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.kho.other" placeholder="Nhập vấn đề khác của kho (Enter để xuống dòng)...">${escB(sec.kho.other)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.kho', sec.kho)}
                </div>

                <!-- 2. Tổ Cung ứng -->
                <div class="briefing-dept-block" id="briefDept2">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">2. Tổ Cung ứng và nghiệp vụ dược <span class="briefing-timing-badge ms-1">3 phút</span></div>
                        ${renderMultiReporterPicker('sections.cungUng.reporter', sec.cungUng.reporter)}
                    </div>
                    <div class="row g-2">
                        <div class="col-md-4">
                            <label class="form-label-custom">1. Gọi hàng & Giao hàng NCC</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.cungUng.deliveryStatus">
                                <option value="Đầy đủ, đúng hạn" ${sec.cungUng.deliveryStatus === 'Đầy đủ, đúng hạn' ? 'selected' : ''}>Đầy đủ, đúng hạn</option>
                                <option value="Giao thiếu/chậm" ${sec.cungUng.deliveryStatus === 'Giao thiếu/chậm' ? 'selected' : ''}>Giao thiếu/chậm</option>
                            </select>
                        </div>
                        <div class="col-md-8">
                            <label class="form-label-custom">Mặt hàng giao thiếu / chậm (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.cungUng.delayedItems" placeholder="Nhập danh sách mặt hàng giao thiếu/chậm (Enter để xuống dòng)...">${escB(sec.cungUng.delayedItems)}</textarea>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">2. Mặt hàng hết hàng / Đứt gãy nguồn cung từ nhà thầu</label>
                            <textarea class="form-control form-control-sm form-control-custom briefing-autogrow" rows="2" data-brief="sections.cungUng.shortageItems" placeholder="Liệt kê từng mặt hàng hết/đứt gãy...">${escB(sec.cungUng.shortageItems)}</textarea>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">Phương án thuốc/VTYT thay thế, mua sắm bổ sung / điều phối nội bộ</label>
                            <textarea class="form-control form-control-sm form-control-custom briefing-autogrow" rows="2" data-brief="sections.cungUng.replacementPlan" placeholder="Nhập phương án thay thế hoặc mua sắm bổ sung...">${escB(sec.cungUng.replacementPlan)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.cungUng', sec.cungUng)}
                </div>

                <!-- 3. Tổ Dược lâm sàng -->
                <div class="briefing-dept-block" id="briefDept3">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">3. Tổ Dược lâm sàng <span class="briefing-timing-badge ms-1">5 phút</span></div>
                        ${renderMultiReporterPicker('sections.duocLamSang.reporter', sec.duocLamSang.reporter)}
                    </div>
                    <div class="row g-2">
                        <div class="col-md-2 col-4">
                            <label class="form-label-custom">Tổng cỡ mẫu</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.sampleTotal" value="${escBAttr(sec.duocLamSang.sampleTotal)}">
                        </div>
                        <div class="col-md-2 col-4">
                            <label class="form-label-custom">Ngoại trú</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.sampleOutpatient" value="${escBAttr(sec.duocLamSang.sampleOutpatient)}">
                        </div>
                        <div class="col-md-2 col-4">
                            <label class="form-label-custom">Nội trú</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.sampleInpatient" value="${escBAttr(sec.duocLamSang.sampleInpatient)}">
                        </div>
                        <div class="col-md-3">
                            <label class="form-label-custom">BS vi phạm nhiều nhất</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.duocLamSang.topDoctor" placeholder="Nhập tên bác sĩ...">${escB(sec.duocLamSang.topDoctor)}</textarea>
                        </div>
                        <div class="col-md-3">
                            <label class="form-label-custom">Khoa vi phạm nhiều nhất</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.duocLamSang.topDepartment" placeholder="Nhập tên khoa...">${escB(sec.duocLamSang.topDepartment)}</textarea>
                        </div>
                        <div class="col-md-2 col-6">
                            <label class="form-label-custom">Số ca ADR</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.adrCount" value="${escBAttr(sec.duocLamSang.adrCount)}">
                        </div>
                        <div class="col-md-2 col-6">
                            <label class="form-label-custom">Đã gửi QG</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.adrNationalCount" value="${escBAttr(sec.duocLamSang.adrNationalCount)}">
                        </div>
                        <div class="col-md-2 col-4">
                            <label class="form-label-custom">Đi buồng (ca)</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.roundTotal" value="${escBAttr(sec.duocLamSang.roundTotal)}">
                        </div>
                        <div class="col-md-2 col-4">
                            <label class="form-label-custom">Can thiệp (ca)</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.roundIntervened" value="${escBAttr(sec.duocLamSang.roundIntervened)}">
                        </div>
                        <div class="col-md-2 col-4">
                            <label class="form-label-custom">BS đồng thuận</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.roundAgreed" value="${escBAttr(sec.duocLamSang.roundAgreed)}">
                        </div>
                        <div class="col-md-2">
                            <label class="form-label-custom">Hội chẩn (lượt)</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.consultCount" value="${escBAttr(sec.duocLamSang.consultCount)}">
                        </div>
                        <div class="col-12">
                            <label class="form-label-custom">Nội dung can thiệp chính (liều dùng, đường dùng, trùng lặp, chống chỉ định...)</label>
                            <textarea rows="2" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.duocLamSang.interventionContent" placeholder="Nhập các nội dung can thiệp chính (Enter để xuống dòng từng ý)...">${escB(sec.duocLamSang.interventionContent)}</textarea>
                        </div>
                        <div class="col-md-3">
                            <label class="form-label-custom">Số bản tin DLS phát hành</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.duocLamSang.bulletinCount" value="${escBAttr(sec.duocLamSang.bulletinCount)}">
                        </div>
                        <div class="col-md-9">
                            <label class="form-label-custom">Nội dung bản tin / cảnh báo an toàn thuốc</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.duocLamSang.bulletinContent" placeholder="Nhập tiêu đề/nội dung bản tin hoặc cảnh báo an toàn thuốc...">${escB(sec.duocLamSang.bulletinContent)}</textarea>
                        </div>
                        <div class="col-12">
                            <label class="form-label-custom">Công tác thường quy khác (nếu có phát sinh)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.duocLamSang.other" placeholder="Nhập công tác phát sinh khác (Enter để xuống dòng)...">${escB(sec.duocLamSang.other)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.duocLamSang', sec.duocLamSang)}
                </div>

                <!-- 4. Thống kê -->
                <div class="briefing-dept-block" id="briefDept4">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">4. Thống kê <span class="briefing-timing-badge ms-1">2 phút</span></div>
                        ${renderMultiReporterPicker('sections.thongKe.reporter', sec.thongKe.reporter)}
                    </div>
                    <div class="row g-2">
                        <div class="col-md-3">
                            <label class="form-label-custom">Nộp báo cáo định kỳ</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.thongKe.reportTiming">
                                <option value="Đúng hạn" ${sec.thongKe.reportTiming === 'Đúng hạn' ? 'selected' : ''}>Đúng hạn</option>
                                <option value="Chậm" ${sec.thongKe.reportTiming === 'Chậm' ? 'selected' : ''}>Chậm</option>
                            </select>
                        </div>
                        <div class="col-md-3">
                            <label class="form-label-custom">Đối chiếu dữ liệu HIS</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.thongKe.hisReconcile">
                                <option value="Khớp" ${sec.thongKe.hisReconcile === 'Khớp' ? 'selected' : ''}>Khớp</option>
                                <option value="Lệch" ${sec.thongKe.hisReconcile === 'Lệch' ? 'selected' : ''}>Lệch</option>
                            </select>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">Chi tiết lệch HIS (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.thongKe.hisNote" placeholder="Ghi chi tiết lệch HIS (Enter để xuống dòng)...">${escB(sec.thongKe.hisNote)}</textarea>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">Cập nhật danh mục thuốc/VTYT, giá thầu, ánh xạ mã BHYT</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.thongKe.catalogUpdate" placeholder="Nhập nội dung cập nhật danh mục, giá thầu...">${escB(sec.thongKe.catalogUpdate)}</textarea>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">Kiểm kê, kiểm nhập: vấn đề phát sinh (hạn dùng/lô/SL)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.thongKe.inventoryNote" placeholder="Nhập vấn đề phát sinh khi kiểm kê, kiểm nhập...">${escB(sec.thongKe.inventoryNote)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.thongKe', sec.thongKe)}
                </div>

                <!-- 5. Nhà thuốc bệnh viện -->
                <div class="briefing-dept-block" id="briefDept5">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">5. Nhà thuốc bệnh viện <span class="briefing-timing-badge ms-1">1 phút</span></div>
                        ${renderMultiReporterPicker('sections.nhaThuoc.reporter', sec.nhaThuoc.reporter)}
                    </div>
                    <div class="row g-2">
                        <div class="col-md-4">
                            <label class="form-label-custom">Phản hồi người bệnh & tư vấn</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.nhaThuoc.customerFeedback">
                                <option value="Không có góp ý" ${sec.nhaThuoc.customerFeedback === 'Không có góp ý' ? 'selected' : ''}>Không có góp ý</option>
                                <option value="Có góp ý" ${sec.nhaThuoc.customerFeedback === 'Có góp ý' ? 'selected' : ''}>Có góp ý</option>
                            </select>
                        </div>
                        <div class="col-md-8">
                            <label class="form-label-custom">Nội dung góp ý (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.nhaThuoc.feedbackDetail" placeholder="Ghi nhận phản hồi của người bệnh (Enter để xuống dòng)...">${escB(sec.nhaThuoc.feedbackDetail)}</textarea>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">Mặt hàng hết, sắp hết cần bổ sung gấp</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.nhaThuoc.urgentItems" placeholder="Liệt kê mặt hàng cần bổ sung gấp...">${escB(sec.nhaThuoc.urgentItems)}</textarea>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label-custom">Mặt hàng cận hạn (&lt; 6 tháng) cần luân chuyển</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.nhaThuoc.nearExpiryItems" placeholder="Liệt kê mặt hàng cận hạn cần tư vấn/luân chuyển...">${escB(sec.nhaThuoc.nearExpiryItems)}</textarea>
                        </div>
                        <div class="col-md-4">
                            <label class="form-label-custom">Hóa đơn điện tử & kiểm kê tiền - hàng</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.nhaThuoc.invoiceStatus">
                                <option value="Đầy đủ, khớp" ${sec.nhaThuoc.invoiceStatus === 'Đầy đủ, khớp' ? 'selected' : ''}>Đầy đủ, khớp</option>
                                <option value="Vướng mắc" ${sec.nhaThuoc.invoiceStatus === 'Vướng mắc' ? 'selected' : ''}>Vướng mắc</option>
                            </select>
                        </div>
                        <div class="col-md-8">
                            <label class="form-label-custom">Chi tiết vướng mắc (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.nhaThuoc.invoiceNote" placeholder="Ghi chi tiết vướng mắc hóa đơn/kiểm kê...">${escB(sec.nhaThuoc.invoiceNote)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.nhaThuoc', sec.nhaThuoc)}
                </div>

                <!-- 6. Thực hiện 5S -->
                <div class="briefing-dept-block" id="briefDept6">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">6. Thực hiện 5S <span class="briefing-timing-badge ms-1">1 phút</span></div>
                        ${renderMultiReporterPicker('sections.namS.reporter', sec.namS.reporter)}
                    </div>
                    <div class="row g-2">
                        <div class="col-md-4">
                            <label class="form-label-custom">Kết quả kiểm tra 5S chung</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.namS.result">
                                <option value="Đạt" ${sec.namS.result === 'Đạt' ? 'selected' : ''}>Đạt</option>
                                <option value="Cần nhắc nhở" ${sec.namS.result === 'Cần nhắc nhở' ? 'selected' : ''}>Cần nhắc nhở</option>
                            </select>
                        </div>
                        <div class="col-md-8">
                            <label class="form-label-custom">Khu vực / Dược sĩ cần nhắc nhở (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.namS.remindTarget" placeholder="Nhập khu vực hoặc dược sĩ cần nhắc nhở (Enter để xuống dòng)...">${escB(sec.namS.remindTarget)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.namS', sec.namS)}
                </div>

                <!-- 7. Công tác truyền thông -->
                <div class="briefing-dept-block mb-0" id="briefDept7">
                    <div class="briefing-dept-head">
                        <div class="briefing-dept-title">7. Công tác truyền thông <span class="briefing-timing-badge ms-1">1 phút</span></div>
                        ${renderMultiReporterPicker('sections.truyenThong.reporter', sec.truyenThong.reporter)}
                    </div>
                    <div class="row g-2">
                        <div class="col-md-3">
                            <label class="form-label-custom">Số bài đã đăng (FB/Web)</label>
                            <input type="text" class="form-control form-control-sm form-control-custom" data-brief="sections.truyenThong.postCount" value="${escBAttr(sec.truyenThong.postCount)}">
                        </div>
                        <div class="col-md-9">
                            <label class="form-label-custom">Chủ đề đã đăng</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.truyenThong.topics" placeholder="Nhập từng chủ đề đã đăng (Enter để xuống dòng)...">${escB(sec.truyenThong.topics)}</textarea>
                        </div>
                        <div class="col-md-4">
                            <label class="form-label-custom">Tiến độ theo lịch phân công</label>
                            <select class="form-select form-select-sm form-select-custom" data-brief="sections.truyenThong.scheduleStatus">
                                <option value="Đúng tiến độ" ${sec.truyenThong.scheduleStatus === 'Đúng tiến độ' ? 'selected' : ''}>Đúng tiến độ</option>
                                <option value="Chậm/Chưa đăng" ${sec.truyenThong.scheduleStatus === 'Chậm/Chưa đăng' ? 'selected' : ''}>Chậm/Chưa đăng</option>
                            </select>
                        </div>
                        <div class="col-md-8">
                            <label class="form-label-custom">Lý do chậm / chưa đăng (nếu có)</label>
                            <textarea rows="1" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.truyenThong.delayReason" placeholder="Nhập lý do chậm/chưa đăng...">${escB(sec.truyenThong.delayReason)}</textarea>
                        </div>
                        <div class="col-12">
                            <label class="form-label-custom">Kế hoạch bài đăng kỳ tới / Đề xuất chủ đề chuyên môn</label>
                            <textarea rows="2" class="form-control form-control-sm form-control-custom briefing-autogrow" data-brief="sections.truyenThong.nextPlan" placeholder="Nhập kế hoạch bài đăng kỳ tới hoặc đề xuất chủ đề (Enter để xuống dòng)...">${escB(sec.truyenThong.nextPlan)}</textarea>
                        </div>
                    </div>
                    ${deptIssuesBlock('sections.truyenThong', sec.truyenThong)}
                </div>
            </div>
        </div>

        <!-- PHẦN II.B & C -->
        <div class="briefing-part-card" id="briefSecBC">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title">B. Triển khai chỉ thị, nghị quyết cấp trên &amp; C. Ý kiến đề xuất</h6>
                <span class="briefing-timing-badge">5 phút + 3 phút</span>
            </div>
            <div class="p-3 row g-3">
                <div class="col-md-6">
                    <label class="form-label-custom">B. Triển khai chỉ thị, nghị quyết cấp trên (5 phút)</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="4" data-brief="partB" placeholder="Nhập các văn bản, chỉ thị, nghị quyết mới cần triển khai...">${escB(p.partB)}</textarea>
                </div>
                <div class="col-md-6">
                    <label class="form-label-custom">C. Ý kiến đề xuất các Dược sĩ (3 phút)</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="4" data-brief="partC" placeholder="Ghi nhận ý kiến, đề xuất của các Dược sĩ trong khoa...">${escB(p.partC)}</textarea>
                </div>
            </div>
        </div>

        <!-- PHẦN III -->
        <div class="briefing-part-card mb-0" id="briefSec3">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title">Phần III. Kết luận</h6>
                <div class="d-flex align-items-center gap-2">
                    <button type="button" class="btn btn-sm btn-outline-primary rounded-pill px-3" onclick="prefillComplianceIntoBriefing()">
                        <i class="bi bi-magic me-1"></i>Nạp Khen thưởng / Vi phạm từ Nội quy
                    </button>
                    <span class="briefing-timing-badge">3 phút</span>
                </div>
            </div>
            <div class="p-3 row g-3">
                <div class="col-12">
                    <label class="form-label-custom">1. Kết luận chung</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="3" data-brief="conclusion.general" placeholder="Kết luận chung của Chủ trì cuộc họp...">${escB(p.conclusion.general)}</textarea>
                </div>
                <div class="col-md-6">
                    <label class="form-label-custom">2. Khen thưởng</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="3" id="briefConclusionRewards" data-brief="conclusion.rewards" placeholder="Ghi nhận khen thưởng...">${escB(p.conclusion.rewards)}</textarea>
                </div>
                <div class="col-md-6">
                    <label class="form-label-custom">3. Vi phạm</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="3" id="briefConclusionViolations" data-brief="conclusion.violations" placeholder="Ghi nhận vi phạm / nhắc nhở...">${escB(p.conclusion.violations)}</textarea>
                </div>
            </div>
        </div>
    `;

    initBriefingEditorUX();
}

/* ── Smart Auto-Grow Textareas, Bullet Enter, Dept Progress & Local Auto-Save ── */
let briefingAutosaveTimer = null;
let briefingModalShownBound = false;

function autoResizeBriefingTextarea(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    const maxH = 340;
    const nextH = Math.min(maxH, Math.max(el.scrollHeight + 2, 34));
    el.style.height = `${nextH}px`;
    el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
}

function resizeAllBriefingTextareas() {
    const body = document.getElementById('briefingEditorBody');
    if (!body) return;
    body.querySelectorAll('textarea.briefing-autogrow').forEach(autoResizeBriefingTextarea);
}

function computeBulletEnterContinuation(value, selStart, selEnd) {
    const text = String(value ?? '');
    const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
    const lineBeforeCursor = text.slice(lineStart, selStart);

    // Match "- ", "+ ", "• ", or "1. " with optional leading spaces
    const bulletMatch = lineBeforeCursor.match(/^(\s*)([-+•])\s+(.*)$/);
    if (bulletMatch) {
        const [, indent, sym, content] = bulletMatch;
        if (!content.trim() && selStart === selEnd) {
            // Empty bullet line -> clear bullet prefix cleanly
            return {
                nextValue: text.slice(0, lineStart) + text.slice(selEnd),
                nextCursor: lineStart,
            };
        }
        const insertion = `\n${indent}${sym} `;
        return {
            nextValue: text.slice(0, selStart) + insertion + text.slice(selEnd),
            nextCursor: selStart + insertion.length,
        };
    }

    const numMatch = lineBeforeCursor.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (numMatch) {
        const [, indent, numStr, content] = numMatch;
        if (!content.trim() && selStart === selEnd) {
            return {
                nextValue: text.slice(0, lineStart) + text.slice(selEnd),
                nextCursor: lineStart,
            };
        }
        const insertion = `\n${indent}${Number(numStr) + 1}. `;
        return {
            nextValue: text.slice(0, selStart) + insertion + text.slice(selEnd),
            nextCursor: selStart + insertion.length,
        };
    }

    return null;
}

function handleBriefingTextareaKeydown(e) {
    const el = e.target;
    if (!el || el.tagName !== 'TEXTAREA' || !el.classList.contains('briefing-autogrow')) return;
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;

    const result = computeBulletEnterContinuation(el.value, el.selectionStart, el.selectionEnd);
    if (!result) return;

    e.preventDefault();
    el.value = result.nextValue;
    el.setSelectionRange(result.nextCursor, result.nextCursor);
    autoResizeBriefingTextarea(el);
    scheduleBriefingAutosave();
}

function getBriefingAutosaveKey(draftId, docTypeOverride) {
    const userKey = (typeof currentUser !== 'undefined' && currentUser?.username) ? currentUser.username : 'guest';
    const dt = docTypeOverride || (currentBriefingDraft ? getBriefingDocType(currentBriefingDraft) : 'briefing');
    return `briefing_autosave_${userKey}_${dt}_${draftId || 'new'}`;
}

function getBriefingAutosaveDraft(draftId) {
    try {
        if (typeof localStorage === 'undefined') return null;
        const raw = localStorage.getItem(getBriefingAutosaveKey(draftId));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.payload) return null;
        return parsed;
    } catch {
        return null;
    }
}

function clearBriefingAutosave(draftId = currentBriefingDraft?.id) {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(getBriefingAutosaveKey(draftId));
        }
    } catch { /* ignore storage errors */ }
}

function scheduleBriefingAutosave() {
    clearTimeout(briefingAutosaveTimer);
    briefingAutosaveTimer = setTimeout(() => {
        if (!currentBriefingDraft) return;
        try {
            if (typeof localStorage === 'undefined') return;
            const payload = collectBriefingPayloadFromForm();
            const title = (document.getElementById('briefingTitleInput')?.value || '').trim() || currentBriefingDraft.title;
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            const ss = String(now.getSeconds()).padStart(2, '0');
            const savedAtDisplay = `${hh}:${mm}:${ss}`;
            localStorage.setItem(getBriefingAutosaveKey(currentBriefingDraft.id), JSON.stringify({
                title,
                payload,
                savedAt: now.toISOString(),
                savedAtDisplay,
            }));
            const pill = document.getElementById('briefingAutosaveStatus');
            if (pill) {
                pill.innerHTML = `<i class="bi bi-cloud-check-fill text-success me-1"></i>Đã tự lưu tạm lúc ${hh}:${mm}`;
            }
        } catch { /* ignore quota errors */ }
        updateBriefingCompletionStatus();
    }, 600);
}

function restoreBriefingAutosave() {
    if (!currentBriefingDraft) return;
    const saved = getBriefingAutosaveDraft(currentBriefingDraft.id);
    if (!saved) return;
    currentBriefingDraft.title = saved.title || currentBriefingDraft.title;
    currentBriefingDraft.payload = mergeBriefingPayload(saved.payload, saved.payload?.admin?.meetingDate);
    clearBriefingAutosave(currentBriefingDraft.id);
    renderBriefingEditorForm();
    showToast('Đã khôi phục bản nháp tự lưu tạm!', 'success');
}

function dismissBriefingAutosave() {
    clearBriefingAutosave(currentBriefingDraft?.id);
    document.getElementById('briefingRecoveryBanner')?.remove();
}

function renderEmulationEditorForm() {
    const body = document.getElementById('briefingEditorBody');
    const titleEl = document.getElementById('briefingEditorModalLabel');
    const subEl = document.getElementById('briefingEditorModalSubtitle');
    const signAndSaveBtn = document.getElementById('btnBriefingSaveAndSign');
    if (!body || !currentBriefingDraft) return;

    const isAdmin = typeof isAdminUser === 'function' && isAdminUser(currentUser);
    if (titleEl) {
        titleEl.textContent = currentBriefingDraft.id
            ? `Chỉnh sửa Biên bản Bình xét thi đua (${currentBriefingDraft.id})`
            : 'Lập Trích Biên bản Bình xét Thi đua';
    }
    if (subEl) {
        subEl.textContent = 'Trích biên bản họp Khoa Dược bình xét thi đua hàng tháng (Times New Roman A4)';
    }
    if (signAndSaveBtn) {
        signAndSaveBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    }

    const p = mergeEmulationPayload(currentBriefingDraft.payload, currentBriefingDraft.payload?.admin?.meetingDate);
    currentBriefingDraft.payload = p;
    const adm = p.admin;
    const emu = p.emulation;
    const absentDiff = calcAbsentCountFromAttendance(adm.attendedCount, adm.totalCount);

    const savedDraftMeta = getBriefingAutosaveDraft(currentBriefingDraft.id);
    const recoveryBannerHtml = (savedDraftMeta && getBriefingDocType(savedDraftMeta.payload) === 'emulation') ? `
        <div class="briefing-recovery-banner mb-3" id="briefingRecoveryBanner">
            <div class="d-flex align-items-center gap-2">
                <i class="bi bi-clock-history text-warning fs-5"></i>
                <div class="small">
                    <b>Có bản nháp tự động lưu tạm</b> lúc ${escB(savedDraftMeta.savedAtDisplay || '')}. Bạn có muốn khôi phục không?
                </div>
            </div>
            <div class="d-flex gap-2 flex-shrink-0">
                <button type="button" class="btn btn-sm btn-warning fw-bold rounded-pill px-3" onclick="restoreBriefingAutosave()">Khôi phục</button>
                <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" onclick="dismissBriefingAutosave()">Bỏ qua</button>
            </div>
        </div>
    ` : '';

    const monthOptions = (selected) => Array.from({ length: 12 }, (_, idx) => {
        const m = String(idx + 1);
        return `<option value="${m}" ${String(selected) === m ? 'selected' : ''}>Tháng ${m}</option>`;
    }).join('');

    body.innerHTML = `
        <div class="briefing-editor-sticky-bar mb-3">
            <div class="briefing-nav-pills">
                <button type="button" class="briefing-nav-pill active" onclick="scrollBriefingSection('emuSec1', this)">I. Tổ chức</button>
                <button type="button" class="briefing-nav-pill" onclick="scrollBriefingSection('emuSec2A', this)">II.1. Tổng kết tháng</button>
                <button type="button" class="briefing-nav-pill" onclick="scrollBriefingSection('emuSec2B', this)">II.2. Phương hướng</button>
                <button type="button" class="briefing-nav-pill" onclick="scrollBriefingSection('emuSec3', this)">III. Đánh giá &amp; Kết thúc</button>
                <button type="button" class="briefing-nav-pill" onclick="scrollBriefingSection('emuSecPreview', this)"><i class="bi bi-eye me-1"></i>Xem trước đúng mẫu A4</button>
            </div>
            <div class="briefing-editor-meta-bar">
                <span class="briefing-editor-tip"><i class="bi bi-award-fill text-warning me-1"></i>Mẫu chuẩn <b>Trích biên bản họp Khoa Dược bình xét thi đua</b> · Mỗi dòng là 1 đoạn thụt đầu dòng trên bản in</span>
                <div class="d-flex align-items-center gap-2 flex-wrap">
                    <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill py-0 px-2" style="font-size:0.72rem" onclick="resetEmulationDefaultTemplates()">
                        <i class="bi bi-arrow-counterclockwise me-1"></i>Nạp câu chữ mẫu chuẩn
                    </button>
                    <span class="briefing-autosave-pill" id="briefingAutosaveStatus"><i class="bi bi-cloud-check me-1"></i>Tự lưu tạm đang bật</span>
                </div>
            </div>
        </div>
        ${recoveryBannerHtml}

        <div class="mb-3">
            <label class="form-label-custom">Tiêu đề biên bản (hiển thị trong danh sách &amp; tên file)</label>
            <input type="text" class="form-control form-control-custom" id="briefingTitleInput" value="${escBAttr(currentBriefingDraft.title)}" required>
        </div>

        <!-- PHẦN I: TỔ CHỨC & KỲ BÌNH XÉT -->
        <div class="briefing-part-card" id="emuSec1">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title">I. Tổ chức &amp; Kỳ bình xét thi đua</h6>
                <span class="briefing-timing-badge">Đúng mẫu Trích biên bản bình xét</span>
            </div>
            <div class="p-3">
                <div class="row g-3">
                    <div class="col-md-3 col-6">
                        <label class="form-label-custom">Tháng bình xét <span class="text-danger">*</span></label>
                        <select class="form-select form-select-sm form-select-custom" id="emuReviewMonthInput" data-brief="emulation.reviewMonth" onchange="syncEmulationPeriod()">
                            ${monthOptions(emu.reviewMonth)}
                        </select>
                    </div>
                    <div class="col-md-3 col-6">
                        <label class="form-label-custom">Năm bình xét <span class="text-danger">*</span></label>
                        <input type="number" min="2020" max="2040" class="form-control form-control-sm form-control-custom" id="emuReviewYearInput" data-brief="emulation.reviewYear" value="${escBAttr(emu.reviewYear)}" oninput="syncEmulationPeriod()">
                    </div>
                    <div class="col-md-3 col-6">
                        <label class="form-label-custom">Thời gian họp</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.meetingTime" value="${escBAttr(adm.meetingTime)}" placeholder="VD: 11h30p" oninput="refreshEmulationLivePreview()">
                    </div>
                    <div class="col-md-3 col-6">
                        <label class="form-label-custom">Ngày họp</label>
                        <input type="date" class="form-control form-control-sm form-control-custom" data-brief="admin.meetingDate" id="briefMeetingDateInput" value="${escBAttr(adm.meetingDate)}" onchange="refreshEmulationLivePreview()">
                    </div>
                    <div class="col-md-4">
                        <label class="form-label-custom">Địa điểm</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.location" value="${escBAttr(adm.location)}" oninput="refreshEmulationLivePreview()">
                    </div>
                    <div class="col-md-4">
                        <label class="form-label-custom">Chủ trì (Trưởng khoa)</label>
                        <input type="text" class="form-control form-control-sm form-control-custom" data-brief="admin.chairName" value="${escBAttr(adm.chairName)}" oninput="refreshEmulationLivePreview()">
                    </div>
                    <div class="col-md-4">
                        <label class="form-label-custom">Ghi chép / Thư ký</label>
                        <select class="form-select form-select-sm form-select-custom" data-brief="admin.secretaryName" onchange="refreshEmulationLivePreview()">
                            ${renderStaffSelectOptions(adm.secretaryName)}
                        </select>
                    </div>
                    <div class="col-md-3 col-4">
                        <label class="form-label-custom">Có mặt (đ/c)</label>
                        <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefAttendedInput" data-brief="admin.attendedCount" value="${escBAttr(adm.attendedCount)}" placeholder="VD: 15" oninput="syncBriefingAbsentFromCounts()">
                    </div>
                    <div class="col-md-3 col-4">
                        <label class="form-label-custom">Tổng số (đ/c)</label>
                        <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefTotalInput" data-brief="admin.totalCount" value="${escBAttr(adm.totalCount)}" placeholder="VD: 17" oninput="syncBriefingAbsentFromCounts()">
                    </div>
                    <div class="col-md-3 col-4">
                        <label class="form-label-custom">Số người vắng</label>
                        <input type="number" min="0" class="form-control form-control-sm form-control-custom" id="briefAbsentCountInput" data-brief="admin.absentCount" value="${escBAttr(adm.absentEntries?.length || 0)}" placeholder="0" oninput="syncBriefingAbsentFromAbsentInput()">
                    </div>
                    <div class="col-md-3 d-flex align-items-end">
                        <button type="button" class="btn btn-sm btn-outline-success w-100 btn-rounded" onclick="addBriefingAbsentRow()">
                            <i class="bi bi-person-dash me-1"></i>Thêm dòng vắng
                        </button>
                    </div>
                    <div class="col-12">
                        <div class="briefing-absent-box" id="briefAbsentBox">
                            <div class="briefing-absent-head">
                                <span class="small fw-bold" style="color:var(--text-main)"><i class="bi bi-people me-1 text-warning"></i>Chi tiết người vắng &amp; lý do (tự hiện trong ngoặc sau Có mặt)</span>
                                <span class="badge rounded-pill ${(adm.absentEntries?.length || 0) > 0 ? 'text-bg-warning' : 'text-bg-success'}" id="briefAbsentBadge">${(adm.absentEntries?.length || 0) > 0 ? `Vắng ${adm.absentEntries.length} người` : 'Đủ quân số (không có người vắng)'}</span>
                            </div>
                            <datalist id="briefAbsentStaffList">
                                ${(typeof ALL_STAFF !== 'undefined' && Array.isArray(ALL_STAFF) ? [...new Set(ALL_STAFF)].sort((a, b) => a.localeCompare(b, 'vi')) : []).map(n => `<option value="${escBAttr(n)}"></option>`).join('')}
                            </datalist>
                            <datalist id="briefAbsentReasonList">
                                <option value="Nghỉ thai sản"></option>
                                <option value="Nghỉ phép"></option>
                                <option value="Đi công tác"></option>
                                <option value="Nghỉ bù trực"></option>
                                <option value="Nghỉ ốm"></option>
                                <option value="Đi học / Tập huấn"></option>
                                <option value="Việc riêng"></option>
                            </datalist>
                            <div id="briefAbsentRowsList" class="briefing-absent-rows">
                                ${renderBriefingAbsentRowsHtml(adm.absentEntries || [])}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- PHẦN II.1: TỔNG KẾT CÔNG TÁC DƯỢC -->
        <div class="briefing-part-card" id="emuSec2A">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title" id="emuSec2ATitle">II.1. Tổng kết công tác dược tháng ${escB(emu.reviewMonth)} năm ${escB(emu.reviewYear)}</h6>
                <span class="briefing-timing-badge">Enter để xuống đoạn mới</span>
            </div>
            <div class="p-3 row g-3">
                <div class="col-12">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <label class="form-label-custom mb-0">A. Những thuận lợi (mỗi dòng xuất thành 1 đoạn thụt đầu dòng chuẩn hành chính)</label>
                        <button type="button" class="btn btn-sm btn-outline-success py-0 px-2" onclick="appendNewLineToTextarea('emuAdvantagesInput')">+ Thêm ý mới</button>
                    </div>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="5" id="emuAdvantagesInput" data-brief="emulation.advantages" placeholder="Nhập các thuận lợi trong tháng (Enter để xuống dòng)...">${escB(emu.advantages)}</textarea>
                </div>
                <div class="col-12">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <label class="form-label-custom mb-0">B. Về khó khăn</label>
                        <button type="button" class="btn btn-sm btn-outline-success py-0 px-2" onclick="appendNewLineToTextarea('emuDifficultiesInput')">+ Thêm ý mới</button>
                    </div>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="2" id="emuDifficultiesInput" data-brief="emulation.difficulties" placeholder="Nhập các khó khăn, tồn tại trong tháng (Enter để xuống dòng)...">${escB(emu.difficulties)}</textarea>
                </div>
            </div>
        </div>

        <!-- PHẦN II.2: PHƯƠNG HƯỚNG HOẠT ĐỘNG THÁNG TIẾP THEO -->
        <div class="briefing-part-card" id="emuSec2B">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title" id="emuSec2BTitle">II.2. Phương hướng hoạt động tháng ${escB(emu.nextMonth)} năm ${escB(emu.nextYear)}</h6>
                <div class="d-flex align-items-center gap-2">
                    <select class="form-select form-select-sm form-select-custom" style="width:110px" id="emuNextMonthInput" data-brief="emulation.nextMonth" onchange="syncEmulationNextPeriodLabel()">
                        ${monthOptions(emu.nextMonth)}
                    </select>
                    <input type="number" min="2020" max="2040" class="form-control form-control-sm form-control-custom" style="width:86px" id="emuNextYearInput" data-brief="emulation.nextYear" value="${escBAttr(emu.nextYear)}" oninput="syncEmulationNextPeriodLabel()">
                </div>
            </div>
            <div class="p-3">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    <label class="form-label-custom mb-0">Nội dung phương hướng hoạt động (mỗi dòng là 1 đoạn thụt đầu dòng)</label>
                    <button type="button" class="btn btn-sm btn-outline-success py-0 px-2" onclick="appendNewLineToTextarea('emuDirectionsInput')">+ Thêm ý mới</button>
                </div>
                <textarea class="form-control form-control-custom briefing-autogrow" rows="5" id="emuDirectionsInput" data-brief="emulation.directions" placeholder="Nhập phương hướng hoạt động tháng tới (Enter để xuống dòng)...">${escB(emu.directions)}</textarea>
            </div>
        </div>

        <!-- PHẦN III: ĐÁNH GIÁ VIÊN CHỨC TRONG KHOA -->
        <div class="briefing-part-card" id="emuSec3">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title" id="emuSec3Title">III. Đánh giá viên chức trong khoa tháng ${escB(emu.reviewMonth)} năm ${escB(emu.reviewYear)}</h6>
                <span class="briefing-timing-badge">Đánh giá &amp; Thông qua</span>
            </div>
            <div class="p-3 row g-3">
                <div class="col-12">
                    <label class="form-label-custom">Nội dung tự kiểm điểm và nhận xét của Trưởng khoa</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="4" id="emuEvaluationInput" data-brief="emulation.evaluationSummary" placeholder="Nhập nội dung đánh giá viên chức trong khoa...">${escB(emu.evaluationSummary)}</textarea>
                </div>
                <div class="col-12">
                    <label class="form-label-custom">Câu kết thông qua &amp; tỷ lệ nhất trí toàn khoa</label>
                    <textarea class="form-control form-control-custom briefing-autogrow" rows="1" id="emuConsensusInput" data-brief="emulation.consensusLine" placeholder="VD: Cuộc họp thông qua và kết thúc nhất trí toàn khoa 14/14 =100%.">${escB(emu.consensusLine)}</textarea>
                </div>
            </div>
        </div>

        <!-- LIVE A4 PREVIEW -->
        <div class="briefing-part-card mb-0" id="emuSecPreview">
            <div class="briefing-part-header">
                <h6 class="briefing-part-title"><i class="bi bi-file-earmark-text me-1 text-primary"></i>Xem trước đúng mẫu bản in A4 / Word</h6>
                <button type="button" class="btn btn-sm btn-outline-primary rounded-pill px-3" onclick="refreshEmulationLivePreview()">
                    <i class="bi bi-arrow-clockwise me-1"></i>Cập nhật xem trước
                </button>
            </div>
            <div class="p-3" style="background:var(--bg-body)">
                <div id="emuLiveDocPreview" class="briefing-doc-paper"></div>
            </div>
        </div>
    `;

    initBriefingEditorUX();
    refreshEmulationLivePreview();
}

function syncEmulationNextPeriodLabel() {
    const nm = document.getElementById('emuNextMonthInput')?.value || '';
    const ny = document.getElementById('emuNextYearInput')?.value || '';
    const hdr = document.getElementById('emuSec2BTitle');
    if (hdr) hdr.textContent = `II.2. Phương hướng hoạt động tháng ${nm} năm ${ny}`;
    refreshEmulationLivePreview();
}

function syncEmulationPeriod() {
    const m = document.getElementById('emuReviewMonthInput')?.value || '1';
    const y = document.getElementById('emuReviewYearInput')?.value || String(new Date().getFullYear());
    const nextP = computeNextMonthYear(m, y);

    const nmEl = document.getElementById('emuNextMonthInput');
    const nyEl = document.getElementById('emuNextYearInput');
    if (nmEl) nmEl.value = String(nextP.month);
    if (nyEl) nyEl.value = String(nextP.year);

    const h2a = document.getElementById('emuSec2ATitle');
    const h2b = document.getElementById('emuSec2BTitle');
    const h3 = document.getElementById('emuSec3Title');
    if (h2a) h2a.textContent = `II.1. Tổng kết công tác dược tháng ${m} năm ${y}`;
    if (h2b) h2b.textContent = `II.2. Phương hướng hoạt động tháng ${nextP.month} năm ${nextP.year}`;
    if (h3) h3.textContent = `III. Đánh giá viên chức trong khoa tháng ${m} năm ${y}`;

    const titleEl = document.getElementById('briefingTitleInput');
    if (titleEl && (!titleEl.value || titleEl.value.startsWith('Trích biên bản họp Khoa Dược bình xét thi đua'))) {
        titleEl.value = `Trích biên bản họp Khoa Dược bình xét thi đua tháng ${m} năm ${y}`;
    }

    const evalEl = document.getElementById('emuEvaluationInput');
    if (evalEl && /tháng\s+\d{1,2}\s+năm\s+\d{4}/i.test(evalEl.value)) {
        evalEl.value = evalEl.value.replace(/tháng\s+\d{1,2}\s+năm\s+\d{4}/i, `tháng ${m} năm ${y}`);
        autoResizeBriefingTextarea(evalEl);
    }

    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
}

function appendNewLineToTextarea(textareaId) {
    const el = document.getElementById(textareaId);
    if (!el) return;
    const val = String(el.value || '');
    el.value = val.trim().length > 0 && !val.endsWith('\n') ? `${val}\n` : val;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    autoResizeBriefingTextarea(el);
    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
}

function syncEmulationConsensusFromAttended() {
    const att = document.getElementById('briefAttendedInput')?.value || '0';
    const consEl = document.getElementById('emuConsensusInput');
    if (consEl && /\d+\s*\/\s*\d+\s*=\s*100%/.test(consEl.value)) {
        consEl.value = consEl.value.replace(/\d+\s*\/\s*\d+\s*=\s*100%/, `${att}/${att} =100%`);
        autoResizeBriefingTextarea(consEl);
    }
}

function syncEmulationAttendance() {
    syncBriefingAbsentFromCounts();
}

function resetEmulationDefaultTemplates() {
    const m = document.getElementById('emuReviewMonthInput')?.value || '10';
    const y = document.getElementById('emuReviewYearInput')?.value || String(new Date().getFullYear());
    const att = document.getElementById('briefAttendedInput')?.value || '14';
    const defaults = getDefaultEmulationTexts(m, y, att);
    const map = {
        emuAdvantagesInput: defaults.advantages,
        emuDifficultiesInput: defaults.difficulties,
        emuDirectionsInput: defaults.directions,
        emuEvaluationInput: defaults.evaluationSummary,
        emuConsensusInput: defaults.consensusLine,
    };
    Object.keys(map).forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.value = map[id];
            autoResizeBriefingTextarea(el);
        }
    });
    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
    showToast(`Đã nạp câu chữ mẫu chuẩn cho tháng ${m}/${y}.`, 'success');
}

function refreshEmulationLivePreview() {
    const previewEl = document.getElementById('emuLiveDocPreview');
    if (!previewEl || !currentBriefingDraft || getBriefingDocType(currentBriefingDraft) !== 'emulation') return;
    const payload = collectBriefingPayloadFromForm();
    const title = (document.getElementById('briefingTitleInput')?.value || '').trim() || currentBriefingDraft.title;
    previewEl.innerHTML = buildEmulationDocumentHtml({
        id: currentBriefingDraft.id || 'NHÁP',
        title,
        meetingDate: payload.admin.meetingDate,
        chairName: payload.admin.chairName,
        secretaryName: payload.admin.secretaryName,
        status: currentBriefingDraft.status || 'Draft',
        payload,
    });
}

function updateBriefingCompletionStatus() {
    const body = document.getElementById('briefingEditorBody');
    if (!body) return;
    const activeDocType = currentBriefingDraft ? getBriefingDocType(currentBriefingDraft) : 'briefing';
    if (activeDocType === 'emulation') {
        refreshEmulationLivePreview();
        return;
    }
    if (activeDocType === 'quick_briefing') {
        const text = String(document.getElementById('quickBriefingContentInput')?.value || '');
        const trimmed = text.trim();
        const lines = trimmed ? trimmed.split(/\r?\n/).filter(l => l.trim().length > 0).length : 0;
        const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
        const statsPill = document.getElementById('quickBriefingStatsPill');
        if (statsPill) {
            statsPill.textContent = `${lines} dòng · ${words} từ`;
            statsPill.classList.toggle('is-complete', words > 0);
        }
        return;
    }
    const payload = collectBriefingPayloadFromForm();
    const sec = payload.sections || {};

    const hasAny = (...vals) => vals.some(v => {
        if (Array.isArray(v)) return v.some(x => String(x || '').trim().length > 0);
        return String(v || '').trim().length > 0;
    });

    const deptFilled = {
        kho: hasAny(sec.kho?.reporter, sec.kho?.outOfStock, sec.kho?.nearExpiry, sec.kho?.other, sec.kho?.issues, sec.kho?.solution),
        cungUng: hasAny(sec.cungUng?.reporter, sec.cungUng?.delayedItems, sec.cungUng?.shortageItems, sec.cungUng?.replacementPlan, sec.cungUng?.issues, sec.cungUng?.solution),
        duocLamSang: hasAny(sec.duocLamSang?.reporter, sec.duocLamSang?.sampleTotal, sec.duocLamSang?.adrCount, sec.duocLamSang?.interventionContent, sec.duocLamSang?.bulletinContent, sec.duocLamSang?.other, sec.duocLamSang?.issues, sec.duocLamSang?.solution),
        thongKe: hasAny(sec.thongKe?.reporter, sec.thongKe?.hisNote, sec.thongKe?.catalogUpdate, sec.thongKe?.inventoryNote, sec.thongKe?.issues, sec.thongKe?.solution),
        nhaThuoc: hasAny(sec.nhaThuoc?.reporter, sec.nhaThuoc?.feedbackDetail, sec.nhaThuoc?.urgentItems, sec.nhaThuoc?.nearExpiryItems, sec.nhaThuoc?.invoiceNote, sec.nhaThuoc?.issues, sec.nhaThuoc?.solution),
        namS: hasAny(sec.namS?.reporter, sec.namS?.remindTarget, sec.namS?.issues, sec.namS?.solution),
        truyenThong: hasAny(sec.truyenThong?.reporter, sec.truyenThong?.postCount, sec.truyenThong?.topics, sec.truyenThong?.delayReason, sec.truyenThong?.nextPlan, sec.truyenThong?.issues, sec.truyenThong?.solution),
    };

    let filledCount = 0;
    Object.keys(deptFilled).forEach(k => {
        if (deptFilled[k]) filledCount++;
        const pill = body.querySelector(`.briefing-nav-pill[data-dept-key="${k}"]`);
        if (pill) pill.classList.toggle('has-content', deptFilled[k]);
    });

    const progressPill = document.getElementById('briefingDeptProgressPill');
    if (progressPill) {
        progressPill.textContent = `Đã điền ${filledCount}/7 tổ`;
        progressPill.classList.toggle('is-complete', filledCount === 7);
    }
}

function initBriefingEditorUX() {
    const body = document.getElementById('briefingEditorBody');
    if (!body) return;

    if (!body.dataset.uxBound) {
        body.dataset.uxBound = '1';
        body.addEventListener('input', (e) => {
            if (e.target && e.target.tagName === 'TEXTAREA' && e.target.classList.contains('briefing-autogrow')) {
                autoResizeBriefingTextarea(e.target);
            }
            scheduleBriefingAutosave();
        });
        body.addEventListener('change', () => {
            scheduleBriefingAutosave();
            updateBriefingCompletionStatus();
        });
        body.addEventListener('keydown', handleBriefingTextareaKeydown);
    }

    const modalEl = document.getElementById('briefingEditorModal');
    if (modalEl && !briefingModalShownBound) {
        briefingModalShownBound = true;
        modalEl.addEventListener('shown.bs.modal', () => {
            resizeAllBriefingTextareas();
        });
    }

    resizeAllBriefingTextareas();
    updateBriefingCompletionStatus();
}

function scrollBriefingSection(sectionId, btn) {
    document.querySelectorAll('.briefing-nav-pill').forEach(el => el.classList.remove('active'));
    if (btn) btn.classList.add('active');
    const target = document.getElementById(sectionId);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function syncBriefingTitleFromDate(dateStr) {
    const titleInput = document.getElementById('briefingTitleInput');
    if (!titleInput) return;
    const isQuick = currentBriefingDraft && getBriefingDocType(currentBriefingDraft) === 'quick_briefing';
    if (isQuick && (!titleInput.value || titleInput.value.startsWith('Giao ban nhanh ngày '))) {
        titleInput.value = `Giao ban nhanh ngày ${formatBriefingDateVN(dateStr)}`;
    } else if (!titleInput.value || titleInput.value.startsWith('Biên bản giao ban ngày ')) {
        titleInput.value = `Biên bản giao ban ngày ${formatBriefingDateVN(dateStr)}`;
    }
}

function syncSecretaryTitleFromSelect(name) {
    const titleInput = document.getElementById('briefSecretaryTitleInput');
    if (!titleInput) return;
    const pos = typeof getStaffPosition === 'function' ? getStaffPosition(name) : '';
    if (pos) titleInput.value = pos;
}

function syncBriefingDuration() {
    const startVal = document.getElementById('briefStartTimeInput')?.value || '';
    const endVal = document.getElementById('briefEndTimeInput')?.value || '';
    const durInput = document.getElementById('briefDurationInput');
    const computed = computeBriefingDuration(startVal, endVal);
    if (durInput && computed) {
        durInput.value = computed;
    }
}

function renderBriefingAbsentRowHtml(index, entry = {}) {
    const name = String(entry?.name ?? '');
    const reason = String(entry?.reason ?? '');
    return `
        <div class="briefing-absent-row">
            <span class="briefing-absent-idx">${index + 1}</span>
            <input type="text" class="form-control form-control-sm form-control-custom" list="briefAbsentStaffList" data-absent-field="name" value="${escBAttr(name)}" placeholder="Chọn hoặc nhập tên người vắng #${index + 1}...">
            <input type="text" class="form-control form-control-sm form-control-custom" list="briefAbsentReasonList" data-absent-field="reason" value="${escBAttr(reason)}" placeholder="Lý do vắng (VD: Nghỉ phép, Đi công tác...)">
            <button type="button" class="btn btn-sm btn-outline-danger briefing-absent-del" onclick="removeBriefingAbsentRow(this)" title="Xóa dòng này" aria-label="Xóa dòng vắng"><i class="bi bi-x-lg"></i></button>
        </div>
    `;
}

function renderBriefingAbsentRowsHtml(entries) {
    const list = Array.isArray(entries) ? entries : [];
    if (list.length === 0) {
        return `<div class="briefing-absent-empty text-muted small">Khi <b>Tổng quân số</b> lớn hơn <b>Tham dự</b> (hoặc tăng <b>Số người vắng</b>), hệ thống sẽ tự tạo đủ số dòng tương ứng để nhập tên và lý do vắng.</div>`;
    }
    return list.map((item, idx) => renderBriefingAbsentRowHtml(idx, item)).join('');
}

function readAbsentRowsFromDom() {
    const listEl = document.getElementById('briefAbsentRowsList');
    if (!listEl) return [];
    return [...listEl.querySelectorAll('.briefing-absent-row')].map(row => ({
        name: row.querySelector('[data-absent-field="name"]')?.value ?? '',
        reason: row.querySelector('[data-absent-field="reason"]')?.value ?? '',
    }));
}

function setAbsentRowsInDom(entries) {
    const listEl = document.getElementById('briefAbsentRowsList');
    if (!listEl) return;
    listEl.innerHTML = renderBriefingAbsentRowsHtml(entries);
    const badge = document.getElementById('briefAbsentBadge');
    if (badge) {
        if (entries.length > 0) {
            badge.className = 'badge rounded-pill text-bg-warning';
            badge.textContent = `Vắng ${entries.length} người`;
        } else {
            badge.className = 'badge rounded-pill text-bg-success';
            badge.textContent = 'Đủ quân số (không có người vắng)';
        }
    }
    const countInput = document.getElementById('briefAbsentCountInput');
    if (countInput && document.activeElement !== countInput) {
        countInput.value = String(entries.length);
    }
}

function resizeAbsentEntries(currentEntries, targetCount) {
    const safeTarget = Math.max(0, Math.min(50, Number(targetCount) || 0));
    const next = currentEntries.map(e => ({ name: String(e?.name ?? ''), reason: String(e?.reason ?? '') }));
    while (next.length < safeTarget) {
        next.push({ name: '', reason: '' });
    }
    while (next.length > safeTarget) {
        // Prefer removing trailing empty rows first
        let emptyIdx = -1;
        for (let i = next.length - 1; i >= 0; i--) {
            if (!next[i].name.trim() && !next[i].reason.trim()) {
                emptyIdx = i;
                break;
            }
        }
        if (emptyIdx >= 0) next.splice(emptyIdx, 1);
        else next.pop();
    }
    return next;
}

function syncBriefingAbsentFromCounts() {
    const attVal = document.getElementById('briefAttendedInput')?.value;
    const totVal = document.getElementById('briefTotalInput')?.value;
    const target = calcAbsentCountFromAttendance(attVal, totVal);
    const current = readAbsentRowsFromDom();
    const resized = resizeAbsentEntries(current, target);
    setAbsentRowsInDom(resized);
    syncEmulationConsensusFromAttended();
    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
}

function syncBriefingAbsentFromAbsentInput() {
    const countEl = document.getElementById('briefAbsentCountInput');
    const target = Math.max(0, Math.min(50, parseInt(String(countEl?.value ?? '0'), 10) || 0));
    const current = readAbsentRowsFromDom();
    const resized = resizeAbsentEntries(current, target);
    setAbsentRowsInDom(resized);

    const totEl = document.getElementById('briefTotalInput');
    const attEl = document.getElementById('briefAttendedInput');
    const tot = parseInt(String(totEl?.value ?? ''), 10);
    if (attEl && Number.isFinite(tot) && tot >= 0) {
        attEl.value = String(Math.max(0, tot - target));
    }
    syncEmulationConsensusFromAttended();
    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
}

function addBriefingAbsentRow() {
    const current = readAbsentRowsFromDom();
    current.push({ name: '', reason: '' });
    setAbsentRowsInDom(current);
    const countEl = document.getElementById('briefAbsentCountInput');
    if (countEl) countEl.value = String(current.length);
    const totEl = document.getElementById('briefTotalInput');
    const attEl = document.getElementById('briefAttendedInput');
    const tot = parseInt(String(totEl?.value ?? ''), 10);
    if (attEl && Number.isFinite(tot) && tot >= 0) {
        attEl.value = String(Math.max(0, tot - current.length));
    }
    syncEmulationConsensusFromAttended();
    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
}

function removeBriefingAbsentRow(btn) {
    const row = btn?.closest('.briefing-absent-row');
    if (row) row.remove();
    const remaining = readAbsentRowsFromDom();
    setAbsentRowsInDom(remaining);
    const countEl = document.getElementById('briefAbsentCountInput');
    if (countEl) countEl.value = String(remaining.length);
    const totEl = document.getElementById('briefTotalInput');
    const attEl = document.getElementById('briefAttendedInput');
    const tot = parseInt(String(totEl?.value ?? ''), 10);
    if (attEl && Number.isFinite(tot) && tot >= 0) {
        attEl.value = String(Math.max(0, tot - remaining.length));
    }
    syncEmulationConsensusFromAttended();
    refreshEmulationLivePreview();
    scheduleBriefingAutosave();
}

async function prefillComplianceIntoBriefing() {
    if ((!globalCompliance || globalCompliance.length === 0) && typeof loadCompliance === 'function') {
        await loadCompliance(true);
    }
    const rows = typeof globalCompliance !== 'undefined' && Array.isArray(globalCompliance) ? globalCompliance : [];
    const dateVal = document.getElementById('briefMeetingDateInput')?.value || '';
    const monthPrefix = dateVal ? dateVal.slice(0, 7) : '';

    const rewards = [];
    const violations = [];
    rows.forEach(r => {
        const item = typeof normalizeComplianceRow === 'function'
            ? normalizeComplianceRow(r)
            : { date: r[1], name: r[2], type: r[3], content: r[4] || r[3] };
        const iso = typeof toDateInputValue === 'function' ? toDateInputValue(item.date) : '';
        if (monthPrefix && iso && !iso.startsWith(monthPrefix)) return;
        const line = `- ${item.name} (${formatBriefingDateVN(iso)}): ${item.content}`;
        if (String(item.type || '').includes('Khen')) rewards.push(line);
        else violations.push(line);
    });

    const rwEl = document.getElementById('briefConclusionRewards');
    const vlEl = document.getElementById('briefConclusionViolations');
        if (rwEl) { rwEl.value = rewards.join('\n') || 'Không có'; autoResizeBriefingTextarea(rwEl); }
    if (vlEl) { vlEl.value = violations.join('\n') || 'Không có'; autoResizeBriefingTextarea(vlEl); }
    scheduleBriefingAutosave();
    showToast(`Đã nạp ${rewards.length} khen thưởng và ${violations.length} vi phạm từ Nội quy.`, 'success');
}

function collectBriefingPayloadFromForm() {
    const docType = currentBriefingDraft ? getBriefingDocType(currentBriefingDraft) : 'briefing';
    const isEmulation = docType === 'emulation';
    const isQuick = docType === 'quick_briefing';
    const payload = isEmulation
        ? createEmptyEmulationPayload()
        : (isQuick ? createEmptyQuickBriefingPayload() : createEmptyBriefingPayload());
    const container = document.getElementById('briefingEditorBody');
    if (!container) return payload;

    const setNested = (pathStr, val) => {
        const parts = pathStr.split('.');
        let ref = payload;
        for (let i = 0; i < parts.length - 1; i++) {
            if (!ref[parts[i]]) ref[parts[i]] = {};
            ref = ref[parts[i]];
        }
        ref[parts[parts.length - 1]] = val;
    };

    container.querySelectorAll('[data-brief]').forEach(el => {
        setNested(el.dataset.brief, el.value ?? '');
    });

    if (isEmulation) {
        payload.docType = 'emulation';
        const absentRows = [...container.querySelectorAll('.briefing-absent-row')].map(row => ({
            name: String(row.querySelector('[data-absent-field="name"]')?.value ?? '').trim(),
            reason: String(row.querySelector('[data-absent-field="reason"]')?.value ?? '').trim(),
        }));
        payload.admin.absentEntries = absentRows;
        const diff = Math.max(calcAbsentCountFromAttendance(payload.admin.attendedCount, payload.admin.totalCount), absentRows.length);
        payload.admin.absentCount = String(diff);
        payload.admin.absentNote = formatEmulationAbsentNoteFromEntries(absentRows, '');
        const summary = summarizeAbsentEntries(absentRows);
        payload.admin.absentInfo = payload.admin.absentNote || summary.absentInfo;
        payload.admin.absentReason = summary.absentReason || payload.admin.absentNote;
        return payload;
    }

    if (isQuick) {
        payload.docType = 'quick_briefing';
        const absentRows = [...container.querySelectorAll('.briefing-absent-row')].map(row => ({
            name: String(row.querySelector('[data-absent-field="name"]')?.value ?? '').trim(),
            reason: String(row.querySelector('[data-absent-field="reason"]')?.value ?? '').trim(),
        }));
        payload.admin.absentEntries = absentRows;
        const summary = summarizeAbsentEntries(absentRows);
        payload.admin.absentCount = summary.absentCount;
        payload.admin.absentInfo = summary.absentInfo;
        payload.admin.absentReason = summary.absentReason;
        return payload;
    }

    const listsMap = {};
    container.querySelectorAll('[data-brief-list]').forEach(el => {
        const key = el.dataset.briefList;
        if (!listsMap[key]) listsMap[key] = [];
        listsMap[key].push(el.value ?? '');
    });
    Object.keys(listsMap).forEach(key => setNested(key, listsMap[key]));

    const absentRows = [...container.querySelectorAll('.briefing-absent-row')].map(row => ({
        name: String(row.querySelector('[data-absent-field="name"]')?.value ?? '').trim(),
        reason: String(row.querySelector('[data-absent-field="reason"]')?.value ?? '').trim(),
    }));
    payload.admin.absentEntries = absentRows;
    const summary = summarizeAbsentEntries(absentRows);
    payload.admin.absentCount = summary.absentCount;
    payload.admin.absentInfo = summary.absentInfo;
    payload.admin.absentReason = summary.absentReason;

    return payload;
}

async function saveBriefingForm(targetStatus = 'Draft', openSignAfter = false) {
    if (typeof currentUser === 'undefined' || !currentUser || !currentUser.token) {
        return showToast('Vui lòng đăng nhập!', 'warning');
    }

    const payload = collectBriefingPayloadFromForm();
    const docType = getBriefingDocType(payload);
    const title = (document.getElementById('briefingTitleInput')?.value || '').trim()
        || (docType === 'emulation'
            ? `Trích biên bản họp Khoa Dược bình xét thi đua tháng ${payload.emulation.reviewMonth} năm ${payload.emulation.reviewYear}`
            : (docType === 'quick_briefing'
                ? `Giao ban nhanh ngày ${formatBriefingDateVN(payload.admin.meetingDate)}`
                : `Biên bản giao ban ngày ${formatBriefingDateVN(payload.admin.meetingDate)}`));

    const btn = openSignAfter
        ? document.getElementById('btnBriefingSaveAndSign')
        : (targetStatus === 'PendingSign' ? document.getElementById('btnBriefingSendSign') : document.getElementById('btnBriefingSaveDraft'));
    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);

    try {
        const res = await apiFetch('save_briefing', {
            ...getAuthPayload(),
            id: currentBriefingDraft?.id || '',
            meetingDate: payload.admin.meetingDate,
            title,
            chairName: payload.admin.chairName,
            secretaryName: payload.admin.secretaryName,
            status: targetStatus,
            payload,
        });
        if (res?.message === 'Action not found') {
            throw new Error('Backend Apps Script chưa cập nhật các action Biên bản giao ban. Cần dán gas/GAS_Code.gs mới và Deploy lại Web App.');
        }
        if (res.status === 'error') throw new Error(res.message || 'Không thể lưu biên bản');

        const saved = res.briefing;
        clearBriefingAutosave(currentBriefingDraft?.id);
        clearBriefingAutosave('');
        if (saved) {
            currentBriefingDraft = {
                id: saved.id,
                docType: getBriefingDocType(saved),
                status: saved.status,
                title: saved.title,
                payload: mergeBriefingPayload(saved.payload, saved.meetingDate),
            };
            const existIdx = globalBriefings.findIndex(b => String(b.id) === String(saved.id));
            if (existIdx >= 0) globalBriefings[existIdx] = saved;
            else globalBriefings.unshift(saved);
            renderBriefings();
        }

        showToast(res.message || 'Đã lưu biên bản!', 'success');
        hideBriefingModal('briefingEditorModal');
        await loadBriefings(true);

        if (openSignAfter && saved?.id) {
            if (!globalBriefings.some(b => String(b.id) === String(saved.id))) {
                globalBriefings.unshift(saved);
            }
            setTimeout(() => openBriefingSignModal(saved.id), 280);
        }
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            const label = openSignAfter
                ? '<i class="bi bi-pen-fill me-1"></i>Lưu &amp; Ký online'
                : (targetStatus === 'PendingSign' ? '<i class="bi bi-send-check me-1"></i>Hoàn tất &amp; Chờ Admin ký' : '<i class="bi bi-save me-1"></i>Lưu nháp');
            setBtnLoading(btn, false, label);
        }
    }
}

function openBriefingPreview(id) {
    const briefing = globalBriefings.find(b => String(b.id) === String(id));
    if (!briefing) return showToast('Không tìm thấy biên bản!', 'warning');

    const titleEl = document.getElementById('briefingPreviewTitle');
    const metaEl = document.getElementById('briefingPreviewMeta');
    const paperEl = document.getElementById('briefingPreviewPaper');
    const actionsEl = document.getElementById('briefingPreviewActions');

    if (titleEl) titleEl.textContent = briefing.title || 'Xem Biên bản Giao ban';
    if (metaEl) metaEl.innerHTML = `${getBriefingStatusBadge(briefing.status)} <span class="ms-2 small text-muted">Mã: ${escB(briefing.id)}</span>`;
    if (paperEl) paperEl.innerHTML = buildBriefingDocumentHtml(briefing);

    const canAdmin = typeof isAdminUser === 'function' && isAdminUser(currentUser);
    const safeDriveUrl = typeof safeExternalUrl === 'function' ? safeExternalUrl(briefing.driveFileUrl) : '';

    if (actionsEl) {
        actionsEl.innerHTML = `
            ${safeDriveUrl ? `<a href="${escBAttr(safeDriveUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-success btn-rounded"><i class="bi bi-google me-1"></i>Mở file trên Drive</a>` : ''}
            ${briefing.status !== 'Signed' ? `<button type="button" class="btn btn-sm btn-outline-primary btn-rounded" onclick="switchPreviewToEditor(${jsBArg(briefing.id)})"><i class="bi bi-pencil-square me-1"></i>Chỉnh sửa</button>` : ''}
            ${(canAdmin && briefing.status !== 'Signed') ? `<button type="button" class="btn btn-sm btn-success btn-rounded" onclick="switchPreviewToSign(${jsBArg(briefing.id)})"><i class="bi bi-pen-fill me-1"></i>Admin Ký online</button>` : ''}
            <div class="dropdown d-inline-block">
                <button type="button" class="btn btn-sm btn-outline-secondary dropdown-toggle btn-rounded" data-bs-toggle="dropdown">
                    <i class="bi bi-download me-1"></i>Xuất file
                </button>
                <ul class="dropdown-menu dropdown-menu-end export-dropdown-menu">
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(briefing.id)},'pdf')"><i class="bi bi-filetype-pdf text-danger"></i>PDF / In A4</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(briefing.id)},'doc')"><i class="bi bi-file-earmark-word text-primary"></i>Word (.doc)</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(briefing.id)},'xlsx')"><i class="bi bi-file-earmark-excel text-success"></i>Excel (.xlsx)</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(briefing.id)},'csv')"><i class="bi bi-filetype-csv text-info"></i>CSV (.csv)</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(briefing.id)},'html')"><i class="bi bi-filetype-html text-warning"></i>HTML độc lập</button></li>
                    <li><button class="dropdown-item" type="button" onclick="exportBriefingSingle(${jsBArg(briefing.id)},'json')"><i class="bi bi-filetype-json text-secondary"></i>JSON (.json)</button></li>
                </ul>
            </div>
        `;
    }

    showBriefingModal('briefingPreviewModal');
}

function switchPreviewToEditor(id) {
    hideBriefingModal('briefingPreviewModal');
    setTimeout(() => openBriefingEditor(id), 300);
}

function switchPreviewToSign(id) {
    hideBriefingModal('briefingPreviewModal');
    setTimeout(() => openBriefingSignModal(id), 300);
}

/* ── Online Signature Pad (Admin Only) ── */
function initSignaturePad() {
    const canvas = document.getElementById('briefingSignatureCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    signatureCanvasState.canvas = canvas;
    signatureCanvasState.ctx = ctx;

    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';

    if (signatureCanvasState.bound) return;
    signatureCanvasState.bound = true;

    const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return { x: 0, y: 0 };
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY,
        };
    };

    canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (typeof canvas.setPointerCapture === 'function') {
            try { canvas.setPointerCapture(e.pointerId); } catch { }
        }
        const pos = getPos(e);
        signatureCanvasState.drawing = true;
        signatureCanvasState.hasStroke = true;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!signatureCanvasState.drawing) return;
        e.preventDefault();
        const pos = getPos(e);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
    });

    const stopDraw = () => {
        if (!signatureCanvasState.drawing) return;
        signatureCanvasState.drawing = false;
        ctx.closePath();
        updateSignModalDocPreview();
    };

    canvas.addEventListener('pointerup', stopDraw);
    canvas.addEventListener('pointercancel', stopDraw);
}

function clearSignaturePad() {
    const { canvas, ctx } = signatureCanvasState;
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    signatureCanvasState.hasStroke = false;
    updateSignModalDocPreview();
}

function getSavedAdminSignatureKey() {
    const uname = String(currentUser?.username || 'admin').trim().toLowerCase();
    return `adminSavedSignature_${uname}`;
}

function getActiveSavedAdminSignature() {
    const sig = typeof currentUser !== 'undefined' && currentUser ? currentUser.signature : null;
    if (sig && (sig.dataUrl || sig.fileId || sig.fileUrl)) {
        return {
            available: true,
            dataUrl: String(sig.dataUrl || '').trim(),
            fileId: String(sig.fileId || '').trim(),
            fileUrl: String(sig.fileUrl || '').trim(),
            updatedAt: String(sig.updatedAt || '').trim(),
            source: sig.dataUrl ? 'server' : 'server-drive',
        };
    }
    let localSig = '';
    try {
        if (typeof localStorage !== 'undefined') {
            localSig = localStorage.getItem(getSavedAdminSignatureKey()) || '';
        }
    } catch { }
    if (localSig) {
        return {
            available: true,
            dataUrl: localSig,
            fileId: '',
            fileUrl: '',
            updatedAt: '',
            source: 'local',
        };
    }
    return { available: false, dataUrl: '', fileId: '', fileUrl: '', updatedAt: '', source: '' };
}

function updateCurrentUserSignatureState(sigMeta) {
    if (typeof currentUser === 'undefined' || !currentUser) return;
    const normalized = typeof normalizeUserSignatureObj === 'function'
        ? normalizeUserSignatureObj(sigMeta)
        : (sigMeta || null);
    currentUser.signature = normalized;
    if (typeof persistUserSession === 'function') {
        persistUserSession(currentUser);
    }
    try {
        if (typeof localStorage !== 'undefined') {
            if (normalized?.dataUrl) {
                localStorage.setItem(getSavedAdminSignatureKey(), normalized.dataUrl);
            } else if (!normalized) {
                localStorage.removeItem(getSavedAdminSignatureKey());
            }
        }
    } catch { }
    if (typeof updateMySignatureButton === 'function') {
        updateMySignatureButton();
    }
    if (typeof globalStaffUsers !== 'undefined' && Array.isArray(globalStaffUsers)) {
        const curUname = String(currentUser.username || '').trim().toLowerCase();
        const match = globalStaffUsers.find(u => String(u.username || '').trim().toLowerCase() === curUname);
        if (match) {
            match.hasSignature = !!normalized;
            match.signatureDataUrl = normalized?.dataUrl || '';
            match.signatureFileUrl = normalized?.fileUrl || '';
            if (typeof renderStaffTable === 'function') renderStaffTable();
        }
    }
}

function renderSavedSignaturePane() {
    const availBox = document.getElementById('signSavedAvailableBox');
    const missingBox = document.getElementById('signSavedMissingBox');
    const imgEl = document.getElementById('signSavedPreviewImg');
    const metaEl = document.getElementById('signSavedMetaText');
    if (!availBox || !missingBox) return;

    const info = getActiveSavedAdminSignature();
    if (!info.available) {
        availBox.classList.add('d-none');
        missingBox.classList.remove('d-none');
        if (imgEl) imgEl.src = '';
        return;
    }

    availBox.classList.remove('d-none');
    missingBox.classList.add('d-none');
    if (imgEl) {
        imgEl.src = info.dataUrl || '';
        imgEl.classList.toggle('d-none', !info.dataUrl);
    }
    if (metaEl) {
        if (info.source === 'server' || info.source === 'server-drive') {
            const when = info.updatedAt ? ` &bull; Cập nhật: ${info.updatedAt}` : '';
            metaEl.innerHTML = `<i class="bi bi-cloud-check text-success me-1"></i>Đã lưu trên tài khoản Admin (${escB(currentUser?.name || '')})${when}`;
        } else {
            metaEl.innerHTML = `<i class="bi bi-hdd text-primary me-1"></i>Đang dùng chữ ký đã lưu trên trình duyệt này`;
        }
    }
}

function updateBriefingSignSubmitButton() {
    const btn = document.getElementById('btnConfirmBriefingSign');
    if (!btn) return;
    if (signatureCanvasState.mode === 'saved' && getActiveSavedAdminSignature().available) {
        btn.innerHTML = '<i class="bi bi-patch-check-fill me-1"></i>Ký ngay bằng chữ ký đã lưu &amp; Lưu Drive';
    } else {
        btn.innerHTML = '<i class="bi bi-patch-check-fill me-1"></i>Xác nhận ký &amp; Lưu Google Drive';
    }
}

function getCurrentModalSignaturePreviewData() {
    if (signatureCanvasState.mode === 'saved') {
        const info = getActiveSavedAdminSignature();
        const bestUrl = signatureCanvasState.autoCleanedSavedDataUrl || info.dataUrl || '';
        return { available: info.available, dataUrl: bestUrl, fileId: info.fileId || '', fileUrl: info.fileUrl || '' };
    }
    if (signatureCanvasState.mode === 'upload') {
        const url = signatureCanvasState.uploadedDataUrl || '';
        return { available: !!url, dataUrl: url, fileId: '', fileUrl: '' };
    }
    if (signatureCanvasState.hasStroke && signatureCanvasState.canvas) {
        try {
            const url = signatureCanvasState.canvas.toDataURL('image/png');
            return { available: !!url, dataUrl: url, fileId: '', fileUrl: '' };
        } catch {
            return { available: false, dataUrl: '', fileId: '', fileUrl: '' };
        }
    }
    return { available: false, dataUrl: '', fileId: '', fileUrl: '' };
}

function updateSignModalDocPreview() {
    const previewEl = document.getElementById('signBriefingDocPreview');
    if (!previewEl || !signatureCanvasState.signingId) return;
    const briefing = globalBriefings.find(b => String(b.id) === String(signatureCanvasState.signingId));
    if (!briefing) return;

    const signerName = (document.getElementById('signBriefingSignerName')?.value || '').trim()
        || currentUser?.name
        || briefing.chairName
        || 'Nguyễn Thị Hương Giang';
    const sigPreview = getCurrentModalSignaturePreviewData();
    const previewCopy = Object.assign({}, briefing, {
        adminSignature: sigPreview.available
            ? {
                signedBy: signerName,
                signedAtDisplay: 'Xem trước trước khi xác nhận',
                signatureDataUrl: sigPreview.dataUrl,
                signatureFileId: sigPreview.fileId,
                signatureFileUrl: sigPreview.fileUrl,
            }
            : null,
    });
    previewEl.innerHTML = buildBriefingDocumentHtml(previewCopy);
    if (typeof previewEl.scrollHeight === 'number') {
        previewEl.scrollTop = previewEl.scrollHeight;
    }
}

function switchSignatureMode(mode) {
    const normalizedMode = mode === 'draw' ? 'draw' : (mode === 'upload' ? 'upload' : 'saved');
    signatureCanvasState.mode = normalizedMode;

    const savedPane = document.getElementById('signSavedModePane');
    const uploadPane = document.getElementById('signUploadModePane');
    const drawPane = document.getElementById('signDrawModePane');
    const btnSaved = document.getElementById('btnSigModeSaved');
    const btnUpload = document.getElementById('btnSigModeUpload');
    const btnDraw = document.getElementById('btnSigModeDraw');

    if (savedPane) savedPane.classList.toggle('d-none', normalizedMode !== 'saved');
    if (uploadPane) uploadPane.classList.toggle('d-none', normalizedMode !== 'upload');
    if (drawPane) drawPane.classList.toggle('d-none', normalizedMode !== 'draw');
    if (btnSaved) btnSaved.classList.toggle('active', normalizedMode === 'saved');
    if (btnUpload) btnUpload.classList.toggle('active', normalizedMode === 'upload');
    if (btnDraw) btnDraw.classList.toggle('active', normalizedMode === 'draw');

    if (normalizedMode === 'saved') {
        renderSavedSignaturePane();
    }
    updateBriefingSignSubmitButton();
    updateSignModalDocPreview();
}

function renderSignatureUploadPreview(dataUrl) {
    const box = document.getElementById('signUploadPreviewBox');
    const img = document.getElementById('signUploadPreviewImg');
    const empty = document.getElementById('signUploadEmptyHint');
    if (!box || !img) return;
    if (dataUrl) {
        img.src = dataUrl;
        box.classList.remove('d-none');
        if (empty) empty.classList.add('d-none');
    } else {
        img.src = '';
        box.classList.add('d-none');
        if (empty) empty.classList.remove('d-none');
    }
}

function normalizeSignatureProcessOptions(optionsOrBool) {
    if (typeof optionsOrBool === 'boolean') {
        return { removeBg: optionsOrBool, inkMode: 'blue', sensitivity: 42, boldness: 'medium' };
    }
    const opts = optionsOrBool && typeof optionsOrBool === 'object' ? optionsOrBool : {};
    const inkMode = opts.inkMode === 'black' || opts.inkMode === 'original' ? opts.inkMode : 'blue';
    const boldness = opts.boldness === 'thin' || opts.boldness === 'bold' ? opts.boldness : 'medium';
    const rawSens = Number(opts.sensitivity);
    const sensitivity = Number.isFinite(rawSens) ? Math.min(90, Math.max(15, rawSens)) : 42;
    return {
        removeBg: opts.removeBg !== false,
        inkMode,
        sensitivity,
        boldness,
    };
}

function enhanceSignatureStrokeBoldness(data, w, h, boldness = 'medium') {
    if (boldness === 'thin' || w <= 2 || h <= 2) return;
    const total = w * h;
    const origR = new Uint8Array(total);
    const origG = new Uint8Array(total);
    const origB = new Uint8Array(total);
    const origA = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
        origR[i] = data[i * 4];
        origG[i] = data[i * 4 + 1];
        origB[i] = data[i * 4 + 2];
        origA[i] = data[i * 4 + 3];
    }

    const boostGamma = boldness === 'bold' ? 0.42 : 0.58;
    const orthoWeight = boldness === 'bold' ? 0.88 : 0.62;
    const diagWeight = boldness === 'bold' ? 0.56 : 0.30;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            let a = origA[idx];
            if (a > 0) {
                a = Math.min(255, Math.round(255 * Math.pow(a / 255, boostGamma)));
            }
            let bestNeighbor = 0;
            let bestColorIdx = idx;
            for (let dy = -1; dy <= 1; dy++) {
                const ny = y + dy;
                if (ny < 0 || ny >= h) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nx = x + dx;
                    if (nx < 0 || nx >= w) continue;
                    const ni = ny * w + nx;
                    const na = origA[ni];
                    if (na <= 45) continue;
                    const weight = (dx === 0 || dy === 0) ? orthoWeight : diagWeight;
                    const contrib = Math.round(na * weight);
                    if (contrib > bestNeighbor) {
                        bestNeighbor = contrib;
                        bestColorIdx = ni;
                    }
                }
            }
            const finalA = Math.max(a, bestNeighbor);
            if (finalA > 0) {
                if (origA[idx] === 0) {
                    data[idx * 4] = origR[bestColorIdx];
                    data[idx * 4 + 1] = origG[bestColorIdx];
                    data[idx * 4 + 2] = origB[bestColorIdx];
                }
                data[idx * 4 + 3] = finalA;
            }
        }
    }
}

/**
 * Xử lý điểm ảnh chữ ký (thuần JS, hoạt động với ảnh chụp điện thoại có bóng tối / ánh sáng vàng / mép bàn):
 * 1. Ước lượng màu giấy nền cục bộ theo lưới (local illumination map) để triệt tiêu bóng & lệch sáng.
 * 2. Tách nét mực bằng độ tối tương đối + chênh lệch sắc độ so với giấy cục bộ.
 * 3. Phân tích thành phần liên thông (connected components): loại bỏ bụi nhiễu nhỏ và viền mép bàn / dấu mực góc ảnh.
 * 4. Tô màu mực chuẩn (xanh bút bi / đen / giữ màu gốc) và tính vùng bao khít để cắt sát lề chữ ký.
 */
function cleanSignaturePixelData(data, w, h, optionsOrBool = true) {
    const opts = normalizeSignatureProcessOptions(optionsOrBool);
    const total = w * h;
    if (!opts.removeBg || total <= 0) {
        return { cropX: 0, cropY: 0, cropW: w, cropH: h, inkPixels: total };
    }

    let transparentCount = 0;
    for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 20) transparentCount++;
    }
    const alreadyTransparent = transparentCount / total > 0.2;

    const applyInkColor = (idx, normR, normG, normB) => {
        if (opts.inkMode === 'blue') {
            data[idx] = 15;
            data[idx + 1] = 61;
            data[idx + 2] = 145;
        } else if (opts.inkMode === 'black') {
            data[idx] = 15;
            data[idx + 1] = 23;
            data[idx + 2] = 42;
        } else if (normR !== undefined) {
            data[idx] = Math.max(0, Math.min(255, Math.round(normR * 225)));
            data[idx + 1] = Math.max(0, Math.min(255, Math.round(normG * 225)));
            data[idx + 2] = Math.max(0, Math.min(255, Math.round(normB * 225)));
        }
    };

    if (alreadyTransparent) {
        for (let i = 0; i < data.length; i += 4) {
            const a = data[i + 3];
            if (a < 20) {
                data[i + 3] = 0;
                continue;
            }
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const chroma = Math.max(r, g, b) - Math.min(r, g, b);
            if (lum > 230 && chroma < 24) {
                data[i + 3] = 0;
                continue;
            }
            applyInkColor(i);
        }
    } else {
        const gridW = Math.min(20, Math.max(4, Math.ceil(w / 48)));
        const gridH = Math.min(20, Math.max(4, Math.ceil(h / 48)));
        const bgRGrid = new Float32Array(gridW * gridH);
        const bgGGrid = new Float32Array(gridW * gridH);
        const bgBGrid = new Float32Array(gridW * gridH);

        for (let gy = 0; gy < gridH; gy++) {
            const y0 = Math.floor((gy * h) / gridH);
            const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / gridH));
            const stepY = Math.max(1, Math.floor((y1 - y0) / 14));
            for (let gx = 0; gx < gridW; gx++) {
                const x0 = Math.floor((gx * w) / gridW);
                const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / gridW));
                const stepX = Math.max(1, Math.floor((x1 - x0) / 14));
                const rs = [];
                const gs = [];
                const bs = [];
                for (let y = y0; y < y1; y += stepY) {
                    for (let x = x0; x < x1; x += stepX) {
                        const p = (y * w + x) * 4;
                        if (data[p + 3] < 20) continue;
                        rs.push(data[p]);
                        gs.push(data[p + 1]);
                        bs.push(data[p + 2]);
                    }
                }
                const gIdx = gy * gridW + gx;
                if (rs.length === 0) {
                    bgRGrid[gIdx] = 255;
                    bgGGrid[gIdx] = 255;
                    bgBGrid[gIdx] = 255;
                } else {
                    rs.sort((a, b) => a - b);
                    gs.sort((a, b) => a - b);
                    bs.sort((a, b) => a - b);
                    const p85 = Math.min(rs.length - 1, Math.floor(rs.length * 0.85));
                    bgRGrid[gIdx] = rs[p85];
                    bgGGrid[gIdx] = gs[p85];
                    bgBGrid[gIdx] = bs[p85];
                }
            }
        }

        // Làm mịn lưới nền 3x3 để tránh vết nối giữa các ô
        const smR = new Float32Array(gridW * gridH);
        const smG = new Float32Array(gridW * gridH);
        const smB = new Float32Array(gridW * gridH);
        for (let gy = 0; gy < gridH; gy++) {
            for (let gx = 0; gx < gridW; gx++) {
                let sr = 0;
                let sg = 0;
                let sb = 0;
                let cnt = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    const ny = gy + dy;
                    if (ny < 0 || ny >= gridH) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = gx + dx;
                        if (nx < 0 || nx >= gridW) continue;
                        const ni = ny * gridW + nx;
                        sr += bgRGrid[ni];
                        sg += bgGGrid[ni];
                        sb += bgBGrid[ni];
                        cnt++;
                    }
                }
                const gi = gy * gridW + gx;
                smR[gi] = sr / cnt;
                smG[gi] = sg / cnt;
                smB[gi] = sb / cnt;
            }
        }

        const sampleBg = (grid, fx, fy) => {
            const x0 = Math.max(0, Math.min(gridW - 1, Math.floor(fx)));
            const y0 = Math.max(0, Math.min(gridH - 1, Math.floor(fy)));
            const x1 = Math.min(gridW - 1, x0 + 1);
            const y1 = Math.min(gridH - 1, y0 + 1);
            const tx = Math.max(0, Math.min(1, fx - x0));
            const ty = Math.max(0, Math.min(1, fy - y0));
            const v00 = grid[y0 * gridW + x0];
            const v10 = grid[y0 * gridW + x1];
            const v01 = grid[y1 * gridW + x0];
            const v11 = grid[y1 * gridW + x1];
            const top = v00 + (v10 - v00) * tx;
            const bot = v01 + (v11 - v01) * tx;
            return top + (bot - top) * ty;
        };

        const lowCut = 0.05 + (opts.sensitivity / 100) * 0.21;
        const highCut = lowCut + 0.16;

        for (let y = 0; y < h; y++) {
            const fy = ((y + 0.5) / h) * gridH - 0.5;
            for (let x = 0; x < w; x++) {
                const idx = (y * w + x) * 4;
                if (data[idx + 3] < 20) {
                    data[idx + 3] = 0;
                    continue;
                }
                const fx = ((x + 0.5) / w) * gridW - 0.5;
                const bgR = Math.max(45, sampleBg(smR, fx, fy));
                const bgG = Math.max(45, sampleBg(smG, fx, fy));
                const bgB = Math.max(45, sampleBg(smB, fx, fy));

                const r = data[idx];
                const g = data[idx + 1];
                const b = data[idx + 2];

                const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
                const pxLum = 0.299 * r + 0.587 * g + 0.114 * b;
                const darkness = Math.max(0, (bgLum - pxLum) / Math.max(bgLum, 1));
                const normR = Math.min(1.2, r / bgR);
                const normG = Math.min(1.2, g / bgG);
                const normB = Math.min(1.2, b / bgB);
                const minDrop = Math.max(0, 1 - Math.min(normR, normG, normB));
                const colorShift = Math.max(
                    Math.abs(normR - normG),
                    Math.abs(normG - normB),
                    Math.abs(normR - normB)
                );

                const score = Math.max(darkness, minDrop * 0.95, colorShift * 0.92);
                if (score <= lowCut) {
                    data[idx + 3] = 0;
                } else {
                    let alpha = 255;
                    if (score < highCut) {
                        const t = (score - lowCut) / (highCut - lowCut);
                        alpha = Math.min(255, Math.round(255 * Math.pow(t, 0.75)));
                    }
                    data[idx + 3] = alpha;
                    applyInkColor(idx, normR, normG, normB);
                }
            }
        }
    }

    // Lọc thành phần liên thông: xóa hạt bụi, vết mờ nhỏ và vật thể chạm sát mép ảnh (mép bàn / chữ ký thừa ở góc)
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    const comps = [];
    const marginX = Math.max(2, Math.round(w * 0.03));
    const marginY = Math.max(2, Math.round(h * 0.03));

    for (let i = 0; i < total; i++) {
        if (visited[i] || data[i * 4 + 3] <= 20) continue;
        let head = 0;
        let tail = 0;
        queue[tail++] = i;
        visited[i] = 1;
        const pixels = [];
        let cMinX = w;
        let cMaxX = -1;
        let cMinY = h;
        let cMaxY = -1;
        let maxAlpha = 0;
        let touchesEdge = false;

        while (head < tail) {
            const curr = queue[head++];
            pixels.push(curr);
            const alphaVal = data[curr * 4 + 3];
            if (alphaVal > maxAlpha) maxAlpha = alphaVal;
            const cx = curr % w;
            const cy = (curr - cx) / w;
            if (cx < cMinX) cMinX = cx;
            if (cx > cMaxX) cMaxX = cx;
            if (cy < cMinY) cMinY = cy;
            if (cy > cMaxY) cMaxY = cy;
            if (cx <= marginX || cx >= w - 1 - marginX || cy <= marginY || cy >= h - 1 - marginY) {
                touchesEdge = true;
            }
            for (let dy = -1; dy <= 1; dy++) {
                const ny = cy + dy;
                if (ny < 0 || ny >= h) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nx = cx + dx;
                    if (nx < 0 || nx >= w) continue;
                    const ni = ny * w + nx;
                    if (!visited[ni] && data[ni * 4 + 3] > 20) {
                        visited[ni] = 1;
                        queue[tail++] = ni;
                    }
                }
            }
        }
        const reachesInterior = cMaxX > w * 0.22 && cMinX < w * 0.78 && cMaxY > h * 0.22 && cMinY < h * 0.78;
        comps.push({ pixels, count: pixels.length, maxAlpha, touchesEdge, reachesInterior, cMinX, cMaxX, cMinY, cMaxY });
    }

    const hasInterior = comps.some(c => !c.touchesEdge && c.count >= 3 && c.maxAlpha >= 100);
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    let inkPixels = 0;

    for (let k = 0; k < comps.length; k++) {
        const c = comps[k];
        const isDust = c.count <= 2 || (c.count <= 6 && c.maxAlpha < 125);
        const isBorderArtifact = !alreadyTransparent && hasInterior && c.touchesEdge && !c.reachesInterior;
        if (isDust || isBorderArtifact) {
            for (let j = 0; j < c.pixels.length; j++) {
                data[c.pixels[j] * 4 + 3] = 0;
            }
            continue;
        }
        inkPixels += c.count;
        if (c.cMinX < minX) minX = c.cMinX;
        if (c.cMaxX > maxX) maxX = c.cMaxX;
        if (c.cMinY < minY) minY = c.cMinY;
        if (c.cMaxY > maxY) maxY = c.cMaxY;
    }

    for (let i = 0; i < total; i++) {
        if (data[i * 4 + 3] <= 20) data[i * 4 + 3] = 0;
    }

    if (maxX >= minX && maxY >= minY) {
        const pad = Math.max(6, Math.round(Math.min(w, h) * 0.03));
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(w - cropX, (maxX - minX + 1) + pad * 2);
        const cropH = Math.min(h - cropY, (maxY - minY + 1) + pad * 2);
        return { cropX, cropY, cropW, cropH, inkPixels };
    }

    return { cropX: 0, cropY: 0, cropW: w, cropH: h, inkPixels: 0 };
}

function detectAndCleanOpaqueSignature(dataUrl, optionsOrBool, onDone) {
    if (!dataUrl || typeof Image === 'undefined' || typeof document === 'undefined') {
        onDone({ wasOpaque: false, cleanedDataUrl: dataUrl || '', rawImg: null });
        return;
    }
    const img = new Image();
    img.onload = () => {
        try {
            const probeW = 48;
            const probeH = 48;
            const probeCanvas = document.createElement('canvas');
            probeCanvas.width = probeW;
            probeCanvas.height = probeH;
            const pCtx = probeCanvas.getContext('2d');
            pCtx.clearRect(0, 0, probeW, probeH);
            pCtx.drawImage(img, 0, 0, probeW, probeH);
            const pData = pCtx.getImageData(0, 0, probeW, probeH).data;
            let borderTotal = 0;
            let borderOpaque = 0;
            for (let x = 0; x < probeW; x++) {
                borderTotal += 2;
                if (pData[(0 * probeW + x) * 4 + 3] > 200) borderOpaque++;
                if (pData[((probeH - 1) * probeW + x) * 4 + 3] > 200) borderOpaque++;
            }
            for (let y = 1; y < probeH - 1; y++) {
                borderTotal += 2;
                if (pData[(y * probeW + 0) * 4 + 3] > 200) borderOpaque++;
                if (pData[(y * probeW + (probeW - 1)) * 4 + 3] > 200) borderOpaque++;
            }
            const wasOpaque = borderTotal > 0 && (borderOpaque / borderTotal) >= 0.6;
            if (wasOpaque) {
                const cleaned = processLoadedSignatureImage(img, optionsOrBool);
                onDone({ wasOpaque: true, cleanedDataUrl: cleaned, rawImg: img });
            } else {
                onDone({ wasOpaque: false, cleanedDataUrl: dataUrl, rawImg: img });
            }
        } catch (_err) {
            onDone({ wasOpaque: false, cleanedDataUrl: dataUrl, rawImg: img });
        }
    };
    img.onerror = () => onDone({ wasOpaque: false, cleanedDataUrl: dataUrl, rawImg: null });
    img.src = dataUrl;
}

function processLoadedSignatureImage(imgObj, optionsOrBool = true) {
    const opts = normalizeSignatureProcessOptions(optionsOrBool);
    // Xử lý ở độ phân giải cao trước khi cắt sát chữ ký để giữ nét bút rõ ràng
    const workMaxSide = 1200;
    const srcW = imgObj.naturalWidth || imgObj.width || 420;
    const srcH = imgObj.naturalHeight || imgObj.height || 160;
    const ratio = Math.min(workMaxSide / Math.max(srcW, srcH), 1);
    const w = Math.max(1, Math.round(srcW * ratio));
    const h = Math.max(1, Math.round(srcH * ratio));

    const workCanvas = document.createElement('canvas');
    workCanvas.width = w;
    workCanvas.height = h;
    const workCtx = workCanvas.getContext('2d');
    workCtx.clearRect(0, 0, w, h);
    workCtx.drawImage(imgObj, 0, 0, w, h);

    let cropX = 0;
    let cropY = 0;
    let cropW = w;
    let cropH = h;

    if (opts.removeBg && typeof workCtx.getImageData === 'function') {
        const imgData = workCtx.getImageData(0, 0, w, h);
        const box = cleanSignaturePixelData(imgData.data, w, h, opts);
        workCtx.putImageData(imgData, 0, 0);
        cropX = box.cropX;
        cropY = box.cropY;
        cropW = box.cropW;
        cropH = box.cropH;
    }

    const outMaxW = 600;
    const outMaxH = 220;
    // Cho phép phóng mịn tối đa 2.5x nếu vùng chữ ký cắt ra nhỏ để luôn sắc nét & to đẹp trên A4
    let scale = Math.min(outMaxW / cropW, outMaxH / cropH, 2.5);
    const MAX_INLINE_DATAURL_CHARS = 34000;
    let resultDataUrl = '';

    for (let attempt = 0; attempt < 6; attempt++) {
        const outW = Math.max(1, Math.round(cropW * scale));
        const outH = Math.max(1, Math.round(cropH * scale));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        const outCtx = outCanvas.getContext('2d');
        outCtx.clearRect(0, 0, outW, outH);
        outCtx.imageSmoothingEnabled = true;
        outCtx.imageSmoothingQuality = 'high';
        outCtx.drawImage(workCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
        if (opts.removeBg && opts.boldness !== 'thin' && typeof outCtx.getImageData === 'function') {
            const outImgData = outCtx.getImageData(0, 0, outW, outH);
            enhanceSignatureStrokeBoldness(outImgData.data, outW, outH, opts.boldness);
            outCtx.putImageData(outImgData, 0, 0);
        }
        resultDataUrl = outCanvas.toDataURL('image/png');
        if (resultDataUrl.length <= MAX_INLINE_DATAURL_CHARS || outW <= 180) {
            break;
        }
        scale *= 0.82;
    }

    return resultDataUrl;
}

function readSignatureFileAsProcessedDataUrl(file, optionsOrBool, onSuccess, onError) {
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
        if (typeof showToast === 'function') {
            showToast('Vui lòng chọn file ảnh hợp lệ (PNG, JPG, WEBP, SVG)!', 'warning');
        }
        return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
        const rawSrc = ev.target.result;
        const img = new Image();
        img.onload = () => {
            const processed = processLoadedSignatureImage(img, optionsOrBool);
            onSuccess(processed, img, rawSrc);
        };
        img.onerror = () => {
            if (typeof onError === 'function') onError();
            else if (typeof showToast === 'function') showToast('Không thể đọc ảnh chữ ký vừa chọn.', 'danger');
        };
        img.src = rawSrc;
    };
    reader.readAsDataURL(file);
}

function getSignUploadProcessOptions() {
    const removeBg = document.getElementById('signRemoveBgCheckbox')?.checked ?? true;
    const inkMode = document.getElementById('signInkModeSelect')?.value || 'blue';
    const boldness = document.getElementById('signBoldnessSelect')?.value || 'medium';
    const sensitivity = Number(document.getElementById('signSensitivityRange')?.value || 42);
    const labelEl = document.getElementById('signSensitivityLabel');
    if (labelEl) labelEl.textContent = `${sensitivity}%`;
    return { removeBg, inkMode, boldness, sensitivity };
}

function getMySigProcessOptions() {
    const removeBg = document.getElementById('mySigRemoveBgCheckbox')?.checked ?? true;
    const inkMode = document.getElementById('mySigInkModeSelect')?.value || 'blue';
    const boldness = document.getElementById('mySigBoldnessSelect')?.value || 'medium';
    const sensitivity = Number(document.getElementById('mySigSensitivityRange')?.value || 42);
    const labelEl = document.getElementById('mySigSensitivityLabel');
    if (labelEl) labelEl.textContent = `${sensitivity}%`;
    return { removeBg, inkMode, boldness, sensitivity };
}

function handleSignatureImageUpload(input) {
    const file = input?.files?.[0];
    if (!file) return;
    const opts = getSignUploadProcessOptions();
    readSignatureFileAsProcessedDataUrl(file, opts, (processed, img) => {
        signatureCanvasState.rawUploadImage = img;
        signatureCanvasState.uploadedDataUrl = processed;
        renderSignatureUploadPreview(processed);
        updateSignModalDocPreview();
        showToast('Đã tự tách nền, cắt sát và xử lý ảnh chữ ký sẵn sàng sử dụng!', 'success');
    });
}

function reprocessUploadedSignatureBg() {
    const opts = getSignUploadProcessOptions();
    if (!signatureCanvasState.rawUploadImage) return;
    const processed = processLoadedSignatureImage(signatureCanvasState.rawUploadImage, opts);
    signatureCanvasState.uploadedDataUrl = processed;
    renderSignatureUploadPreview(processed);
    updateSignModalDocPreview();
}

function clearUploadedSignature() {
    signatureCanvasState.uploadedDataUrl = '';
    signatureCanvasState.rawUploadImage = null;
    const fileInput = document.getElementById('signSignatureImageInput');
    if (fileInput) fileInput.value = '';
    renderSignatureUploadPreview('');
    updateSignModalDocPreview();
}

/* ── Cài đặt Chữ ký mặc định của Admin (#mySignatureModal) ── */
function renderMySignatureModalPreview() {
    const box = document.getElementById('mySigPreviewBox');
    const img = document.getElementById('mySigPreviewImg');
    const origCol = document.getElementById('mySigOriginalCol');
    const origImg = document.getElementById('mySigOriginalImg');
    const empty = document.getElementById('mySigEmptyHint');
    const metaEl = document.getElementById('mySigUpdatedMeta');
    const delBtn = document.getElementById('btnDeleteMySignature');
    if (!box || !img) return;

    const previewUrl = mySignatureModalState.draftDataUrl || '';
    const originalUrl = mySignatureModalState.originalDataUrl || '';
    const savedInfo = getActiveSavedAdminSignature();
    if (previewUrl) {
        img.src = previewUrl;
        box.classList.remove('d-none');
        if (empty) empty.classList.add('d-none');
        if (origCol && origImg) {
            if (originalUrl) {
                origImg.src = originalUrl;
                origCol.classList.remove('d-none');
            } else {
                origImg.src = '';
                origCol.classList.add('d-none');
            }
        }
        if (metaEl) {
            metaEl.textContent = mySignatureModalState.rawImage
                ? 'Đã tự xóa nền giấy, khử bóng và cắt sát chữ ký — kéo thanh "Mức lọc nền" nếu muốn chỉnh thêm rồi bấm "Lưu chữ ký lên hệ thống".'
                : (savedInfo.updatedAt ? `Đang lưu trên hệ thống (Cập nhật: ${savedInfo.updatedAt})` : 'Chữ ký đang áp dụng cho tài khoản của bạn.');
        }
    } else if (savedInfo.available) {
        img.src = '';
        box.classList.add('d-none');
        if (origCol) origCol.classList.add('d-none');
        if (empty) {
            empty.classList.remove('d-none');
            empty.innerHTML = '<i class="bi bi-cloud-check fs-3 d-block mb-1 text-success"></i>Tài khoản đã có chữ ký lưu trên Google Drive. Tải ảnh mới nếu muốn thay đổi hoặc bấm Xóa.';
        }
        if (metaEl) metaEl.textContent = '';
    } else {
        img.src = '';
        box.classList.add('d-none');
        if (origCol) origCol.classList.add('d-none');
        if (empty) {
            empty.classList.remove('d-none');
            empty.innerHTML = '<i class="bi bi-pen fs-3 d-block mb-1 opacity-50"></i>Chưa có chữ ký mặc định trên tài khoản. Hãy tải ảnh chụp chữ ký của bạn lên để hệ thống tự xử lý.';
        }
        if (metaEl) metaEl.textContent = '';
    }
    if (delBtn) delBtn.classList.toggle('d-none', !savedInfo.available);
}

function openMySignatureModal(fromSignModal = false) {
    if (typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền cài đặt chữ ký mặc định!', 'warning');
    }

    mySignatureModalState.returnToSignId = fromSignModal ? signatureCanvasState.signingId : null;
    if (fromSignModal) {
        hideBriefingModal('briefingSignModal');
    }

    const ownerEl = document.getElementById('mySigOwnerName');
    if (ownerEl) ownerEl.textContent = `${currentUser.name || currentUser.username} (${currentUser.username})`;
    const fileInput = document.getElementById('mySigFileInput');
    if (fileInput) fileInput.value = '';
    getMySigProcessOptions();

    const saved = getActiveSavedAdminSignature();
    mySignatureModalState.rawImage = null;
    mySignatureModalState.originalDataUrl = '';
    mySignatureModalState.draftDataUrl = saved.dataUrl || '';
    renderMySignatureModalPreview();

    if (saved.dataUrl) {
        const opts = getMySigProcessOptions();
        detectAndCleanOpaqueSignature(saved.dataUrl, opts, ({ wasOpaque, cleanedDataUrl, rawImg }) => {
            if (!rawImg) return;
            mySignatureModalState.rawImage = rawImg;
            if (wasOpaque && cleanedDataUrl) {
                mySignatureModalState.originalDataUrl = saved.dataUrl;
                mySignatureModalState.draftDataUrl = cleanedDataUrl;
                renderMySignatureModalPreview();
                showToast('Đã tự động tách nền & làm sạch ảnh chữ ký đang lưu — bấm "Lưu chữ ký lên hệ thống" để cập nhật!', 'success');
            }
        });
    }

    const modalEl = document.getElementById('mySignatureModal');
    if (modalEl && typeof bootstrap !== 'undefined') {
        if (fromSignModal && typeof modalEl.addEventListener === 'function') {
            const onModalHidden = () => {
                const pendingReturnId = mySignatureModalState.returnToSignId;
                mySignatureModalState.returnToSignId = null;
                if (pendingReturnId) {
                    setTimeout(() => openBriefingSignModal(pendingReturnId), 180);
                }
            };
            modalEl.addEventListener('hidden.bs.modal', onModalHidden, { once: true });
        }
        setTimeout(() => showBriefingModal('mySignatureModal'), fromSignModal ? 260 : 0);
    }
}

function handleMySignatureUpload(input) {
    const file = input?.files?.[0];
    if (!file) return;
    const opts = getMySigProcessOptions();
    readSignatureFileAsProcessedDataUrl(file, opts, (processed, img, rawSrc) => {
        mySignatureModalState.rawImage = img;
        mySignatureModalState.originalDataUrl = rawSrc || '';
        mySignatureModalState.draftDataUrl = processed;
        renderMySignatureModalPreview();
        showToast('Đã tự tách nền giấy và cắt sát chữ ký!', 'success');
    });
}

function reprocessMySignatureBg() {
    const opts = getMySigProcessOptions();
    if (!mySignatureModalState.rawImage) return;
    mySignatureModalState.draftDataUrl = processLoadedSignatureImage(mySignatureModalState.rawImage, opts);
    renderMySignatureModalPreview();
}

function handlePossibleExpiredSession(res) {
    if (res && res.sessionExpired) {
        if (typeof showLoginModal === 'function') showLoginModal();
    }
}

async function saveAdminDefaultSignatureRequest(signatureDataUrl) {
    const res = await apiFetch('save_my_signature', {
        ...getAuthPayload(),
        signatureDataUrl,
    });
    if (res?.message === 'Action not found') {
        throw new Error('Backend Apps Script chưa deploy action save_my_signature.');
    }
    if (res?.status === 'error') {
        handlePossibleExpiredSession(res);
        throw new Error(res.message || 'Không thể lưu chữ ký mặc định');
    }
    const sigMeta = res?.signature
        ? Object.assign({}, res.signature, { dataUrl: res.signature.dataUrl || signatureDataUrl })
        : { dataUrl: signatureDataUrl, updatedAt: new Date().toISOString() };
    updateCurrentUserSignatureState(sigMeta);
    return sigMeta;
}

async function saveMySignatureToServer() {
    if (typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền lưu chữ ký!', 'warning');
    }
    const dataUrl = mySignatureModalState.draftDataUrl;
    if (!dataUrl) {
        return showToast('Vui lòng chọn file ảnh chữ ký trước khi lưu!', 'warning');
    }

    const btn = document.getElementById('btnSaveMySignature');
    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);
    try {
        await saveAdminDefaultSignatureRequest(dataUrl);
        showToast('Đã lưu chữ ký mặc định lên tài khoản Admin!', 'success');
        const returnId = mySignatureModalState.returnToSignId;
        mySignatureModalState.returnToSignId = null;
        hideBriefingModal('mySignatureModal');
        if (returnId) {
            setTimeout(() => openBriefingSignModal(returnId), 260);
        }
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            setBtnLoading(btn, false, '<i class="bi bi-cloud-check-fill me-1"></i>Lưu chữ ký lên hệ thống');
        }
    }
}

async function deleteMySignatureFromServer() {
    if (typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) return;
    const ok = typeof appConfirm === 'function'
        ? await appConfirm('Xóa chữ ký mặc định đang lưu trên tài khoản của bạn?', { title: 'Xóa chữ ký mặc định', confirmText: 'Xóa', variant: 'danger' })
        : confirm('Xóa chữ ký mặc định đang lưu trên tài khoản của bạn?');
    if (!ok) return;

    const btn = document.getElementById('btnDeleteMySignature');
    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);
    try {
        const res = await apiFetch('delete_my_signature', getAuthPayload());
        if (res?.status === 'error') {
            handlePossibleExpiredSession(res);
            throw new Error(res.message || 'Không thể xóa chữ ký');
        }
        updateCurrentUserSignatureState(null);
        mySignatureModalState.rawImage = null;
        mySignatureModalState.draftDataUrl = '';
        renderMySignatureModalPreview();
        renderSavedSignaturePane();
        showToast(res?.message || 'Đã xóa chữ ký mặc định!', 'success');
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            setBtnLoading(btn, false, '<i class="bi bi-trash3 me-1"></i>Xóa chữ ký đã lưu');
        }
    }
}

function openBriefingSignModal(id) {
    if (typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền ký duyệt biên bản!', 'warning');
    }
    const briefing = globalBriefings.find(b => String(b.id) === String(id));
    if (!briefing) return showToast('Không tìm thấy biên bản cần ký!', 'warning');
    if (briefing.status === 'Signed') {
        return openBriefingPreview(id);
    }

    signatureCanvasState.signingId = id;
    const infoEl = document.getElementById('signBriefingSummary');
    const signerInput = document.getElementById('signBriefingSignerName');

    if (infoEl) {
        infoEl.innerHTML = `<strong>${escB(briefing.title)}</strong> &bull; Ngày họp: <b>${escB(formatBriefingDateVN(briefing.meetingDate))}</b> &bull; Thư ký: ${escB(briefing.secretaryName || '—')}`;
    }
    if (signerInput) {
        signerInput.value = currentUser?.name || briefing.chairName || 'Nguyễn Thị Hương Giang';
    }

    initSignaturePad();
    clearSignaturePad();

    signatureCanvasState.rawUploadImage = null;
    signatureCanvasState.uploadedDataUrl = '';
    signatureCanvasState.autoCleanedSavedDataUrl = '';
    const fileInput = document.getElementById('signSignatureImageInput');
    if (fileInput) fileInput.value = '';
    renderSignatureUploadPreview('');

    const savedInfo = getActiveSavedAdminSignature();
    renderSavedSignaturePane();
    switchSignatureMode(savedInfo.available ? 'saved' : 'upload');
    updateSignModalDocPreview();

    if (savedInfo.available && savedInfo.dataUrl) {
        detectAndCleanOpaqueSignature(savedInfo.dataUrl, { removeBg: true, inkMode: 'blue', sensitivity: 42 }, ({ wasOpaque, cleanedDataUrl }) => {
            if (!wasOpaque || !cleanedDataUrl || signatureCanvasState.signingId !== id) return;
            signatureCanvasState.autoCleanedSavedDataUrl = cleanedDataUrl;
            const imgEl = document.getElementById('signSavedPreviewImg');
            if (imgEl) {
                imgEl.src = cleanedDataUrl;
                imgEl.classList.remove('d-none');
            }
            const metaEl = document.getElementById('signSavedMetaText');
            if (metaEl) {
                metaEl.innerHTML = '<i class="bi bi-stars text-success me-1"></i>Đã tự động xóa nền giấy &amp; cắt sát chữ ký cũ của bạn (sẽ tự lưu bản sạch này khi bấm Ký).';
            }
            updateSignModalDocPreview();
        });
    }

    const modalEl = document.getElementById('briefingSignModal');
    if (modalEl && typeof modalEl.addEventListener === 'function') {
        modalEl.addEventListener('shown.bs.modal', () => {
            const pEl = document.getElementById('signBriefingDocPreview');
            if (pEl) pEl.scrollTop = pEl.scrollHeight;
        }, { once: true });
    }
    showBriefingModal('briefingSignModal');
}

async function submitBriefingSignature() {
    if (typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền ký!', 'warning');
    }
    const id = signatureCanvasState.signingId;
    if (!id) return;

    let signatureDataUrl = '';
    let useSavedSignature = false;
    let shouldSaveAsDefault = false;

    if (signatureCanvasState.mode === 'saved') {
        const savedInfo = getActiveSavedAdminSignature();
        if (!savedInfo.available) {
            return showToast('Tài khoản chưa có chữ ký mặc định. Vui lòng cài chữ ký trước hoặc chọn Tải ảnh khác!', 'warning');
        }
        if (signatureCanvasState.autoCleanedSavedDataUrl) {
            signatureDataUrl = signatureCanvasState.autoCleanedSavedDataUrl;
            shouldSaveAsDefault = true;
            useSavedSignature = false;
        } else {
            useSavedSignature = true;
            signatureDataUrl = savedInfo.dataUrl || '';
        }
    } else if (signatureCanvasState.mode === 'upload') {
        if (!signatureCanvasState.uploadedDataUrl) {
            return showToast('Vui lòng tải ảnh chữ ký lên hoặc chọn chế độ khác!', 'warning');
        }
        signatureDataUrl = signatureCanvasState.uploadedDataUrl;
        shouldSaveAsDefault = document.getElementById('signRememberCheckbox')?.checked ?? true;
    } else {
        if (!signatureCanvasState.hasStroke || !signatureCanvasState.canvas) {
            return showToast('Vui lòng vẽ chữ ký tay vào khung trước khi xác nhận!', 'warning');
        }
        signatureDataUrl = signatureCanvasState.canvas.toDataURL('image/png');
        shouldSaveAsDefault = document.getElementById('signDrawSaveDefaultCheckbox')?.checked ?? false;
    }

    const signerName = (document.getElementById('signBriefingSignerName')?.value || '').trim()
        || currentUser?.name
        || 'Nguyễn Thị Hương Giang';
    const btn = document.getElementById('btnConfirmBriefingSign');
    const prevBtnHtml = btn ? btn.innerHTML : '';
    if (btn && typeof setBtnLoading === 'function') setBtnLoading(btn, true);

    try {
        if (shouldSaveAsDefault && signatureDataUrl) {
            try {
                await saveAdminDefaultSignatureRequest(signatureDataUrl);
            } catch (syncErr) {
                updateCurrentUserSignatureState({ dataUrl: signatureDataUrl });
                if (syncErr && !String(syncErr.message || '').includes('Action not found')) {
                    showToast('Lưu ý: chưa đồng bộ được chữ ký mặc định lên server (' + syncErr.message + '), vẫn tiếp tục ký biên bản.', 'warning');
                }
            }
        }

        const payload = {
            ...getAuthPayload(),
            id,
            signerName,
        };
        if (useSavedSignature) payload.useSavedSignature = true;
        if (signatureDataUrl) payload.signatureDataUrl = signatureDataUrl;

        const res = await apiFetch('sign_briefing', payload);
        if (res?.message === 'Action not found') {
            throw new Error('Backend Apps Script chưa deploy action sign_briefing.');
        }
        if (res.status === 'error') {
            handlePossibleExpiredSession(res);
            throw new Error(res.message || 'Không thể ký duyệt biên bản');
        }

        if (res.briefing?.id) {
            const existIdx = globalBriefings.findIndex(b => String(b.id) === String(res.briefing.id));
            if (existIdx >= 0) globalBriefings[existIdx] = res.briefing;
            else globalBriefings.unshift(res.briefing);
            renderBriefings();
        }

        showToast(res.message || 'Đã ký online và lưu biên bản lên Google Drive!', 'success');
        hideBriefingModal('briefingSignModal');
        await loadBriefings(true);
        if (res.briefing?.id) {
            if (!globalBriefings.some(b => String(b.id) === String(res.briefing.id))) {
                globalBriefings.unshift(res.briefing);
            }
            setTimeout(() => openBriefingPreview(res.briefing.id), 280);
        }
    } catch (err) {
        showToast('Lỗi khi ký: ' + err.message, 'danger');
    } finally {
        if (btn && typeof setBtnLoading === 'function') {
            setBtnLoading(btn, false, prevBtnHtml);
        }
        updateBriefingSignSubmitButton();
    }
}

async function deleteBriefing(id) {
    if (typeof isAdminUser !== 'function' || !isAdminUser(currentUser)) {
        return showToast('⛔ Chỉ Admin mới có quyền xóa biên bản!', 'warning');
    }
    const briefing = globalBriefings.find(b => String(b.id) === String(id));
    const ok = typeof appConfirm === 'function'
        ? await appConfirm(`Xóa biên bản "${briefing ? briefing.title : id}"?`, { title: 'Xóa biên bản', confirmText: 'Xóa biên bản', variant: 'danger' })
        : confirm(`Xóa biên bản "${briefing ? briefing.title : id}"?`);
    if (!ok) return;

    try {
        const res = await apiFetch('delete_briefing', { ...getAuthPayload(), id });
        if (res.status === 'error') throw new Error(res.message || 'Không thể xóa biên bản');
        showToast(res.message || 'Đã xóa biên bản!', 'success');
        loadBriefings(true);
    } catch (err) {
        showToast('Lỗi: ' + err.message, 'danger');
    }
}

/* ── Export Helpers for Briefings ── */
function briefingToExportTables(briefing) {
    const docType = getBriefingDocType(briefing);
    if (docType === 'quick_briefing') {
        const p = mergeQuickBriefingPayload(briefing?.payload, briefing?.meetingDate);
        const adm = p.admin;
        const adminRows = [
            { 'Mục': 'Loại biên bản', 'Giá trị': 'Biên bản giao ban nhanh' },
            { 'Mục': 'Mã biên bản', 'Giá trị': briefing.id || '' },
            { 'Mục': 'Tiêu đề', 'Giá trị': briefing.title || '' },
            { 'Mục': 'Trạng thái', 'Giá trị': briefing.status || '' },
            { 'Mục': 'Ngày họp', 'Giá trị': formatBriefingDateVN(adm.meetingDate || briefing.meetingDate) },
            { 'Mục': 'Thời gian', 'Giá trị': `${adm.startTime} - ${adm.endTime} (${computeBriefingDuration(adm.startTime, adm.endTime) || adm.durationText})` },
            { 'Mục': 'Địa điểm', 'Giá trị': adm.location || '' },
            { 'Mục': 'Chủ trì', 'Giá trị': adm.chairName || '' },
            { 'Mục': 'Thư ký', 'Giá trị': adm.secretaryName || '' },
            { 'Mục': 'Tham dự / Tổng', 'Giá trị': `${adm.attendedCount}/${adm.totalCount} (Vắng: ${adm.absentInfo}${adm.absentReason ? ' — ' + adm.absentReason : ''})` },
            { 'Mục': 'Link Google Drive', 'Giá trị': briefing.driveFileUrl || 'Chưa lưu Drive' },
        ];
        const routineRows = [
            {
                'TT': 1,
                'Bộ phận': 'Giao ban nhanh',
                'Người báo cáo': adm.secretaryName || adm.chairName || '',
                'Nội dung báo cáo': p.quickContent || '',
                'Vấn đề tồn tại / Lý do': '',
                'Giải pháp / Chỉ đạo của Chủ trì': '',
            },
        ];
        const closingRows = [
            { 'Mục': 'Nội dung giao ban', 'Nội dung': p.quickContent || '' },
        ];
        return { adminRows, routineRows, closingRows };
    }
    if (docType === 'emulation') {
        const p = mergeEmulationPayload(briefing?.payload, briefing?.meetingDate);
        const adm = p.admin;
        const emu = p.emulation;
        const adminRows = [
            { 'Mục': 'Loại biên bản', 'Giá trị': 'Trích biên bản bình xét thi đua' },
            { 'Mục': 'Mã biên bản', 'Giá trị': briefing.id || '' },
            { 'Mục': 'Kỳ bình xét', 'Giá trị': `Tháng ${emu.reviewMonth} năm ${emu.reviewYear}` },
            { 'Mục': 'Thời gian họp', 'Giá trị': `${adm.meetingTime || '11h30p'} ngày ${formatBriefingDateVN(adm.meetingDate || briefing.meetingDate)}` },
            { 'Mục': 'Địa điểm', 'Giá trị': adm.location || '' },
            { 'Mục': 'Chủ trì', 'Giá trị': adm.chairName || '' },
            { 'Mục': 'Ghi chép / Thư ký', 'Giá trị': adm.secretaryName || '' },
            { 'Mục': 'Quân số', 'Giá trị': `Tổng số: ${adm.totalCount} đ/c. Có mặt: ${adm.attendedCount}/${adm.totalCount}${adm.absentNote ? ' (' + adm.absentNote + ')' : ''}` },
            { 'Mục': 'Link Google Drive', 'Giá trị': briefing.driveFileUrl || 'Chưa lưu Drive' },
        ];
        const routineRows = [
            { 'TT': 'II.1.A', 'Bộ phận': `Thuận lợi tháng ${emu.reviewMonth}/${emu.reviewYear}`, 'Người báo cáo': adm.secretaryName, 'Nội dung báo cáo': emu.advantages, 'Vấn đề tồn tại / Lý do': '', 'Giải pháp / Chỉ đạo của Chủ trì': '' },
            { 'TT': 'II.1.B', 'Bộ phận': `Khó khăn tháng ${emu.reviewMonth}/${emu.reviewYear}`, 'Người báo cáo': adm.secretaryName, 'Nội dung báo cáo': emu.difficulties, 'Vấn đề tồn tại / Lý do': '', 'Giải pháp / Chỉ đạo của Chủ trì': '' },
            { 'TT': 'II.2', 'Bộ phận': `Phương hướng tháng ${emu.nextMonth}/${emu.nextYear}`, 'Người báo cáo': adm.chairName, 'Nội dung báo cáo': emu.directions, 'Vấn đề tồn tại / Lý do': '', 'Giải pháp / Chỉ đạo của Chủ trì': '' },
        ];
        const closingRows = [
            { 'Mục': `III. Đánh giá viên chức tháng ${emu.reviewMonth}/${emu.reviewYear}`, 'Nội dung': emu.evaluationSummary },
            { 'Mục': 'Thông qua & tỷ lệ nhất trí', 'Nội dung': emu.consensusLine },
        ];
        return { adminRows, routineRows, closingRows };
    }
    const p = mergeBriefingPayload(briefing?.payload, briefing?.meetingDate);
    const adm = p.admin;
    const s = p.sections;

    const adminRows = [
        { 'Mục': 'Mã biên bản', 'Giá trị': briefing.id || '' },
        { 'Mục': 'Tiêu đề', 'Giá trị': briefing.title || '' },
        { 'Mục': 'Trạng thái', 'Giá trị': briefing.status || '' },
        { 'Mục': 'Ngày họp', 'Giá trị': formatBriefingDateVN(adm.meetingDate || briefing.meetingDate) },
        { 'Mục': 'Địa điểm', 'Giá trị': adm.location },
        { 'Mục': 'Bắt đầu - Kết thúc', 'Giá trị': `${adm.startTime} - ${adm.endTime} (${computeBriefingDuration(adm.startTime, adm.endTime) || adm.durationText})` },
        { 'Mục': 'Chủ trì', 'Giá trị': `${adm.chairName} (${adm.chairTitle})` },
        { 'Mục': 'Thư ký', 'Giá trị': `${adm.secretaryName} (${adm.secretaryTitle})` },
        { 'Mục': 'Tham dự / Tổng', 'Giá trị': `${adm.attendedCount}/${adm.totalCount} (Vắng: ${adm.absentInfo}${adm.absentReason ? ' — ' + adm.absentReason : ''})` },
        { 'Mục': 'Thành phần mời khác', 'Giá trị': adm.invitedGuests || 'Không' },
        { 'Mục': 'Link Google Drive', 'Giá trị': briefing.driveFileUrl || 'Chưa lưu Drive' },
    ];

    const routineRows = [
        {
            'TT': 1,
            'Bộ phận': 'Tổ Kho (4 phút)',
            'Người báo cáo': s.kho.reporter,
            'Nội dung báo cáo': `Hết/sắp hết: ${s.kho.outOfStock.filter(Boolean).join('; ')} | Cận hạn/ít SD: ${s.kho.nearExpiry.filter(Boolean).join('; ')} | Khác: ${s.kho.other}`,
            'Vấn đề tồn tại / Lý do': s.kho.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.kho.solution,
        },
        {
            'TT': 2,
            'Bộ phận': 'Tổ Cung ứng & NVD (3 phút)',
            'Người báo cáo': s.cungUng.reporter,
            'Nội dung báo cáo': `Giao hàng: ${s.cungUng.deliveryStatus} (${s.cungUng.delayedItems}) | Thiếu/đứt gãy: ${s.cungUng.shortageItems} | Thay thế: ${s.cungUng.replacementPlan}`,
            'Vấn đề tồn tại / Lý do': s.cungUng.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.cungUng.solution,
        },
        {
            'TT': 3,
            'Bộ phận': 'Tổ Dược lâm sàng (5 phút)',
            'Người báo cáo': s.duocLamSang.reporter,
            'Nội dung báo cáo': `Mẫu: ${s.duocLamSang.sampleTotal} (Ngoại: ${s.duocLamSang.sampleOutpatient}, Nội: ${s.duocLamSang.sampleInpatient}) | ADR: ${s.duocLamSang.adrCount} (QG: ${s.duocLamSang.adrNationalCount}) | Đi buồng: ${s.duocLamSang.roundTotal}, can thiệp: ${s.duocLamSang.roundIntervened}, đồng thuận: ${s.duocLamSang.roundAgreed} | Bản tin: ${s.duocLamSang.bulletinCount}`,
            'Vấn đề tồn tại / Lý do': s.duocLamSang.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.duocLamSang.solution,
        },
        {
            'TT': 4,
            'Bộ phận': 'Thống kê (2 phút)',
            'Người báo cáo': s.thongKe.reporter,
            'Nội dung báo cáo': `Báo cáo định kỳ: ${s.thongKe.reportTiming} | HIS: ${s.thongKe.hisReconcile} (${s.thongKe.hisNote}) | Giá/BHYT: ${s.thongKe.catalogUpdate} | Kiểm kê: ${s.thongKe.inventoryNote}`,
            'Vấn đề tồn tại / Lý do': s.thongKe.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.thongKe.solution,
        },
        {
            'TT': 5,
            'Bộ phận': 'Nhà thuốc bệnh viện (1 phút)',
            'Người báo cáo': s.nhaThuoc.reporter,
            'Nội dung báo cáo': `Phản hồi NB: ${s.nhaThuoc.customerFeedback} (${s.nhaThuoc.feedbackDetail}) | Bổ sung gấp: ${s.nhaThuoc.urgentItems} | Cận hạn <6T: ${s.nhaThuoc.nearExpiryItems} | HĐĐT: ${s.nhaThuoc.invoiceStatus}`,
            'Vấn đề tồn tại / Lý do': s.nhaThuoc.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.nhaThuoc.solution,
        },
        {
            'TT': 6,
            'Bộ phận': 'Thực hiện 5S (1 phút)',
            'Người báo cáo': s.namS.reporter,
            'Nội dung báo cáo': `Kết quả: ${s.namS.result} ${s.namS.remindTarget ? '(' + s.namS.remindTarget + ')' : ''}`,
            'Vấn đề tồn tại / Lý do': s.namS.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.namS.solution,
        },
        {
            'TT': 7,
            'Bộ phận': 'Công tác truyền thông (1 phút)',
            'Người báo cáo': s.truyenThong.reporter,
            'Nội dung báo cáo': `Số bài: ${s.truyenThong.postCount} (${s.truyenThong.topics}) | Tiến độ: ${s.truyenThong.scheduleStatus} | Kế hoạch tới: ${s.truyenThong.nextPlan}`,
            'Vấn đề tồn tại / Lý do': s.truyenThong.issues,
            'Giải pháp / Chỉ đạo của Chủ trì': s.truyenThong.solution,
        },
    ];

    const closingRows = [
        { 'Mục': 'B. Triển khai chỉ thị, nghị quyết cấp trên (5 phút)', 'Nội dung': p.partB },
        { 'Mục': 'C. Ý kiến đề xuất các Dược sĩ (3 phút)', 'Nội dung': p.partC },
        { 'Mục': 'III.1. Kết luận chung (3 phút)', 'Nội dung': p.conclusion.general },
        { 'Mục': 'III.2. Khen thưởng', 'Nội dung': p.conclusion.rewards },
        { 'Mục': 'III.3. Vi phạm', 'Nội dung': p.conclusion.violations },
    ];

    return { adminRows, routineRows, closingRows };
}

function exportBriefingSingle(id, format) {
    const briefing = globalBriefings.find(b => String(b.id) === String(id));
    if (!briefing) return showToast('Không tìm thấy biên bản để xuất!', 'warning');

    const docType = getBriefingDocType(briefing);
    const isEmu = docType === 'emulation';
    const isQuick = docType === 'quick_briefing';
    const dateSlug = String(briefing.meetingDate || 'giao-ban').slice(0, 10);
    const emuM = briefing?.payload?.emulation?.reviewMonth || '';
    const emuY = briefing?.payload?.emulation?.reviewYear || '';
    const baseName = isEmu
        ? `BienBanBinhXetThiDua_T${emuM || '00'}_${emuY || dateSlug.slice(0, 4)}_${briefing.id}`
        : (isQuick
            ? `BienBanGiaoBanNhanh_${dateSlug}_${briefing.id}`
            : `BienBanGiaoBan_${dateSlug}_${briefing.id}`);
    const defaultTitle = isEmu
        ? 'Trích biên bản họp Khoa Dược bình xét thi đua'
        : (isQuick ? 'Biên bản giao ban nhanh' : 'Biên bản giao ban');

    if (format === 'json') {
        return exportJsonFile(`${baseName}.json`, briefing);
    }

    const docHtml = buildBriefingDocumentHtml(briefing);
    if (format === 'doc') {
        return exportWordHtmlFile(`${baseName}.doc`, briefing.title || defaultTitle, docHtml);
    }
    if (format === 'html') {
        return exportStandaloneHtmlFile(`${baseName}.html`, briefing.title || defaultTitle, docHtml);
    }
    if (format === 'pdf') {
        return openPrintPdfView(briefing.title || defaultTitle, docHtml);
    }

    const { adminRows, routineRows, closingRows } = briefingToExportTables(briefing);
    if (format === 'xlsx') {
        return exportXlsxSheets(`${baseName}.xlsx`, [
            { name: 'HanhChinh', rows: adminRows },
            { name: 'BaoCaoThuongQuy', rows: routineRows },
            { name: 'ChiThi_KetLuan', rows: closingRows },
        ]);
    }
    if (format === 'csv') {
        const headers = ['TT', 'Bộ phận', 'Người báo cáo', 'Nội dung báo cáo', 'Vấn đề tồn tại / Lý do', 'Giải pháp / Chỉ đạo của Chủ trì'];
        const csvRows = routineRows.map(r => headers.map(h => r[h]));
        return exportCsvFile(`${baseName}.csv`, headers, csvRows);
    }
}

function exportBriefingsList(format) {
    const list = getFilteredBriefings();
    const stamp = new Date().toISOString().slice(0, 10);
    const headers = ['STT', 'Mã biên bản', 'Ngày họp', 'Tiêu đề', 'Chủ trì', 'Thư ký', 'Trạng thái', 'Thời gian ký', 'Link Drive'];
    const rows = list.map((b, idx) => [
        idx + 1,
        b.id || '',
        formatBriefingDateVN(b.meetingDate),
        b.title || '',
        b.chairName || '',
        b.secretaryName || '',
        b.status === 'Signed' ? 'Đã ký & lưu Drive' : (b.status === 'PendingSign' ? 'Chờ Admin ký' : 'Bản nháp'),
        b.signedAt || '',
        b.driveFileUrl || '',
    ]);

    if (format === 'xlsx') {
        return exportXlsxSheets(`DanhSach_BienBanGiaoBan_${stamp}.xlsx`, [
            { name: 'BienBanGiaoBan', rows: rowsToObjectArray(headers, rows) },
        ]);
    }
    if (format === 'csv') {
        return exportCsvFile(`DanhSach_BienBanGiaoBan_${stamp}.csv`, headers, rows);
    }
    if (format === 'json') {
        return exportJsonFile(`DanhSach_BienBanGiaoBan_${stamp}.json`, { exportedAt: new Date().toISOString(), items: list });
    }
    const bodyHtml = `
        <h2 style="text-align:center">TỔNG HỢP BIÊN BẢN HỌP GIAO BAN KHOA DƯỢC - VT - TBYT</h2>
        <p style="text-align:center;color:#475569">Ngày xuất: ${escB(new Date().toLocaleDateString('vi-VN'))} | Tổng số: ${rows.length} biên bản</p>
        ${buildHtmlTable(headers, rows)}
    `;
    if (format === 'doc') {
        return exportWordHtmlFile(`DanhSach_BienBanGiaoBan_${stamp}.doc`, 'Tổng hợp Biên bản Giao ban', bodyHtml);
    }
    if (format === 'pdf') {
        return openPrintPdfView('Tổng hợp Biên bản Giao ban', bodyHtml);
    }
}
