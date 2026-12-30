var SHEET_DATA = 'Tasks';
var SHEET_COMPLIANCE = 'Compliance';
var SHEET_STAFF = 'Users';
var SHEET_LOGS = 'SystemLogs';
var SHEET_BRIEFINGS = 'Briefings';
var SHEET_GROUPS = 'Groups';
var SHEET_APPENDICES = 'TaskAppendices';

var SPREADSHEET_ID = '10yRv_RD5ersJzD9xd-UDkZ8-hoiHxRBW6bz71qtMqoQ';
var API_KEY = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");

var GROUP_HEADERS = ['ID', 'TenTo', 'TruongTo', 'ThanhVien', 'MoTa', 'UpdatedAt'];

var APPENDIX_HEADERS = [
  'ID',
  'Title',
  'TargetGroups',
  'DueDate',
  'Status',
  'Description',
  'FilesJSON',
  'CreatedBy',
  'CreatedAt',
  'UpdatedAt'
];

var DEFAULT_CANONICAL_GROUPS_ = [
  { id: 'GRP-KHO', name: 'Tổ kho', leader: 'Đỗ Thị Nhật Lệ', members: ['Đỗ Thị Nhật Lệ'], description: 'Quản lý cấp phát, bảo quản kho thuốc nội trú & ngoại trú' },
  { id: 'GRP-DLS', name: 'Tổ Dược lâm sàng', leader: '', members: [], description: 'Công tác dược lâm sàng, ADR, đi buồng, thông tin thuốc' },
  { id: 'GRP-TTB', name: 'Tổ Trang thiết bị', leader: 'Kiều Mạnh Toàn', members: ['Kiều Mạnh Toàn'], description: 'Quản lý vật tư y tế, hóa chất, trang thiết bị y tế' },
  { id: 'GRP-TKNVD', name: 'Tổ Thống kê và nghiệp vụ dược', leader: '', members: [], description: 'Thống kê dược, đối chiếu HIS, báo cáo định kỳ & nghiệp vụ dược' },
  { id: 'GRP-TT', name: 'Tổ Truyền thông', leader: '', members: [], description: 'Truyền thông, tin bài chuyên môn Khoa Dược' },
  { id: 'GRP-5S', name: 'Tổ 5S', leader: 'Nguyễn Duy Tiến', members: ['Nguyễn Duy Tiến'], description: 'Kiểm tra, giám sát và duy trì 5S toàn khoa' },
  { id: 'GRP-CU', name: 'Tổ Cung ứng', leader: '', members: [], description: 'Lập kế hoạch, đấu thầu và cung ứng thuốc, vật tư, hóa chất' }
];

var BRIEFING_HEADERS = [
  'ID',
  'MeetingDate',
  'Title',
  'ChairName',
  'SecretaryName',
  'Status',
  'PayloadJSON',
  'SecretarySignature',
  'AdminSignature',
  'SignedAt',
  'DriveFileId',
  'DriveFileUrl',
  'CreatedBy',
  'CreatedAt',
  'UpdatedAt'
];

function getSS() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    if (params.action == 'read_compliance') return readSheetData(SHEET_COMPLIANCE);
    if (params.action == 'read_staff_directory') return readStaffDirectory_(getSS());
    if (params.action == 'read_groups') return readGroups_(getSS());
    if (params.action == 'read_appendices') return readAppendices_(getSS());
    return readSheetData(SHEET_DATA);
  } catch (err) {
    logSystem("ERROR", "doGet Failed: " + err.toString());
    return responseJSON({ status: 'error', message: 'Lỗi hệ thống' });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();

  if (!lock.tryLock(30000)) {
    return responseJSON({ status: 'error', message: 'Hệ thống đang bận xử lý, vui lòng thử lại sau vài giây!' });
  }

  try {
    var ss = getSS();
    var rawContents = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var postData = JSON.parse(rawContents);
    var action = (e && e.parameter) ? e.parameter.action : '';

    if (action == 'ask_ai') {
      var aiUser = getSessionUser_(postData);
      if (!aiUser) {
        return responseJSON({ status: 'error', message: 'Vui lòng đăng nhập để sử dụng Lily AI!' });
      }
      return handleAIRequest(postData.question, postData.history || "", ss, aiUser);
    }

    if (action == 'login') {
      var staffSheet = ensureUsersSheetStructure_(ss);
      var staffData = staffSheet.getRange(1, 1, staffSheet.getLastRow(), Math.max(staffSheet.getLastColumn(), 7)).getValues();
      for (var i = 1; i < staffData.length; i++) {
        if (String(staffData[i][0]).toLowerCase() == String(postData.username || '').trim().toLowerCase() &&
          String(staffData[i][1]) == String(postData.pin || '')) {
          var parsedUser = splitNameAndPosition_(staffData[i][2], staffData[i][5]);
          var sigMeta = parseUserSignatureCell_(staffData[i][6]);
          if (sigMeta && !sigMeta.dataUrl && sigMeta.fileId) {
            sigMeta.dataUrl = loadSignatureDataUrlFromDrive_(sigMeta.fileId);
          }
          var sessionToken = Utilities.getUuid();
          CacheService.getScriptCache().put("session_" + sessionToken, JSON.stringify({
            username: staffData[i][0],
            name: parsedUser.name,
            position: parsedUser.position,
            role: staffData[i][3]
          }), 21600);
          return responseJSON({
            status: 'success',
            username: staffData[i][0],
            name: parsedUser.name,
            position: parsedUser.position,
            role: staffData[i][3],
            signature: sigMeta,
            token: sessionToken
          });
        }
      }
      return responseJSON({ status: 'error', message: 'Sai thông tin đăng nhập!' });
    }

    if (action == 'change_pin') {
      var sessionUser = getSessionUser_(postData);
      if (!sessionUser) {
        return responseJSON({ status: 'error', message: 'Phiên đăng nhập hết hạn, vui lòng đăng nhập lại!' });
      }
      if (String(sessionUser.username).trim().toLowerCase() !== String(postData.username || '').trim().toLowerCase()) {
        return responseJSON({ status: 'error', message: 'Không có quyền đổi PIN tài khoản khác!' });
      }

      var sheet = ss.getSheetByName(SHEET_STAFF);
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]).toLowerCase() == String(sessionUser.username).toLowerCase() &&
          String(data[i][1]) == String(postData.oldPin)) {
          sheet.getRange(i + 1, 2).setValue(postData.newPin);
          logSystem("INFO", "User " + sessionUser.username + " đổi PIN thành công.");
          return responseJSON({ status: 'success', message: 'Đổi PIN thành công!' });
        }
      }
      return responseJSON({ status: 'error', message: 'PIN cũ không đúng!' });
    }

    // ======================================================
    // ACTION: ADD - Tạo công việc mới + Thông báo Calendar
    // ======================================================
    if (action == 'add') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });

      // Hỗ trợ cả 2 tên field: type và taskType
      var taskType = postData.type || postData.taskType || '';
      var uploadedTaskAppendix = uploadFilesToDriveFolder_(postData.appendixFiles, "PhuLucGiaoViec_KhoaDuoc");
      var taskAppendixJson = uploadedTaskAppendix.length > 0 ? JSON.stringify(uploadedTaskAppendix) : '';

      var taskSheet = ss.getSheetByName(SHEET_DATA);
      if (taskSheet.getLastRow() >= 1 && !String(taskSheet.getRange(1, 15).getValue() || '').trim()) {
        taskSheet.getRange(1, 15).setValue('Phụ lục giao việc').setFontWeight('bold');
      }

      taskSheet.appendRow([
        Utilities.getUuid().slice(0, 8),  // [0] ID
        postData.taskName,                // [1] Tên
        'Todo',                           // [2] Trạng thái
        postData.priority || '',          // [3] Ưu tiên
        postData.deadline,                // [4] Deadline
        postData.notes,                   // [5] Ghi chú
        new Date(),                       // [6] Ngày tạo
        postData.assignee,                // [7] Người thực hiện
        "'0%",                            // [8] Tiến độ
        "",                               // [9] Deadline 2
        taskType,                         // [10] Loại
        postData.group,                   // [11] Tổ
        postData.difficulty,              // [12] Độ khó
        "",                               // [13] File báo cáo hoàn thành
        taskAppendixJson                  // [14] File phụ lục giao việc
      ]);

      // --- Gửi thông báo: Email trực tiếp + Calendar event tại deadline ---
      try {
        var teamEmails = getEmailMap(ss);
        var assignees = String(postData.assignee || '').split(',');
        var deadlineVal = parseValidDate_(postData.deadline);
        var deadlineText = deadlineVal
          ? Utilities.formatDate(deadlineVal, "GMT+7", "dd/MM/yyyy")
          : "Chưa có";

        var appUrl = "https://phambathuong96hup-spec.github.io/du-cthanhba/webapp/quan-ly-cong-viec/";
        var emailSubject = "🚨 [VIỆC MỚI] " + postData.taskName;
        var safeTaskName = escapeHtml_(postData.taskName || '');
        var safeGroup = escapeHtml_(postData.group || '');
        var safeNotes = escapeHtml_(postData.notes || '');
        var safeAssignee = escapeHtml_(postData.assignee || '');
        var emailBody =
          "<div style='font-family:Arial,sans-serif;max-width:600px'>" +
          "<h2 style='color:#e74c3c'>🚨 Bạn được giao việc mới!</h2>" +
          "<table style='border-collapse:collapse;width:100%'>" +
          "<tr><td style='padding:8px;font-weight:bold;width:130px'>📋 Tên công việc:</td><td style='padding:8px'>" + safeTaskName + "</td></tr>" +
          "<tr style='background:#f9f9f9'><td style='padding:8px;font-weight:bold'>📂 Tổ:</td><td style='padding:8px'>" + safeGroup + "</td></tr>" +
          "<tr><td style='padding:8px;font-weight:bold'>⏰ Deadline:</td><td style='padding:8px;color:#e74c3c'><b>" + escapeHtml_(deadlineText) + "</b></td></tr>" +
          "<tr style='background:#f9f9f9'><td style='padding:8px;font-weight:bold'>📝 Ghi chú:</td><td style='padding:8px'>" + safeNotes + "</td></tr>" +
          "<tr><td style='padding:8px;font-weight:bold'>👥 Người thực hiện:</td><td style='padding:8px'>" + safeAssignee + "</td></tr>" +
          "</table>" +
          "<br><a href='" + appUrl + "' style='background:#3498db;color:white;padding:10px 20px;text-decoration:none;border-radius:5px'>🔗 Mở bảng quản lý</a>" +
          "</div>";

        var guestsList = [];
        assignees.forEach(function (name) {
          var email = teamEmails[name.trim()];
          if (email) {
            try {
              MailApp.sendEmail({ to: email, subject: emailSubject, htmlBody: emailBody });
            } catch (mailErr) {
              logSystem("WARN", "Mail to " + email + " failed: " + mailErr.toString());
            }
            guestsList.push(email);
          }
        });

        // === SỰ KIỆN 1: Thông báo NGAY LẬP TỨC trên điện thoại ===
        if (guestsList.length > 0) {
          var calendar = CalendarApp.getDefaultCalendar();
          var now = new Date();
          var nowEnd = new Date(now.getTime() + 15 * 60000);
          var calDesc = "Công việc: " + postData.taskName + "\nDeadline: " + deadlineText + "\nGhi chú: " + (postData.notes || '') + "\n\n" + appUrl;

          var immediateEvent = calendar.createEvent(
            "🚨 [VIỆC MỚI] " + postData.taskName, now, nowEnd, {
            description: calDesc,
            guests: guestsList.join(','),
            sendInvites: true
          });
          immediateEvent.addPopupReminder(0);

          // === SỰ KIỆN 2: Nhắc deadline (nếu có) ===
          if (deadlineVal) {
            var eventStart = new Date(deadlineVal);
            eventStart.setHours(8, 0, 0, 0);
            var eventEnd = new Date(eventStart.getTime() + 60 * 60000);
            var dlEvent = calendar.createEvent(
              "⏰ [DEADLINE] " + postData.taskName, eventStart, eventEnd, {
              description: calDesc,
              guests: guestsList.join(','),
              sendInvites: false
            });
            dlEvent.addEmailReminder(1440);
            dlEvent.addPopupReminder(60);
          }
        }
      } catch (calErr) {
        logSystem("WARN", "Notify failed: " + calErr.toString());
      }

      logSystem("INFO", "Admin giao việc: " + postData.taskName + " cho " + postData.assignee);
      return responseJSON({ status: 'success', message: 'Giao việc thành công!' });
    }

    if (action == 'edit_task') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var sheet = ss.getSheetByName(SHEET_DATA);
      if (sheet.getLastRow() >= 1 && !String(sheet.getRange(1, 15).getValue() || '').trim()) {
        sheet.getRange(1, 15).setValue('Phụ lục giao việc').setFontWeight('bold');
      }
      var data = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(sheet.getLastColumn(), 15)).getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) == postData.id) {
          sheet.getRange(i + 1, 2).setValue(postData.taskName);
          sheet.getRange(i + 1, 5).setValue(postData.deadline);
          sheet.getRange(i + 1, 6).setValue(postData.notes);
          sheet.getRange(i + 1, 8).setValue(postData.assignee);
          // Xóa cột Deadline 2 cũ nếu tồn tại để deadline mới ở cột 5 có hiệu lực
          if (data[i][9]) {
            sheet.getRange(i + 1, 10).setValue("");
          }
          sheet.getRange(i + 1, 11).setValue(postData.type || postData.taskType || data[i][10]);
          sheet.getRange(i + 1, 12).setValue(postData.group || data[i][11]);
          sheet.getRange(i + 1, 13).setValue(postData.difficulty);
          if (postData.existingAppendix !== undefined || (postData.appendixFiles && postData.appendixFiles.length > 0)) {
            var keptAppendix = Array.isArray(postData.existingAppendix)
              ? postData.existingAppendix
              : parseJsonSafe_(data[i][14], []);
            var newUploaded = uploadFilesToDriveFolder_(postData.appendixFiles, "PhuLucGiaoViec_KhoaDuoc");
            var mergedAppendix = (Array.isArray(keptAppendix) ? keptAppendix : []).concat(newUploaded);
            sheet.getRange(i + 1, 15).setValue(mergedAppendix.length > 0 ? JSON.stringify(mergedAppendix) : '');
          }
          logSystem("INFO", "Admin cập nhật công việc ID: " + postData.id);
          return responseJSON({ status: 'success', message: 'Đã cập nhật thông tin công việc!' });
        }
      }
      return responseJSON({ status: 'error', message: 'Không tìm thấy ID công việc' });
    }

    if (action == 'delete_task') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var sheet = ss.getSheetByName(SHEET_DATA);
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) == postData.id) {
          var taskName = data[i][1];
          sheet.deleteRow(i + 1);
          logSystem("INFO", 'Admin đã xóa công việc: ' + taskName + ' (ID: ' + postData.id + ')');
          return responseJSON({ status: 'success', message: 'Đã xóa công việc "' + taskName + '" thành công!' });
        }
      }
      return responseJSON({ status: 'error', message: 'Không tìm thấy ID công việc' });
    }

    if (action == 'update_progress') {
      var sheet = ss.getSheetByName(SHEET_DATA);
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) == postData.id) {
          var reqUser = getSessionUser_(postData);
          if (!isAdminRequest_(ss, postData) && (!reqUser || !isAssignedTo_(data[i][7], reqUser.name, ss))) {
            return responseJSON({ status: 'error', message: 'Không phải việc của bạn!' });
          }
          var progressValue = Math.max(0, Math.min(100, Number(postData.progress)));
          if (isNaN(progressValue)) return responseJSON({ status: 'error', message: 'Tiến độ không hợp lệ!' });
          sheet.getRange(i + 1, 9).setValue("'" + progressValue + "%");
          var currentStatus = data[i][2];
          if (currentStatus !== 'Waiting') {
            if (isAdminRequest_(ss, postData)) {
              var newStatus = progressValue == 100 ? "Done" : (progressValue > 0 ? "Doing" : "Todo");
              sheet.getRange(i + 1, 3).setValue(newStatus);
            } else if (progressValue < 100) {
              sheet.getRange(i + 1, 3).setValue(progressValue > 0 ? "Doing" : "Todo");
            }
          }
          return responseJSON({ status: 'success', message: 'Đã cập nhật tiến độ!' });
        }
      }
      return responseJSON({ status: 'error', message: 'Không tìm thấy Task ID' });
    }

    if (action == 'report_done') {
      var sheet = ss.getSheetByName(SHEET_DATA);
      var data = sheet.getDataRange().getValues();
      var uploadedLinks = [];
      var reportRowIndex = -1;

      for (var reportIdx = 1; reportIdx < data.length; reportIdx++) {
        if (String(data[reportIdx][0]) == postData.id) {
          reportRowIndex = reportIdx;
          break;
        }
      }

      if (reportRowIndex < 1) return responseJSON({ status: 'error', message: 'Không tìm thấy ID công việc.' });
      var reporter = getSessionUser_(postData);
      if (!reporter || (!isAdminRequest_(ss, postData) && !isAssignedTo_(data[reportRowIndex][7], reporter.name, ss))) {
        return responseJSON({ status: 'error', message: 'Không phải việc của bạn!' });
      }

      if (postData.files && postData.files.length > 0) {
        try {
          var folderName = "MinhChung_KhoaDuoc";
          var folders = DriveApp.getFoldersByName(folderName);
          var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);

          postData.files.forEach(function (fileObj) {
            var encodedData = fileObj.fileData.includes(',') ? fileObj.fileData.split(',')[1] : fileObj.fileData;
            var decoded = Utilities.base64Decode(encodedData);
            var blob = Utilities.newBlob(decoded, fileObj.mimeType || "application/octet-stream", fileObj.fileName);
            var file = folder.createFile(blob);
            file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
            uploadedLinks.push(file.getUrl());
          });
        } catch (e) {
          logSystem("ERROR", "Upload Multi-File Failed: " + e.toString());
          return responseJSON({ status: 'error', message: 'Lỗi lưu file: ' + e.toString() });
        }
      }

      var finalLinkString = uploadedLinks.join("\n");

      sheet.getRange(reportRowIndex + 1, 3).setValue("Waiting");
      sheet.getRange(reportRowIndex + 1, 9).setValue("'100%");
      if (finalLinkString) sheet.getRange(reportRowIndex + 1, 14).setValue(finalLinkString);

      var emailLinks = uploadedLinks.map(function (url, idx) {
        return '<a href="' + url + '">Xem tài liệu ' + (idx + 1) + '</a>';
      }).join(" | ");
      var adminEmails = getAdminEmails(ss);
      var reporterName = reporter.name || postData.user_fullname || '';

      if (adminEmails) {
        try {
          MailApp.sendEmail({
            to: adminEmails,
            subject: "🔔 [BÁO CÁO] " + reporterName + " đã xong: " + data[reportRowIndex][1],
            htmlBody: "<p>Chào Admin,</p>" +
              "<p>Nhân viên <b>" + escapeHtml_(reporterName) + "</b> báo cáo hoàn thành: <b>" + escapeHtml_(data[reportRowIndex][1]) + "</b>.</p>" +
              "<p>Minh chứng (" + uploadedLinks.length + " file): " + (emailLinks || 'Không có file') + "</p>" +
              "<p>Vui lòng vào App để duyệt.</p>"
          });
        } catch (e) { logSystem("ERROR", "Send Admin Mail Failed: " + e.toString()); }
      }
      return responseJSON({ status: 'success', message: "Đã gửi báo cáo và " + uploadedLinks.length + " file minh chứng!" });
    }

    if (action == 'approve_done') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: '⛔ Chỉ Admin mới được duyệt!' });
      var sheet = ss.getSheetByName(SHEET_DATA);
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) == postData.id) {
          sheet.getRange(i + 1, 3).setValue("Done");
          sheet.getRange(i + 1, 9).setValue("'100%");
          sendNotificationEmail(ss, String(data[i][7]),
            "✅ [ĐÃ DUYỆT] " + data[i][1],
            "<p>Admin đã duyệt hoàn thành công việc: <b>" + escapeHtml_(data[i][1]) + "</b>.</p>");
          return responseJSON({ status: 'success', message: 'Đã duyệt!' });
        }
      }
      return responseJSON({ status: 'error', message: 'Không tìm thấy ID công việc' });
    }

    if (action == 'reject_done') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: '⛔ Chỉ Admin mới được trả về!' });
      var sheet = ss.getSheetByName(SHEET_DATA);
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]) == postData.id) {
          sheet.getRange(i + 1, 3).setValue("Doing");
          sheet.getRange(i + 1, 9).setValue("'90%");
          sendNotificationEmail(ss, String(data[i][7]),
            "❌ [YÊU CẦU LẠI] " + data[i][1],
            "<p>Báo cáo công việc <b>" + escapeHtml_(data[i][1]) + "</b> chưa đạt yêu cầu. Vui lòng kiểm tra lại.</p>");
          return responseJSON({ status: 'success', message: 'Đã trả về!' });
        }
      }
      return responseJSON({ status: 'error', message: 'Không tìm thấy ID công việc' });
    }

    if (action == 'send_email_manual') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var emails = getEmailMap(ss);
      var people = String(postData.assignee || '').split(',');
      var count = 0;
      people.forEach(function (p) {
        p = p.trim();
        if (emails[p]) {
          try {
            MailApp.sendEmail({
              to: emails[p],
              subject: "🔔 NHẮC VIỆC: " + postData.taskName,
              htmlBody: "<p>Nhắc nhở: <b>" + escapeHtml_(postData.taskName) + "</b>. Hạn: " + escapeHtml_(postData.deadline) + "</p>"
            });
            count++;
          } catch (e) { }
        }
      });
      return responseJSON({ status: 'success', message: "Đã gửi " + count + " email." });
    }

    if (action == 'send_bulk_email') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var sheet = ss.getSheetByName(SHEET_DATA);
      var data = sheet.getDataRange().getValues();
      var emails = getEmailMap(ss);
      var userTasksMap = {};

      data.forEach(function (row) {
        if (row[2] !== 'Done' && row[2] !== 'Waiting' && row[0]) {
          var assignees = String(row[7]).split(',');
          assignees.forEach(function (p) {
            p = p.trim();
            if (emails[p]) {
              if (!userTasksMap[p]) userTasksMap[p] = [];
              userTasksMap[p].push(row[1]);
            }
          });
        }
      });

      var count = 0;
      for (var p in userTasksMap) {
        try {
          var taskListHtml = userTasksMap[p].map(function (t) { return "<li><b>" + escapeHtml_(t) + "</b></li>"; }).join('');
          MailApp.sendEmail({
            to: emails[p],
            subject: "🔔 NHẮC VIỆC TỒN ĐỌNG",
            htmlBody: "<p>Chào <b>" + escapeHtml_(p) + "</b>,</p><p>Bạn hiện đang có các công việc tồn đọng chưa hoàn thành sau đây:</p><ul>" + taskListHtml + "</ul><p>Vui lòng sắp xếp thời gian hoàn thành sớm nhé.</p>"
          });
          count++;
        } catch (e) { }
      }
      return responseJSON({ status: 'success', message: "Đã gửi nhắc nhở hàng loạt cho " + count + " nhân sự." });
    }

    if (action == 'add_compliance') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      ss.getSheetByName(SHEET_COMPLIANCE).appendRow([
        Utilities.getUuid().slice(0, 8), postData.date ? new Date(postData.date) : new Date(),
        postData.person, postData.type, postData.fault, postData.note
      ]);
      return responseJSON({ status: 'success', message: 'Đã ghi nhận!' });
    }

    if (action == 'update_compliance') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var complianceSheet = ss.getSheetByName(SHEET_COMPLIANCE);
      var complianceRow = findRowById_(complianceSheet, postData.id);
      if (complianceRow < 2) return responseJSON({ status: 'error', message: 'Không tìm thấy ghi nhận!' });
      complianceSheet.getRange(complianceRow, 2, 1, 5).setValues([[
        postData.date ? new Date(postData.date) : new Date(),
        postData.person,
        postData.type,
        postData.fault,
        postData.note
      ]]);
      return responseJSON({ status: 'success', message: 'Đã cập nhật ghi nhận!' });
    }

    if (action == 'delete_compliance') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var deleteComplianceSheet = ss.getSheetByName(SHEET_COMPLIANCE);
      var deleteComplianceRow = findRowById_(deleteComplianceSheet, postData.id);
      if (deleteComplianceRow < 2) return responseJSON({ status: 'error', message: 'Không tìm thấy ghi nhận!' });
      deleteComplianceSheet.deleteRow(deleteComplianceRow);
      return responseJSON({ status: 'success', message: 'Đã xóa ghi nhận!' });
    }

    if (action == 'normalize_assignees') {
      if (!isAdminRequest_(ss, postData)) return responseJSON({ status: 'error', message: 'Không có quyền!' });
      var result = normalizeAllAssignees_(ss);
      return responseJSON({ status: 'success', message: result });
    }

    // ======================================================
    // QUẢN LÝ THÀNH VIÊN / NHÂN SỰ (Users Sheet, Admin-only)
    // ======================================================
    if (action == 'read_users') {
      var authRead = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền xem danh sách tài khoản!');
      if (authRead.error) return authRead.error;
      return readUsersAdmin_(ss);
    }

    if (action == 'add_user') {
      var authAdd = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền thêm thành viên!');
      if (authAdd.error) return authAdd.error;
      return addUserAdmin_(ss, postData, authAdd.user);
    }

    if (action == 'update_user') {
      var authUpd = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền sửa thành viên!');
      if (authUpd.error) return authUpd.error;
      return updateUserAdmin_(ss, postData, authUpd.user);
    }

    if (action == 'delete_user') {
      var authDel = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền xóa thành viên!');
      if (authDel.error) return authDel.error;
      return deleteUserAdmin_(ss, postData, authDel.user);
    }

    if (action == 'save_my_signature') {
      var authSigSave = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền lưu chữ ký duyệt!');
      if (authSigSave.error) return authSigSave.error;
      return saveMySignature_(ss, postData, authSigSave.user);
    }

    if (action == 'delete_my_signature') {
      var authSigDel = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền xóa chữ ký!');
      if (authSigDel.error) return authSigDel.error;
      return deleteMySignature_(ss, authSigDel.user);
    }

    // ======================================================
    // BIÊN BẢN GIAO BAN (Briefings + Ký Online + Google Drive)
    // ======================================================
    if (action == 'read_briefings') {
      var briefReader = getSessionUser_(postData);
      if (!briefReader) return responseJSON({ status: 'error', sessionExpired: true, message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại!' });
      return readBriefings_(ss);
    }

    if (action == 'save_briefing') {
      var briefEditor = getSessionUser_(postData);
      if (!briefEditor) return responseJSON({ status: 'error', sessionExpired: true, message: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại để lưu biên bản!' });
      return saveBriefing_(ss, postData, briefEditor);
    }

    if (action == 'sign_briefing') {
      var authSign = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền ký duyệt biên bản giao ban!');
      if (authSign.error) return authSign.error;
      return signBriefing_(ss, postData, authSign.user);
    }

    if (action == 'delete_briefing') {
      var authBriefDel = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền xóa biên bản!');
      if (authBriefDel.error) return authBriefDel.error;
      return deleteBriefing_(ss, postData);
    }

    // ======================================================
    // PHÂN NHÓM (CÁC TỔ) — Admin quản lý danh mục tổ & thành viên
    // ======================================================
    if (action == 'read_groups') {
      return readGroups_(ss);
    }

    if (action == 'save_group') {
      var authGrpSave = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền phân nhóm (các tổ)!');
      if (authGrpSave.error) return authGrpSave.error;
      return saveGroupAdmin_(ss, postData, authGrpSave.user);
    }

    if (action == 'delete_group') {
      var authGrpDel = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền xóa tổ!');
      if (authGrpDel.error) return authGrpDel.error;
      return deleteGroupAdmin_(ss, postData, authGrpDel.user);
    }

    // ======================================================
    // PHỤ LỤC GIAO VIỆC CHO CÁC TỔ CHUNG (CÓ UPLOAD FILE DRIVE)
    // ======================================================
    if (action == 'read_appendices') {
      return readAppendices_(ss);
    }

    if (action == 'save_appendix') {
      var authAppSave = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền tạo/sửa phụ lục giao việc!');
      if (authAppSave.error) return authAppSave.error;
      return saveAppendixAdmin_(ss, postData, authAppSave.user);
    }

    if (action == 'delete_appendix') {
      var authAppDel = requireAdminSession_(postData, '⛔ Chỉ Admin mới có quyền xóa phụ lục giao việc!');
      if (authAppDel.error) return authAppDel.error;
      return deleteAppendixAdmin_(ss, postData, authAppDel.user);
    }

    return responseJSON({ status: 'error', message: 'Action not found' });

  } catch (err) {
    logSystem("ERROR", "doPost Failed: " + err.toString());
    return responseJSON({ status: 'error', message: 'Server Error: ' + err.toString() });
  } finally {
    lock.releaseLock();
  }
}

// ==========================================
// BRIEFINGS (BIÊN BẢN GIAO BAN)
// ==========================================
function ensureBriefingsSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_BRIEFINGS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_BRIEFINGS);
    sheet.appendRow(BRIEFING_HEADERS);
    sheet.getRange(1, 1, 1, BRIEFING_HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(BRIEFING_HEADERS);
  }
  return sheet;
}

function getOrCreateFolder_(parentFolder, name) {
  var folders = parentFolder ? parentFolder.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : (parentFolder ? parentFolder.createFolder(name) : DriveApp.createFolder(name));
}

function parseJsonSafe_(str, fallback) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch (e) {
    return fallback;
  }
}

function rowToBriefingObj_(row) {
  return {
    id: String(row[0] || ''),
    meetingDate: row[1] ? toIsoDateString_(row[1]) : '',
    title: String(row[2] || ''),
    chairName: String(row[3] || ''),
    secretaryName: String(row[4] || ''),
    status: String(row[5] || 'Draft'),
    payload: parseJsonSafe_(row[6], {}),
    secretarySignature: parseJsonSafe_(row[7], null),
    adminSignature: parseJsonSafe_(row[8], null),
    signedAt: row[9] ? String(row[9]) : '',
    driveFileId: String(row[10] || ''),
    driveFileUrl: String(row[11] || ''),
    createdBy: String(row[12] || ''),
    createdAt: row[13] ? String(row[13]) : '',
    updatedAt: row[14] ? String(row[14]) : ''
  };
}

function toIsoDateString_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, "GMT+7", "yyyy-MM-dd");
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var d = parseValidDate_(s);
  return d ? Utilities.formatDate(d, "GMT+7", "yyyy-MM-dd") : s;
}

function readBriefings_(ss) {
  var sheet = ensureBriefingsSheet_(ss);
  if (sheet.getLastRow() <= 1) {
    return responseJSON({ status: 'success', data: [] });
  }
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, BRIEFING_HEADERS.length).getValues();
  var items = [];
  for (var i = 0; i < values.length; i++) {
    if (values[i][0]) {
      items.push(rowToBriefingObj_(values[i]));
    }
  }
  items.sort(function (a, b) {
    return String(b.meetingDate || b.createdAt || '').localeCompare(String(a.meetingDate || a.createdAt || ''));
  });
  return responseJSON({ status: 'success', data: items });
}

function saveBriefing_(ss, postData, editor) {
  var sheet = ensureBriefingsSheet_(ss);
  var payloadObj = postData.payload || {};
  var payloadJson = typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj);
  if (payloadJson.length > 48000) {
    return responseJSON({ status: 'error', message: 'Nội dung biên bản vượt quá giới hạn lưu trữ Google Sheet (48.000 ký tự).' });
  }

  var reqStatus = String(postData.status || 'Draft').trim();
  // Không cho phép tự gắn trạng thái Signed qua save_briefing — phải đi qua sign_briefing của Admin
  var safeStatus = reqStatus === 'PendingSign' ? 'PendingSign' : 'Draft';
  var meetingDate = toIsoDateString_(postData.meetingDate || (payloadObj.admin && payloadObj.admin.meetingDate) || new Date());
  var title = String(postData.title || ('Biên bản giao ban ngày ' + meetingDate)).trim();
  var chairName = String(postData.chairName || (payloadObj.admin && payloadObj.admin.chairName) || 'Nguyễn Thị Hương Giang').trim();
  var secretaryName = String(postData.secretaryName || (payloadObj.admin && payloadObj.admin.secretaryName) || editor.name || '').trim();
  var secSigJson = postData.secretarySignature ? JSON.stringify(postData.secretarySignature) : '';
  var nowIso = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");

  var id = String(postData.id || '').trim();
  if (id) {
    var rowNum = findRowById_(sheet, id);
    if (rowNum >= 2) {
      var existingRow = sheet.getRange(rowNum, 1, 1, BRIEFING_HEADERS.length).getValues()[0];
      if (String(existingRow[5]) === 'Signed') {
        return responseJSON({ status: 'error', message: 'Biên bản đã được Admin ký duyệt và lưu Drive, không thể chỉnh sửa!' });
      }
      sheet.getRange(rowNum, 2, 1, 7).setValues([[
        meetingDate,
        title,
        chairName,
        secretaryName,
        safeStatus,
        payloadJson,
        secSigJson || existingRow[7]
      ]]);
      sheet.getRange(rowNum, 15).setValue(nowIso);
      var updatedRow = sheet.getRange(rowNum, 1, 1, BRIEFING_HEADERS.length).getValues()[0];
      logSystem("INFO", editor.name + " cập nhật biên bản giao ban: " + id);
      return responseJSON({
        status: 'success',
        message: safeStatus === 'PendingSign' ? 'Đã gửi biên bản chờ Admin ký duyệt!' : 'Đã lưu nháp biên bản!',
        briefing: rowToBriefingObj_(updatedRow)
      });
    }
  }

  var newId = 'BB-' + Utilities.getUuid().slice(0, 8);
  var newRow = [
    newId,
    meetingDate,
    title,
    chairName,
    secretaryName,
    safeStatus,
    payloadJson,
    secSigJson,
    '',
    '',
    '',
    '',
    editor.name || editor.username,
    nowIso,
    nowIso
  ];
  sheet.appendRow(newRow);
  logSystem("INFO", editor.name + " tạo biên bản giao ban: " + newId);
  return responseJSON({
    status: 'success',
    message: safeStatus === 'PendingSign' ? 'Đã tạo và gửi biên bản chờ Admin ký!' : 'Đã lưu biên bản mới!',
    briefing: rowToBriefingObj_(newRow)
  });
}

function signBriefing_(ss, postData, adminSigner) {
  var sheet = ensureBriefingsSheet_(ss);
  var id = String(postData.id || '').trim();
  if (!id) return responseJSON({ status: 'error', message: 'Thiếu mã biên bản cần ký!' });

  var rowNum = findRowById_(sheet, id);
  if (rowNum < 2) return responseJSON({ status: 'error', message: 'Không tìm thấy biên bản giao ban!' });

  var rowValues = sheet.getRange(rowNum, 1, 1, BRIEFING_HEADERS.length).getValues()[0];
  var briefingObj = rowToBriefingObj_(rowValues);
  if (briefingObj.status === 'Signed') {
    return responseJSON({ status: 'error', message: 'Biên bản này đã được ký duyệt trước đó!' });
  }

  var sigDataUrl = String(postData.signatureDataUrl || '').trim();
  if (!sigDataUrl && postData.useSavedSignature) {
    var savedSig = getUserSavedSignature_(ss, adminSigner.username);
    if (savedSig) {
      sigDataUrl = savedSig.dataUrl || loadSignatureDataUrlFromDrive_(savedSig.fileId);
    }
  }
  if (!/^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i.test(sigDataUrl)) {
    return responseJSON({ status: 'error', message: 'Chưa có chữ ký hợp lệ. Vui lòng tải sẵn chữ ký Admin hoặc vẽ chữ ký!' });
  }

  var now = new Date();
  var signedAtIso = Utilities.formatDate(now, "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");
  var signedAtDisplay = Utilities.formatDate(now, "GMT+7", "dd/MM/yyyy HH:mm:ss");
  var signerName = String(postData.signerName || adminSigner.name || briefingObj.chairName || 'Nguyễn Thị Hương Giang').trim();

  // Lưu file chữ ký & file PDF biên bản lên Google Drive
  var rootFolder = getOrCreateFolder_(null, "BienBanGiaoBan_KhoaDuoc");
  var sigFolder = getOrCreateFolder_(rootFolder, "ChuKy");

  var base64Part = sigDataUrl.split(',')[1];
  var sigMime = sigDataUrl.indexOf('image/jpeg') > -1 ? 'image/jpeg' : 'image/png';
  var sigExt = sigMime === 'image/jpeg' ? 'jpg' : 'png';
  var sigBlob = Utilities.newBlob(Utilities.base64Decode(base64Part), sigMime, "ChuKy_" + id + "." + sigExt);
  var sigFile = sigFolder.createFile(sigBlob);
  sigFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var sigMeta = {
    signedBy: signerName,
    signedUsername: adminSigner.username,
    signedRole: adminSigner.role,
    signedAt: signedAtIso,
    signedAtDisplay: signedAtDisplay,
    signatureFileId: sigFile.getId(),
    signatureFileUrl: sigFile.getUrl()
  };
  // Giữ bản inline trong Sheet nếu đủ nhỏ để preview nhanh mà không vượt giới hạn 50k ký tự/ô
  if (sigDataUrl.length <= 35000) {
    sigMeta.signatureDataUrl = sigDataUrl;
  }

  var pdfHtml = buildBriefingPdfHtml_(briefingObj, sigDataUrl, sigMeta);
  var safeDateSlug = String(briefingObj.meetingDate || Utilities.formatDate(now, "GMT+7", "yyyy-MM-dd")).replace(/[^0-9-]/g, '');
  var docType = (briefingObj.payload && briefingObj.payload.docType) || 'briefing';
  var isEmulationDoc = docType === 'emulation';
  var isQuickDoc = docType === 'quick_briefing';
  var emuInfo = (briefingObj.payload && briefingObj.payload.emulation) || {};
  var pdfFileName = isEmulationDoc
    ? ("BienBanBinhXetThiDua_T" + String(emuInfo.reviewMonth || '').replace(/[^0-9]/g, '') + "_" + String(emuInfo.reviewYear || '').replace(/[^0-9]/g, '') + "_" + id + ".pdf")
    : (isQuickDoc
      ? ("BienBanGiaoBanNhanh_" + safeDateSlug + "_" + id + ".pdf")
      : ("BienBanGiaoBan_" + safeDateSlug + "_" + id + ".pdf"));
  var htmlBlob = Utilities.newBlob(pdfHtml, 'text/html', pdfFileName.replace(/\.pdf$/, '.html'));
  var pdfFile;
  try {
    var pdfBlob = htmlBlob.getAs('application/pdf').setName(pdfFileName);
    pdfFile = rootFolder.createFile(pdfBlob);
  } catch (pdfErr) {
    logSystem("WARN", "PDF convert fallback to HTML: " + pdfErr.toString());
    pdfFile = rootFolder.createFile(htmlBlob);
  }
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Cập nhật Google Sheet
  sheet.getRange(rowNum, 6).setValue('Signed');
  sheet.getRange(rowNum, 9).setValue(JSON.stringify(sigMeta));
  sheet.getRange(rowNum, 10).setValue(signedAtIso);
  sheet.getRange(rowNum, 11).setValue(pdfFile.getId());
  sheet.getRange(rowNum, 12).setValue(pdfFile.getUrl());
  sheet.getRange(rowNum, 15).setValue(signedAtIso);

  var updatedRow = sheet.getRange(rowNum, 1, 1, BRIEFING_HEADERS.length).getValues()[0];
  logSystem("INFO", "Admin " + adminSigner.name + " đã ký biên bản " + id + " và lưu Drive: " + pdfFile.getUrl());

  return responseJSON({
    status: 'success',
    message: 'Đã ký duyệt online và lưu biên bản PDF lên Google Drive!',
    briefing: rowToBriefingObj_(updatedRow)
  });
}

function deleteBriefing_(ss, postData) {
  var sheet = ensureBriefingsSheet_(ss);
  var id = String(postData.id || '').trim();
  if (!id) return responseJSON({ status: 'error', message: 'Thiếu mã biên bản cần xóa!' });
  var rowNum = findRowById_(sheet, id);
  if (rowNum < 2) return responseJSON({ status: 'error', message: 'Không tìm thấy biên bản!' });

  var existing = sheet.getRange(rowNum, 1, 1, BRIEFING_HEADERS.length).getValues()[0];
  var driveFileId = String(existing[10] || '').trim();
  if (driveFileId) {
    try { DriveApp.getFileById(driveFileId).setTrashed(true); } catch (e) { }
  }
  sheet.deleteRow(rowNum);
  logSystem("INFO", "Admin đã xóa biên bản giao ban ID: " + id);
  return responseJSON({ status: 'success', message: 'Đã xóa biên bản giao ban!' });
}

function fmtDateVN_(isoDate) {
  if (!isoDate) return '………/………/20……';
  var parts = String(isoDate).split('-');
  if (parts.length === 3) return parts[2] + '/' + parts[1] + '/' + parts[0];
  return String(isoDate);
}

function fmtLines_(arr) {
  var list = Array.isArray(arr) ? arr : [];
  var out = [];
  for (var i = 0; i < Math.max(list.length, 1); i++) {
    var val = list[i] ? String(list[i]).trim() : '';
    if (val) out.push((i + 1) + '. ' + escapeHtml_(val));
  }
  return out.length ? out.join('<br>') : '<i>Không có</i>';
}

function buildEmulationPdfHtml_(briefing, sigDataUrl, sigMeta) {
  var p = briefing.payload || {};
  var adm = p.admin || {};
  var emu = p.emulation || {};

  function toParas(txt) {
    var lines = String(txt || '').split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var s = lines[i].trim();
      if (s) out.push('<p class="emu-p">' + escapeHtml_(s) + '</p>');
    }
    return out.length ? out.join('') : '<p class="emu-p"><i>Không có</i></p>';
  }

  var absentNote = String(adm.absentNote || '').trim();
  var absentSuffix = absentNote ? (' (' + escapeHtml_(absentNote) + ')') : '';
  var secName = escapeHtml_(adm.secretaryName || briefing.secretaryName || '');
  var chairName = escapeHtml_(adm.chairName || briefing.chairName || 'Nguyễn Thị Hương Giang');
  var signerDisplay = escapeHtml_((sigMeta && sigMeta.signedBy) || adm.chairName || briefing.chairName || 'Nguyễn Thị Hương Giang');
  var sigBlock = sigDataUrl
    ? ('<div style="text-align:center;margin:4px 0"><img class="sig-img" src="' + sigDataUrl + '" alt="Chữ ký Trưởng khoa" style="height:105px;max-width:300px;width:auto;"/></div>' +
       '<div style="font-size:8.5pt;color:#059669;margin-bottom:4px"><i>Đã ký lúc: ' + escapeHtml_((sigMeta && sigMeta.signedAtDisplay) || '') + '</i></div>')
    : '<div style="height:82px"></div>';

  return '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><style>' +
    '@page{size:A4;margin:20mm 18mm 20mm 25mm}' +
    'body{font-family:"Times New Roman","DejaVu Serif",serif;font-size:13pt;line-height:1.48;color:#000}' +
    '.emu-national{text-align:center;font-weight:bold;font-size:13pt;line-height:1.35}' +
    '.emu-motto{text-align:center;font-weight:bold;font-size:13.5pt;margin-bottom:18px}' +
    '.emu-motto span{display:inline-block;border-bottom:1px solid #000;padding-bottom:3px}' +
    '.emu-title{text-align:center;font-weight:bold;font-size:14pt;line-height:1.45;margin:12px 0 14px}' +
    '.emu-heading{font-weight:bold;margin:10px 0 4px}' +
    '.emu-subheading{font-weight:bold;margin:6px 0 4px}' +
    '.emu-org-line{margin:3px 0 3px 32px;text-align:justify}' +
    '.emu-p{text-indent:1.1cm;text-align:justify;margin:5px 0}' +
    'table.noborder{width:100%;border-collapse:collapse;margin-top:18px}' +
    'table.noborder td{border:none;padding:4px 8px;vertical-align:top;text-align:center;font-size:13pt}' +
    '.sig-img{height:105px;max-width:300px;width:auto;display:block;margin:4px auto}' +
    '</style></head><body>' +
    '<div class="emu-national">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>' +
    '<div class="emu-motto"><span>Độc lập – Tự do – Hạnh phúc</span></div>' +
    '<div class="emu-title">TRÍCH BIÊN BẢN HỌP KHOA DƯỢC BÌNH XÉT THI ĐUA<br>THÁNG ' + escapeHtml_(emu.reviewMonth || '') + ' NĂM ' + escapeHtml_(emu.reviewYear || '') + '</div>' +
    '<div class="emu-heading">I. TỔ CHỨC:</div>' +
    '<div class="emu-org-line">- Thời gian: ' + escapeHtml_(adm.meetingTime || '11h30p') + ' ngày ' + escapeHtml_(fmtDateVN_(adm.meetingDate || briefing.meetingDate)) + '</div>' +
    '<div class="emu-org-line">- Địa điểm: ' + escapeHtml_(adm.location || 'Khoa Dược - Vật Tư- TBYT') + '</div>' +
    '<div class="emu-org-line">- Chủ trì: đ/c ' + chairName + '</div>' +
    '<div class="emu-org-line">- Ghi chép: Đ/c ' + (secName || '……………') + '</div>' +
    '<div class="emu-org-line">- Tổng số: ' + escapeHtml_(adm.totalCount || '0') + ' đồng chí. Có mặt: ' + escapeHtml_(adm.attendedCount || '0') + '/' + escapeHtml_(adm.totalCount || '0') + absentSuffix + '</div>' +
    '<div class="emu-heading">II. NỘI DUNG HỌP:</div>' +
    '<div class="emu-heading">1. TỔNG KẾT CÔNG TÁC DƯỢC THÁNG ' + escapeHtml_(emu.reviewMonth || '') + ' NĂM ' + escapeHtml_(emu.reviewYear || '') + '</div>' +
    '<div class="emu-subheading">A. Những thuận lợi:</div>' + toParas(emu.advantages) +
    '<div class="emu-subheading">B. Về khó khăn:</div>' + toParas(emu.difficulties) +
    '<div class="emu-heading">2. PHƯƠNG HƯỚNG HOẠT ĐỘNG THÁNG ' + escapeHtml_(emu.nextMonth || '') + ' NĂM ' + escapeHtml_(emu.nextYear || '') + '</div>' + toParas(emu.directions) +
    '<div class="emu-heading" style="margin-top:14px">III. ĐÁNH GIÁ VIÊN CHỨC TRONG KHOA THÁNG ' + escapeHtml_(emu.reviewMonth || '') + ' NĂM ' + escapeHtml_(emu.reviewYear || '') + '</div>' +
    toParas(emu.evaluationSummary) +
    (emu.consensusLine ? ('<div style="margin-top:8px">' + toParas(emu.consensusLine) + '</div>') : '') +
    '<table class="noborder"><tr>' +
    '<td style="width:48%"><b>THƯ KÝ</b><div style="height:82px"></div><b>' + secName + '</b></td>' +
    '<td style="width:52%"><b>TRƯỞNG KHOA</b>' + sigBlock + '<b>' + signerDisplay + '</b></td>' +
    '</tr></table></body></html>';
}

function buildQuickBriefingPdfHtml_(briefing, sigDataUrl, sigMeta) {
  var p = briefing.payload || {};
  var adm = p.admin || {};
  var contentText = String(p.quickContent || '').trim();
  var contentHtml = contentText
    ? escapeHtml_(contentText).replace(/\n/g, '<br>')
    : '<i style="color:#64748b">Chưa có nội dung giao ban</i>';

  var absentEntries = Array.isArray(adm.absentEntries) ? adm.absentEntries : [];
  var absentHtml = '';
  if (absentEntries.length > 0) {
    var rows = [];
    for (var i = 0; i < absentEntries.length; i++) {
      var n = String(absentEntries[i] && absentEntries[i].name || '').trim();
      var r = String(absentEntries[i] && absentEntries[i].reason || '').trim();
      rows.push((i + 1) + '. ' + escapeHtml_(n || ('Người vắng #' + (i + 1))) + (r ? (' — ' + escapeHtml_(r)) : ''));
    }
    absentHtml = '- Vắng: <b>' + absentEntries.length + '</b> đồng chí<br>' + rows.join('<br>');
  } else {
    absentHtml = '- Vắng: ' + escapeHtml_(adm.absentInfo || 'Không') + '<br>- Lý do: ' + escapeHtml_(adm.absentReason || '—');
  }

  var sigBlock = sigDataUrl
    ? '<img class="sig-img" src="' + sigDataUrl + '" alt="Chữ ký Chủ trì"/><div style="font-size:8.5pt;color:#059669"><i>Đã ký lúc: ' + escapeHtml_(sigMeta.signedAtDisplay || '') + '</i></div>'
    : '<div style="height:70px"></div>';

  return '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><style>' +
    '@page{size:A4;margin:16mm 14mm}' +
    'body{font-family:"DejaVu Sans",Arial,sans-serif;font-size:11pt;line-height:1.5;color:#111}' +
    'table{width:100%;border-collapse:collapse;margin-bottom:12px}' +
    'th,td{border:1px solid #333;padding:6px 9px;vertical-align:top}' +
    '.noborder td{border:none;padding:2px 4px}' +
    'h2{text-align:center;font-size:13.5pt;margin:12px 0 4px}' +
    '.sub{text-align:center;font-size:10pt;color:#475569;margin-bottom:12px}' +
    '.sec-hdr{font-weight:bold;background:#f1f5f9}' +
    '.sig-img{height:105px;max-width:300px;width:auto;display:block;margin:4px auto}' +
    '</style></head><body>' +
    '<table class="noborder"><tr>' +
    '<td style="width:50%;text-align:center"><b>TRUNG TÂM Y TẾ KHU VỰC THANH BA</b><br><b><u>KHOA DƯỢC - VT - TBYT</u></b></td>' +
    '<td style="width:50%;text-align:center"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br><b><u>Độc lập - Tự do - Hạnh phúc</u></b></td>' +
    '</tr></table>' +
    '<h2>BIÊN BẢN HỌP GIAO BAN NHANH</h2>' +
    '<div class="sub">Ngày họp: <b>' + escapeHtml_(adm.meetingDate || briefing.meetingDate || '') + '</b> — Thời gian: <b>' + escapeHtml_(adm.startTime || '07:30') + ' - ' + escapeHtml_(adm.endTime || '08:00') + '</b></div>' +
    '<table>' +
    '<tr class="sec-hdr"><td colspan="2">I. THÔNG TIN CUỘC HỌP</td></tr>' +
    '<tr><td style="width:50%"><b>Chủ trì:</b> ' + escapeHtml_(adm.chairName || briefing.chairName || '') +
    '<br><b>Thư ký:</b> ' + escapeHtml_(adm.secretaryName || briefing.secretaryName || '') + '</td>' +
    '<td style="width:50%"><b>Địa điểm:</b> ' + escapeHtml_(adm.location || 'Phòng giao ban Khoa Dược') +
    '<br><b>Quân số:</b> ' + escapeHtml_(adm.attendedCount || '0') + '/' + escapeHtml_(adm.totalCount || '0') +
    '<br>' + absentHtml + '</td></tr>' +
    '</table>' +
    '<table>' +
    '<tr class="sec-hdr"><td>II. NỘI DUNG GIAO BAN</td></tr>' +
    '<tr><td style="padding:12px 14px;min-height:140px">' + contentHtml + '</td></tr>' +
    '</table>' +
    '<table class="noborder" style="margin-top:18px"><tr>' +
    '<td style="width:50%;text-align:center"><b>Thư ký</b><br><i>(Ký, ghi rõ họ tên)</i><div style="height:70px"></div><b>' + escapeHtml_(adm.secretaryName || briefing.secretaryName || '') + '</b></td>' +
    '<td style="width:50%;text-align:center"><b>Chủ trì</b><br><i>(Chủ trì ký xác nhận)</i>' + sigBlock + '<b>' + escapeHtml_(sigMeta.signedBy || adm.chairName || briefing.chairName || '') + '</b></td>' +
    '</tr></table></body></html>';
}

function buildBriefingPdfHtml_(briefing, sigDataUrl, sigMeta) {
  var p = briefing.payload || {};
  if (p.docType === 'emulation') {
    return buildEmulationPdfHtml_(briefing, sigDataUrl, sigMeta);
  }
  if (p.docType === 'quick_briefing') {
    return buildQuickBriefingPdfHtml_(briefing, sigDataUrl, sigMeta);
  }
  var adm = p.admin || {};
  var sec = p.sections || {};

  function chk(val, expected) {
    return String(val || '') === expected ? '&#9745;' : '&#9744;';
  }

  var kho = sec.kho || {};
  var cungUng = sec.cungUng || {};
  var dls = sec.duocLamSang || {};
  var tk = sec.thongKe || {};
  var nt = sec.nhaThuoc || {};
  var f5s = sec.namS || {};
  var tt = sec.truyenThong || {};
  var partB = p.partB || '';
  var partC = p.partC || '';
  var concl = p.conclusion || {};

  function rowHtml(ttLabel, contentHtml, issuesText, solutionText) {
    return '<tr>' +
      '<td style="text-align:center;font-weight:bold;width:36px">' + ttLabel + '</td>' +
      '<td style="width:52%">' + contentHtml + '</td>' +
      '<td style="width:22%">' + escapeHtml_(issuesText || '').replace(/\n/g, '<br>') + '</td>' +
      '<td style="width:22%">' + escapeHtml_(solutionText || '').replace(/\n/g, '<br>') + '</td>' +
      '</tr>';
  }

  var html = '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><style>' +
    '@page{size:A4;margin:14mm 12mm}' +
    'body{font-family:"DejaVu Sans",Arial,sans-serif;font-size:10.5pt;line-height:1.4;color:#111}' +
    'table{width:100%;border-collapse:collapse;margin-bottom:10px}' +
    'th,td{border:1px solid #333;padding:5px 7px;vertical-align:top}' +
    'th{background:#f1f5f9;font-weight:bold;text-align:center}' +
    '.noborder td{border:none;padding:2px 4px}' +
    '.dept-row td{background:#e2e8f0;font-weight:bold}' +
    'h2{text-align:center;font-size:13pt;margin:10px 0 8px}' +
    '.sec-hdr{font-weight:bold;background:#f8fafc}' +
    '.sig-img{height:105px;max-width:300px;width:auto;display:block;margin:4px auto}' +
    '</style></head><body>' +
    '<table class="noborder"><tr>' +
    '<td style="width:50%;text-align:center"><b>TRUNG TÂM Y TẾ KHU VỰC THANH BA</b><br><b><u>KHOA DƯỢC - VT - TBYT</u></b></td>' +
    '<td style="width:50%;text-align:center"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br><b><u>Độc lập - Tự do - Hạnh phúc</u></b></td>' +
    '</tr></table>' +
    '<h2>BIÊN BẢN HỌP GIAO BAN KHOA DƯỢC - VT - TBYT</h2>' +

    '<table>' +
    '<tr class="sec-hdr"><td colspan="2"><b>PHẦN I. HÀNH CHÍNH</b></td><td style="text-align:right"><i>Thời gian thực hiện: 1 phút</i></td></tr>' +
    '<tr>' +
    '<td style="width:45%">- Chủ trì cuộc họp: <b>' + escapeHtml_(adm.chairName || briefing.chairName) + '</b><br>Chức vụ: ' + escapeHtml_(adm.chairTitle || 'Trưởng Khoa') +
    '<br>- Thư ký: <b>' + escapeHtml_(adm.secretaryName || briefing.secretaryName) + '</b><br>Chức vụ: ' + escapeHtml_(adm.secretaryTitle || 'Thư ký') + '</td>' +
    '<td style="width:27%">- Tham dự: ' + escapeHtml_(adm.attendedCount || '') + ' / ' + escapeHtml_(adm.totalCount || '') + '</td>' +
    '<td style="width:28%">- Vắng: ' + escapeHtml_(adm.absentInfo || 'Không') + '<br>- Lý do: ' + escapeHtml_(adm.absentReason || '') + '</td>' +
    '</tr>' +
    '<tr><td colspan="3">Thành phần mời tham dự khác (nếu có): ' + escapeHtml_(adm.invitedGuests || 'Không') + '</td></tr>' +
    '<tr><td>Thời gian họp: Ngày <b>' + escapeHtml_(fmtDateVN_(briefing.meetingDate)) + '</b></td><td colspan="2">Địa điểm họp: ' + escapeHtml_(adm.location || 'Phòng giao ban Khoa Dược') + '</td></tr>' +
    '<tr><td>Bắt đầu: ' + escapeHtml_(adm.startTime || '……') + '</td><td>Kết thúc: ' + escapeHtml_(adm.endTime || '……') + '</td><td>Tổng thời gian giao ban: ' + escapeHtml_(adm.durationText || '28 - 30 phút/ 1 buổi') + '</td></tr>' +
    '</table>' +

    '<table>' +
    '<tr class="sec-hdr"><td colspan="4"><b>PHẦN II. NỘI DUNG BÁO CÁO — A. CÔNG TÁC BÁO CÁO THƯỜNG QUY</b></td></tr>' +
    '<tr><th>TT</th><th>Nội dung báo cáo / số liệu</th><th>Vấn đề tồn tại / Lý do</th><th>Giải pháp / Chỉ đạo của Chủ trì</th></tr>' +

    '<tr class="dept-row"><td>1</td><td colspan="3">Tổ Kho (Người báo cáo: ' + escapeHtml_(kho.reporter || '') + ') — Thời gian báo cáo: 4 phút</td></tr>' +
    rowHtml('', '<b>- Tình hình Nhập – Xuất – Tồn:</b><br>+ Thuốc hết/sắp hết/dự trù chưa có hàng:<br>' + fmtLines_(kho.outOfStock) + '<br><br>+ Thuốc/VT cận hạn, hết hạn/ít sử dụng:<br>' + fmtLines_(kho.nearExpiry) + (kho.other ? '<br><br>+ Vấn đề khác của kho: ' + escapeHtml_(kho.other) : ''), kho.issues, kho.solution) +

    '<tr class="dept-row"><td>2</td><td colspan="3">Tổ Cung ứng và nghiệp vụ dược (Người báo cáo: ' + escapeHtml_(cungUng.reporter || '') + ') — Thời gian báo cáo: 3 phút</td></tr>' +
    rowHtml('', '<b>1. Tiến độ mua sắm, đấu thầu & Hợp đồng:</b><br>- Giao hàng NCC: ' + chk(cungUng.deliveryStatus, 'Đầy đủ, đúng hạn') + ' Đầy đủ, đúng hạn &nbsp; ' + chk(cungUng.deliveryStatus, 'Giao thiếu/chậm') + ' Giao thiếu/chậm' + (cungUng.delayedItems ? ' (Mặt hàng: ' + escapeHtml_(cungUng.delayedItems) + ')' : '') +
      '<br><br><b>2. Thuốc/VTYT thiếu, nguy cơ thiếu & Phương án thay thế:</b><br>- Đứt gãy nguồn cung: ' + escapeHtml_(cungUng.shortageItems || 'Không') + '<br>- Phương án thay thế/bổ sung: ' + escapeHtml_(cungUng.replacementPlan || 'Không'), cungUng.issues, cungUng.solution) +

    '<tr class="dept-row"><td>3</td><td colspan="3">Tổ Dược lâm sàng (Người báo cáo: ' + escapeHtml_(dls.reporter || '') + ') — Thời gian báo cáo: 5 phút</td></tr>' +
    rowHtml('', '<b>1. Rà soát đơn/y lệnh:</b> Tổng cỡ mẫu: ' + escapeHtml_(dls.sampleTotal || '0') + ' (Ngoại trú: ' + escapeHtml_(dls.sampleOutpatient || '0') + ' | Nội trú: ' + escapeHtml_(dls.sampleInpatient || '0') + ')' +
      '<br>- BS vi phạm nhiều nhất: ' + escapeHtml_(dls.topDoctor || 'Không') + ' | Khoa: ' + escapeHtml_(dls.topDepartment || 'Không') +
      '<br><b>2. ADR, Tương tác & Sai sót:</b> ADR trong kỳ: ' + escapeHtml_(dls.adrCount || '0') + ' ca (Đã gửi QG: ' + escapeHtml_(dls.adrNationalCount || '0') + ' ca)' +
      '<br><b>- Đi buồng lâm sàng:</b> Tổng: ' + escapeHtml_(dls.roundTotal || '0') + ' ca | Can thiệp: ' + escapeHtml_(dls.roundIntervened || '0') + ' ca | BS đồng thuận: ' + escapeHtml_(dls.roundAgreed || '0') + ' ca' +
      '<br>Nội dung can thiệp chính: ' + escapeHtml_(dls.interventionContent || '') +
      '<br>Hội chẩn & đi buồng cùng khoa LS: ' + escapeHtml_(dls.consultCount || '0') + ' lượt/tháng' +
      '<br><b>- Thông tin thuốc:</b> Đã phát hành ' + escapeHtml_(dls.bulletinCount || '0') + ' bản (' + escapeHtml_(dls.bulletinContent || '') + ')' +
      (dls.other ? '<br><b>- Khác:</b> ' + escapeHtml_(dls.other) : ''), dls.issues, dls.solution) +

    '<tr class="dept-row"><td>4</td><td colspan="3">Thống kê (Người báo cáo: ' + escapeHtml_(tk.reporter || '') + ') — Thời gian báo cáo: 2 phút</td></tr>' +
    rowHtml('', '- Tiến độ nộp báo cáo định kỳ: ' + chk(tk.reportTiming, 'Đúng hạn') + ' Đúng hạn &nbsp; ' + chk(tk.reportTiming, 'Chậm') + ' Chậm' +
      '<br>- Đối chiếu HIS (Khoa Dược – Kho – TCKT/BHYT): ' + chk(tk.hisReconcile, 'Khớp') + ' Khớp &nbsp; ' + chk(tk.hisReconcile, 'Lệch') + ' Lệch' + (tk.hisNote ? ' (' + escapeHtml_(tk.hisNote) + ')' : '') +
      '<br>- Cập nhật danh mục, giá thầu, ánh xạ BHYT: ' + escapeHtml_(tk.catalogUpdate || '') +
      '<br>- Kiểm kê, kiểm nhập phát sinh: ' + escapeHtml_(tk.inventoryNote || 'Không'), tk.issues, tk.solution) +

    '<tr class="dept-row"><td>5</td><td colspan="3">Nhà thuốc bệnh viện (Người báo cáo: ' + escapeHtml_(nt.reporter || '') + ') — Thời gian báo cáo: 1 phút</td></tr>' +
    rowHtml('', '<b>1. Bán lẻ & Tư vấn:</b> ' + chk(nt.customerFeedback, 'Không có góp ý') + ' Không góp ý &nbsp; ' + chk(nt.customerFeedback, 'Có góp ý') + ' Có góp ý' + (nt.feedbackDetail ? ' (' + escapeHtml_(nt.feedbackDetail) + ')' : '') +
      '<br>- Mặt hàng hết/cần bổ sung gấp: ' + escapeHtml_(nt.urgentItems || 'Không') +
      '<br>- Mặt hàng cận hạn (&lt;6 tháng): ' + escapeHtml_(nt.nearExpiryItems || 'Không') +
      '<br>- Hóa đơn điện tử & kiểm kê tiền – hàng: ' + chk(nt.invoiceStatus, 'Đầy đủ, khớp') + ' Đầy đủ, khớp &nbsp; ' + chk(nt.invoiceStatus, 'Vướng mắc') + ' Vướng mắc' + (nt.invoiceNote ? ' (' + escapeHtml_(nt.invoiceNote) + ')' : ''), nt.issues, nt.solution) +

    '<tr class="dept-row"><td>6</td><td colspan="3">Thực hiện 5S (Người báo cáo: ' + escapeHtml_(f5s.reporter || '') + ') — Thời gian báo cáo: 1 phút</td></tr>' +
    rowHtml('', '- Kết quả kiểm tra 5S chung: ' + chk(f5s.result, 'Đạt') + ' Đạt &nbsp; ' + chk(f5s.result, 'Cần nhắc nhở') + ' Cần nhắc nhở' + (f5s.remindTarget ? ' (Khu vực/DS: ' + escapeHtml_(f5s.remindTarget) + ')' : ''), f5s.issues, f5s.solution) +

    '<tr class="dept-row"><td>7</td><td colspan="3">Công tác truyền thông (Người báo cáo: ' + escapeHtml_(tt.reporter || '') + ') — Thời gian báo cáo: 1 phút</td></tr>' +
    rowHtml('', '- Số bài đã đăng (Facebook/Website): <b>' + escapeHtml_(tt.postCount || '0') + '</b> bài (Chủ đề: ' + escapeHtml_(tt.topics || '') + ')' +
      '<br>- Tiến độ lịch phân công: ' + chk(tt.scheduleStatus, 'Đúng tiến độ') + ' Đúng tiến độ &nbsp; ' + chk(tt.scheduleStatus, 'Chậm/Chưa đăng') + ' Chậm/Chưa đăng' + (tt.delayReason ? ' (Lý do: ' + escapeHtml_(tt.delayReason) + ')' : '') +
      '<br>- Kế hoạch kỳ tới / Đề xuất: ' + escapeHtml_(tt.nextPlan || ''), tt.issues, tt.solution) +
    '</table>' +

    '<table>' +
    '<tr class="sec-hdr"><td><b>B. TRIỂN KHAI CHỈ THỊ, NGHỊ QUYẾT CẤP TRÊN</b></td><td style="width:90px;text-align:right"><i>5 phút</i></td></tr>' +
    '<tr><td colspan="2">' + (escapeHtml_(partB || 'Không có').replace(/\n/g, '<br>')) + '</td></tr>' +
    '<tr class="sec-hdr"><td><b>C. Ý KIẾN ĐỀ XUẤT CÁC DƯỢC SĨ</b></td><td style="text-align:right"><i>3 phút</i></td></tr>' +
    '<tr><td colspan="2">' + (escapeHtml_(partC || 'Không có').replace(/\n/g, '<br>')) + '</td></tr>' +
    '<tr class="sec-hdr"><td><b>PHẦN III. KẾT LUẬN</b></td><td style="text-align:right"><i>3 phút</i></td></tr>' +
    '<tr><td colspan="2"><b>1. KẾT LUẬN CHUNG:</b><br>' + (escapeHtml_(concl.general || '').replace(/\n/g, '<br>')) + '</td></tr>' +
    '<tr><td colspan="2"><b>2. KHEN THƯỞNG:</b><br>' + (escapeHtml_(concl.rewards || 'Không có').replace(/\n/g, '<br>')) + '</td></tr>' +
    '<tr><td colspan="2"><b>3. VI PHẠM:</b><br>' + (escapeHtml_(concl.violations || 'Không có').replace(/\n/g, '<br>')) + '</td></tr>' +
    '</table>' +

    '<table class="noborder" style="margin-top:16px"><tr>' +
    '<td style="width:50%;text-align:center"><b>Thư ký</b><br><i>(Ký, ghi rõ họ tên)</i><br><br><br><br><b>' + escapeHtml_(adm.secretaryName || briefing.secretaryName) + '</b></td>' +
    '<td style="width:50%;text-align:center"><b>Chủ trì</b><br><i>(Đã ký xác thực điện tử lúc ' + escapeHtml_(sigMeta.signedAtDisplay || '') + ')</i>' +
    '<div style="text-align:center;margin:4px 0"><img class="sig-img" src="' + sigDataUrl + '" alt="Chữ ký Chủ trì" style="height:105px;max-width:300px;width:auto;"/></div>' +
    '<b>' + escapeHtml_(sigMeta.signedBy || adm.chairName || briefing.chairName) + '</b></td>' +
    '</tr></table>' +
    '</body></html>';

  return html;
}

// ==========================================
// AI
// ==========================================
function handleAIRequest(userQuestion, chatHistory, ss, aiUser) {
  try {
    var taskData = ss.getSheetByName(SHEET_DATA).getDataRange().getValues();
    var minimalContext = "VIỆC TỒN ĐỌNG:\n";
    var count = 0;
    for (var i = 1; i < taskData.length; i++) {
      var row = taskData[i];
      if (row[2] !== 'Done') {
        var effectiveDl = row[9] || row[4];
        var dl = effectiveDl ? formatDateVN(new Date(effectiveDl)) : "Không hạn";
        minimalContext += "- " + row[1] + " (NV: " + row[7] + ", Hạn: " + dl + ", Trạng thái: " + row[2] + ")\n";
        count++; if (count > 40) break;
      }
    }

    var isAdmin = aiUser && String(aiUser.role || '').trim() === 'Admin';
    var emailInstruction = isAdmin
      ? " Nếu gửi nhắc nhở, trả JSON: {\"action\": \"SEND_EMAIL\", \"target_name\": \"...\", \"task_names\": \"...\", \"reason\": \"...\"}."
      : " Không tự ý trả lệnh JSON gửi email.";

    var systemPrompt = "Bạn là Lily, trợ lý Khoa Dược. Dữ liệu: " + minimalContext + "." + emailInstruction;
    var fullPrompt = systemPrompt + "\nLỊCH SỬ:\n" + chatHistory + "\nUser: " + userQuestion;

    var url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + API_KEY;
    var payload = { "contents": [{ "parts": [{ "text": fullPrompt }] }] };
    var response = UrlFetchApp.fetch(url, {
      "method": "post", "contentType": "application/json",
      "payload": JSON.stringify(payload), "muteHttpExceptions": true
    });

    if (response.getResponseCode() !== 200) {
      logSystem("ERROR", "Lỗi Gemini API: " + response.getContentText());
      return responseJSON({ status: 'success', answer: "AI đang bận hoặc có lỗi kết nối mạng. Vui lòng thử lại sau." });
    }

    var json = JSON.parse(response.getContentText());
    if (!json.candidates) return responseJSON({ status: 'success', answer: "AI không thể tạo câu trả lời." });
    var aiText = json.candidates[0].content.parts[0].text.trim();

    var cleanJson = aiText.replace(/```json/g, "").replace(/```/g, "").trim();
    if (cleanJson.startsWith("{") && cleanJson.includes("SEND_EMAIL")) {
      if (!isAdmin) {
        return responseJSON({ status: 'success', answer: "⚠️ Chỉ Admin mới có quyền gửi email nhắc việc qua Lily AI." });
      }
      try {
        var cmd = JSON.parse(cleanJson);
        return responseJSON({ status: 'success', answer: executeAISendEmail(cmd.target_name, cmd.task_names, cmd.reason, ss) });
      } catch (e) { }
    }
    return responseJSON({ status: 'success', answer: aiText });
  } catch (e) {
    return responseJSON({ status: 'success', answer: "Lỗi nội bộ AI: " + e.toString() });
  }
}

function executeAISendEmail(targetName, taskNames, reason, ss) {
  var emails = getEmailMap(ss);
  if (!emails[targetName]) return "⚠️ Không tìm thấy email của " + targetName;
  try {
    MailApp.sendEmail({
      to: emails[targetName], subject: "[Lily AI] Nhắc nhở",
      htmlBody: "<p>Chào " + escapeHtml_(targetName) + ",</p><p>Check: <b>" + escapeHtml_(taskNames) + "</b>.</p><p>Lý do: " + escapeHtml_(reason) + "</p>"
    });
    return "✅ Đã gửi mail nhắc " + targetName + ".";
  } catch (e) { return "Lỗi gửi mail."; }
}

// ==========================================
// AUTO CHECK DEADLINES (Time-based trigger)
// ==========================================
function autoCheckDeadlines() {
  try {
    var ss = getSS();
    var sheet = ss.getSheetByName(SHEET_DATA);
    var data = sheet.getDataRange().getValues();
    var emails = getEmailMap(ss);

    var today = new Date(); today.setHours(0, 0, 0, 0);
    var userTasksMap = {};

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (row[2] !== 'Done' && row[2] !== 'Waiting') {
        var assignees = String(row[7]).split(',');
        assignees.forEach(function (person) {
          var name = person.trim();
          if (!name) return;
          if (!userTasksMap[name]) userTasksMap[name] = [];

          var effectiveDl = row[9] || row[4];
          var deadlineDate = effectiveDl ? new Date(effectiveDl) : null;
          var daysLeft = 999;
          var category = 1;

          if (deadlineDate && !isNaN(deadlineDate.getTime())) {
            deadlineDate.setHours(0, 0, 0, 0);
            var diffTime = deadlineDate.getTime() - today.getTime();
            daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) category = 2;
            else if (daysLeft <= 1) category = 0;
            else category = 1;
          }

          userTasksMap[name].push({
            taskName: row[1],
            deadline: (effectiveDl && deadlineDate && !isNaN(deadlineDate.getTime())) ? formatDateVN(deadlineDate) : "Không hạn",
            daysLeft: daysLeft, category: category, priority: row[3]
          });
        });
      }
    }

    var countEmails = 0;
    for (var userName in userTasksMap) {
      var userEmail = emails[userName];
      var tasks = userTasksMap[userName];
      if (userEmail && tasks.length > 0) {
        tasks.sort(function (a, b) {
          if (a.category !== b.category) return a.category - b.category;
          return a.daysLeft - b.daysLeft;
        });
        sendDailyReportEmail(userEmail, userName, tasks);
        countEmails++;
      }
    }
    logSystem("AUTO_RUN", "Đã gửi báo cáo cho " + countEmails + " nhân viên.");
  } catch (e) { logSystem("ERROR", "Auto Check Failed: " + e.toString()); }
}

function sendDailyReportEmail(email, name, tasks) {
  var rowsHtml = "";
  tasks.forEach(function (t) {
    var rowStyle = "", statusText = "";
    if (t.category === 2) {
      rowStyle = "color: #6f42c1; font-style: italic;"; statusText = "Quá hạn " + Math.abs(t.daysLeft) + " ngày";
    } else if (t.category === 0) {
      rowStyle = "color: #dc3545; font-weight: bold;"; statusText = t.daysLeft === 0 ? "Hạn hôm nay" : "Còn 1 ngày";
    } else {
      rowStyle = "color: #333;"; statusText = "Còn " + t.daysLeft + " ngày";
    }
    if (t.deadline === "Không hạn") statusText = "----";
    rowsHtml += "<tr style=\"border-bottom: 1px solid #eee;\">" +
      "<td style=\"padding:10px; " + rowStyle + "\">" + escapeHtml_(t.taskName) + "</td>" +
      "<td style=\"padding:10px; text-align:center;\">" + escapeHtml_(t.deadline) + "</td>" +
      "<td style=\"padding:10px; text-align:center; " + rowStyle + "\">" + escapeHtml_(statusText) + "</td></tr>";
  });

  var htmlBody =
    "<div style=\"font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #ddd;border-radius:8px;\">" +
    "<div style=\"background-color:#2c3e50;padding:15px;color:white;text-align:center;border-radius:8px 8px 0 0;\">" +
    "<h3 style=\"margin:0;\">NHẮC VIỆC HÀNG NGÀY</h3><p style=\"margin:5px 0 0;font-size:14px;\">Xin chào, " + escapeHtml_(name) + "</p></div>" +
    "<div style=\"padding:20px;\"><p>Danh sách công việc tồn đọng ngày " + formatDateVN(new Date()) + ":</p>" +
    "<table style=\"width:100%;border-collapse:collapse;font-size:14px;\">" +
    "<thead><tr style=\"background-color:#f8f9fa;color:#666;\">" +
    "<th style=\"padding:10px;text-align:left;\">Công việc</th>" +
    "<th style=\"padding:10px;\">Deadline</th>" +
    "<th style=\"padding:10px;\">Tình trạng</th></tr></thead>" +
    "<tbody>" + rowsHtml + "</tbody></table>" +
    "<p style=\"margin-top:20px;font-size:12px;color:#999;text-align:center;\">(Đỏ: Gấp | Tím: Quá hạn - Xếp cuối)</p>" +
    "</div></div>";

  MailApp.sendEmail({
    to: email,
    subject: "[DeepMed] Nhắc việc ngày " + formatDateVN(new Date()),
    htmlBody: htmlBody
  });
}

// ==========================================
// HELPERS
// ==========================================
function sendNotificationEmail(ss, assigneesStr, subject, htmlBody) {
  var emails = getEmailMap(ss);
  assigneesStr.split(',').forEach(function (name) {
    if (emails[name.trim()]) {
      try { MailApp.sendEmail({ to: emails[name.trim()], subject: subject, htmlBody: htmlBody }); } catch (e) { }
    }
  });
}

function getAdminEmails(ss) {
  var data = ss.getSheetByName(SHEET_STAFF).getDataRange().getValues();
  var admins = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][3]).trim() === 'Admin' && data[i][4]) admins.push(data[i][4]);
  }
  return admins.join(',');
}

function splitNameAndPosition_(rawName, explicitPosition) {
  var raw = String(rawName || '').trim();
  var pos = String(explicitPosition || '').trim();
  if (!raw) return { name: '', position: pos };
  var match = raw.match(/^(.*?)\s+[-–]\s+(.+)$/);
  if (match) {
    return {
      name: match[1].replace(/\s+/g, ' ').trim(),
      position: pos || match[2].replace(/\s+/g, ' ').trim()
    };
  }
  return {
    name: raw.replace(/\s+/g, ' ').trim(),
    position: pos
  };
}

function ensureUsersSheetStructure_(ss) {
  var sheet = ss.getSheetByName(SHEET_STAFF);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_STAFF);
    sheet.appendRow(['Tên đăng nhập', 'Mã PIN', 'Họ và tên', 'Quyền', 'Email', 'Chức vụ', 'Chữ ký', 'Tổ']);
    sheet.getRange(1, 1, 1, 8).setFontWeight('bold');
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Tên đăng nhập', 'Mã PIN', 'Họ và tên', 'Quyền', 'Email', 'Chức vụ', 'Chữ ký', 'Tổ']);
  } else {
    var col6Header = String(sheet.getRange(1, 6).getValue() || '').trim();
    if (!col6Header) {
      sheet.getRange(1, 6).setValue('Chức vụ').setFontWeight('bold');
    }
    var col7Header = String(sheet.getRange(1, 7).getValue() || '').trim();
    if (!col7Header) {
      sheet.getRange(1, 7).setValue('Chữ ký').setFontWeight('bold');
    }
    var col8Header = String(sheet.getRange(1, 8).getValue() || '').trim();
    if (!col8Header) {
      sheet.getRange(1, 8).setValue('Tổ').setFontWeight('bold');
    }
  }
  return sheet;
}

function parseUserSignatureCell_(rawCell) {
  if (!rawCell) return null;
  var parsed = parseJsonSafe_(rawCell, null);
  if (parsed && (parsed.fileId || parsed.fileUrl || parsed.dataUrl)) {
    return parsed;
  }
  return null;
}

function loadSignatureDataUrlFromDrive_(fileId) {
  if (!fileId) return '';
  try {
    var file = DriveApp.getFileById(String(fileId).trim());
    var blob = file.getBlob();
    var mime = blob.getContentType() || 'image/png';
    var b64 = Utilities.base64Encode(blob.getBytes());
    return 'data:' + mime + ';base64,' + b64;
  } catch (e) {
    return '';
  }
}

function saveUserSignatureToDrive_(username, sigDataUrl, previousCellVal) {
  if (!/^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i.test(sigDataUrl)) {
    throw new Error('Ảnh chữ ký không đúng định dạng PNG/JPG hợp lệ!');
  }
  var prevMeta = parseUserSignatureCell_(previousCellVal);
  if (prevMeta && prevMeta.fileId) {
    try { DriveApp.getFileById(prevMeta.fileId).setTrashed(true); } catch (e) { }
  }

  var rootFolder = getOrCreateFolder_(null, "BienBanGiaoBan_KhoaDuoc");
  var sigFolder = getOrCreateFolder_(rootFolder, "ChuKy_ThanhVien");
  var base64Part = sigDataUrl.split(',')[1];
  var sigMime = sigDataUrl.indexOf('image/jpeg') > -1 ? 'image/jpeg' : 'image/png';
  var sigExt = sigMime === 'image/jpeg' ? 'jpg' : 'png';
  var safeUser = String(username || 'admin').replace(/[^a-zA-Z0-9._-]/g, '_');
  var sigBlob = Utilities.newBlob(Utilities.base64Decode(base64Part), sigMime, "ChuKy_Admin_" + safeUser + "." + sigExt);
  var sigFile = sigFolder.createFile(sigBlob);
  sigFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var nowIso = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");
  var meta = {
    fileId: sigFile.getId(),
    fileUrl: sigFile.getUrl(),
    updatedAt: nowIso
  };
  if (sigDataUrl.length <= 35000) {
    meta.dataUrl = sigDataUrl;
  }
  return meta;
}

function getUserSavedSignature_(ss, username) {
  if (!username) return null;
  var sheet = ensureUsersSheetStructure_(ss);
  if (sheet.getLastRow() <= 1) return null;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(sheet.getLastColumn(), 7)).getValues();
  var needle = String(username).trim().toLowerCase();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0] || '').trim().toLowerCase() === needle) {
      return parseUserSignatureCell_(values[i][6]);
    }
  }
  return null;
}

function saveMySignature_(ss, postData, sigOwner) {
  var sheet = ensureUsersSheetStructure_(ss);
  var sigDataUrl = String(postData.signatureDataUrl || '').trim();
  var values = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(sheet.getLastColumn(), 7)).getValues();
  var needle = String(sigOwner.username || '').trim().toLowerCase();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0] || '').trim().toLowerCase() === needle) {
      var meta = saveUserSignatureToDrive_(values[i][0], sigDataUrl, values[i][6]);
      sheet.getRange(i + 1, 7).setValue(JSON.stringify(meta));
      if (!meta.dataUrl && meta.fileId) {
        meta.dataUrl = sigDataUrl;
      }
      logSystem('INFO', sigOwner.name + ' đã cập nhật chữ ký Admin mặc định.');
      return responseJSON({
        status: 'success',
        message: 'Đã lưu chữ ký mặc định lên hệ thống!',
        signature: meta
      });
    }
  }
  return responseJSON({ status: 'error', message: 'Không tìm thấy tài khoản trong sheet Users!' });
}

function deleteMySignature_(ss, sigDeleter) {
  var sheet = ensureUsersSheetStructure_(ss);
  var values = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(sheet.getLastColumn(), 7)).getValues();
  var needle = String(sigDeleter.username || '').trim().toLowerCase();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0] || '').trim().toLowerCase() === needle) {
      var prevMeta = parseUserSignatureCell_(values[i][6]);
      if (prevMeta && prevMeta.fileId) {
        try { DriveApp.getFileById(prevMeta.fileId).setTrashed(true); } catch (e) { }
      }
      sheet.getRange(i + 1, 7).setValue('');
      logSystem('INFO', sigDeleter.name + ' đã xóa chữ ký mặc định.');
      return responseJSON({ status: 'success', message: 'Đã xóa chữ ký mặc định!' });
    }
  }
  return responseJSON({ status: 'error', message: 'Không tìm thấy tài khoản!' });
}

function readStaffDirectory_(ss) {
  var sheet = ensureUsersSheetStructure_(ss);
  if (sheet.getLastRow() <= 1) return responseJSON({ status: 'success', data: [] });
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(sheet.getLastColumn(), 8)).getValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    var parsed = splitNameAndPosition_(values[i][2], values[i][5]);
    if (!parsed.name) continue;
    var grpStr = String(values[i][7] || '').trim();
    var groups = grpStr ? grpStr.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    list.push({
      name: parsed.name,
      position: parsed.position,
      role: String(values[i][3] || 'User').trim(),
      groups: groups
    });
  }
  return responseJSON({ status: 'success', data: list });
}

function readUsersAdmin_(ss) {
  var sheet = ensureUsersSheetStructure_(ss);
  if (sheet.getLastRow() <= 1) return responseJSON({ status: 'success', data: [] });
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(sheet.getLastColumn(), 8)).getValues();
  var users = [];
  for (var i = 0; i < values.length; i++) {
    if (!values[i][0] && !values[i][2]) continue;
    var parsed = splitNameAndPosition_(values[i][2], values[i][5]);
    var sigMeta = parseUserSignatureCell_(values[i][6]);
    var grpStr = String(values[i][7] || '').trim();
    var groups = grpStr ? grpStr.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    users.push({
      username: String(values[i][0] || '').trim(),
      name: parsed.name,
      position: parsed.position,
      role: String(values[i][3] || 'User').trim(),
      email: String(values[i][4] || '').trim(),
      groups: groups,
      hasSignature: !!sigMeta,
      signatureFileUrl: sigMeta ? (sigMeta.fileUrl || '') : '',
      signatureDataUrl: sigMeta ? (sigMeta.dataUrl || '') : ''
    });
  }
  return responseJSON({ status: 'success', data: users });
}

function normalizeGroupsInput_(rawGroups) {
  var arr = Array.isArray(rawGroups)
    ? rawGroups
    : String(rawGroups || '').split(/[,;\n]+/);
  var seen = {};
  var out = [];
  for (var i = 0; i < arr.length; i++) {
    var g = String(arr[i] || '').trim();
    if (!g) continue;
    var key = g.toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      out.push(g);
    }
  }
  return out;
}

function addUserAdmin_(ss, postData, creator) {
  var sheet = ensureUsersSheetStructure_(ss);
  var username = String(postData.newUsername || postData.userUsername || '').trim();
  var pin = String(postData.pin || '').trim();
  var parsed = splitNameAndPosition_(postData.name, postData.position);
  var role = String(postData.role || 'User').trim() === 'Admin' ? 'Admin' : 'User';
  var email = String(postData.email || '').trim();
  var groupsArr = normalizeGroupsInput_(postData.groups);
  var groupsStr = groupsArr.join(', ');

  if (!username || !pin || !parsed.name) {
    return responseJSON({ status: 'error', message: 'Vui lòng nhập đầy đủ Tên đăng nhập, Mã PIN và Họ và tên!' });
  }

  var data = sheet.getDataRange().getValues();
  var needle = username.toLowerCase();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0] || '').trim().toLowerCase() === needle) {
      return responseJSON({ status: 'error', message: 'Tên đăng nhập "' + username + '" đã tồn tại!' });
    }
  }

  var sigCellVal = '';
  var sigMeta = null;
  if (postData.signatureDataUrl) {
    sigMeta = saveUserSignatureToDrive_(username, String(postData.signatureDataUrl).trim(), '');
    sigCellVal = JSON.stringify(sigMeta);
  }

  sheet.appendRow([username, pin, parsed.name, role, email, parsed.position, sigCellVal, groupsStr]);
  if (groupsArr.length > 0) {
    syncUserGroupsToGroupsSheet_(ss, parsed.name, groupsArr);
  }
  logSystem('INFO', (creator ? creator.name : 'Admin') + ' đã thêm thành viên: ' + parsed.name + ' (' + username + ')');
  return responseJSON({
    status: 'success',
    message: 'Đã thêm thành viên "' + parsed.name + '"!',
    user: {
      username: username,
      name: parsed.name,
      position: parsed.position,
      role: role,
      email: email,
      groups: groupsArr,
      hasSignature: !!sigMeta,
      signatureFileUrl: sigMeta ? (sigMeta.fileUrl || '') : ''
    }
  });
}

function updateUserAdmin_(ss, postData, updater) {
  var sheet = ensureUsersSheetStructure_(ss);
  var originalUsername = String(postData.originalUsername || postData.userUsername || '').trim();
  var newUsername = String(postData.newUsername || originalUsername).trim();
  var parsed = splitNameAndPosition_(postData.name, postData.position);
  var role = String(postData.role || 'User').trim() === 'Admin' ? 'Admin' : 'User';
  var email = String(postData.email || '').trim();
  var newPin = String(postData.pin || '').trim();
  var hasGroupsUpdate = postData.groups !== undefined;
  var groupsArr = hasGroupsUpdate ? normalizeGroupsInput_(postData.groups) : null;

  if (!originalUsername || !newUsername || !parsed.name) {
    return responseJSON({ status: 'error', message: 'Thiếu thông tin Tên đăng nhập hoặc Họ tên!' });
  }

  var data = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(sheet.getLastColumn(), 8)).getValues();
  var targetRow = -1;
  var existingSigCell = '';
  var existingGroupsCell = '';
  var origNeedle = originalUsername.toLowerCase();
  var newNeedle = newUsername.toLowerCase();

  for (var i = 1; i < data.length; i++) {
    var rowUser = String(data[i][0] || '').trim().toLowerCase();
    if (rowUser === origNeedle) {
      targetRow = i + 1;
      existingSigCell = data[i][6];
      existingGroupsCell = data[i][7];
    } else if (rowUser === newNeedle) {
      return responseJSON({ status: 'error', message: 'Tên đăng nhập "' + newUsername + '" đã được dùng bởi người khác!' });
    }
  }

  if (targetRow < 2) {
    return responseJSON({ status: 'error', message: 'Không tìm thấy thành viên cần sửa!' });
  }

  sheet.getRange(targetRow, 1).setValue(newUsername);
  if (newPin) {
    sheet.getRange(targetRow, 2).setValue(newPin);
  }
  sheet.getRange(targetRow, 3).setValue(parsed.name);
  sheet.getRange(targetRow, 4).setValue(role);
  sheet.getRange(targetRow, 5).setValue(email);
  sheet.getRange(targetRow, 6).setValue(parsed.position);

  var finalGroups = hasGroupsUpdate ? groupsArr : normalizeGroupsInput_(existingGroupsCell);
  if (hasGroupsUpdate) {
    sheet.getRange(targetRow, 8).setValue(finalGroups.join(', '));
    syncUserGroupsToGroupsSheet_(ss, parsed.name, finalGroups);
  }

  var sigMeta = parseUserSignatureCell_(existingSigCell);
  if (postData.clearSignature) {
    if (sigMeta && sigMeta.fileId) {
      try { DriveApp.getFileById(sigMeta.fileId).setTrashed(true); } catch (e) { }
    }
    sheet.getRange(targetRow, 7).setValue('');
    sigMeta = null;
  } else if (postData.signatureDataUrl) {
    sigMeta = saveUserSignatureToDrive_(newUsername, String(postData.signatureDataUrl).trim(), existingSigCell);
    sheet.getRange(targetRow, 7).setValue(JSON.stringify(sigMeta));
  }

  logSystem('INFO', (updater ? updater.name : 'Admin') + ' đã cập nhật thành viên: ' + parsed.name + ' (' + newUsername + ')');
  return responseJSON({
    status: 'success',
    message: 'Đã cập nhật thông tin "' + parsed.name + '"!',
    user: {
      username: newUsername,
      name: parsed.name,
      position: parsed.position,
      role: role,
      email: email,
      groups: finalGroups,
      hasSignature: !!sigMeta,
      signatureFileUrl: sigMeta ? (sigMeta.fileUrl || '') : ''
    }
  });
}

function deleteUserAdmin_(ss, postData, deleter) {
  var sheet = ensureUsersSheetStructure_(ss);
  var targetUsername = String(postData.targetUsername || '').trim();
  if (!targetUsername) {
    return responseJSON({ status: 'error', message: 'Thiếu tên đăng nhập cần xóa!' });
  }
  if (deleter && String(deleter.username || '').trim().toLowerCase() === targetUsername.toLowerCase()) {
    return responseJSON({ status: 'error', message: 'Không thể tự xóa tài khoản Admin đang đăng nhập!' });
  }

  var data = sheet.getDataRange().getValues();
  var needle = targetUsername.toLowerCase();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0] || '').trim().toLowerCase() === needle) {
      var deletedName = splitNameAndPosition_(data[i][2], data[i][5]).name;
      sheet.deleteRow(i + 1);
      logSystem('INFO', (deleter ? deleter.name : 'Admin') + ' đã xóa thành viên: ' + deletedName + ' (' + targetUsername + ')');
      return responseJSON({ status: 'success', message: 'Đã xóa thành viên "' + deletedName + '"!' });
    }
  }
  return responseJSON({ status: 'error', message: 'Không tìm thấy thành viên cần xóa!' });
}

function getEmailMap(ss) {
  var data = ss.getSheetByName(SHEET_STAFF).getDataRange().getValues();
  var emails = {};
  for (var k = 1; k < data.length; k++) {
    if (data[k][2] && data[k][4]) {
      var rawName = String(data[k][2]).trim();
      var email = String(data[k][4]).trim();
      var parsed = splitNameAndPosition_(rawName, data[k][5]);
      if (parsed.name) emails[parsed.name] = email;
      emails[rawName] = email;
    }
  }
  return emails;
}

function getUserRecordByUsername_(ss, username) {
  if (!username) return null;
  var data = ss.getSheetByName(SHEET_STAFF).getDataRange().getValues();
  var needle = String(username).trim().toLowerCase();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim().toLowerCase() === needle) {
      return {
        username: data[i][0],
        name: data[i][2],
        role: String(data[i][3] || '').trim(),
        email: data[i][4]
      };
    }
  }
  return null;
}

function getSessionUser_(postData) {
  if (!postData || !postData.token) return null;
  var cached = CacheService.getScriptCache().get("session_" + String(postData.token));
  if (!cached) return null;
  try {
    var user = JSON.parse(cached);
    if (postData.username && String(user.username).trim().toLowerCase() !== String(postData.username).trim().toLowerCase()) {
      return null;
    }
    return user;
  } catch (e) {
    return null;
  }
}

function isAdminRole_(role) {
  var r = String(role || '').trim().toLowerCase();
  return r === 'admin' || r.indexOf('admin') !== -1;
}

function isAdminRequest_(ss, postData) {
  var user = getSessionUser_(postData);
  return !!user && isAdminRole_(user.role);
}

function requireAdminSession_(postData, deniedMsg) {
  var user = getSessionUser_(postData);
  if (!user) {
    return {
      error: responseJSON({
        status: 'error',
        sessionExpired: true,
        message: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại!'
      })
    };
  }
  if (!isAdminRole_(user.role)) {
    return { error: responseJSON({ status: 'error', message: deniedMsg || '⛔ Chỉ Admin mới có quyền thực hiện thao tác này!' }) };
  }
  return { user: user };
}

function isUserIdentityRequest_(postData) {
  var user = getSessionUser_(postData);
  return !!user && String(user.name || '').trim() === String(postData && postData.user_fullname || '').trim();
}

function isAssignedTo_(assigneesStr, fullName, ss) {
  var needle = splitNameAndPosition_(fullName).name.toLowerCase();
  if (!needle) return false;
  var parts = String(assigneesStr || '')
    .split(',')
    .map(function (name) { return splitNameAndPosition_(name).name.toLowerCase(); })
    .filter(Boolean);
  if (parts.indexOf(needle) !== -1) return true;
  // Hỗ trợ khớp hậu tố khi dữ liệu sheet viết ngắn tên (ví dụ "Mạnh Toàn" vs "Kiều Mạnh Toàn")
  return parts.some(function (raw) {
    return needle.endsWith(' ' + raw);
  });
}

function parseValidDate_(value) {
  if (!value) return null;
  var date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

function escapeHtml_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readSheetData(sheetName) {
  var ss = getSS();
  var s = ss.getSheetByName(sheetName);
  if (!s || s.getLastRow() <= 1) return responseJSON({ status: 'success', data: [] });

  var numCols = sheetName === SHEET_DATA ? Math.max(s.getLastColumn(), 15) : Math.max(s.getLastColumn(), 1);
  var data = s.getRange(2, 1, s.getLastRow() - 1, numCols).getValues();

  if (sheetName === SHEET_DATA) {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    for (var i = 0; i < data.length; i++) {
      if (data[i][2] === 'Todo' && data[i][6] && new Date(data[i][6]) < today) {
        data[i][2] = 'Doing';
      }
    }
  }
  return responseJSON({ status: 'success', data: data });
}

function findRowById_(sheet, id) {
  if (!sheet || !id || sheet.getLastRow() <= 1) return -1;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  var needle = String(id).trim();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === needle) return i + 2;
  }
  return -1;
}

function logSystem(type, message) {
  try {
    var ss = getSS();
    var sheet = ss.getSheetByName(SHEET_LOGS);
    if (!sheet) { sheet = ss.insertSheet(SHEET_LOGS); sheet.appendRow(["Timestamp", "Type", "Message"]); }
    sheet.appendRow([new Date(), type, message]);
  } catch (e) { Logger.log(e); }
}

function formatDateVN(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "dd/MM/yyyy");
}

function responseJSON(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

// ==========================================
// CẤP QUYỀN (Chạy thủ công 1 lần sau deploy)
// ==========================================
function xinQuyenDrive() {
  DriveApp.getFiles();
  MailApp.getRemainingDailyQuota();
  CalendarApp.getDefaultCalendar();
  console.log("Đã cấp quyền thành công!");
}

function kichHoatQuyenAI() {
  UrlFetchApp.fetch("https://www.google.com");
  console.log("Đã cấp quyền Internet thành công!");
}

// ==========================================
// UPLOAD HELPER & PHÂN NHÓM (CÁC TỔ) & PHỤ LỤC GIAO VIỆC CHUNG
// ==========================================
function uploadFilesToDriveFolder_(filesArr, folderName) {
  var uploaded = [];
  if (!Array.isArray(filesArr) || filesArr.length === 0) return uploaded;
  var folder = getOrCreateFolder_(null, folderName || "PhuLucGiaoViec_KhoaDuoc");
  for (var i = 0; i < filesArr.length; i++) {
    var f = filesArr[i];
    if (!f || !f.fileData) continue;
    var encoded = String(f.fileData).indexOf(',') > -1 ? String(f.fileData).split(',')[1] : String(f.fileData);
    var decoded = Utilities.base64Decode(encoded);
    var safeName = String(f.fileName || ('TaiLieu_' + (i + 1))).trim();
    var mime = String(f.mimeType || 'application/octet-stream').trim();
    var blob = Utilities.newBlob(decoded, mime, safeName);
    var created = folder.createFile(blob);
    created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    uploaded.push({
      fileId: created.getId(),
      name: safeName,
      mimeType: mime,
      size: Number(f.size || 0),
      url: created.getUrl()
    });
  }
  return uploaded;
}

function stripTonesGas_(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function ensureGroupsSheetStructure_(ss) {
  var sheet = ss.getSheetByName(SHEET_GROUPS);
  var nowIso = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_GROUPS);
    sheet.appendRow(GROUP_HEADERS);
    sheet.getRange(1, 1, 1, GROUP_HEADERS.length).setFontWeight('bold');
    for (var i = 0; i < DEFAULT_CANONICAL_GROUPS_.length; i++) {
      var g = DEFAULT_CANONICAL_GROUPS_[i];
      sheet.appendRow([g.id, g.name, g.leader, g.members.join(', '), g.description, nowIso]);
    }
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(GROUP_HEADERS);
    sheet.getRange(1, 1, 1, GROUP_HEADERS.length).setFontWeight('bold');
  }
  if (sheet.getLastRow() === 1) {
    for (var j = 0; j < DEFAULT_CANONICAL_GROUPS_.length; j++) {
      var g2 = DEFAULT_CANONICAL_GROUPS_[j];
      sheet.appendRow([g2.id, g2.name, g2.leader, g2.members.join(', '), g2.description, nowIso]);
    }
  }
  return sheet;
}

function rowToGroupObj_(row) {
  var membersStr = String(row[3] || '').trim();
  var members = membersStr ? membersStr.split(',').map(function (s) { return splitNameAndPosition_(s).name; }).filter(Boolean) : [];
  return {
    id: String(row[0] || '').trim(),
    name: String(row[1] || '').trim(),
    leader: splitNameAndPosition_(row[2]).name,
    members: members,
    description: String(row[4] || '').trim(),
    updatedAt: row[5] ? String(row[5]) : ''
  };
}

function readGroups_(ss) {
  var sheet = ensureGroupsSheetStructure_(ss);
  if (sheet.getLastRow() <= 1) return responseJSON({ status: 'success', data: [] });
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, GROUP_HEADERS.length).getValues();
  var groups = [];
  for (var i = 0; i < values.length; i++) {
    if (!String(values[i][1] || '').trim()) continue;
    groups.push(rowToGroupObj_(values[i]));
  }
  return responseJSON({ status: 'success', data: groups });
}

function syncUserGroupsToGroupsSheet_(ss, memberName, memberGroups) {
  var cleanName = splitNameAndPosition_(memberName).name;
  if (!cleanName) return;
  var sheet = ensureGroupsSheetStructure_(ss);
  if (sheet.getLastRow() <= 1) return;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, GROUP_HEADERS.length).getValues();
  var wantedSet = {};
  for (var k = 0; k < memberGroups.length; k++) {
    wantedSet[stripTonesGas_(memberGroups[k])] = true;
  }
  var nowIso = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");
  for (var i = 0; i < values.length; i++) {
    var gName = String(values[i][1] || '').trim();
    if (!gName) continue;
    var gKey = stripTonesGas_(gName);
    var curMembers = String(values[i][3] || '').split(',').map(function (s) { return splitNameAndPosition_(s).name; }).filter(Boolean);
    var hasMember = curMembers.some(function (m) { return m.toLowerCase() === cleanName.toLowerCase(); });
    var shouldHave = !!wantedSet[gKey];
    if (shouldHave && !hasMember) {
      curMembers.push(cleanName);
      sheet.getRange(i + 2, 4).setValue(curMembers.join(', '));
      sheet.getRange(i + 2, 6).setValue(nowIso);
    } else if (!shouldHave && hasMember) {
      var filtered = curMembers.filter(function (m) { return m.toLowerCase() !== cleanName.toLowerCase(); });
      sheet.getRange(i + 2, 4).setValue(filtered.join(', '));
      sheet.getRange(i + 2, 6).setValue(nowIso);
    }
  }
}

function syncGroupMembersToUsers_(ss, groupName, oldGroupName, memberNames) {
  var userSheet = ensureUsersSheetStructure_(ss);
  if (userSheet.getLastRow() <= 1) return;
  var values = userSheet.getRange(2, 1, userSheet.getLastRow() - 1, Math.max(userSheet.getLastColumn(), 8)).getValues();
  var targetSet = {};
  for (var m = 0; m < memberNames.length; m++) {
    var mn = splitNameAndPosition_(memberNames[m]).name.toLowerCase();
    if (mn) targetSet[mn] = true;
  }
  var oldKey = oldGroupName ? stripTonesGas_(oldGroupName) : '';
  var newKey = stripTonesGas_(groupName);

  for (var i = 0; i < values.length; i++) {
    var uName = splitNameAndPosition_(values[i][2], values[i][5]).name.toLowerCase();
    if (!uName) continue;
    var curGroups = normalizeGroupsInput_(values[i][7]);
    var nextGroups = [];
    for (var g = 0; g < curGroups.length; g++) {
      var gk = stripTonesGas_(curGroups[g]);
      if (gk === newKey || (oldKey && gk === oldKey)) continue;
      nextGroups.push(curGroups[g]);
    }
    if (targetSet[uName]) {
      nextGroups.push(groupName);
    }
    var nextStr = nextGroups.join(', ');
    if (nextStr !== String(values[i][7] || '').trim()) {
      userSheet.getRange(i + 2, 8).setValue(nextStr);
    }
  }
}

function saveGroupAdmin_(ss, postData, editor) {
  var sheet = ensureGroupsSheetStructure_(ss);
  var id = String(postData.id || '').trim();
  var name = String(postData.name || '').replace(/\s+/g, ' ').trim();
  var leader = splitNameAndPosition_(postData.leader || '').name;
  var rawMembers = Array.isArray(postData.members)
    ? postData.members
    : String(postData.members || '').split(/[,;\n]+/);
  var members = [];
  var seenM = {};
  if (leader) {
    members.push(leader);
    seenM[leader.toLowerCase()] = true;
  }
  for (var i = 0; i < rawMembers.length; i++) {
    var mName = splitNameAndPosition_(rawMembers[i]).name;
    if (mName && !seenM[mName.toLowerCase()]) {
      seenM[mName.toLowerCase()] = true;
      members.push(mName);
    }
  }
  var description = String(postData.description || '').trim();
  if (!name) return responseJSON({ status: 'error', message: 'Vui lòng nhập tên tổ!' });

  var nowIso = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");
  var values = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, GROUP_HEADERS.length).getValues() : [];
  var targetRow = -1;
  var oldName = '';
  var newKey = stripTonesGas_(name);

  for (var r = 0; r < values.length; r++) {
    var rowId = String(values[r][0] || '').trim();
    var rowName = String(values[r][1] || '').trim();
    if (id && rowId === id) {
      targetRow = r + 2;
      oldName = rowName;
    } else if (stripTonesGas_(rowName) === newKey) {
      return responseJSON({ status: 'error', message: 'Tổ "' + name + '" đã tồn tại!' });
    }
  }

  if (targetRow >= 2) {
    sheet.getRange(targetRow, 2, 1, 5).setValues([[name, leader, members.join(', '), description, nowIso]]);
    // Nếu đổi tên tổ thì cập nhật đồng bộ tên tổ trên bảng Tasks
    if (oldName && stripTonesGas_(oldName) !== newKey) {
      var taskSheet = ss.getSheetByName(SHEET_DATA);
      if (taskSheet && taskSheet.getLastRow() > 1) {
        var tVals = taskSheet.getRange(2, 12, taskSheet.getLastRow() - 1, 1).getValues();
        for (var ti = 0; ti < tVals.length; ti++) {
          if (stripTonesGas_(tVals[ti][0]) === stripTonesGas_(oldName)) {
            taskSheet.getRange(ti + 2, 12).setValue(name);
          }
        }
      }
    }
  } else {
    id = 'GRP-' + Utilities.getUuid().slice(0, 6).toUpperCase();
    sheet.appendRow([id, name, leader, members.join(', '), description, nowIso]);
  }

  syncGroupMembersToUsers_(ss, name, oldName, members);
  logSystem('INFO', (editor ? editor.name : 'Admin') + ' đã lưu tổ: ' + name + ' (' + members.length + ' thành viên)');

  return responseJSON({
    status: 'success',
    message: 'Đã lưu phân nhóm "' + name + '"!',
    group: { id: id, name: name, leader: leader, members: members, description: description, updatedAt: nowIso }
  });
}

function deleteGroupAdmin_(ss, postData, deleter) {
  var sheet = ensureGroupsSheetStructure_(ss);
  var id = String(postData.id || '').trim();
  if (!id) return responseJSON({ status: 'error', message: 'Thiếu mã tổ cần xóa!' });
  var rowNum = findRowById_(sheet, id);
  if (rowNum < 2) return responseJSON({ status: 'error', message: 'Không tìm thấy tổ cần xóa!' });
  var oldName = String(sheet.getRange(rowNum, 2).getValue() || '').trim();
  sheet.deleteRow(rowNum);
  if (oldName) {
    syncGroupMembersToUsers_(ss, oldName, oldName, []);
  }
  logSystem('INFO', (deleter ? deleter.name : 'Admin') + ' đã xóa tổ: ' + oldName);
  return responseJSON({ status: 'success', message: 'Đã xóa tổ "' + oldName + '"!' });
}

function ensureAppendicesSheetStructure_(ss) {
  var sheet = ss.getSheetByName(SHEET_APPENDICES);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_APPENDICES);
    sheet.appendRow(APPENDIX_HEADERS);
    sheet.getRange(1, 1, 1, APPENDIX_HEADERS.length).setFontWeight('bold');
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(APPENDIX_HEADERS);
    sheet.getRange(1, 1, 1, APPENDIX_HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function rowToAppendixObj_(row) {
  var groupsRaw = String(row[2] || '').trim();
  var targetGroups = groupsRaw ? groupsRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];
  var files = parseJsonSafe_(row[6], []);
  return {
    id: String(row[0] || '').trim(),
    title: String(row[1] || '').trim(),
    targetGroups: targetGroups,
    dueDate: row[3] ? toIsoDateString_(row[3]) : '',
    status: String(row[4] || 'Active').trim(),
    description: String(row[5] || ''),
    files: Array.isArray(files) ? files : [],
    createdBy: String(row[7] || '').trim(),
    createdAt: row[8] ? String(row[8]) : '',
    updatedAt: row[9] ? String(row[9]) : ''
  };
}

function readAppendices_(ss) {
  var sheet = ensureAppendicesSheetStructure_(ss);
  if (sheet.getLastRow() <= 1) return responseJSON({ status: 'success', data: [] });
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, APPENDIX_HEADERS.length).getValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    if (!String(values[i][0] || '').trim() && !String(values[i][1] || '').trim()) continue;
    list.push(rowToAppendixObj_(values[i]));
  }
  list.sort(function (a, b) {
    return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
  });
  return responseJSON({ status: 'success', data: list });
}

function saveAppendixAdmin_(ss, postData, editor) {
  var sheet = ensureAppendicesSheetStructure_(ss);
  var id = String(postData.id || '').trim();
  var title = String(postData.title || '').trim();
  if (!title) return responseJSON({ status: 'error', message: 'Vui lòng nhập tiêu đề phụ lục giao việc!' });

  var targetGroups = normalizeGroupsInput_(postData.targetGroups);
  if (targetGroups.length === 0) targetGroups = ['Toàn khoa (Các tổ chung)'];
  var dueDate = postData.dueDate ? toIsoDateString_(postData.dueDate) : '';
  var status = String(postData.status || 'Active').trim();
  var description = String(postData.description || '');
  var keptFiles = Array.isArray(postData.existingFiles) ? postData.existingFiles : [];
  var uploadedFiles = uploadFilesToDriveFolder_(postData.files, "PhuLucGiaoViec_KhoaDuoc");
  var mergedFiles = keptFiles.concat(uploadedFiles);

  var nowIso = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd'T'HH:mm:ssXXX");
  var editorName = editor ? editor.name : 'Admin';
  var rowNum = id ? findRowById_(sheet, id) : -1;

  if (rowNum >= 2) {
    var prevCreatedBy = sheet.getRange(rowNum, 8).getValue() || editorName;
    var prevCreatedAt = sheet.getRange(rowNum, 9).getValue() || nowIso;
    sheet.getRange(rowNum, 2, 1, 9).setValues([[
      title,
      targetGroups.join(', '),
      dueDate,
      status,
      description,
      JSON.stringify(mergedFiles),
      prevCreatedBy,
      prevCreatedAt,
      nowIso
    ]]);
  } else {
    id = 'PL-' + Utilities.formatDate(new Date(), "GMT+7", "yyyyMMdd") + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
    sheet.appendRow([
      id,
      title,
      targetGroups.join(', '),
      dueDate,
      status,
      description,
      JSON.stringify(mergedFiles),
      editorName,
      nowIso,
      nowIso
    ]);
  }

  logSystem('INFO', editorName + ' đã lưu phụ lục giao việc chung: ' + title + ' (' + mergedFiles.length + ' file)');
  return responseJSON({
    status: 'success',
    message: 'Đã lưu phụ lục giao việc "' + title + '"' + (uploadedFiles.length > 0 ? (' và tải lên ' + uploadedFiles.length + ' file!') : '!'),
    appendix: {
      id: id,
      title: title,
      targetGroups: targetGroups,
      dueDate: dueDate,
      status: status,
      description: description,
      files: mergedFiles,
      createdBy: editorName,
      updatedAt: nowIso
    }
  });
}

function deleteAppendixAdmin_(ss, postData, deleter) {
  var sheet = ensureAppendicesSheetStructure_(ss);
  var id = String(postData.id || '').trim();
  if (!id) return responseJSON({ status: 'error', message: 'Thiếu mã phụ lục cần xóa!' });
  var rowNum = findRowById_(sheet, id);
  if (rowNum < 2) return responseJSON({ status: 'error', message: 'Không tìm thấy phụ lục cần xóa!' });
  var existingTitle = String(sheet.getRange(rowNum, 2).getValue() || id);
  var existingFiles = parseJsonSafe_(sheet.getRange(rowNum, 7).getValue(), []);
  if (Array.isArray(existingFiles)) {
    for (var i = 0; i < existingFiles.length; i++) {
      if (existingFiles[i] && existingFiles[i].fileId) {
        try { DriveApp.getFileById(existingFiles[i].fileId).setTrashed(true); } catch (e) { }
      }
    }
  }
  sheet.deleteRow(rowNum);
  logSystem('INFO', (deleter ? deleter.name : 'Admin') + ' đã xóa phụ lục giao việc: ' + existingTitle);
  return responseJSON({ status: 'success', message: 'Đã xóa phụ lục "' + existingTitle + '"!' });
}

// ==========================================
// CHUAN HOA TEN NHAN VIEN & TEN TO (normalize_assignees)
// ==========================================
function normalizeAllAssignees_(ss) {
  var staffSheet = ensureUsersSheetStructure_(ss);
  var groupSheet = ensureGroupsSheetStructure_(ss);
  var taskSheet  = ss.getSheetByName(SHEET_DATA);
  if (!staffSheet || !taskSheet || taskSheet.getLastRow() <= 1) return 'Khong co du lieu.';

  var staffData = staffSheet.getDataRange().getValues();
  var canonicalNames = [];
  for (var i = 1; i < staffData.length; i++) {
    var parsedStaff = splitNameAndPosition_(staffData[i][2], staffData[i][5]);
    if (parsedStaff.name) canonicalNames.push(parsedStaff.name);
  }

  var groupData = groupSheet.getDataRange().getValues();
  var canonicalGroups = [];
  for (var gi = 1; gi < groupData.length; gi++) {
    var gn = String(groupData[gi][1] || '').trim();
    if (gn) canonicalGroups.push(gn);
  }

  function normalizeName(raw) {
    var baseRaw = splitNameAndPosition_(raw).name;
    var needle = baseRaw.toLowerCase();
    if (!needle) return '';
    for (var k = 0; k < canonicalNames.length; k++) {
      var c = canonicalNames[k].toLowerCase();
      if (c === needle || c.endsWith(' ' + needle)) return canonicalNames[k];
    }
    return baseRaw;
  }

  function normalizeGroup(raw) {
    var cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    var needle = stripTonesGas_(cleaned);
    if (needle === 'toan khoa' || needle === 'toan khoa (cac to chung)' || needle === 'cac to chung') {
      return 'Toàn khoa (Các tổ chung)';
    }
    for (var k = 0; k < canonicalGroups.length; k++) {
      if (stripTonesGas_(canonicalGroups[k]) === needle) return canonicalGroups[k];
    }
    var aliases = [
      { test: function (s) { return s.indexOf('thong ke') > -1 && s.indexOf('nghiep vu') > -1; }, target: 'Tổ Thống kê và nghiệp vụ dược' },
      { test: function (s) { return s === 'kho' || s === 'to kho' || s === 'to kho duoc'; }, target: 'Tổ kho' },
      { test: function (s) { return s.indexOf('duoc lam sang') > -1 || s === 'to dls'; }, target: 'Tổ Dược lâm sàng' },
      { test: function (s) { return s.indexOf('trang thiet bi') > -1 || s.indexOf('thiet bi') > -1 || s === 'to ttb'; }, target: 'Tổ Trang thiết bị' },
      { test: function (s) { return s.indexOf('truyen thong') > -1; }, target: 'Tổ Truyền thông' },
      { test: function (s) { return s === '5s' || s === 'to 5s'; }, target: 'Tổ 5S' },
      { test: function (s) { return s.indexOf('cung ung') > -1; }, target: 'Tổ Cung ứng' }
    ];
    for (var a = 0; a < aliases.length; a++) {
      if (aliases[a].test(needle)) {
        for (var c2 = 0; c2 < canonicalGroups.length; c2++) {
          if (stripTonesGas_(canonicalGroups[c2]) === stripTonesGas_(aliases[a].target)) return canonicalGroups[c2];
        }
        return aliases[a].target;
      }
    }
    return cleaned;
  }

  var taskData = taskSheet.getDataRange().getValues();
  var changedAssignees = 0;
  var changedGroups = 0;

  for (var row = 1; row < taskData.length; row++) {
    var rawAssignee = String(taskData[row][7] || '');
    var parts = rawAssignee.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
    var normalized = parts.map(normalizeName);
    var newVal = normalized.join(', ');

    if (newVal !== rawAssignee.trim()) {
      taskSheet.getRange(row + 1, 8).setValue(newVal);
      changedAssignees++;
    }

    var rawGroup = String(taskData[row][11] || '');
    var normGroup = normalizeGroup(rawGroup);
    if (normGroup && normGroup !== rawGroup.trim()) {
      taskSheet.getRange(row + 1, 12).setValue(normGroup);
      changedGroups++;
    }
  }

  return 'Đã chuẩn hóa ' + changedAssignees + ' dòng nhân sự và ' + changedGroups + ' dòng tên tổ / ' + (taskData.length - 1) + ' công việc.';
}

function chuanHoaTenNhanVien() {
  var ss = getSS();
  var result = normalizeAllAssignees_(ss);
  Logger.log(result);
  SpreadsheetApp.getUi().alert('Done: ' + result);
}
