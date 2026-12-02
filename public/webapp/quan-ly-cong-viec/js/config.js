/* ═══════════════════════════════════════════
   Config — Constants & Staff Directory (Họ tên & Chức vụ tách riêng)
   ═══════════════════════════════════════════ */

const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwncnt3Ja9uKt2oYnEYUsIrbbO6v6u4-Ywa5fKcIgj2H1q5leqVxkj6NVyWBdmkYFerZg/exec";

const GROUP_LIST = [
    "Tổ kho", "Tổ Dược lâm sàng", "Tổ Trang thiết bị",
    "Tổ Thống kê và nghiệp vụ dược", "Tổ Truyền thông",
    "Tổ 5S", "Tổ Cung ứng"
];

const POSITION_SUGGESTIONS = [
    "Trưởng Khoa",
    "Phó Khoa",
    "Tổ trưởng Tổ kho",
    "Tổ trưởng TTB",
    "Tổ trưởng 5S",
    "Tổ trưởng DLS",
    "Dược sĩ",
    "CBHĐ",
    "Thủ kho"
];

const DEFAULT_STAFF_DIRECTORY = [
    { name: "Nguyễn Thị Hương Giang", position: "Trưởng Khoa", role: "Admin" },
    { name: "Trần Thị Huyền Trang", position: "Phó Khoa", role: "Admin" },
    { name: "Phạm Bá Thương", position: "Dược sĩ", role: "Admin" },
    { name: "Lê Thị Thanh Nhàn", position: "Dược sĩ", role: "User" },
    { name: "Chu Đài Trang", position: "Dược sĩ", role: "User" },
    { name: "Nguyễn Duy Tiến", position: "Tổ trưởng 5S", role: "User" },
    { name: "Nguyễn Thị Hằng", position: "Dược sĩ", role: "User" },
    { name: "Kiều Mạnh Toàn", position: "Tổ trưởng TTB", role: "User" },
    { name: "Đỗ Thị Nhật Lệ", position: "Tổ trưởng Tổ kho", role: "User" },
    { name: "Nguyễn Thị Thu Hà", position: "Dược sĩ", role: "User" },
    { name: "Hà Thị Thảo", position: "Dược sĩ", role: "User" },
    { name: "Nguyễn Ngọc Vân", position: "CBHĐ", role: "User" },
    { name: "Vũ Thị Hồng Hạnh", position: "Dược sĩ", role: "User" },
    { name: "Hà Thu Trang", position: "Dược sĩ", role: "User" },
    { name: "Đỗ Thị Mai", position: "CBHĐ", role: "User" },
    { name: "Triệu Thị Vỵ", position: "Dược sĩ", role: "User" },
    { name: "Đoàn Thị Mai Hương", position: "Dược sĩ", role: "User" },
    { name: "Nguyễn Tuấn Thành", position: "Dược sĩ", role: "User" }
];

function splitStaffNameAndPosition(rawText, explicitPosition = '') {
    const raw = String(rawText || '').normalize('NFKC').trim();
    const pos = String(explicitPosition || '').normalize('NFKC').trim();
    if (!raw) return { name: '', position: pos };

    const match = raw.match(/^(.*?)\s+[-–]\s+(.+)$/);
    if (match) {
        return {
            name: match[1].replace(/\s+/g, ' ').trim(),
            position: pos || match[2].replace(/\s+/g, ' ').trim(),
        };
    }
    return {
        name: raw.replace(/\s+/g, ' ').trim(),
        position: pos,
    };
}

const STAFF_DIRECTORY = DEFAULT_STAFF_DIRECTORY.map(item => ({ ...item }));
const ALL_STAFF = STAFF_DIRECTORY.map(item => item.name);

function getStaffPosition(name) {
    const clean = splitStaffNameAndPosition(name).name.toLowerCase();
    const found = STAFF_DIRECTORY.find(item => item.name.toLowerCase() === clean);
    return found ? (found.position || '') : '';
}

function syncStaffDirectory(records) {
    if (!Array.isArray(records) || records.length === 0) return;
    const dedup = new Map();
    records.forEach(rec => {
        const parsed = splitStaffNameAndPosition(rec?.name, rec?.position);
        if (!parsed.name) return;
        const key = parsed.name.toLowerCase();
        const prev = dedup.get(key);
        dedup.set(key, {
            name: parsed.name,
            position: parsed.position || prev?.position || '',
            role: rec?.role || prev?.role || 'User',
        });
    });

    if (dedup.size === 0) return;
    const nextList = Array.from(dedup.values());
    STAFF_DIRECTORY.splice(0, STAFF_DIRECTORY.length, ...nextList);
    ALL_STAFF.splice(0, ALL_STAFF.length, ...nextList.map(item => item.name));
}
