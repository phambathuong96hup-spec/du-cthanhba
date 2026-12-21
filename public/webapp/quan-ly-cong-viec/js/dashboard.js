/* ═══════════════════════════════════════════
   Dashboard — Charts, Calendar, Export
   ═══════════════════════════════════════════ */

let chartsLoadPromise = null;

function ensureGoogleChartsReady() {
    if (typeof google === 'undefined' || !google.charts) {
        return Promise.resolve(false);
    }
    if (google.visualization && google.visualization.PieChart && google.visualization.ColumnChart) {
        return Promise.resolve(true);
    }
    if (!chartsLoadPromise) {
        chartsLoadPromise = new Promise((resolve) => {
            try {
                google.charts.load('current', { packages: ['corechart'] });
                google.charts.setOnLoadCallback(() => resolve(true));
            } catch (err) {
                console.warn('Google Charts load error:', err);
                resolve(false);
            }
        });
    }
    return chartsLoadPromise;
}

if (typeof google !== 'undefined' && google.charts) {
    ensureGoogleChartsReady();
}

async function loadDashboard() {
    document.getElementById('calendar').innerHTML =
        '<div class="text-center p-5"><div class="spinner-border text-primary"></div><p class="text-muted small mt-2">Đang tải dữ liệu...</p></div>';

    try {
        const [taskRes, compRes] = await Promise.all([
            apiFetch(null),
            apiFetch('read_compliance')
        ]);
        globalData = taskRes.data || [];
        globalCompliance = compRes.data || [];
        updateReport();
    } catch (err) {
        document.getElementById('calendar').innerHTML =
            `<div class="text-center p-5 text-danger"><i class="bi bi-wifi-off fs-3"></i><p class="small mt-2">Lỗi tải: ${escapeHtml(err.message)}</p></div>`;
    }
}

function getReportFilteredData(monthStr) {
    if (!monthStr) return { startOfMonth: null, endOfMonth: null, tasks: [], compliance: [] };
    const [year, month] = monthStr.split('-').map(Number);
    const startOfMonth = new Date(year, month - 1, 1);
    const endOfMonth = new Date(year, month, 0, 23, 59, 59);

    const tasks = globalData.filter(r => {
        const created = parseLocalDate(r[6]) || new Date(0);
        const deadline = parseLocalDate(r[9] || r[4]) || new Date();
        return created <= endOfMonth && deadline >= startOfMonth;
    });

    const compliance = globalCompliance.filter(r => {
        const date = parseLocalDate(r[1]);
        return date && date >= startOfMonth && date <= endOfMonth;
    });

    return { startOfMonth, endOfMonth, tasks, compliance };
}

function updateReport() {
    const monthStr = document.getElementById('reportMonthSelect').value;
    if (!monthStr) return;

    const today = getToday();
    const { tasks: filteredTasks, compliance: filteredCompliance } = getReportFilteredData(monthStr);

    const sTotal = filteredTasks.length;
    const sDone = filteredTasks.filter(r => String(r[2]).trim() === 'Done').length;

    const sDoingDeadline = filteredTasks.filter(r => {
        const st = String(r[2]).trim();
        const type = String(r[10] || "Thường quy");
        const dl = parseLocalDate(r[9] || r[4]);
        const isOverdue = st !== 'Done' && dl && dl < today;
        return st !== 'Done' && !isOverdue && type !== 'Thường quy';
    }).length;

    const sDoingRoutine = filteredTasks.filter(r => {
        const st = String(r[2]).trim();
        const type = String(r[10] || "Thường quy");
        return (st === 'Doing' || st === 'Todo') && type === 'Thường quy';
    }).length;

    const sOverdue = filteredTasks.filter(r => {
        const st = String(r[2]).trim();
        const dl = parseLocalDate(r[9] || r[4]);
        return st !== 'Done' && dl && dl < today;
    }).length;

    animateCounter(document.getElementById('stat-total'), sTotal);
    animateCounter(document.getElementById('stat-done'), sDone);
    animateCounter(document.getElementById('stat-doing-deadline'), sDoingDeadline);
    animateCounter(document.getElementById('stat-doing-routine'), sDoingRoutine);
    animateCounter(document.getElementById('stat-overdue'), sOverdue);

    const [repYear, repMonth] = monthStr.split('-').map(Number);
    renderOceanMonthlyChart(repYear, repMonth);
    renderOceanAttentionList(filteredTasks);
    renderOceanGroupHeatmap(repYear, repMonth);
    updateOceanHeroSummary();
    if (typeof syncSidebarMonthHighlight === 'function') {
        syncSidebarMonthHighlight();
    }

    drawCharts(filteredTasks, filteredCompliance);
    renderCal(filteredTasks, filteredCompliance, today);
}

/* ═══════════════════════════════════════════
   OCEANIC EXECUTIVE HERO, MONTHLY CHART & HEATMAP
   ═══════════════════════════════════════════ */
function updateOceanHeroSummary(passedCounts) {
    const totalEl = document.getElementById('heroSummaryText');
    if (!totalEl) return;

    const today = getToday();
    let counts = passedCounts;
    if (!counts) {
        counts = { all: 0, doing: 0, done: 0, waiting: 0, overdue: 0, todo: 0 };
        (globalData || []).forEach(r => {
            const rawSt = String(r[2] || '').trim();
            const status = typeof getEffectiveStatus === 'function' ? getEffectiveStatus(rawSt, r[6]) : rawSt;
            const dlDate = typeof parseTaskDate === 'function' ? parseTaskDate(r[9] || r[4]) : parseLocalDate(r[9] || r[4]);
            const isOverdue = dlDate && dlDate < today && status !== 'Done' && status !== 'Waiting';
            counts.all++;
            if (status === 'Done') counts.done++;
            else if (status === 'Waiting') counts.waiting++;
            else if (isOverdue) counts.overdue++;
            else if (status === 'Todo') counts.todo++;
            else counts.doing++;
        });
    }

    const total = counts.all || 0;
    const done = counts.done || 0;
    const overdue = counts.overdue || 0;
    const activeDoing = (counts.doing || 0) + (counts.todo || 0) + (counts.waiting || 0);
    const onTimeCount = Math.max(0, total - overdue);

    const donePct = total > 0 ? Math.round((done / total) * 100) : 0;
    const onTimePct = total > 0 ? Math.round((onTimeCount / total) * 100) : 0;

    let statusPhrase = 'Đang đúng tiến độ.';
    if (total === 0) {
        statusPhrase = 'Chưa có đầu việc được ghi nhận.';
    } else if (overdue > 0) {
        statusPhrase = `Cần chú ý <span class="hero-accent-amber">${overdue} việc quá hạn</span>.`;
    }

    totalEl.innerHTML = total > 0
        ? `${total} đầu việc đạt <span class="hero-accent-mint">${donePct}% hoàn thành</span>, tỷ lệ đúng tiến độ ${onTimePct}%. ${statusPhrase}`
        : 'Chưa có công việc nào trong danh sách. Admin có thể bấm Tạo mới để giao việc.';

    const metaEl = document.getElementById('heroSummaryMeta');
    if (metaEl) {
        const activeFilterParts = [];
        const filterMonth = document.getElementById('filterMonth')?.value || '';
        const filterGroup = document.getElementById('filterGroup')?.value || '';
        const filterAssignee = document.getElementById('filterAssignee')?.value || '';
        const quickMode = document.getElementById('quickFilterMode')?.value || '';
        if (filterMonth) activeFilterParts.push(`Tháng ${filterMonth.split('-')[1]}/${filterMonth.split('-')[0]}`);
        if (quickMode === '7days') activeFilterParts.push('Hạn trong 7 ngày');
        if (quickMode === '30days') activeFilterParts.push('Hạn trong 30 ngày');
        if (filterGroup) activeFilterParts.push(filterGroup);
        if (filterAssignee) activeFilterParts.push(filterAssignee);

        const filterText = activeFilterParts.length > 0
            ? `Đang lọc: ${activeFilterParts.join(' · ')}`
            : 'Đang hiển thị toàn bộ đầu việc Khoa Dược';
        metaEl.innerHTML = `<span><i class="bi bi-funnel me-1"></i>${escapeHtml(filterText)}</span><span>·</span><span>${done} hoàn thành · ${activeDoing} đang xử lý · ${overdue} quá hạn</span>`;
    }

    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setText('heroKpiDonePct', `${donePct}%`);
    setText('heroKpiDoneSub', `${done} / ${total} đầu việc đã hoàn thành`);
    setText('heroKpiOnTimePct', `${onTimePct}%`);
    setText('heroKpiOnTimeSub', `${onTimeCount} đúng tiến độ · ${overdue} quá hạn`);
    setText('heroKpiDoing', String(activeDoing));
    setText('heroKpiDoingSub', `${counts.doing || 0} đang làm · ${counts.waiting || 0} chờ duyệt · ${counts.todo || 0} mới giao`);
    setText('heroKpiOverdue', String(overdue));
    setText('heroKpiOverdueSub', overdue > 0 ? 'Bấm để lọc danh sách quá hạn' : 'Không có công việc quá hạn');
}

function getMonthCompletionStats(year) {
    const monthly = [];
    for (let m = 1; m <= 12; m++) {
        const ym = `${year}-${String(m).padStart(2, '0')}`;
        const { tasks } = getReportFilteredData(ym);
        const total = tasks.length;
        if (total === 0) {
            monthly.push({ month: m, total: 0, done: 0, pct: 0, avgProg: 0 });
        } else {
            let doneCount = 0;
            let progSum = 0;
            tasks.forEach(r => {
                const st = String(r[2] || '').trim();
                const p = st === 'Done' ? 100 : (typeof parseProgress === 'function' ? parseProgress(r[8]) : Number(r[8] || 0));
                if (st === 'Done') doneCount++;
                progSum += Math.max(0, Math.min(100, p));
            });
            monthly.push({
                month: m,
                total,
                done: doneCount,
                pct: Math.round((doneCount / total) * 100),
                avgProg: Math.round(progSum / total)
            });
        }
    }
    return monthly;
}

function renderOceanMonthlyChart(year, activeMonth) {
    const container = document.getElementById('oceanMonthlyChart');
    if (!container) return;

    const yearBadge = document.getElementById('oceanMonthlyYearBadge');
    if (yearBadge) yearBadge.textContent = `· Năm ${year}`;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(148,163,184,0.16)' : '#e2edf3';
    const trackColor = isDark ? 'rgba(148,163,184,0.1)' : '#ebf3f7';
    const axisColor = isDark ? '#94a3b8' : '#64748b';
    const activeAxisColor = isDark ? '#5eead4' : '#0f766e';

    const data = getMonthCompletionStats(year);
    const W = 720, H = 248;
    const padL = 44, padR = 18, padT = 28, padB = 34;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const colW = chartW / 12;
    const barW = Math.min(30, colW * 0.56);

    const yFor = (pct) => padT + chartH - (Math.max(0, Math.min(100, pct)) / 100) * chartH;

    let gridSvg = '';
    [0, 25, 50, 75, 100].forEach(val => {
        const y = yFor(val);
        gridSvg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${gridColor}" stroke-width="1"/>`;
        gridSvg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="${axisColor}" font-size="11" font-weight="600">${val}%</text>`;
    });

    // Benchmark target line (85% healthy target)
    const targetY = yFor(85);
    const targetLine = `<line x1="${padL}" y1="${targetY}" x2="${W - padR}" y2="${targetY}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 5" opacity="0.85"/>`;

    let barsSvg = '';
    let avgPoints = [];
    let calloutSvg = '';

    data.forEach((d, idx) => {
        const cx = padL + idx * colW + colW / 2;
        const bx = cx - barW / 2;
        const isActive = d.month === activeMonth;
        const val = d.total > 0 ? d.avgProg : 0;
        const barH = Math.max(d.total > 0 ? 6 : 0, (val / 100) * chartH);
        const by = padT + chartH - barH;

        // Background track bar
        barsSvg += `<rect x="${bx}" y="${padT}" width="${barW}" height="${chartH}" rx="7" fill="${trackColor}" class="ocean-chart-bar" onclick="selectSidebarMonth(${d.month})"><title>Tháng ${d.month}/${year}: ${d.done}/${d.total} việc xong (tiến độ TB ${d.avgProg}%)</title></rect>`;

        if (d.total > 0) {
            const fillId = isActive ? 'url(#oceanBarActive)' : 'url(#oceanBarNormal)';
            barsSvg += `<rect x="${bx}" y="${by}" width="${barW}" height="${barH}" rx="7" fill="${fillId}" class="ocean-chart-bar" onclick="selectSidebarMonth(${d.month})"><title>Tháng ${d.month}/${year}: ${d.done}/${d.total} việc xong (tiến độ TB ${d.avgProg}%)</title></rect>`;
            if (!isActive && barH >= 22) {
                barsSvg += `<text x="${cx}" y="${by + 15}" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="800" pointer-events="none">${val}</text>`;
            }
            avgPoints.push(`${cx},${yFor(val)}`);
        }

        if (isActive) {
            const pillY = Math.max(4, by - 26);
            calloutSvg = `
                <rect x="${cx - 24}" y="${pillY}" width="48" height="20" rx="10" fill="#0b2948"/>
                <text x="${cx}" y="${pillY + 13.5}" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="800">${val}%</text>
                <circle cx="${cx}" cy="${by}" r="4.5" fill="#ffffff" stroke="#0ea5e9" stroke-width="2.5"/>
            `;
        }

        barsSvg += `<text x="${cx}" y="${H - 10}" text-anchor="middle" fill="${isActive ? activeAxisColor : axisColor}" font-size="11.5" font-weight="${isActive ? '800' : '600'}" style="cursor:pointer" onclick="selectSidebarMonth(${d.month})">T${d.month}</text>`;
    });

    const trendSvg = avgPoints.length >= 2
        ? `<polyline points="${avgPoints.join(' ')}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`
        : '';

    container.innerHTML = `
        <svg class="ocean-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Biểu đồ tiến độ công việc 12 tháng năm ${year}">
            <defs>
                <linearGradient id="oceanBarNormal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#2dd4bf"/>
                    <stop offset="100%" stop-color="#0d9488"/>
                </linearGradient>
                <linearGradient id="oceanBarActive" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#38bdf8"/>
                    <stop offset="100%" stop-color="#0d9488"/>
                </linearGradient>
            </defs>
            ${gridSvg}
            ${targetLine}
            ${barsSvg}
            ${trendSvg}
            ${calloutSvg}
        </svg>
    `;
}

function renderOceanAttentionList(tasks) {
    const container = document.getElementById('oceanAttentionList');
    const countBadge = document.getElementById('oceanAttentionCount');
    if (!container) return;

    const today = getToday();
    const source = (tasks && tasks.length > 0) ? tasks : (globalData || []);
    const candidates = [];

    source.forEach(r => {
        const st = String(r[2] || '').trim();
        if (st === 'Done') return;
        const dl = parseLocalDate(r[9] || r[4]);
        const prog = typeof parseProgress === 'function' ? parseProgress(r[8]) : Number(r[8] || 0);
        let diffDays = 999;
        if (dl) {
            diffDays = Math.ceil((dl.getTime() - today.getTime()) / 86400000);
        }
        const isOverdue = dl && diffDays < 0;
        const isSoon = dl && diffDays >= 0 && diffDays <= 7;
        if (isOverdue || isSoon || prog < 50) {
            candidates.push({
                id: r[0],
                title: String(r[1] || 'Công việc không tên'),
                assignee: String(r[7] || 'Chưa phân công'),
                group: String(r[11] || ''),
                prog: Math.max(0, Math.min(100, prog)),
                diffDays,
                isOverdue,
                score: isOverdue ? (-1000 + diffDays) : (isSoon ? (-100 + diffDays) : prog)
            });
        }
    });

    candidates.sort((a, b) => a.score - b.score);
    if (countBadge) countBadge.textContent = String(candidates.length);

    if (candidates.length === 0) {
        container.innerHTML = `
            <div class="text-center py-4 text-muted small">
                <i class="bi bi-check-circle-fill text-success fs-2 d-block mb-2"></i>
                Không có đầu việc chậm hoặc quá hạn trong kỳ này.
            </div>
        `;
        return;
    }

    container.innerHTML = candidates.slice(0, 6).map(item => {
        const pillClass = item.isOverdue ? 'is-red' : 'is-amber';
        const pillText = item.isOverdue
            ? `Quá hạn ${Math.abs(item.diffDays)} ngày`
            : (item.diffDays <= 7 ? `Còn ${item.diffDays} ngày` : `${item.prog}%`);
        const fillColor = item.isOverdue ? '#dc2626' : '#d97706';
        const safeId = escapeHtml(String(item.id || '')).replace(/'/g, "\\'");
        return `
            <div class="ocean-attention-item" onclick="if(typeof openTaskDetail==='function') openTaskDetail('${safeId}')">
                <div class="ocean-attention-top">
                    <div class="ocean-attention-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
                    <span class="ocean-attention-pill ${pillClass}">${escapeHtml(pillText)}</span>
                </div>
                <div class="ocean-attention-track">
                    <div class="ocean-attention-fill" style="width:${Math.max(6, item.prog)}%;background:${fillColor}"></div>
                </div>
                <div class="ocean-attention-meta">
                    <span class="text-truncate">${escapeHtml(item.assignee)}</span>
                    <span>${item.prog}%</span>
                </div>
            </div>
        `;
    }).join('');
}

function renderOceanGroupHeatmap(year, activeMonth) {
    const container = document.getElementById('oceanGroupHeatmap');
    if (!container) return;

    const yearBadge = document.getElementById('oceanHeatmapYearBadge');
    if (yearBadge) yearBadge.textContent = `· Năm ${year}`;

    const palette = ['#0d9488', '#0284c7', '#d97706', '#7c3aed', '#dc2626', '#16a34a', '#0891b2'];
    const normGroup = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
    const baseGroups = [];
    const seenKeys = new Set();

    const addGroup = (raw) => {
        const clean = String(raw || '').trim().replace(/\s+/g, ' ');
        if (!clean) return;
        const key = normGroup(clean);
        if (!seenKeys.has(key)) {
            seenKeys.add(key);
            baseGroups.push({ label: clean, key });
        }
    };

    if (typeof GROUP_LIST !== 'undefined' && Array.isArray(GROUP_LIST)) {
        GROUP_LIST.forEach(addGroup);
    }
    (globalData || []).forEach(r => addGroup(r[11]));

    if (baseGroups.length === 0) {
        container.innerHTML = '<div class="text-center text-muted small py-3">Chưa có dữ liệu tổ phụ trách.</div>';
        return;
    }

    // Pre-fetch tasks per month for the year
    const monthBuckets = [];
    for (let m = 1; m <= 12; m++) {
        const ym = `${year}-${String(m).padStart(2, '0')}`;
        monthBuckets.push(getReportFilteredData(ym).tasks);
    }

    let headHtml = '<thead><tr><th>Tổ / Nhóm công việc</th>';
    for (let m = 1; m <= 12; m++) {
        headHtml += `<th class="${m === activeMonth ? 'hm-col-active' : ''}" onclick="selectSidebarMonth(${m})" title="Xem tháng ${m}/${year}">T${m}</th>`;
    }
    headHtml += '</tr></thead>';

    let bodyHtml = '<tbody>';
    baseGroups.forEach((grp, idx) => {
        const dotColor = palette[idx % palette.length];
        bodyHtml += `<tr><td><div class="hm-group-cell"><span class="hm-dot" style="background:${dotColor}"></span><span>${escapeHtml(grp.label)}</span></div></td>`;
        for (let m = 1; m <= 12; m++) {
            const grpTasks = monthBuckets[m - 1].filter(r => normGroup(r[11]) === grp.key);
            const activeCls = m === activeMonth ? ' hm-active-col' : '';
            if (grpTasks.length === 0) {
                bodyHtml += `<td><div class="hm-pill hm-empty${activeCls}">–</div></td>`;
            } else {
                let sum = 0;
                grpTasks.forEach(r => {
                    const st = String(r[2] || '').trim();
                    const p = st === 'Done' ? 100 : (typeof parseProgress === 'function' ? parseProgress(r[8]) : Number(r[8] || 0));
                    sum += Math.max(0, Math.min(100, p));
                });
                const pct = Math.round(sum / grpTasks.length);
                const cls = pct >= 90 ? 'hm-green' : (pct >= 70 ? 'hm-amber' : 'hm-red');
                bodyHtml += `<td><div class="hm-pill ${cls}${activeCls}" onclick="selectSidebarMonth(${m})" title="${escapeHtml(grp.label)} · Tháng ${m}/${year}: ${pct}% (${grpTasks.length} việc)">${pct}%</div></td>`;
            }
        }
        bodyHtml += '</tr>';
    });
    bodyHtml += '</tbody>';

    container.innerHTML = `<table class="ocean-heatmap-table">${headHtml}${bodyHtml}</table>`;
}

function getChartColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return { textColor: isDark ? '#e2e8f0' : '#334155', bg: 'transparent' };
}

async function drawCharts(tasks, compliance) {
    const ready = await ensureGoogleChartsReady();
    if (!ready || typeof google === 'undefined' || !google.visualization) {
        return;
    }
    const { textColor, bg } = getChartColors();
    const chartFont = 'Manrope';
    const today = getToday();

    const stats = { Done: 0, Doing: 0, Overdue: 0 };
    const diffStats = { '1': 0, '2': 0, '3': 0, '4': 0 };
    const personnel = {};

    tasks.forEach(r => {
        const status = String(r[2]).trim();
        const dlRaw = r[9] || r[4];
        const dl = typeof parseLocalDate === 'function' ? parseLocalDate(dlRaw) : (dlRaw ? new Date(dlRaw) : null);
        const isOverdue = status !== 'Done' && dl && dl < today;
        const diff = r[12] || '1';

        if (status === 'Done') stats.Done++;
        else if (isOverdue) stats.Overdue++;
        else stats.Doing++;

        if (diffStats[diff] !== undefined) diffStats[diff]++;

        const assignees = typeof getTaskAssignees === 'function'
            ? getTaskAssignees(r)
            : String(r[7]).split(',').map(n => n.trim()).filter(Boolean);
        assignees.forEach(n => {
            if (!personnel[n]) personnel[n] = { done: 0, overdue: 0, normal: 0 };
            if (status === 'Done') personnel[n].done++;
            else if (isOverdue) personnel[n].overdue++;
            else personnel[n].normal++;
        });
    });

    // Pie chart — Task status
    const pieData = google.visualization.arrayToDataTable([
        ['Trạng thái', 'SL'], ['Đã xong', stats.Done], ['Đang làm', stats.Doing], ['Quá hạn', stats.Overdue]
    ]);
    new google.visualization.PieChart(document.getElementById('piechart_task')).draw(pieData, {
        colors: ['#10b981', '#3b82f6', '#ef4444'], pieHole: 0.55, fontName: chartFont,
        legend: { position: 'bottom', textStyle: { color: textColor, fontSize: 11 } },
        chartArea: { width: '90%', height: '75%' }, backgroundColor: bg
    });

    // Pie chart — Difficulty
    const diffData = google.visualization.arrayToDataTable([
        ['Độ khó', 'SL'], ['Dễ', diffStats['1']], ['TB', diffStats['2']], ['Khó', diffStats['3']], ['Phức tạp', diffStats['4']]
    ]);
    new google.visualization.PieChart(document.getElementById('piechart_difficulty')).draw(diffData, {
        colors: ['#34d399', '#fbbf24', '#f87171', '#a78bfa'], pieHole: 0.55, fontName: chartFont,
        legend: { position: 'bottom', textStyle: { color: textColor, fontSize: 11 } },
        chartArea: { width: '90%', height: '75%' }, backgroundColor: bg
    });

    // Bar chart — Personnel
    const arr = [['Nhân viên', 'Đã xong', 'Đang làm', 'Quá hạn']];
    Object.keys(personnel).sort().forEach(k => arr.push([k, personnel[k].done, personnel[k].normal, personnel[k].overdue]));

    if (arr.length > 1) {
        new google.visualization.ColumnChart(document.getElementById('barchart_task')).draw(
            google.visualization.arrayToDataTable(arr), {
            isStacked: true, colors: ['#10b981', '#3b82f6', '#ef4444'], fontName: chartFont,
            legend: { position: 'bottom', textStyle: { color: textColor, fontSize: 11 } },
            chartArea: { width: '85%', height: '70%' }, backgroundColor: bg,
            hAxis: { textStyle: { color: textColor, fontSize: 10 } },
            vAxis: { textStyle: { color: textColor } }
        });
    }

    drawComplianceChart(compliance, textColor, chartFont, bg);
}

function drawComplianceChart(data, textColor, font, bg) {
    const violations = {}, rewards = {};
    let totalViolations = 0, totalRewards = 0;
    data.forEach(r => {
        const name = r[2];
        const hasExtraCol = r.length >= 6;
        const type = hasExtraCol ? r[3] : (String(r[3]).includes("Khen") ? "Khen" : "Vi phạm");
        if (type.includes("Khen")) {
            rewards[name] = (rewards[name] || 0) + 1;
            totalRewards++;
        } else {
            violations[name] = (violations[name] || 0) + 1;
            totalViolations++;
        }
    });

    const reportViolationCount = document.getElementById('reportViolationCount');
    const reportRewardCount = document.getElementById('reportRewardCount');
    if (reportViolationCount) reportViolationCount.innerText = `(${totalViolations})`;
    if (reportRewardCount) reportRewardCount.innerText = `(${totalRewards})`;

    const vArr = [['NV', 'Vi phạm', { role: "style" }]];
    Object.keys(violations).sort().forEach(k => { if (violations[k] > 0) vArr.push([k, violations[k], '#ef4444']); });
    const vEl = document.getElementById('columnchart_violation');
    if (vArr.length > 1) {
        new google.visualization.ColumnChart(vEl).draw(google.visualization.arrayToDataTable(vArr), {
            legend: 'none', fontName: font, chartArea: { width: '85%', height: '70%' },
            backgroundColor: bg, hAxis: { textStyle: { color: textColor } }, vAxis: { textStyle: { color: textColor } }
        });
    } else {
        vEl.innerHTML = `<div class="d-flex align-items-center justify-content-center h-100 text-muted small"><i class="bi bi-check-circle me-1"></i>Chưa có vi phạm</div>`;
    }

    const rArr = [['NV', 'Khen thưởng', { role: "style" }]];
    Object.keys(rewards).sort().forEach(k => { if (rewards[k] > 0) rArr.push([k, rewards[k], '#f59e0b']); });
    const rEl = document.getElementById('columnchart_reward');
    if (rArr.length > 1) {
        new google.visualization.ColumnChart(rEl).draw(google.visualization.arrayToDataTable(rArr), {
            legend: 'none', fontName: font, chartArea: { width: '85%', height: '70%' },
            backgroundColor: bg, hAxis: { textStyle: { color: textColor } }, vAxis: { textStyle: { color: textColor } }
        });
    } else {
        rEl.innerHTML = `<div class="d-flex align-items-center justify-content-center h-100 text-muted small"><i class="bi bi-trophy me-1"></i>Chưa có khen thưởng</div>`;
    }
}

let taskCalendarInstance = null;

function renderTaskCalendar() {
    const calendarEl = document.getElementById('taskCalendar');
    if (!calendarEl || typeof FullCalendar === 'undefined') return;

    if (taskCalendarInstance) {
        try { taskCalendarInstance.destroy(); } catch (_err) { /* ignore */ }
        taskCalendarInstance = null;
    }
    calendarEl.innerHTML = '';

    const today = getToday();
    const tasks = typeof getFilteredData === 'function' ? getFilteredData() : (globalData || []);
    const events = [];

    tasks.forEach(t => {
        const dateRaw = t[9] || t[4];
        const parsed = typeof parseLocalDate === 'function' ? parseLocalDate(dateRaw) : null;
        if (!parsed) return;
        const yyyy = parsed.getFullYear();
        const mm = String(parsed.getMonth() + 1).padStart(2, '0');
        const dd = String(parsed.getDate()).padStart(2, '0');
        const isoDate = `${yyyy}-${mm}-${dd}`;

        const rawSt = String(t[2] || '').trim();
        const status = typeof getEffectiveStatus === 'function' ? getEffectiveStatus(rawSt, t[6]) : rawSt;
        const isDone = status === 'Done';
        const isWaiting = status === 'Waiting';
        const isOverdue = !isDone && !isWaiting && parsed < today;
        const color = isDone ? '#10b981' : (isWaiting ? '#8b5cf6' : (isOverdue ? '#ef4444' : '#0284c7'));

        events.push({
            title: t[1] || 'Công việc',
            start: isoDate,
            allDay: true,
            backgroundColor: color,
            borderColor: color,
            extendedProps: { taskId: t[0], assignee: t[7] || '', type: 'task' }
        });
    });

    const filterMonth = document.getElementById('filterMonth')?.value || '';
    const initialDate = /^\d{4}-\d{2}$/.test(filterMonth) ? `${filterMonth}-01` : undefined;

    taskCalendarInstance = new FullCalendar.Calendar(calendarEl, {
        initialView: 'dayGridMonth',
        initialDate,
        locale: 'vi',
        headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,listMonth' },
        events,
        height: 580,
        eventClick: function (info) {
            const taskId = info.event.extendedProps?.taskId;
            if (taskId && typeof openTaskDetail === 'function') {
                openTaskDetail(taskId);
            }
        }
    });
    taskCalendarInstance.render();
}

function renderCal(tasks, compliances, today) {
    const calendarEl = document.getElementById('calendar');
    calendarEl.innerHTML = '';
    const events = [];

    tasks.forEach(t => {
        const dateStr = t[9] || t[4];
        if (dateStr) {
            const parsed = typeof parseLocalDate === 'function' ? parseLocalDate(dateStr) : new Date(dateStr);
            const isDone = String(t[2]).trim() === 'Done';
            const color = isDone ? '#10b981' : (parsed && parsed < today ? '#ef4444' : '#3b82f6');
            events.push({
                title: (isDone ? '✅ ' : '⏰ ') + t[1], start: dateStr,
                backgroundColor: color, borderColor: color,
                extendedProps: { taskId: t[0], description: t[7], type: 'task' }
            });
        }
    });

    compliances.forEach(r => {
        if (r[1]) {
            const hasExtraCol = r.length >= 6;
            const type = hasExtraCol ? r[3] : (String(r[3]).includes("Khen") ? "Khen thưởng" : "Vi phạm");
            const content = hasExtraCol ? r[4] : r[3];
            const isReward = type.includes("Khen");
            events.push({
                title: (isReward ? '🏆 ' : '⚠️ ') + r[2], start: r[1],
                backgroundColor: isReward ? '#f59e0b' : '#ef4444',
                borderColor: isReward ? '#f59e0b' : '#ef4444', allDay: true,
                extendedProps: { description: `[${type}] ${content}`, type: 'compliance' }
            });
        }
    });

    const calendar = new FullCalendar.Calendar(calendarEl, {
        initialView: 'dayGridMonth', locale: 'vi',
        headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,listMonth' },
        events, height: 600,
        eventClick: function (info) {
            const props = info.event.extendedProps;
            if (props.type === 'task' && props.taskId && typeof openTaskDetail === 'function') {
                openTaskDetail(props.taskId);
                return;
            }
            showToast(`${info.event.title} — ${(props.type === 'compliance' ? 'Nội dung: ' : 'Phụ trách: ') + (props.description || '')}`, 'primary');
        }
    });
    calendar.render();
}

function exportExcelReport() {
    if (typeof exportReportSection === 'function') {
        return exportReportSection('xlsx');
    }
    const monthStr = document.getElementById('reportMonthSelect').value;
    const { tasks, compliance } = getReportFilteredData(monthStr);

    const taskData = tasks.map(r => ({
        "Tên công việc": r[1], "Tổ": r[11] || "",
        "Người thực hiện": r[7], "Trạng thái": r[2],
        "Ngày tạo": formatDateVN(r[6]),
        "Deadline": formatDateVN(r[9] || r[4]),
        "Tiến độ": parseProgress(r[8]) + "%", "Ghi chú": r[5]
    }));

    const compData = compliance.map(r => {
        const h = r.length >= 6;
        return {
            "Ngày": formatDateVN(r[1]),
            "Nhân viên": r[2],
            "Loại": h ? r[3] : (String(r[3]).includes("Khen") ? "Khen thưởng" : "Vi phạm"),
            "Nội dung": h ? r[4] : r[3],
            "Ghi chú": h ? r[5] : r[4]
        };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,
        taskData.length > 0 ? XLSX.utils.json_to_sheet(taskData) : XLSX.utils.json_to_sheet([{ "Note": "Không có dữ liệu" }]),
        "CongViec");
    if (compData.length > 0) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(compData), "NoiQuy");
    }
    XLSX.writeFile(wb, `BaoCao_KhoaDuoc_${monthStr}.xlsx`);
}
