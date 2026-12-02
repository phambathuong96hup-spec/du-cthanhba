# Module Quản lý Công việc — Khoa Dược TTYT khu vực Thanh Ba

Module độc lập cho ứng dụng **Quản lý Công việc**, sử dụng HTML/CSS/JS thuần kết hợp Google Apps Script + Google Sheets + Google Drive làm backend.

## Tính năng chính
- **Danh sách công việc & Kanban:** Giao việc, phân công nhiều nhân sự, theo dõi tiến độ, báo cáo kèm minh chứng Drive, duyệt/trả lại, lọc đa tiêu chí, nhắc việc email & Google Calendar.
- **Báo cáo & Thống kê:** KPI theo tháng, biểu đồ Google Charts, lịch công tác FullCalendar.
- **Nội quy:** Ghi nhận, sửa, xóa và thống kê Khen thưởng / Vi phạm.
- **Biên bản Họp Giao ban Khoa Dược - VT - TBYT:**
  - Biểu mẫu chuẩn 3 phần (Phần I Hành chính, Phần II Báo cáo thường quy 7 tổ + Chỉ thị + Đề xuất, Phần III Kết luận/Khen thưởng/Vi phạm), tự động nạp Khen thưởng/Vi phạm từ tab Nội quy.
  - **Admin ký online** trực tiếp trên trình duyệt (HTML5 Canvas hỗ trợ chuột/cảm ứng).
  - Tự động sinh file **PDF có chữ ký** và lưu vào thư mục `BienBanGiaoBan_KhoaDuoc` trên **Google Drive**.
- **Xuất file đa định dạng** cho tất cả các mục: Excel (`.xlsx`), CSV (`.csv`), Word (`.doc`), PDF / In A4, HTML độc lập (biên bản) và JSON (`.json`).

## Cấu trúc thư mục

```text
Quản lý công việc/
├── src/                  # Mã nguồn frontend (HTML, CSS, JS, favicon, manifest)
├── gas/                  # Mã nguồn backend Google Apps Script (GAS_Code.gs, appsscript.json)
├── scripts/              # Script kiểm tra, build, dev-server và xuất báo cáo Python
├── tests/                # Bộ kiểm thử unit/regression
├── dist/                 # Thư mục build tĩnh (tự sinh khi chạy build)
└── package.json          # Khai báo script dev/check/test/build độc lập
```

## Lệnh thao tác trong module

```bash
# Chạy dev server độc lập tại http://localhost:5174/
npm run dev

# Kiểm tra cú pháp JS và tài nguyên tĩnh
npm run check

# Chạy kiểm thử đơn vị
npm test

# Đóng gói bản build tĩnh ra dist/
npm run build

# Xem trước bản build dist/
npm run preview
```

## Tích hợp với portal chính & Deploy Google Apps Script

Từ thư mục gốc của repository:

```bash
npm run test:cong-viec
npm run build:cong-viec
npm run deploy:cong-viec
```

**Lưu ý khi cập nhật backend (`gas/GAS_Code.gs`):**
1. Dán nội dung [gas/GAS_Code.gs](gas/GAS_Code.gs) và [gas/appsscript.json](gas/appsscript.json) vào dự án Google Apps Script.
2. Chạy hàm `xinQuyenDrive()` một lần trong Apps Script Editor để cấp quyền Google Drive / Gmail / Calendar (nếu vừa thêm mới hoặc đổi scope).
3. Chọn **Deploy → Manage deployments → Edit → New version → Deploy** (giữ nguyên URL `/exec`).
