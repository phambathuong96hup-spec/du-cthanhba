/* ═══════════════════════════════════════════
   Exporters — Multi-Format Export (XLSX, CSV, DOC, PDF/Print, HTML, JSON)
   ═══════════════════════════════════════════ */

function escapeExportHtml(value) {
    if (typeof escapeHtml === 'function') return escapeHtml(value);
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function downloadBlobFile(content, filename, mimeType) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
    let text = String(value ?? '');
    // Chống CSV Formula Injection khi mở bằng Excel
    if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
    }
    return `"${text.replace(/"/g, '""')}"`;
}

function exportCsvFile(filename, headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(row => {
        lines.push(row.map(csvCell).join(','));
    });
    downloadBlobFile('\uFEFF' + lines.join('\r\n'), filename, 'text/csv;charset=utf-8;');
    if (typeof showToast === 'function') showToast(`Đã xuất file ${filename}`, 'success');
}

function exportJsonFile(filename, payload) {
    downloadBlobFile(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8;');
    if (typeof showToast === 'function') showToast(`Đã xuất file ${filename}`, 'success');
}

function exportXlsxSheets(filename, sheets) {
    if (typeof XLSX === 'undefined' || !XLSX.utils) {
        if (typeof showToast === 'function') {
            showToast('Thư viện Excel chưa sẵn sàng. Vui lòng thử định dạng CSV hoặc kiểm tra mạng.', 'warning');
        }
        return false;
    }
    const wb = XLSX.utils.book_new();
    sheets.forEach(sheet => {
        const rows = sheet.rows && sheet.rows.length > 0 ? sheet.rows : [{ 'Ghi chú': 'Không có dữ liệu' }];
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, String(sheet.name || 'Sheet1').slice(0, 31));
    });
    XLSX.writeFile(wb, filename);
    if (typeof showToast === 'function') showToast(`Đã xuất file ${filename}`, 'success');
    return true;
}

function buildPrintableDocumentHtml(title, bodyHtml, isWord = false) {
    const wordAttrs = isWord
        ? `xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"`
        : '';
    const isEmulationDoc = String(bodyHtml || '').includes('emulation-doc-paper');
    const fontStack = (isWord || isEmulationDoc) ? '"Times New Roman", Times, serif' : '"Manrope", Arial, sans-serif';
    const pageMargin = isEmulationDoc ? '20mm 18mm 20mm 25mm' : '14mm 12mm';
    const baseFontSize = isEmulationDoc ? '13pt' : '11pt';
    return `<!DOCTYPE html>
<html lang="vi" ${wordAttrs}>
<head>
<meta charset="UTF-8">
<title>${escapeExportHtml(title)}</title>
<style>
@page { size: A4; margin: ${pageMargin}; }
body { font-family: ${fontStack}; font-size: ${baseFontSize}; line-height: 1.48; color: ${isEmulationDoc ? '#000000' : '#111827'}; margin: 0; padding: ${isEmulationDoc ? '8px 16px' : '16px'}; }
h1, h2, h3 { color: ${isEmulationDoc ? '#000000' : '#0f172a'}; margin-top: 0; }
table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
th, td { border: 1px solid #475569; padding: 6px 8px; vertical-align: top; text-align: left; font-size: 10pt; }
th { background: #f1f5f9; font-weight: 700; text-align: center; }
.doc-noborder td { border: none; padding: 3px 4px; }
.doc-dept-row td { background: #e2e8f0; font-weight: 700; }
.doc-sec-hdr td { background: #f8fafc; font-weight: 700; }
.emulation-doc-paper { font-family: "Times New Roman", Times, serif; font-size: 13pt; line-height: 1.48; color: #000000; }
.emulation-doc-paper .emu-national { text-align: center; font-weight: 700; font-size: 13pt; line-height: 1.35; }
.emulation-doc-paper .emu-motto { text-align: center; font-weight: 700; font-size: 13.5pt; margin-bottom: 18px; }
.emulation-doc-paper .emu-motto span { display: inline-block; border-bottom: 1px solid #000000; padding-bottom: 3px; }
.emulation-doc-paper .emu-title { text-align: center; font-weight: 700; font-size: 14pt; line-height: 1.45; margin: 12px 0 14px; }
.emulation-doc-paper .emu-heading { font-weight: 700; margin: 10px 0 4px; }
.emulation-doc-paper .emu-subheading { font-weight: 700; margin: 6px 0 4px; }
.emulation-doc-paper .emu-org-line { margin: 3px 0 3px 32px; text-align: justify; }
.emulation-doc-paper .emu-p { text-indent: 1.1cm; text-align: justify; margin: 5px 0; }
.emulation-doc-paper table.doc-noborder { border: none; margin-top: 18px; page-break-inside: avoid; }
.emulation-doc-paper table.doc-noborder td { border: none; background: transparent; padding: 4px 8px; font-family: "Times New Roman", Times, serif; font-size: 13pt; }
.kpi-grid { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.kpi-item { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 14px; min-width: 110px; }
.kpi-label { font-size: 9pt; color: #64748b; font-weight: 700; }
.kpi-val { font-size: 14pt; font-weight: 800; color: #0f172a; }
.sig-img { height: 112px; max-height: 125px; max-width: 320px; width: auto; display: block; margin: 4px auto; object-fit: contain; }
@media print {
    body { padding: 0; }
}
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

function exportWordHtmlFile(filename, title, bodyHtml) {
    const html = buildPrintableDocumentHtml(title, bodyHtml, true);
    downloadBlobFile('\uFEFF' + html, filename, 'application/msword;charset=utf-8;');
    if (typeof showToast === 'function') showToast(`Đã xuất file Word ${filename}`, 'success');
}

function exportStandaloneHtmlFile(filename, title, bodyHtml) {
    const html = buildPrintableDocumentHtml(title, bodyHtml, false);
    downloadBlobFile(html, filename, 'text/html;charset=utf-8;');
    if (typeof showToast === 'function') showToast(`Đã xuất file HTML ${filename}`, 'success');
}

function openPrintPdfView(title, bodyHtml) {
    const html = buildPrintableDocumentHtml(title, bodyHtml, false);
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        const win = window.open('', '_blank');
        if (win) {
            win.document.write(html);
            win.document.close();
            win.focus();
            win.print();
        }
        return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } finally {
            setTimeout(() => {
                if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
            }, 1500);
        }
    }, 250);
}

function buildHtmlTable(headers, rows) {
    const th = headers.map(h => `<th>${escapeExportHtml(h)}</th>`).join('');
    const tr = rows.map(row => `<tr>${row.map(cell => `<td>${escapeExportHtml(cell)}</td>`).join('')}</tr>`).join('');
    return `<table><thead><tr>${th}</tr></thead><tbody>${tr || `<tr><td colspan="${headers.length}" style="text-align:center">Không có dữ liệu</td></tr>`}</tbody></table>`;
}

function getTaskStatusText(row) {
    const today = typeof getToday === 'function' ? getToday() : new Date();
    const rawSt = String(row?.[2] || '').trim();
    const status = typeof getEffectiveStatus === 'function' ? getEffectiveStatus(rawSt, row?.[6]) : rawSt;
    const dl = typeof parseLocalDate === 'function' ? parseLocalDate(row?.[9] || row?.[4]) : null;
    const isOverdue = dl && dl < today && status !== 'Done' && status !== 'Waiting';
    if (status === 'Done') return 'Hoàn thành';
    if (status === 'Waiting') return 'Chờ duyệt';
    if (isOverdue) return 'Quá hạn';
    if (status === 'Todo') return 'Mới tạo';
    return 'Đang làm';
}

function getTaskExportData(rows) {
    const priorityLabels = { '1': 'Thấp', '2': 'Trung bình', '3': 'Cao', '4': 'Khẩn cấp' };
    const headers = [
        'STT', 'Mã CV', 'Tên công việc', 'Tổ phụ trách', 'Loại công việc',
        'Mức ưu tiên', 'Tiến độ', 'Trạng thái', 'Người thực hiện',
        'Hạn chót', 'Ngày tạo', 'Ghi chú', 'Minh chứng'
    ];
    const mapped = (rows || []).map((r, idx) => {
        const prog = typeof parseProgress === 'function' ? parseProgress(r[8]) : 0;
        const dlText = typeof formatDateVN === 'function' ? formatDateVN(r[9] || r[4]) : String(r[9] || r[4] || '');
        const createdText = typeof formatDateVN === 'function' ? formatDateVN(r[6]) : String(r[6] || '');
        const diff = String(r[12] || '2');
        return [
            idx + 1,
            String(r[0] || ''),
            String(r[1] || ''),
            String(r[11] || ''),
            String(r[10] || 'Thường quy'),
            priorityLabels[diff] || 'Trung bình',
            `${prog}%`,
            getTaskStatusText(r),
            String(r[7] || ''),
            dlText,
            createdText,
            String(r[5] || ''),
            String(r[13] || '')
        ];
    });
    return { headers, rows: mapped };
}

function rowsToObjectArray(headers, rows) {
    return rows.map(row => {
        const obj = {};
        headers.forEach((h, i) => {
            obj[h] = row[i];
        });
        return obj;
    });
}

function exportTasksSection(format) {
    const source = typeof getFilteredData === 'function' ? getFilteredData() : (globalData || []);
    const { headers, rows } = getTaskExportData(source);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'xlsx') {
        return exportXlsxSheets(`DanhSachCongViec_${stamp}.xlsx`, [{ name: 'CongViec', rows: rowsToObjectArray(headers, rows) }]);
    }
    if (format === 'csv') {
        return exportCsvFile(`DanhSachCongViec_${stamp}.csv`, headers, rows);
    }
    if (format === 'json') {
        return exportJsonFile(`DanhSachCongViec_${stamp}.json`, { exportedAt: new Date().toISOString(), total: rows.length, items: rowsToObjectArray(headers, rows) });
    }
    const bodyHtml = `
        <h2 style="text-align:center">DANH SÁCH CÔNG VIỆC KHOA DƯỢC - VT - TBYT</h2>
        <p style="text-align:center;color:#475569">Ngày xuất: ${escapeExportHtml(new Date().toLocaleDateString('vi-VN'))} | Tổng số: ${rows.length} công việc</p>
        ${buildHtmlTable(headers.slice(0, 12), rows.map(r => r.slice(0, 12)))}
    `;
    if (format === 'doc') {
        return exportWordHtmlFile(`DanhSachCongViec_${stamp}.doc`, 'Danh sách công việc Khoa Dược', bodyHtml);
    }
    if (format === 'pdf') {
        return openPrintPdfView('Danh sách công việc Khoa Dược', bodyHtml);
    }
}

function exportReportSection(format) {
    const monthStr = document.getElementById('reportMonthSelect')?.value || new Date().toISOString().slice(0, 7);
    const { tasks, compliance } = typeof getReportFilteredData === 'function'
        ? getReportFilteredData(monthStr)
        : { tasks: globalData || [], compliance: globalCompliance || [] };

    const taskExport = getTaskExportData(tasks);
    const compExport = getComplianceExportData(compliance);

    const today = typeof getToday === 'function' ? getToday() : new Date();
    const total = tasks.length;
    const done = tasks.filter(r => String(r[2]).trim() === 'Done').length;
    const overdue = tasks.filter(r => {
        const st = String(r[2]).trim();
        const dl = typeof parseLocalDate === 'function' ? parseLocalDate(r[9] || r[4]) : null;
        return st !== 'Done' && dl && dl < today;
    }).length;
    const kpiRows = [
        { 'Chỉ số': 'Tổng công việc trong kỳ', 'Giá trị': total },
        { 'Chỉ số': 'Đã hoàn thành', 'Giá trị': done },
        { 'Chỉ số': 'Quá hạn', 'Giá trị': overdue },
        { 'Chỉ số': 'Ghi nhận khen thưởng/vi phạm', 'Giá trị': compliance.length },
    ];

    if (format === 'xlsx') {
        return exportXlsxSheets(`BaoCao_KhoaDuoc_${monthStr}.xlsx`, [
            { name: 'TongHop', rows: kpiRows },
            { name: 'CongViec', rows: rowsToObjectArray(taskExport.headers, taskExport.rows) },
            { name: 'NoiQuy', rows: rowsToObjectArray(compExport.headers, compExport.rows) }
        ]);
    }
    if (format === 'csv') {
        return exportCsvFile(`BaoCao_CongViec_${monthStr}.csv`, taskExport.headers, taskExport.rows);
    }
    if (format === 'json') {
        return exportJsonFile(`BaoCao_KhoaDuoc_${monthStr}.json`, {
            month: monthStr,
            exportedAt: new Date().toISOString(),
            summary: kpiRows,
            tasks: rowsToObjectArray(taskExport.headers, taskExport.rows),
            compliance: rowsToObjectArray(compExport.headers, compExport.rows)
        });
    }

    const bodyHtml = `
        <h2 style="text-align:center">BÁO CÁO THỐNG KÊ HOẠT ĐỘNG KHOA DƯỢC (${escapeExportHtml(monthStr)})</h2>
        <div class="kpi-grid">
            <div class="kpi-item"><div class="kpi-label">Tổng công việc</div><div class="kpi-val">${total}</div></div>
            <div class="kpi-item"><div class="kpi-label">Hoàn thành</div><div class="kpi-val">${done}</div></div>
            <div class="kpi-item"><div class="kpi-label">Quá hạn</div><div class="kpi-val">${overdue}</div></div>
            <div class="kpi-item"><div class="kpi-label">Nội quy</div><div class="kpi-val">${compliance.length}</div></div>
        </div>
        <h3>I. Chi tiết công việc</h3>
        ${buildHtmlTable(taskExport.headers.slice(0, 12), taskExport.rows.map(r => r.slice(0, 12)))}
        <h3>II. Ghi nhận nội quy / khen thưởng</h3>
        ${buildHtmlTable(compExport.headers, compExport.rows)}
    `;
    if (format === 'doc') {
        return exportWordHtmlFile(`BaoCao_KhoaDuoc_${monthStr}.doc`, `Báo cáo Khoa Dược ${monthStr}`, bodyHtml);
    }
    if (format === 'pdf') {
        return openPrintPdfView(`Báo cáo Khoa Dược ${monthStr}`, bodyHtml);
    }
}

function getComplianceExportData(rows) {
    const headers = ['STT', 'Mã', 'Ngày', 'Nhân viên', 'Loại', 'Nội dung', 'Ghi chú'];
    const mapped = (rows || []).map((r, idx) => {
        const item = typeof normalizeComplianceRow === 'function'
            ? normalizeComplianceRow(r)
            : { id: r[0], date: r[1], name: r[2], type: r[3], content: r[4] || r[3], note: r[5] || r[4] };
        const dateStr = typeof formatDateVN === 'function' ? formatDateVN(item.date) : String(item.date || '');
        return [
            idx + 1,
            String(item.id || ''),
            dateStr,
            String(item.name || ''),
            String(item.type || ''),
            String(item.content || ''),
            String(item.note || '')
        ];
    });
    return { headers, rows: mapped };
}

function exportComplianceSection(format) {
    const { headers, rows } = getComplianceExportData(globalCompliance || []);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'xlsx') {
        const stats = typeof getComplianceStats === 'function' ? getComplianceStats(globalCompliance || []) : { violations: 0, rewards: 0 };
        return exportXlsxSheets(`NoiQuy_KhoaDuoc_${stamp}.xlsx`, [
            { name: 'TongHop', rows: [{ 'Vi phạm': stats.violations, 'Khen thưởng': stats.rewards, 'Tổng bản ghi': rows.length }] },
            { name: 'ChiTietNoiQuy', rows: rowsToObjectArray(headers, rows) }
        ]);
    }
    if (format === 'csv') {
        return exportCsvFile(`NoiQuy_KhoaDuoc_${stamp}.csv`, headers, rows);
    }
    if (format === 'json') {
        return exportJsonFile(`NoiQuy_KhoaDuoc_${stamp}.json`, { exportedAt: new Date().toISOString(), items: rowsToObjectArray(headers, rows) });
    }
    const bodyHtml = `
        <h2 style="text-align:center">TỔNG HỢP NỘI QUY - KHEN THƯỞNG - VI PHẠM</h2>
        <p style="text-align:center;color:#475569">Ngày xuất: ${escapeExportHtml(new Date().toLocaleDateString('vi-VN'))} | Tổng bản ghi: ${rows.length}</p>
        ${buildHtmlTable(headers, rows)}
    `;
    if (format === 'doc') {
        return exportWordHtmlFile(`NoiQuy_KhoaDuoc_${stamp}.doc`, 'Tổng hợp Nội quy Khoa Dược', bodyHtml);
    }
    if (format === 'pdf') {
        return openPrintPdfView('Tổng hợp Nội quy Khoa Dược', bodyHtml);
    }
}
