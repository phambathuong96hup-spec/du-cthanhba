import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsDir = path.join(moduleRoot, 'src', 'js');

const downloads = [];
const xlsxWorkbooks = [];
const apiCalls = [];
const storageBacking = new Map();
const localBacking = new Map();

const sandbox = {
  console,
  Date,
  URL: {
    createObjectURL(blob) {
      return `blob:mock-${downloads.length}-${blob.type || ''}`;
    },
    revokeObjectURL() {},
  },
  Blob: class MockBlob {
    constructor(parts, opts = {}) {
      this.content = parts.join('');
      this.type = opts.type || '';
    }
  },
  sessionStorage: {
    getItem(k) { return storageBacking.has(k) ? storageBacking.get(k) : null; },
    setItem(k, v) { storageBacking.set(k, String(v)); },
    removeItem(k) { storageBacking.delete(k); },
  },
  localStorage: {
    getItem(k) { return localBacking.has(k) ? localBacking.get(k) : null; },
    setItem(k, v) { localBacking.set(k, String(v)); },
    removeItem(k) { localBacking.delete(k); },
  },
  bootstrap: {
    Modal: class MockModal {
      show() {}
      hide() {}
      static getInstance() { return { hide() {} }; }
    },
  },
  document: {
    body: {
      classList: { add() {}, remove() {} },
      appendChild() {},
      removeChild() {},
    },
    createElement(tag) {
      if (tag === 'div') {
        return {
          _text: '',
          set textContent(v) { this._text = String(v ?? ''); },
          get innerHTML() {
            return this._text
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#39;');
          },
        };
      }
      if (tag === 'a') {
        return {
          href: '',
          download: '',
          click() {
            downloads.push({ href: this.href, download: this.download });
          },
        };
      }
      if (tag === 'iframe') {
        return {
          style: {},
          parentNode: { removeChild() {} },
          contentWindow: {
            focus() {},
            print() {},
            document: { open() {}, write() {}, close() {} },
          },
        };
      }
      return { style: {}, classList: { add() {}, remove() {} }, setAttribute() {} };
    },
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  },
  setTimeout: (fn) => { fn(); return 0; },
  Option: function Option(text, value) { return { text, value }; },
  getToday() { return new Date('2026-12-02T00:00:00+07:00'); },
  getEffectiveStatus(st) { return st; },
  showToast() {},
  XLSX: {
    utils: {
      book_new() { return { sheets: [] }; },
      json_to_sheet(rows) { return rows; },
      book_append_sheet(wb, ws, name) { wb.sheets.push({ name, ws }); },
    },
    writeFile(wb, filename) {
      xlsxWorkbooks.push({ wb, filename });
    },
  },
};

vm.createContext(sandbox);
for (const file of ['config.js', 'utils.js', 'auth.js', 'notifications.js', 'tasks.js', 'compliance.js', 'exporters.js', 'briefing.js', 'staff.js']) {
  vm.runInContext(fs.readFileSync(path.join(jsDir, file), 'utf8'), sandbox);
}

vm.runInContext(`
  currentUser = normalizeUserSessionObj({
    username: 'thuong',
    name: 'Phạm Bá Thương',
    position: 'Dược sĩ',
    role: 'Admin',
    token: 'tok-1',
    signature: null,
  });
  globalData = [['CV1', 'Kiểm tra kho Q4', 'Done', '', '2026-12-01', 'Ghi chú', '2026-11-20', 'Kiều Mạnh Toàn - Tổ trưởng TTB, Mạnh Toàn', "'100%", '', 'Thực hiện C.Đạo', 'Tổ kho', '3', '']];
  globalCompliance = [['C1', '2026-12-01', 'Phạm Bá Thương', 'Khen thưởng', 'Hoàn thành xuất sắc', '']];
`, sandbox);

// 1. Test utils date parsing & progress parsing
{
  const d = sandbox.parseLocalDate('2026-12-02');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 2);
  assert.equal(sandbox.parseProgress("'100%"), 100);
}

// 2. Test notifications tracks IDs even when array length stays unchanged
{
  sandbox.checkComplianceNotifications([['ID-1', '2026-12-01', 'A', 'Vi phạm', 'Test', '']]);
  // Replace ID-1 with ID-2 (same length = 1)
  let added = 0;
  const origAdd = sandbox.addNotification;
  sandbox.addNotification = () => { added++; };
  sandbox.checkComplianceNotifications([['ID-2', '2026-12-02', 'B', 'Khen thưởng', 'New', '']]);
  sandbox.addNotification = origAdd;
  assert.equal(added, 1, 'checkComplianceNotifications should detect replaced record IDs even if length is unchanged');
}

// 3. Test CSV formula injection defense & progress export formatting (no 100%%)
{
  assert.equal(sandbox.csvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(sandbox.csvCell('Normal "text"'), `"Normal ""text"""`);
  const exported = sandbox.getTaskExportData(vm.runInContext('globalData', sandbox));
  assert.equal(exported.rows[0][6], '100%', 'exported progress should be 100%, not 100%%');
}

// 4. Test multi-format exports (tasks, compliance, report)
{
  const prevDownloads = downloads.length;
  sandbox.exportTasksSection('csv');
  sandbox.exportTasksSection('doc');
  sandbox.exportTasksSection('json');
  sandbox.exportComplianceSection('csv');
  sandbox.exportComplianceSection('doc');
  sandbox.exportReportSection('xlsx');
  assert.equal(downloads.length, prevDownloads + 5, 'should trigger downloads for CSV, Word, and JSON');
  assert.equal(xlsxWorkbooks.length, 1, 'should export XLSX report workbook');
}

// 5. Test Briefing payload, duration computation, HTML rendering with XSS escape & Admin signature
{
  assert.equal(sandbox.computeBriefingDuration('07:30', '08:00'), '30 phút/ 1 buổi');

  const payload = sandbox.createEmptyBriefingPayload('2026-12-02');
  payload.sections.kho.outOfStock[0] = 'Paracetamol 500mg <script>alert(1)</script>';
  payload.sections.cungUng.deliveryStatus = 'Giao thiếu/chậm';
  payload.sections.cungUng.delayedItems = 'Cefuroxim 500mg';
  payload.sections.duocLamSang.adrCount = '2';
  payload.sections.thongKe.hisReconcile = 'Lệch';
  payload.sections.nhaThuoc.invoiceStatus = 'Đầy đủ, khớp';
  payload.sections.namS.result = 'Cần nhắc nhở';
  payload.sections.truyenThong.postCount = '4';
  payload.partB = 'Triển khai CV 123/SYT';
  payload.partC = 'Đề xuất bổ sung kệ kho';
  payload.conclusion.general = 'Thống nhất các giải pháp';

  const briefing = {
    id: 'BB-12345678',
    meetingDate: '2026-12-02',
    title: 'Biên bản giao ban ngày 02/12/2026',
    chairName: 'Nguyễn Thị Hương Giang',
    secretaryName: 'Phạm Bá Thương',
    status: 'Signed',
    payload,
    adminSignature: {
      signedBy: 'Nguyễn Thị Hương Giang',
      signedAtDisplay: '02/12/2026 08:05:00',
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    },
    driveFileUrl: 'https://drive.google.com/file/d/mock/view',
  };

  const docHtml = sandbox.buildBriefingDocumentHtml(briefing);
  assert.equal(docHtml.includes('BIÊN BẢN HỌP GIAO BAN KHOA DƯỢC - VT - TBYT'), true);
  assert.equal(docHtml.includes('Tổ Kho'), true);
  assert.equal(docHtml.includes('Tổ Cung ứng và nghiệp vụ dược'), true);
  assert.equal(docHtml.includes('Tổ Dược lâm sàng'), true);
  assert.equal(docHtml.includes('Thống kê'), true);
  assert.equal(docHtml.includes('Nhà thuốc bệnh viện'), true);
  assert.equal(docHtml.includes('Thực hiện 5S'), true);
  assert.equal(docHtml.includes('Công tác truyền thông'), true);
  assert.equal(docHtml.includes('<script>'), false, 'HTML output must escape script tags');
  assert.equal(docHtml.includes('data:image/png;base64,'), true, 'Signed briefing preview must embed Admin signature');

  // Test exporting single briefing in all formats
  sandbox._setBriefings = (arr) => { vm.runInContext(`globalBriefings = ${JSON.stringify(arr)}`, sandbox); };
  sandbox._setBriefings([briefing]);
  const beforeDl = downloads.length;
  const beforeXlsx = xlsxWorkbooks.length;
  sandbox.exportBriefingSingle('BB-12345678', 'doc');
  sandbox.exportBriefingSingle('BB-12345678', 'html');
  sandbox.exportBriefingSingle('BB-12345678', 'csv');
  sandbox.exportBriefingSingle('BB-12345678', 'json');
  sandbox.exportBriefingSingle('BB-12345678', 'xlsx');
  sandbox.exportBriefingSingle('BB-12345678', 'pdf');
  sandbox.exportBriefingsList('csv');
  assert.equal(downloads.length, beforeDl + 5);
  assert.equal(xlsxWorkbooks.length, beforeXlsx + 1);
  assert.equal(xlsxWorkbooks[beforeXlsx].wb.sheets.length, 3, 'Briefing XLSX should contain 3 sheets');
}

// 6. Test staff name/position separation & deduplication ("2 Kiều Mạnh Toàn" bug)
{
  const parsed = sandbox.splitStaffNameAndPosition('Kiều Mạnh Toàn - Tổ trưởng TTB');
  assert.equal(parsed.name, 'Kiều Mạnh Toàn');
  assert.equal(parsed.position, 'Tổ trưởng TTB');

  assert.equal(sandbox.normalizeStaffName('Kiều Mạnh Toàn'), 'Kiều Mạnh Toàn');
  assert.equal(sandbox.normalizeStaffName('Kiều Mạnh Toàn - Tổ trưởng TTB'), 'Kiều Mạnh Toàn');
  assert.equal(sandbox.normalizeStaffName('Mạnh Toàn'), 'Kiều Mạnh Toàn');
  assert.equal(sandbox.normalizeStaffName('Đỗ Thị Nhật Lệ - Tổ trưởng Tổ kho'), 'Đỗ Thị Nhật Lệ');
  assert.equal(sandbox.normalizeStaffName('Nguyễn Duy Tiến - Tổ trưởng 5S'), 'Nguyễn Duy Tiến');
  assert.equal(sandbox.getStaffPosition('Kiều Mạnh Toàn'), 'Tổ trưởng TTB');
  assert.equal(sandbox.getStaffPosition('Nguyễn Thị Hương Giang'), 'Trưởng Khoa');

  const uniqueAssignees = Array.from(new Set(sandbox.getTaskAssignees(
    ['CV1', 'Task', 'Doing', '', '', '', '', 'Kiều Mạnh Toàn, Kiều Mạnh Toàn - Tổ trưởng TTB, Mạnh Toàn']
  )));
  assert.deepEqual(uniqueAssignees, ['Kiều Mạnh Toàn'], 'Duplicate name variants must collapse to single canonical name');

  sandbox.syncStaffDirectory([
    { name: 'Nguyễn Văn Mới - Thủ kho', position: '', role: 'User' },
    { name: 'Kiều Mạnh Toàn', position: 'Tổ trưởng TTB', role: 'User' },
  ]);
  assert.equal(sandbox.getStaffPosition('Nguyễn Văn Mới'), 'Thủ kho');
}

// 7. Test Staff management export & pre-saved Admin 1-click signature workflow
{
  vm.runInContext(`globalStaffUsers = [
    { username: 'giang.nth', name: 'Nguyễn Thị Hương Giang', position: 'Trưởng Khoa', role: 'Admin', email: 'giang@example.com', hasSignature: true },
    { username: 'toan', name: 'Kiều Mạnh Toàn', position: 'Tổ trưởng TTB', role: 'User', email: 'toan@example.com' }
  ]`, sandbox);
  const beforeDl = downloads.length;
  sandbox.exportStaffSection('csv');
  sandbox.exportStaffSection('doc');
  assert.equal(downloads.length, beforeDl + 2);

  // Without saved signature, signing modal falls back to 'upload' mode
  vm.runInContext(`
    globalBriefings = [{ id: 'BB-DRAFT', meetingDate: '2026-12-02', title: 'Giao ban nháp', status: 'Draft', payload: createEmptyBriefingPayload('2026-12-02') }];
    currentUser = normalizeUserSessionObj({ username: 'giang.nth', name: 'Nguyễn Thị Hương Giang', role: 'Admin', token: 'tok-2', signature: null });
    openBriefingSignModal('BB-DRAFT');
  `, sandbox);
  assert.equal(vm.runInContext('signatureCanvasState.mode', sandbox), 'upload');

  // With pre-saved signature on Admin account, signing modal defaults to 1-click 'saved' mode
  const mockSigUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  vm.runInContext(`
    currentUser = normalizeUserSessionObj({
      username: 'giang.nth',
      name: 'Nguyễn Thị Hương Giang - Trưởng Khoa',
      role: 'Admin',
      token: 'tok-2',
      signature: { fileId: 'drv-1', fileUrl: 'https://drive.google.com/file/d/drv-1/view', updatedAt: '2026-12-02', dataUrl: '${mockSigUrl}' }
    });
    persistUserSession(currentUser);
    openBriefingSignModal('BB-DRAFT');
  `, sandbox);
  assert.equal(sandbox.hasSavedAdminSignature(), true);
  assert.equal(sandbox.getSavedAdminSignatureDataUrl(), mockSigUrl);
  assert.equal(vm.runInContext('currentUser.position', sandbox), 'Trưởng Khoa');
  assert.equal(vm.runInContext('signatureCanvasState.mode', sandbox), 'saved');
  assert.equal(JSON.parse(storageBacking.get('user')).signature.fileId, 'drv-1');

  // Verify Drive thumbnail fallback when inline signatureDataUrl is omitted on legacy signed briefings
  const driveOnlyBriefing = {
    id: 'BB-DRV',
    meetingDate: '2026-12-02',
    title: 'Biên bản Drive-only',
    status: 'Signed',
    payload: sandbox.createEmptyBriefingPayload('2026-12-02'),
    adminSignature: {
      signedBy: 'Nguyễn Thị Hương Giang',
      signedAtDisplay: '02/12/2026 09:00:00',
      signatureFileId: 'driveSig123',
      signatureFileUrl: 'https://drive.google.com/file/d/driveSig123/view',
    },
  };
  const driveOnlyHtml = sandbox.buildBriefingDocumentHtml(driveOnlyBriefing);
  assert.equal(
    driveOnlyHtml.includes('https://drive.google.com/thumbnail?id=driveSig123&amp;sz=w400'),
    true,
    'Drive-only signed briefing should render Google Drive thumbnail fallback image'
  );

  // Verify live document signature preview inside signing modal
  const origGetById = sandbox.document.getElementById;
  const mockPreviewDiv = { innerHTML: '' };
  const mockSignerInput = { value: 'Phạm Bá Thương' };
  sandbox.document.getElementById = (elId) => {
    if (elId === 'signBriefingDocPreview') return mockPreviewDiv;
    if (elId === 'signBriefingSignerName') return mockSignerInput;
    return origGetById(elId);
  };
  sandbox.updateSignModalDocPreview();
  sandbox.document.getElementById = origGetById;
  assert.equal(mockPreviewDiv.innerHTML.includes(mockSigUrl), true, 'Live sign modal preview must embed active signature');
  assert.equal(mockPreviewDiv.innerHTML.includes('Phạm Bá Thương'), true, 'Live sign modal preview must show edited signer name');

  // Verify 1-click submitBriefingSignature sends useSavedSignature: true
  sandbox.apiFetch = async (action, body) => {
    apiCalls.push({ action, body });
    return { status: 'success', data: [], briefing: { id: 'BB-DRAFT', status: 'Signed', payload: sandbox.createEmptyBriefingPayload('2026-12-02') } };
  };
  await sandbox.submitBriefingSignature();
  const signCall = apiCalls.find(c => c.action === 'sign_briefing');
  assert.ok(signCall, 'submitBriefingSignature should invoke sign_briefing');
  assert.equal(signCall.body.useSavedSignature, true);
  assert.equal(signCall.body.signatureDataUrl, mockSigUrl);
}

// 8. Test adaptive signature image cleanup (shadowed/warm paper removal, despeckle, ink recolor, auto-crop)
{
  const w = 120;
  const h = 80;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      // Gradient from dark shadowed paper on left to warm yellowish paper on right
      const t = x / (w - 1);
      rgba[idx] = Math.round(152 + t * 86);     // R: 152 -> 238
      rgba[idx + 1] = Math.round(145 + t * 79); // G: 145 -> 224
      rgba[idx + 2] = Math.round(134 + t * 64); // B: 134 -> 198
      rgba[idx + 3] = 255;
    }
  }
  // Draw continuous blue pen signature stroke in the middle (x=35..85, y=34..42)
  for (let y = 34; y <= 42; y++) {
    for (let x = 35; x <= 85; x++) {
      if (Math.abs(y - 38) <= 2 || Math.abs((x - 60) * 0.15 - (y - 38)) <= 1.5) {
        const idx = (y * w + x) * 4;
        rgba[idx] = 35;
        rgba[idx + 1] = 75;
        rgba[idx + 2] = 165;
      }
    }
  }
  // Place an isolated 1-pixel noise speck in the top-left corner + dark desk bar along top-right border
  const dustIdx = (3 * w + 3) * 4;
  rgba[dustIdx] = 30;
  rgba[dustIdx + 1] = 30;
  rgba[dustIdx + 2] = 30;
  for (let y = 0; y < 4; y++) {
    for (let x = 95; x < w; x++) {
      const bi = (y * w + x) * 4;
      rgba[bi] = 45;
      rgba[bi + 1] = 35;
      rgba[bi + 2] = 25;
    }
  }

  const box = sandbox.cleanSignaturePixelData(rgba, w, h, { removeBg: true, inkMode: 'blue', sensitivity: 42 });

  // Shadowed paper and warm paper must become 100% transparent
  assert.equal(rgba[(10 * w + 10) * 4 + 3], 0, 'Shadowed paper background must be removed');
  assert.equal(rgba[(70 * w + 110) * 4 + 3], 0, 'Warm bright paper background must be removed');
  // Isolated corner speck and top-right desk border artifact must be removed
  assert.equal(rgba[dustIdx + 3], 0, 'Isolated single-pixel dust speck must be removed');
  assert.equal(rgba[(1 * w + 105) * 4 + 3], 0, 'Border-touching desk edge artifact must be removed');
  // Pen stroke must stay opaque and cleanly colored in blue ink
  const inkIdx = (38 * w + 60) * 4;
  assert.equal(rgba[inkIdx + 3], 255, 'Signature ink stroke must remain solid opaque');
  assert.deepEqual([rgba[inkIdx], rgba[inkIdx + 1], rgba[inkIdx + 2]], [15, 61, 145], 'Ink should be recolored to crisp blue pen ink');
  // Bounding box must auto-crop tightly around the ink (ignoring corner dust and top border bar)
  assert.equal(box.cropX >= 20 && box.cropX <= 35, true, `Expected tight cropX around stroke, got ${box.cropX}`);
  assert.equal(box.cropY >= 20, true, `Expected tight cropY ignoring top border artifact, got ${box.cropY}`);
  assert.equal(box.cropW < 80, true, `Expected cropped width < 80, got ${box.cropW}`);
  assert.equal(box.cropH < 40, true, `Expected cropped height < 40, got ${box.cropH}`);

  // Verify stroke boldness enhancement strengthens thin lines cleanly
  const thinArr = new Uint8ClampedArray(10 * 10 * 4);
  const centerIdx = (5 * 10 + 5) * 4;
  thinArr[centerIdx] = 15;
  thinArr[centerIdx + 1] = 61;
  thinArr[centerIdx + 2] = 145;
  thinArr[centerIdx + 3] = 200;
  sandbox.enhanceSignatureStrokeBoldness(thinArr, 10, 10, 'medium');
  assert.equal(thinArr[centerIdx + 3] > 200, true, 'Center stroke pixel alpha should be boosted for crispness');
  assert.equal(thinArr[(5 * 10 + 6) * 4 + 3] > 100, true, 'Adjacent pixel should receive smooth ink reinforcement');
  assert.equal(thinArr[(0 * 10 + 0) * 4 + 3], 0, 'Far transparent background must stay completely transparent');
}

// 9. Test dynamic multi-row absent entries based on attendance delta (e.g. 15/17 -> 2 rows)
{
  assert.equal(sandbox.calcAbsentCountFromAttendance('15', '17'), 2);
  assert.equal(sandbox.calcAbsentCountFromAttendance('17', '17'), 0);
  assert.equal(sandbox.calcAbsentCountFromAttendance('18', '17'), 0);

  const mergedTwo = sandbox.mergeBriefingPayload({
    admin: { attendedCount: '15', totalCount: '17' }
  }, '2026-12-10');
  assert.equal(mergedTwo.admin.absentEntries.length, 2, '15/17 attendance must auto-generate 2 absent entry rows');

  const resizedUp = sandbox.resizeAbsentEntries(
    [{ name: 'Nguyễn Văn A', reason: 'Nghỉ phép' }],
    4
  );
  assert.equal(resizedUp.length, 4);
  assert.equal(resizedUp[0].name, 'Nguyễn Văn A');

  const resizedDown = sandbox.resizeAbsentEntries(
    [
      { name: 'Nguyễn Văn A', reason: 'Nghỉ phép' },
      { name: '', reason: '' },
      { name: 'Trần Thị B', reason: 'Đi công tác' },
    ],
    2
  );
  assert.equal(resizedDown.length, 2);
  assert.equal(resizedDown[0].name, 'Nguyễn Văn A');
  assert.equal(resizedDown[1].name, 'Trần Thị B', 'Shrinking rows must drop empty row before filled rows');

  const mergedFilled = sandbox.mergeBriefingPayload({
    admin: {
      attendedCount: '15',
      totalCount: '17',
      absentEntries: [
        { name: 'Nguyễn Văn A', reason: 'Nghỉ phép' },
        { name: 'Trần Thị B', reason: 'Đi công tác' },
      ],
    },
  }, '2026-12-10');
  assert.equal(mergedFilled.admin.absentCount, '2');
  assert.equal(mergedFilled.admin.absentInfo.includes('Nguyễn Văn A'), true);
  assert.equal(mergedFilled.admin.absentReason.includes('Đi công tác'), true);

  const html = sandbox.buildBriefingDocumentHtml({
    id: 'BB-ABSENT',
    meetingDate: '2026-12-10',
    title: 'Biên bản vắng 2 người',
    status: 'Draft',
    payload: mergedFilled,
  });
  assert.equal(html.includes('<b>2</b> đồng chí'), true);
  assert.equal(html.includes('Nguyễn Văn A'), true);
  assert.equal(html.includes('Trần Thị B'), true);
  assert.equal(html.includes('Đi công tác'), true);
}

// 10. Test multiline preservation (nl2br) and smart bullet Enter continuation
{
  const contDash = sandbox.computeBulletEnterContinuation('- Thuốc A', 9, 9);
  assert.equal(contDash.nextValue, '- Thuốc A\n- ');
  assert.equal(contDash.nextCursor, 12);

  const clearEmptyDash = sandbox.computeBulletEnterContinuation('- Thuốc A\n- ', 12, 12);
  assert.equal(clearEmptyDash.nextValue, '- Thuốc A\n');
  assert.equal(clearEmptyDash.nextCursor, 10);

  const contNumber = sandbox.computeBulletEnterContinuation('1. Kiểm tra kho', 15, 15);
  assert.equal(contNumber.nextValue, '1. Kiểm tra kho\n2. ');
  assert.equal(contNumber.nextCursor, 19);

  const plainLine = sandbox.computeBulletEnterContinuation('Ghi chú thường', 14, 14);
  assert.equal(plainLine, null);

  const mlPayload = sandbox.createEmptyBriefingPayload('2026-12-14');
  mlPayload.admin.invitedGuests = 'BS A - PGĐ\nĐD B - Phòng ĐD';
  mlPayload.sections.kho.outOfStock = ['Paracetamol 500mg\nLô sắp hết'];
  mlPayload.sections.cungUng.delayedItems = 'Cefuroxim\nAmoxicillin';
  mlPayload.sections.thongKe.catalogUpdate = 'Cập nhật giá thầu quý 4\nÁnh xạ mã BHYT mới';
  mlPayload.sections.truyenThong.topics = 'Bài 1: Kháng sinh\nBài 2: Tăng huyết áp';

  const mlHtml = sandbox.buildBriefingDocumentHtml({
    id: 'BB-ML',
    meetingDate: '2026-12-14',
    title: 'Biên bản nhiều dòng',
    status: 'Draft',
    payload: mlPayload,
  });
  assert.equal(mlHtml.includes('BS A - PGĐ<br>ĐD B - Phòng ĐD'), true, 'invitedGuests must preserve line breaks');
  assert.equal(mlHtml.includes('Paracetamol 500mg<br>Lô sắp hết'), true, 'outOfStock items must preserve line breaks');
  assert.equal(mlHtml.includes('Cefuroxim<br>Amoxicillin'), true, 'delayedItems must preserve line breaks');
  assert.equal(mlHtml.includes('Cập nhật giá thầu quý 4<br>Ánh xạ mã BHYT mới'), true, 'catalogUpdate must preserve line breaks');
  assert.equal(mlHtml.includes('Bài 1: Kháng sinh<br>Bài 2: Tăng huyết áp'), true, 'topics must preserve line breaks');

  // Multi-reporter parsing, chip rendering & A4 output
  const parsedReporters = sandbox.parseBriefingReporters('Đỗ Thị Nhật Lệ - Tổ trưởng Tổ kho, Phạm Bá Thương, Đỗ Thị Nhật Lệ');
  assert.equal(parsedReporters.length, 2);
  assert.equal(parsedReporters[0], 'Đỗ Thị Nhật Lệ');
  assert.equal(parsedReporters[1], 'Phạm Bá Thương');

  const pickerHtml = sandbox.renderMultiReporterPicker('sections.kho.reporter', 'Đỗ Thị Nhật Lệ, Phạm Bá Thương');
  assert.equal(pickerHtml.includes('value="Đỗ Thị Nhật Lệ, Phạm Bá Thương"'), true);
  assert.equal(pickerHtml.includes('+ Thêm người báo cáo...'), true);
  assert.equal(pickerHtml.includes('data-reporter-name="Phạm Bá Thương"'), true);
}

// 11. Test Emulation Review Minutes (Trích biên bản bình xét thi đua) template & exports
{
  const nextDec = sandbox.computeNextMonthYear(12, 2026);
  assert.equal(nextDec.month, 1);
  assert.equal(nextDec.year, 2027);

  const emuPayload = sandbox.createEmptyEmulationPayload('2026-11-04');
  assert.equal(emuPayload.docType, 'emulation');
  assert.equal(emuPayload.emulation.reviewMonth, '10');
  assert.equal(emuPayload.emulation.reviewYear, '2026');
  assert.equal(emuPayload.emulation.nextMonth, '11');
  assert.equal(emuPayload.emulation.nextYear, '2026');

  emuPayload.admin.meetingTime = '11h30p';
  emuPayload.admin.secretaryName = 'Hà Thị Thảo';
  emuPayload.admin.totalCount = '15';
  emuPayload.admin.attendedCount = '14';
  emuPayload.admin.absentNote = '01 đ/c nghỉ thai sản';
  emuPayload.emulation.consensusLine = 'Cuộc họp thông qua và kết thúc nhất trí toàn khoa 14/14 =100%.';

  const emuRecord = {
    id: 'BB-EMU-10',
    meetingDate: '2026-11-04',
    title: 'Trích biên bản họp Khoa Dược bình xét thi đua tháng 10 năm 2026',
    chairName: 'Nguyễn Thị Hương Giang',
    secretaryName: 'Hà Thị Thảo',
    status: 'Signed',
    payload: emuPayload,
    adminSignature: {
      signedBy: 'Nguyễn Thị Hương Giang',
      signedAtDisplay: '04/11/2026 12:00:00',
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    },
  };

  assert.equal(sandbox.getBriefingDocType(emuRecord), 'emulation');
  const emuHtml = sandbox.buildBriefingDocumentHtml(emuRecord);
  assert.equal(emuHtml.includes('emulation-doc-paper'), true);
  assert.equal(emuHtml.includes('TRÍCH BIÊN BẢN HỌP KHOA DƯỢC BÌNH XÉT THI ĐUA'), true);
  assert.equal(emuHtml.includes('THÁNG 10 NĂM 2026'), true);
  assert.equal(emuHtml.includes('11h30p ngày 04/11/2026'), true);
  assert.equal(emuHtml.includes('Đ/c Hà Thị Thảo'), true);
  assert.equal(emuHtml.includes('Tổng số: 15 đồng chí. Có mặt: 14/15 (01 đ/c nghỉ thai sản)'), true);
  assert.equal(emuHtml.includes('1. TỔNG KẾT CÔNG TÁC DƯỢC THÁNG 10 NĂM 2026'), true);
  assert.equal(emuHtml.includes('2. PHƯƠNG HƯỚNG HOẠT ĐỘNG THÁNG 11 NĂM 2026'), true);
  assert.equal(emuHtml.includes('III. ĐÁNH GIÁ VIÊN CHỨC TRONG KHOA THÁNG 10 NĂM 2026'), true);
  assert.equal(emuHtml.includes('THƯ KÝ'), true);
  assert.equal(emuHtml.includes('TRƯỞNG KHOA'), true);
  assert.equal(emuHtml.includes('data:image/png;base64,'), true, 'Signed emulation minutes must embed Admin signature');

  // Verify Word/PDF/Excel/JSON export of emulation minutes
  vm.runInContext(`globalBriefings = [${JSON.stringify(emuRecord)}]`, sandbox);
  const dlBefore = downloads.length;
  const xlsxBefore = xlsxWorkbooks.length;
  sandbox.exportBriefingSingle('BB-EMU-10', 'doc');
  sandbox.exportBriefingSingle('BB-EMU-10', 'html');
  sandbox.exportBriefingSingle('BB-EMU-10', 'xlsx');
  assert.equal(downloads.length, dlBefore + 2);
  assert.equal(downloads[dlBefore].download.startsWith('BienBanBinhXetThiDua_T10_2026_BB-EMU-10'), true);
  assert.equal(xlsxWorkbooks.length, xlsxBefore + 1);

  // Verify dynamic multi-row absent entries in emulation minutes (e.g. 15/17 -> 2 rows)
  const emuTwoAbsent = sandbox.mergeEmulationPayload({
    docType: 'emulation',
    admin: {
      totalCount: '17',
      attendedCount: '15',
      absentEntries: [
        { name: 'Hà Thị Thảo', reason: 'Nghỉ thai sản' },
        { name: 'Kiều Mạnh Toàn', reason: 'Đi công tác' },
      ],
    },
    emulation: {
      reviewMonth: '10',
      reviewYear: '2026',
      consensusLine: 'Cuộc họp thông qua và kết thúc nhất trí toàn khoa 15/15 =100%.\nBiên bản được lập thành 02 bản.',
    },
  }, '2026-11-04');
  assert.equal(emuTwoAbsent.admin.absentEntries.length, 2);
  assert.equal(emuTwoAbsent.admin.absentNote, '02 đ/c: Hà Thị Thảo (Nghỉ thai sản); Kiều Mạnh Toàn (Đi công tác)');

  const emuTwoHtml = sandbox.buildEmulationDocumentHtml({
    id: 'BB-EMU-2',
    meetingDate: '2026-11-04',
    title: 'Biên bản vắng 2',
    status: 'Draft',
    payload: emuTwoAbsent,
  });
  assert.equal(emuTwoHtml.includes('Có mặt: 15/17 (02 đ/c: Hà Thị Thảo (Nghỉ thai sản); Kiều Mạnh Toàn (Đi công tác))'), true);
  assert.equal(emuTwoHtml.includes('<p class="emu-p">Biên bản được lập thành 02 bản.</p>'), true, 'Multiline consensusLine must render separate paragraphs');

  // Verify auto-generating 2 empty rows when only totalCount=17 & attendedCount=15 are set
  const emuAutoTwo = sandbox.mergeEmulationPayload({
    docType: 'emulation',
    admin: { totalCount: '17', attendedCount: '15' },
  }, '2026-11-04');
  assert.equal(emuAutoTwo.admin.absentEntries.length, 2);
}

// 9. Quick Briefing (Giao ban nhanh — text-only) payload, HTML, and exports
{
  const quickPayload = sandbox.mergeBriefingPayload({
    docType: 'quick_briefing',
    admin: {
      meetingDate: '2026-12-23',
      startTime: '07:30',
      endTime: '07:45',
      chairName: 'Nguyễn Thị Hương Giang',
      secretaryName: 'Phạm Bá Thương',
      attendedCount: '16',
      totalCount: '17',
      absentEntries: [{ name: 'Hà Thị Thảo', reason: 'Nghỉ phép' }],
    },
    quickContent: '- Kho thuốc đảm bảo đủ cơ số trực.\n- Chiều nay rà soát dự trù vật tư quý I.',
  }, '2026-12-23');

  assert.equal(sandbox.getBriefingDocType(quickPayload), 'quick_briefing');
  assert.equal(quickPayload.sections, undefined, 'Quick briefing payload should not carry detailed 7-department sections');
  assert.equal(quickPayload.admin.absentCount, '1');

  const quickRecord = {
    id: 'BB-QB-01',
    meetingDate: '2026-12-23',
    title: 'Giao ban nhanh ngày 23/12/2026',
    chairName: 'Nguyễn Thị Hương Giang',
    secretaryName: 'Phạm Bá Thương',
    status: 'Signed',
    adminSignature: {
      signedBy: 'Nguyễn Thị Hương Giang',
      signedAtDisplay: '08:05 23/12/2026',
      signatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    },
    payload: quickPayload,
  };

  const quickHtml = sandbox.buildBriefingDocumentHtml(quickRecord);
  assert.equal(quickHtml.includes('BIÊN BẢN HỌP GIAO BAN NHANH'), true);
  assert.equal(quickHtml.includes('II. NỘI DUNG GIAO BAN'), true);
  assert.equal(quickHtml.includes('Kho thuốc đảm bảo đủ cơ số trực.<br>- Chiều nay rà soát dự trù vật tư quý I.'), true);
  assert.equal(quickHtml.includes('Tổ Kho'), false, 'Quick briefing document must omit detailed 7-department table');
  assert.equal(quickHtml.includes('data:image/png;base64,'), true, 'Signed quick briefing must embed Admin signature');

  vm.runInContext(`globalBriefings = [${JSON.stringify(quickRecord)}]`, sandbox);
  const dlBefore = downloads.length;
  const xlsxBefore = xlsxWorkbooks.length;
  sandbox.exportBriefingSingle('BB-QB-01', 'doc');
  sandbox.exportBriefingSingle('BB-QB-01', 'html');
  sandbox.exportBriefingSingle('BB-QB-01', 'xlsx');
  assert.equal(downloads.length, dlBefore + 2);
  assert.equal(downloads[dlBefore].download.startsWith('BienBanGiaoBanNhanh_2026-12-23_BB-QB-01'), true);
  assert.equal(xlsxWorkbooks.length, xlsxBefore + 1);
}

console.log('quan-ly-cong-viec briefing and exporter tests passed');
