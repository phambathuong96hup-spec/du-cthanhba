/* ═══════════════════════════════════════════
   Config — Constants, Groups & Staff Directory
   (Chuẩn hóa họ tên, chức vụ và phân nhóm các tổ)
   ═══════════════════════════════════════════ */

const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyVaJglnyE0g-CugwLFkY5feDqwpbdSYv0rum9EHcNHgq84aq6lA-wTfKR5x4prhBW5MA/exec";

const ALL_GROUPS_LABEL = "Toàn khoa (Các tổ chung)";

const DEFAULT_GROUPS = [
    { id: "GRP-KHO", name: "Tổ kho", leader: "Đỗ Thị Nhật Lệ", members: ["Đỗ Thị Nhật Lệ"], description: "Quản lý cấp phát, bảo quản kho thuốc nội trú & ngoại trú" },
    { id: "GRP-DLS", name: "Tổ Dược lâm sàng", leader: "", members: [], description: "Công tác dược lâm sàng, ADR, đi buồng, thông tin thuốc" },
    { id: "GRP-TTB", name: "Tổ Trang thiết bị", leader: "Kiều Mạnh Toàn", members: ["Kiều Mạnh Toàn"], description: "Quản lý vật tư y tế, hóa chất, trang thiết bị y tế" },
    { id: "GRP-TKNVD", name: "Tổ Thống kê và nghiệp vụ dược", leader: "", members: [], description: "Thống kê dược, đối chiếu HIS, báo cáo định kỳ & nghiệp vụ dược" },
    { id: "GRP-TT", name: "Tổ Truyền thông", leader: "", members: [], description: "Truyền thông, tin bài chuyên môn Khoa Dược" },
    { id: "GRP-5S", name: "Tổ 5S", leader: "Nguyễn Duy Tiến", members: ["Nguyễn Duy Tiến"], description: "Kiểm tra, giám sát và duy trì 5S toàn khoa" },
    { id: "GRP-CU", name: "Tổ Cung ứng", leader: "", members: [], description: "Lập kế hoạch, đấu thầu và cung ứng thuốc, vật tư, hóa chất" }
];

const GROUPS_DIRECTORY = DEFAULT_GROUPS.map(g => ({ ...g, members: [...g.members] }));
const GROUP_LIST = GROUPS_DIRECTORY.map(g => g.name);

const POSITION_SUGGESTIONS = [
    "Trưởng Khoa",
    "Phó Khoa",
    "Tổ trưởng Tổ kho",
    "Tổ trưởng TTB",
    "Tổ trưởng 5S",
    "Tổ trưởng DLS",
    "Tổ trưởng Cung ứng",
    "Tổ trưởng Thống kê - NVD",
    "Dược sĩ",
    "CBHĐ",
    "Thủ kho"
];

const DEFAULT_STAFF_DIRECTORY = [
    { name: "Nguyễn Thị Hương Giang", position: "Trưởng Khoa", role: "Admin", groups: [] },
    { name: "Trần Thị Huyền Trang", position: "Phó Khoa", role: "Admin", groups: [] },
    { name: "Phạm Bá Thương", position: "Dược sĩ", role: "Admin", groups: [] },
    { name: "Lê Thị Thanh Nhàn", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Chu Đài Trang", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Nguyễn Duy Tiến", position: "Tổ trưởng 5S", role: "User", groups: ["Tổ 5S"] },
    { name: "Nguyễn Thị Hằng", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Kiều Mạnh Toàn", position: "Tổ trưởng TTB", role: "User", groups: ["Tổ Trang thiết bị"] },
    { name: "Đỗ Thị Nhật Lệ", position: "Tổ trưởng Tổ kho", role: "User", groups: ["Tổ kho"] },
    { name: "Nguyễn Thị Thu Hà", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Hà Thị Thảo", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Nguyễn Ngọc Vân", position: "CBHĐ", role: "User", groups: [] },
    { name: "Vũ Thị Hồng Hạnh", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Hà Thu Trang", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Đỗ Thị Mai", position: "CBHĐ", role: "User", groups: [] },
    { name: "Triệu Thị Vỵ", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Đoàn Thị Mai Hương", position: "Dược sĩ", role: "User", groups: [] },
    { name: "Nguyễn Tuấn Thành", position: "Dược sĩ", role: "User", groups: [] }
];

function stripVietnameseTones(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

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

function parseGroupListField(rawGroups) {
    if (Array.isArray(rawGroups)) {
        return [...new Set(rawGroups.map(g => normalizeGroupName(g)).filter(Boolean))];
    }
    return [...new Set(
        String(rawGroups || '')
            .split(/[,;\n]+/)
            .map(g => normalizeGroupName(g))
            .filter(Boolean)
    )];
}

function normalizeGroupName(rawGroup) {
    const cleaned = String(rawGroup || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';

    const needle = stripVietnameseTones(cleaned);
    if (needle === 'toan khoa' || needle === 'toan khoa (cac to chung)' || needle === 'cac to chung') {
        return ALL_GROUPS_LABEL;
    }

    // Direct match against current canonical GROUP_LIST (case/accent insensitive)
    for (let i = 0; i < GROUP_LIST.length; i++) {
        if (stripVietnameseTones(GROUP_LIST[i]) === needle) {
            return GROUP_LIST[i];
        }
    }

    // Alias / duplicate phrase cleanup (e.g. "Tổ Thống kê và nghiệp vụ dược và nghiệp vụ dược")
    const aliasRules = [
        { test: (s) => s.includes('thong ke') && s.includes('nghiep vu'), target: 'Tổ Thống kê và nghiệp vụ dược' },
        { test: (s) => s === 'to nvd' || s === 'nghiep vu duoc' || s === 'thong ke', target: 'Tổ Thống kê và nghiệp vụ dược' },
        { test: (s) => s === 'kho' || s === 'to kho' || s === 'to kho duoc', target: 'Tổ kho' },
        { test: (s) => s.includes('duoc lam sang') || s === 'to dls' || s === 'dls', target: 'Tổ Dược lâm sàng' },
        { test: (s) => s.includes('trang thiet bi') || s.includes('thiet bi') || s === 'to ttb' || s === 'ttb', target: 'Tổ Trang thiết bị' },
        { test: (s) => s.includes('truyen thong'), target: 'Tổ Truyền thông' },
        { test: (s) => s === '5s' || s === 'to 5s', target: 'Tổ 5S' },
        { test: (s) => s.includes('cung ung'), target: 'Tổ Cung ứng' },
    ];
    for (let i = 0; i < aliasRules.length; i++) {
        if (aliasRules[i].test(needle)) {
            const matched = GROUP_LIST.find(g => stripVietnameseTones(g) === stripVietnameseTones(aliasRules[i].target));
            return matched || aliasRules[i].target;
        }
    }

    return cleaned;
}

const STAFF_DIRECTORY = DEFAULT_STAFF_DIRECTORY.map(item => ({ ...item, groups: [...(item.groups || [])] }));
const ALL_STAFF = STAFF_DIRECTORY.map(item => item.name);

function getStaffPosition(name) {
    const clean = splitStaffNameAndPosition(name).name.toLowerCase();
    const found = STAFF_DIRECTORY.find(item => item.name.toLowerCase() === clean);
    return found ? (found.position || '') : '';
}

function getStaffGroups(name) {
    const clean = splitStaffNameAndPosition(name).name.toLowerCase();
    const set = new Set();
    const found = STAFF_DIRECTORY.find(item => item.name.toLowerCase() === clean);
    if (found && Array.isArray(found.groups)) {
        found.groups.forEach(g => {
            const norm = normalizeGroupName(g);
            if (norm) set.add(norm);
        });
    }
    GROUPS_DIRECTORY.forEach(grp => {
        const hasMember = (grp.members || []).some(m => splitStaffNameAndPosition(m).name.toLowerCase() === clean);
        const isLeader = grp.leader && splitStaffNameAndPosition(grp.leader).name.toLowerCase() === clean;
        if (hasMember || isLeader) set.add(grp.name);
    });
    return Array.from(set);
}

function getGroupMembers(groupName) {
    const normTarget = normalizeGroupName(groupName);
    if (!normTarget) return [];
    if (normTarget === ALL_GROUPS_LABEL) {
        return [...ALL_STAFF];
    }
    const memberSet = new Set();
    const grp = GROUPS_DIRECTORY.find(g => stripVietnameseTones(g.name) === stripVietnameseTones(normTarget));
    if (grp) {
        if (grp.leader) memberSet.add(splitStaffNameAndPosition(grp.leader).name);
        (grp.members || []).forEach(m => {
            const clean = splitStaffNameAndPosition(m).name;
            if (clean) memberSet.add(clean);
        });
    }
    STAFF_DIRECTORY.forEach(s => {
        if ((s.groups || []).some(g => stripVietnameseTones(normalizeGroupName(g)) === stripVietnameseTones(normTarget))) {
            memberSet.add(s.name);
        }
    });
    return Array.from(memberSet);
}

function syncGroupsDirectory(records) {
    if (!Array.isArray(records) || records.length === 0) return;
    const dedup = new Map();
    records.forEach((rec, idx) => {
        const name = String(rec?.name || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
        if (!name) return;
        const key = stripVietnameseTones(name);
        const leader = splitStaffNameAndPosition(rec?.leader || '').name;
        const rawMembers = Array.isArray(rec?.members)
            ? rec.members
            : String(rec?.members || '').split(/[,;\n]+/);
        const members = [...new Set(rawMembers.map(m => splitStaffNameAndPosition(m).name).filter(Boolean))];
        if (leader && !members.some(m => m.toLowerCase() === leader.toLowerCase())) {
            members.unshift(leader);
        }
        dedup.set(key, {
            id: String(rec?.id || `GRP-${idx + 1}`).trim(),
            name,
            leader,
            members,
            description: String(rec?.description || '').trim(),
            updatedAt: String(rec?.updatedAt || '').trim(),
        });
    });

    if (dedup.size === 0) return;
    const nextList = Array.from(dedup.values());
    GROUPS_DIRECTORY.splice(0, GROUPS_DIRECTORY.length, ...nextList);
    GROUP_LIST.splice(0, GROUP_LIST.length, ...nextList.map(g => g.name));
}

function syncStaffDirectory(records) {
    if (!Array.isArray(records) || records.length === 0) return;
    const dedup = new Map();
    records.forEach(rec => {
        const parsed = splitStaffNameAndPosition(rec?.name, rec?.position);
        if (!parsed.name) return;
        const key = parsed.name.toLowerCase();
        const prev = dedup.get(key);
        const groups = parseGroupListField(rec?.groups ?? prev?.groups ?? []);
        dedup.set(key, {
            name: parsed.name,
            position: parsed.position || prev?.position || '',
            role: rec?.role || prev?.role || 'User',
            groups,
        });
    });

    if (dedup.size === 0) return;
    const nextList = Array.from(dedup.values());
    STAFF_DIRECTORY.splice(0, STAFF_DIRECTORY.length, ...nextList);
    ALL_STAFF.splice(0, ALL_STAFF.length, ...nextList.map(item => item.name));
}
