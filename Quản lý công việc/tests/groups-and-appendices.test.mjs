import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsDir = path.join(moduleRoot, 'src', 'js');

const sandbox = {
  console,
  Date,
  URL,
  document: {
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() {
      return {
        _text: '',
        set textContent(v) { this._text = String(v ?? ''); },
        get innerHTML() {
          return this._text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        },
      };
    },
  },
  safeExternalUrl(url) {
    try {
      const u = new URL(String(url || '').trim());
      return ['http:', 'https:'].includes(u.protocol) ? u.href : '';
    } catch {
      return '';
    }
  },
  escapeHtml(v) { return String(v ?? ''); },
  escapeAttr(v) { return String(v ?? ''); },
  jsArg(v) { return JSON.stringify(String(v ?? '')); },
};

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(jsDir, 'config.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(jsDir, 'appendices.js'), 'utf8'), sandbox);

// 1. Canonical group name normalization (deduplication & aliases)
assert.equal(
  sandbox.normalizeGroupName('Tổ Thống kê và nghiệp vụ dược và nghiệp vụ dược'),
  'Tổ Thống kê và nghiệp vụ dược',
  'duplicated group phrase should normalize to canonical name',
);
assert.equal(sandbox.normalizeGroupName('tổ kho'), 'Tổ kho');
assert.equal(sandbox.normalizeGroupName('To Duoc Lam Sang'), 'Tổ Dược lâm sàng');
assert.equal(sandbox.normalizeGroupName('toan khoa'), 'Toàn khoa (Các tổ chung)');

// 2. Dynamic groups sync & bidirectional staff membership lookup
sandbox.syncGroupsDirectory([
  { id: 'GRP-1', name: 'Tổ kho', leader: 'Đỗ Thị Nhật Lệ', members: ['Đỗ Thị Nhật Lệ', 'Nguyễn Thị Hằng'], description: 'Kho thuốc' },
  { id: 'GRP-2', name: 'Tổ Đấu thầu mới', leader: 'Phạm Bá Thương', members: ['Phạm Bá Thương', 'Nguyễn Thị Hằng'], description: 'Đấu thầu' },
]);
assert.deepEqual(
  Array.from(sandbox.getGroupMembers('Tổ kho')),
  ['Đỗ Thị Nhật Lệ', 'Nguyễn Thị Hằng'],
);
assert.deepEqual(
  Array.from(sandbox.getStaffGroups('Nguyễn Thị Hằng')).sort(),
  ['Tổ kho', 'Tổ Đấu thầu mới'].sort(),
);

// 3. Parsing task appendix JSON vs legacy URL lines
const parsedJson = sandbox.parseTaskAppendixList(JSON.stringify([
  { fileId: 'f1', name: 'KeHoach_Q1.pdf', url: 'https://drive.google.com/file/d/abc/view', mimeType: 'application/pdf', size: 20480 },
  { fileId: 'f2', name: 'BadLink', url: 'javascript:alert(1)' },
]));
assert.equal(parsedJson.length, 1);
assert.equal(parsedJson[0].name, 'KeHoach_Q1.pdf');

const parsedLines = sandbox.parseTaskAppendixList('https://drive.google.com/file/d/1/view\nhttps://drive.google.com/file/d/2/view');
assert.equal(parsedLines.length, 2);

// 4. Shared team appendix filtering (Toàn khoa items appear under any specific team filter too)
const sampleAppendices = [
  { id: 'PL-1', title: 'Phụ lục chung toàn khoa', targetGroups: ['Toàn khoa (Các tổ chung)'], status: 'Active', description: 'Kế hoạch chung', files: [{ name: 'KeHoach.pdf', url: 'https://drive.google.com/a' }] },
  { id: 'PL-2', title: 'Phụ lục riêng Tổ kho', targetGroups: ['Tổ kho'], status: 'Active', description: 'Kiểm kê kho', files: [] },
  { id: 'PL-3', title: 'Phụ lục Tổ 5S', targetGroups: ['Tổ 5S'], status: 'Completed', description: 'Đợt 5S', files: [] },
];

const khoVisible = sandbox.filterAppendicesData(sampleAppendices, { groupFilter: 'Tổ kho' });
assert.deepEqual(
  Array.from(khoVisible.map(a => a.id)),
  ['PL-1', 'PL-2'],
  'Filtering by a specific team should include both Toàn khoa shared appendices and that team appendices',
);

const completedOnly = sandbox.filterAppendicesData(sampleAppendices, { statusFilter: 'Completed' });
assert.deepEqual(Array.from(completedOnly.map(a => a.id)), ['PL-3']);

const searchByFile = sandbox.filterAppendicesData(sampleAppendices, { search: 'kehoach.pdf' });
assert.deepEqual(Array.from(searchByFile.map(a => a.id)), ['PL-1']);

console.log('quan-ly-cong-viec groups and appendices tests passed');
