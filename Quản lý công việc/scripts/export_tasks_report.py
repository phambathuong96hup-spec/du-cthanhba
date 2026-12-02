import urllib.request
import json
import os
from datetime import datetime, timezone, timedelta
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# 1. Fetch live data
URL_TASKS = "https://script.google.com/macros/s/AKfycbwncnt3Ja9uKt2oYnEYUsIrbbO6v6u4-Ywa5fKcIgj2H1q5leqVxkj6NVyWBdmkYFerZg/exec"
URL_COMPLIANCE = "https://script.google.com/macros/s/AKfycbwncnt3Ja9uKt2oYnEYUsIrbbO6v6u4-Ywa5fKcIgj2H1q5leqVxkj6NVyWBdmkYFerZg/exec?action=read_compliance"

def fetch_json(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode('utf-8'))

tasks_res = fetch_json(URL_TASKS)
tasks_raw = tasks_res.get('data', [])

compliance_res = fetch_json(URL_COMPLIANCE)
compliance_raw = compliance_res.get('data', [])

tz_vn = timezone(timedelta(hours=7))
today = datetime.now(tz_vn).replace(hour=0, minute=0, second=0, microsecond=0)

def parse_iso_date(d_str):
    if not d_str:
        return None
    try:
        dt = datetime.fromisoformat(str(d_str).replace('Z', '+00:00')).astimezone(tz_vn)
        return dt.date()
    except Exception:
        s = str(d_str).strip()
        for fmt in ('%d/%m/%Y', '%Y-%m-%d', '%d-%m-%Y'):
            try:
                return datetime.strptime(s, fmt).date()
            except Exception:
                pass
        return None

def parse_prog(val):
    if val is None or val == "":
        return 0.0
    s = str(val).replace("'", "").replace("%", "").strip()
    try:
        n = float(s)
        if 0 < n <= 1 and "." in s:
            return round(n, 2)
        return round(min(100.0, max(0.0, n)) / 100.0, 2)
    except Exception:
        return 0.0

def get_priority_label(diff):
    mapping = {'1': 'Thấp', '2': 'TB', '3': 'Cao', '4': 'Khẩn'}
    return mapping.get(str(diff), 'TB')

def get_status_info(raw_st, created_raw, dl_raw):
    raw_st = str(raw_st or '').strip()
    created_d = parse_iso_date(created_raw)
    dl_d = parse_iso_date(dl_raw)
    
    effective_st = raw_st
    if raw_st == 'Todo' and created_d and created_d < today.date():
        effective_st = 'Doing'
        
    is_overdue = dl_d and dl_d < today.date() and effective_st not in ('Done', 'Waiting')
    
    if effective_st == 'Done':
        return 'Hoàn thành'
    elif effective_st == 'Waiting':
        return 'Chờ duyệt'
    elif is_overdue:
        return 'Quá hạn'
    elif effective_st == 'Todo':
        return 'Mới tạo'
    else:
        return 'Đang làm'

# Prepare parsed task list
parsed_tasks = []
for idx, r in enumerate(tasks_raw, start=1):
    task_id = r[0] if len(r) > 0 else f"T{idx:03d}"
    task_name = r[1] if len(r) > 1 else ""
    raw_status = r[2] if len(r) > 2 else ""
    priority_col = r[3] if len(r) > 3 else ""
    dl1 = r[4] if len(r) > 4 else ""
    notes = r[5] if len(r) > 5 else ""
    created_at = r[6] if len(r) > 6 else ""
    assignee = r[7] if len(r) > 7 else ""
    progress_val = parse_prog(r[8] if len(r) > 8 else "")
    dl2 = r[9] if len(r) > 9 else ""
    task_type = r[10] if len(r) > 10 else ""
    group = r[11] if len(r) > 11 else ""
    difficulty = r[12] if len(r) > 12 else 2
    
    deadline_effective = dl2 if dl2 else dl1
    status_label = get_status_info(raw_status, created_at, deadline_effective)
    priority_label = get_priority_label(difficulty)
    
    parsed_tasks.append({
        'stt': idx,
        'id': task_id,
        'name': task_name,
        'group': group,
        'priority': priority_label,
        'progress': progress_val,
        'status': status_label,
        'assignee': assignee,
        'deadline': parse_iso_date(deadline_effective),
        'created_at': parse_iso_date(created_at),
        'task_type': task_type,
        'notes': notes
    })

# Build Workbook
wb = openpyxl.Workbook()

# Typography & Palette
font_title = Font(name='Segoe UI', size=16, bold=True, color='0F766E')
font_subtitle = Font(name='Segoe UI', size=10, italic=True, color='475569')
font_header = Font(name='Segoe UI', size=10, bold=True, color='FFFFFF')
font_bold = Font(name='Segoe UI', size=10, bold=True, color='0F172A')
font_regular = Font(name='Segoe UI', size=9, color='1E293B')
font_muted = Font(name='Segoe UI', size=9, color='64748B')

fill_header = PatternFill(start_color='0F766E', end_color='0F766E', fill_type='solid')
fill_header_sub = PatternFill(start_color='115E59', end_color='115E59', fill_type='solid')
fill_zebra = PatternFill(start_color='F8FAFC', end_color='F8FAFC', fill_type='solid')
fill_white = PatternFill(start_color='FFFFFF', end_color='FFFFFF', fill_type='solid')

fill_status = {
    'Hoàn thành': (PatternFill(start_color='DCFCE7', end_color='DCFCE7', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='166534')),
    'Đang làm': (PatternFill(start_color='DBEAFE', end_color='DBEAFE', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='1E40AF')),
    'Quá hạn': (PatternFill(start_color='FEE2E2', end_color='FEE2E2', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='991B1B')),
    'Chờ duyệt': (PatternFill(start_color='F1F5F9', end_color='F1F5F9', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='475569')),
    'Mới tạo': (PatternFill(start_color='FFEDD5', end_color='FFEDD5', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='9A3412')),
}

fill_priority = {
    'Khẩn': (PatternFill(start_color='FEE2E2', end_color='FEE2E2', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='991B1B')),
    'Cao': (PatternFill(start_color='FFEDD5', end_color='FFEDD5', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='C2410C')),
    'TB': (PatternFill(start_color='EFF6FF', end_color='EFF6FF', fill_type='solid'), Font(name='Segoe UI', size=9, bold=True, color='1D4ED8')),
    'Thấp': (PatternFill(start_color='F8FAFC', end_color='F8FAFC', fill_type='solid'), Font(name='Segoe UI', size=9, color='64748B')),
}

border_thin = Side(border_style='thin', color='CBD5E1')
box_border = Border(left=border_thin, right=border_thin, top=border_thin, bottom=border_thin)

# ==========================================
# SHEET 1: Danh sách công việc & Tiến độ
# ==========================================
ws1 = wb.active
ws1.title = "Tien_Do_Cong_Viec"
ws1.views.sheetView[0].showGridLines = True

ws1['A1'] = "BÁO CÁO TIẾN ĐỘ VÀ CHI TIẾT CÔNG VIỆC"
ws1['A1'].font = font_title
ws1['A2'] = f"Khoa Dược - Trung tâm Y tế khu vực Thanh Ba | Ngày xuất: {datetime.now(tz_vn).strftime('%d/%m/%Y %H:%M')} | Tổng số: {len(parsed_tasks)} công việc"
ws1['A2'].font = font_subtitle

headers1 = [
    ("STT", 6, Alignment(horizontal='center', vertical='center')),
    ("Mã CV", 11, Alignment(horizontal='center', vertical='center')),
    ("Tên công việc", 45, Alignment(horizontal='left', vertical='center', wrap_text=True)),
    ("Tổ / Bộ phận", 24, Alignment(horizontal='left', vertical='center')),
    ("Ưu tiên", 10, Alignment(horizontal='center', vertical='center')),
    ("Tiến độ", 11, Alignment(horizontal='center', vertical='center')),
    ("Trạng thái", 14, Alignment(horizontal='center', vertical='center')),
    ("Người phụ trách", 30, Alignment(horizontal='left', vertical='center', wrap_text=True)),
    ("Hạn chót", 13, Alignment(horizontal='center', vertical='center')),
    ("Ngày tạo", 13, Alignment(horizontal='center', vertical='center')),
    ("Loại công việc", 15, Alignment(horizontal='center', vertical='center')),
    ("Ghi chú", 35, Alignment(horizontal='left', vertical='center', wrap_text=True)),
]

start_row = 4
for col_idx, (col_name, width, align) in enumerate(headers1, start=1):
    cell = ws1.cell(row=start_row, column=col_idx, value=col_name)
    cell.font = font_header
    cell.fill = fill_header
    cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    cell.border = box_border
    col_letter = get_column_letter(col_idx)
    ws1.column_dimensions[col_letter].width = width

ws1.row_dimensions[start_row].height = 28

for row_idx, item in enumerate(parsed_tasks, start=start_row + 1):
    is_even = (row_idx % 2 == 0)
    bg_row = fill_zebra if is_even else fill_white
    ws1.row_dimensions[row_idx].height = 24
    
    values = [
        item['stt'],
        item['id'],
        item['name'],
        item['group'],
        item['priority'],
        item['progress'],
        item['status'],
        item['assignee'],
        item['deadline'].strftime('%d/%m/%Y') if item['deadline'] else "",
        item['created_at'].strftime('%d/%m/%Y') if item['created_at'] else "",
        item['task_type'],
        item['notes']
    ]
    
    for c_idx, val in enumerate(values, start=1):
        cell = ws1.cell(row=row_idx, column=c_idx, value=val)
        cell.font = font_regular
        cell.border = box_border
        cell.fill = bg_row
        cell.alignment = headers1[c_idx - 1][2]
        
        if c_idx == 6:  # Tiến độ
            cell.number_format = '0%'
            cell.font = font_bold
        elif c_idx == 5:  # Ưu tiên
            if val in fill_priority:
                cell.fill, cell.font = fill_priority[val]
        elif c_idx == 7:  # Trạng thái
            if val in fill_status:
                cell.fill, cell.font = fill_status[val]
        elif c_idx == 1:  # STT
            cell.font = font_bold
            cell.alignment = Alignment(horizontal='center', vertical='center')

last_row_data = start_row + len(parsed_tasks)
ws1.auto_filter.ref = f"A{start_row}:L{last_row_data}"
ws1.freeze_panes = f"A{start_row + 1}"

# ==========================================
# SHEET 2: Thống kê & Phân tích (Dashboard)
# ==========================================
ws2 = wb.create_sheet(title="Tong_Hop_Thong_Ke")
ws2.views.sheetView[0].showGridLines = True

ws2['A1'] = "TỔNG HỢP & PHÂN TÍCH TIẾN ĐỘ CÔNG VIỆC KHOA DƯỢC"
ws2['A1'].font = font_title
ws2['A2'] = f"Cập nhật theo dữ liệu thực tế tại thời điểm {datetime.now(tz_vn).strftime('%d/%m/%Y %H:%M')}"
ws2['A2'].font = font_subtitle

# --- Section 1: KPI Cards ---
ws2['A4'] = "1. CHỈ SỐ KPI TỔNG QUAN"
ws2['A4'].font = font_bold

kpi_headers = ["Chỉ số", "Số lượng / Giá trị", "Tỷ lệ %", "Đánh giá"]
for i, h in enumerate(kpi_headers, 1):
    c = ws2.cell(row=5, column=i, value=h)
    c.font = font_header
    c.fill = fill_header_sub
    c.alignment = Alignment(horizontal='center', vertical='center')
    c.border = box_border

kpi_rows = [
    ("Tổng số công việc", f"=COUNTA(Tien_Do_Cong_Viec!B5:B{last_row_data})", "100%", "Tổng giao"),
    ("Công việc đã hoàn thành", f'=COUNTIF(Tien_Do_Cong_Viec!G5:G{last_row_data}, "Hoàn thành")', f"=B7/B6", "Đạt yêu cầu"),
    ("Công việc đang thực hiện", f'=COUNTIF(Tien_Do_Cong_Viec!G5:G{last_row_data}, "Đang làm")', f"=B8/B6", "Trong tiến độ"),
    ("Công việc quá hạn", f'=COUNTIF(Tien_Do_Cong_Viec!G5:G{last_row_data}, "Quá hạn")', f"=B9/B6", "Cần đôn đốc xử lý"),
    ("Công việc chờ duyệt", f'=COUNTIF(Tien_Do_Cong_Viec!G5:G{last_row_data}, "Chờ duyệt")', f"=B10/B6", "Chờ lãnh đạo duyệt"),
    ("Tiến độ trung bình toàn khoa", f"=AVERAGE(Tien_Do_Cong_Viec!F5:F{last_row_data})", "-", "Trung bình lũy kế")
]

for r_offset, (label, formula_val, formula_pct, note) in enumerate(kpi_rows, start=6):
    ws2.cell(row=r_offset, column=1, value=label).font = font_bold
    ws2.cell(row=r_offset, column=1).border = box_border
    
    val_cell = ws2.cell(row=r_offset, column=2, value=formula_val)
    val_cell.font = font_bold
    val_cell.alignment = Alignment(horizontal='center', vertical='center')
    val_cell.border = box_border
    if r_offset == 11:
        val_cell.number_format = '0.0%'
    else:
        val_cell.number_format = '#,##0'
        
    pct_cell = ws2.cell(row=r_offset, column=3, value=formula_pct)
    pct_cell.alignment = Alignment(horizontal='center', vertical='center')
    pct_cell.border = box_border
    if formula_pct.startswith('='):
        pct_cell.number_format = '0.0%'
    
    note_cell = ws2.cell(row=r_offset, column=4, value=note)
    note_cell.font = font_muted
    note_cell.border = box_border
    if "Quá hạn" in label:
        val_cell.fill = fill_status['Quá hạn'][0]
        val_cell.font = fill_status['Quá hạn'][1]
    elif "hoàn thành" in label:
        val_cell.fill = fill_status['Hoàn thành'][0]
        val_cell.font = fill_status['Hoàn thành'][1]

# --- Section 2: Phân tích theo Tổ / Bộ phận ---
ws2['A13'] = "2. TIẾN ĐỘ THỰC HIỆN THEO TỔ / BỘ PHẬN"
ws2['A13'].font = font_bold

group_headers = ["Tổ / Bộ phận", "Tổng việc", "Hoàn thành", "Đang làm", "Quá hạn", "Tỷ lệ hoàn thành"]
for i, h in enumerate(group_headers, 1):
    c = ws2.cell(row=14, column=i, value=h)
    c.font = font_header
    c.fill = fill_header_sub
    c.alignment = Alignment(horizontal='center', vertical='center')
    c.border = box_border

distinct_groups = sorted(list(set(t['group'] for t in parsed_tasks if t['group'])))
distinct_groups.append("(Chưa phân tổ)")

for g_idx, grp_name in enumerate(distinct_groups, start=15):
    ws2.row_dimensions[g_idx].height = 20
    is_empty_grp = (grp_name == "(Chưa phân tổ)")
    
    c_name = ws2.cell(row=g_idx, column=1, value=grp_name)
    c_name.font = font_bold if not is_empty_grp else font_muted
    c_name.border = box_border
    
    if not is_empty_grp:
        f_total = f'=COUNTIF(Tien_Do_Cong_Viec!D$5:D${last_row_data}, A{g_idx})'
        f_done = f'=COUNTIFS(Tien_Do_Cong_Viec!D$5:D${last_row_data}, A{g_idx}, Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Hoàn thành")'
        f_doing = f'=COUNTIFS(Tien_Do_Cong_Viec!D$5:D${last_row_data}, A{g_idx}, Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Đang làm")'
        f_overdue = f'=COUNTIFS(Tien_Do_Cong_Viec!D$5:D${last_row_data}, A{g_idx}, Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Quá hạn")'
    else:
        f_total = f'=COUNTIF(Tien_Do_Cong_Viec!D$5:D${last_row_data}, "")'
        f_done = f'=COUNTIFS(Tien_Do_Cong_Viec!D$5:D${last_row_data}, "", Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Hoàn thành")'
        f_doing = f'=COUNTIFS(Tien_Do_Cong_Viec!D$5:D${last_row_data}, "", Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Đang làm")'
        f_overdue = f'=COUNTIFS(Tien_Do_Cong_Viec!D$5:D${last_row_data}, "", Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Quá hạn")'
        
    f_rate = f'=IF(B{g_idx}>0, C{g_idx}/B{g_idx}, 0)'
    
    for c_i, f in enumerate([f_total, f_done, f_doing, f_overdue, f_rate], start=2):
        cell = ws2.cell(row=g_idx, column=c_i, value=f)
        cell.alignment = Alignment(horizontal='center', vertical='center')
        cell.border = box_border
        cell.font = font_regular
        if c_i == 6:
            cell.number_format = '0.0%'
            cell.font = font_bold
        else:
            cell.number_format = '#,##0'

total_grp_row = 15 + len(distinct_groups)
ws2.cell(row=total_grp_row, column=1, value="TỔNG CỘNG").font = font_bold
ws2.cell(row=total_grp_row, column=1).alignment = Alignment(horizontal='center', vertical='center')
ws2.cell(row=total_grp_row, column=1).border = box_border
ws2.cell(row=total_grp_row, column=1).fill = fill_zebra

for col_k in range(2, 6):
    col_let = get_column_letter(col_k)
    c_tot = ws2.cell(row=total_grp_row, column=col_k, value=f'=SUM({col_let}15:{col_let}{total_grp_row-1})')
    c_tot.font = font_bold
    c_tot.alignment = Alignment(horizontal='center', vertical='center')
    c_tot.border = box_border
    c_tot.number_format = '#,##0'
    c_tot.fill = fill_zebra

c_rate_tot = ws2.cell(row=total_grp_row, column=6, value=f'=IF(B{total_grp_row}>0, C{total_grp_row}/B{total_grp_row}, 0)')
c_rate_tot.font = font_bold
c_rate_tot.alignment = Alignment(horizontal='center', vertical='center')
c_rate_tot.border = box_border
c_rate_tot.number_format = '0.0%'
c_rate_tot.fill = fill_zebra

# --- Section 3: Phân tích theo Nhân sự phụ trách ---
staff_start_header = total_grp_row + 2
ws2.cell(row=staff_start_header, column=1, value="3. THỐNG KÊ TIẾN ĐỘ THEO NHÂN SỰ PHỤ TRÁCH").font = font_bold

staff_headers = ["Cán bộ / Dược sĩ", "Tổng việc tham gia", "Hoàn thành", "Đang làm", "Quá hạn", "Tỷ lệ hoàn thành"]
staff_h_row = staff_start_header + 1
for i, h in enumerate(staff_headers, 1):
    c = ws2.cell(row=staff_h_row, column=i, value=h)
    c.font = font_header
    c.fill = fill_header_sub
    c.alignment = Alignment(horizontal='center', vertical='center')
    c.border = box_border

staff_list = [
    "Nguyễn Thị Hương Giang",
    "Trần Thị Huyền Trang",
    "Phạm Bá Thương",
    "Lê Thị Thanh Nhàn",
    "Chu Đài Trang",
    "Nguyễn Duy Tiến",
    "Nguyễn Thị Hằng",
    "Kiều Mạnh Toàn",
    "Đỗ Thị Nhật Lệ",
    "Nguyễn Thị Thu Hà",
    "Hà Thị Thảo",
    "Nguyễn Ngọc Vân",
    "Vũ Thị Hồng Hạnh",
    "Hà Thu Trang",
    "Đỗ Thị Mai",
    "Triệu Thị Vỵ"
]

staff_data_start = staff_h_row + 1
for s_idx, staff_name in enumerate(staff_list, start=staff_data_start):
    ws2.row_dimensions[s_idx].height = 20
    
    c_name = ws2.cell(row=s_idx, column=1, value=staff_name)
    c_name.font = font_bold
    c_name.border = box_border
    
    f_total = f'=COUNTIF(Tien_Do_Cong_Viec!H$5:H${last_row_data}, "*" & A{s_idx} & "*")'
    f_done = f'=COUNTIFS(Tien_Do_Cong_Viec!H$5:H${last_row_data}, "*" & A{s_idx} & "*", Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Hoàn thành")'
    f_doing = f'=COUNTIFS(Tien_Do_Cong_Viec!H$5:H${last_row_data}, "*" & A{s_idx} & "*", Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Đang làm")'
    f_overdue = f'=COUNTIFS(Tien_Do_Cong_Viec!H$5:H${last_row_data}, "*" & A{s_idx} & "*", Tien_Do_Cong_Viec!G$5:G${last_row_data}, "Quá hạn")'
    f_rate = f'=IF(B{s_idx}>0, C{s_idx}/B{s_idx}, 0)'
    
    for c_i, f in enumerate([f_total, f_done, f_doing, f_overdue, f_rate], start=2):
        cell = ws2.cell(row=s_idx, column=c_i, value=f)
        cell.alignment = Alignment(horizontal='center', vertical='center')
        cell.border = box_border
        cell.font = font_regular
        if c_i == 6:
            cell.number_format = '0.0%'
            cell.font = font_bold
        else:
            cell.number_format = '#,##0'

ws2.column_dimensions['A'].width = 38
ws2.column_dimensions['B'].width = 22
ws2.column_dimensions['C'].width = 18
ws2.column_dimensions['D'].width = 18
ws2.column_dimensions['E'].width = 18
ws2.column_dimensions['F'].width = 20

# ==========================================
# SHEET 3: Nội quy & Tuân thủ (Compliance)
# ==========================================
if compliance_raw:
    ws3 = wb.create_sheet(title="Noi_Quy_Tuan_Thu")
    ws3.views.sheetView[0].showGridLines = True
    
    ws3['A1'] = "THEO DÕI NỘI QUY - KHEN THƯỞNG & VI PHẠM"
    ws3['A1'].font = font_title
    ws3['A2'] = f"Khoa Dược - TTYT Thanh Ba | Tổng cộng {len(compliance_raw)} lượt ghi nhận"
    ws3['A2'].font = font_subtitle
    
    comp_headers = [
        ("STT", 6),
        ("Ngày ghi nhận", 14),
        ("Nhân viên", 26),
        ("Phân loại", 16),
        ("Nội dung", 45),
        ("Ghi chú / Đề xuất", 30)
    ]
    
    for c_i, (h_title, w) in enumerate(comp_headers, 1):
        cell = ws3.cell(row=4, column=c_i, value=h_title)
        cell.font = font_header
        cell.fill = fill_header_sub
        cell.alignment = Alignment(horizontal='center', vertical='center')
        cell.border = box_border
        ws3.column_dimensions[get_column_letter(c_i)].width = w
    ws3.row_dimensions[4].height = 26
    
    for c_idx, row in enumerate(compliance_raw, start=1):
        r_num = 4 + c_idx
        ws3.row_dimensions[r_num].height = 22
        
        d_val = parse_iso_date(row[1]) if len(row) > 1 else None
        d_str = d_val.strftime('%d/%m/%Y') if d_val else (str(row[1]) if len(row) > 1 else "")
        staff_name = str(row[2]) if len(row) > 2 else ""
        c_type = str(row[3]) if len(row) > 3 else ""
        c_content = str(row[4]) if len(row) > 4 else ""
        c_note = str(row[5]) if len(row) > 5 else ""
        
        type_clean = "Khen thưởng" if "khen" in c_type.lower() else ("Vi phạm" if "phạm" in c_type.lower() else c_type)
        
        row_vals = [c_idx, d_str, staff_name, type_clean, c_content, c_note]
        for col_j, val in enumerate(row_vals, 1):
            cell = ws3.cell(row=r_num, column=col_j, value=val)
            cell.font = font_regular
            cell.border = box_border
            cell.alignment = Alignment(horizontal='center' if col_j in (1, 2, 4) else 'left', vertical='center', wrap_text=(col_j in (5, 6)))
            if col_j == 4:
                if "Khen" in type_clean:
                    cell.fill = fill_status['Hoàn thành'][0]
                    cell.font = fill_status['Hoàn thành'][1]
                else:
                    cell.fill = fill_status['Quá hạn'][0]
                    cell.font = fill_status['Quá hạn'][1]

# Save file
module_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
output_path = os.path.join(module_dir, "Bao_Cao_Tien_Do_Cong_Viec_Khoa_Duoc.xlsx")
wb.save(output_path)
print(f"Excel report saved successfully to: {output_path}")

# Also create CSV version
csv_path = os.path.join(module_dir, "Bao_Cao_Tien_Do_Cong_Viec_Khoa_Duoc.csv")
import csv
with open(csv_path, 'w', encoding='utf-8-sig', newline='') as f:
    writer = csv.writer(f)
    writer.writerow(["STT", "Mã CV", "Tên công việc", "Tổ / Bộ phận", "Mức ưu tiên", "Tiến độ", "Trạng thái", "Người phụ trách", "Hạn chót", "Ngày tạo", "Loại công việc", "Ghi chú"])
    for t in parsed_tasks:
        writer.writerow([
            t['stt'],
            t['id'],
            t['name'],
            t['group'],
            t['priority'],
            f"{int(round(t['progress'] * 100))}%",
            t['status'],
            t['assignee'],
            t['deadline'].strftime('%d/%m/%Y') if t['deadline'] else "",
            t['created_at'].strftime('%d/%m/%Y') if t['created_at'] else "",
            t['task_type'],
            t['notes']
        ])
print(f"CSV report saved successfully to: {csv_path}")
