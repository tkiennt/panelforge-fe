# Role: Administrator (SystemRole)

## 1. Mô tả

Quản trị viên toàn hệ thống PanelForge. Chịu trách nhiệm cấu hình hạ tầng, hạn ngạch tài nguyên, chính sách bảo mật và tài khoản người dùng trên toàn bộ nền tảng.
_Tuân thủ BR-07: Administrator không trực tiếp tham gia hay thao tác dữ liệu bên trong các Studio Workspace._

## 2. Route & Màn hình

- **Route**: `/admin`, nằm trong `AppShell` chung giống Publisher Portal (header "PanelForge // Cổng Quản Trị" + sidebar hệ thống). Menu quản trị khai báo ở `getRoleNavConfig().ADMINISTRATOR` trong `src/app/AppShell.tsx`, mỗi mục trỏ `/admin?tab=<tab>`; `AdminDashboard.tsx` chỉ render nội dung theo `?tab=`. Đăng xuất, hồ sơ, 2FA nằm ở menu người dùng trên header.
- **Màn hình** (nhãn trên menu):
  - Tổng quan — `AdminDashboardView.tsx`: số liệu từ `GET /Admin/system-stats` + lối tắt tác vụ.
  - Người dùng & quyền — `AdminUserManagementView.tsx`: cấp/thu hồi quyền tạo Studio (BR-07). Nút "Chi tiết" mở `?tab=users&user=<id>` → `modules/details/AdminUserDetailView.tsx` (OPS-30, `GET /Admin/users/{id}`): hồ sơ, phiên đăng nhập còn hiệu lực, Studio tham gia, Ví, token AI tháng này, nhật ký gần đây; lối sang chi tiết Studio và Nhật ký đã lọc theo email. Tài khoản chưa xác thực email có thẻ `EmailVerificationCard.tsx`: "Gửi lại mã xác thực" (`POST /Admin/users/{id}/resend-verification`, 503 khi SMTP lỗi) và "Đánh dấu đã xác thực" kèm lý do bắt buộc (`POST /Admin/users/{id}/confirm-email`); cả hai ghi audit log, tài khoản đang chờ lời mời Studio không có thao tác.
  - Cấu hình AI — `modules/AIConfigurationView.tsx` (plan 24), 3 tab trong `modules/ai-config/`: **API** (`AiProvidersPanel` bảng API dùng chung, cột "Đang dùng cho"; công tắc AI theo Studio đã bỏ (Kiên 2026-12-09)), **Tuyến & dự phòng** (`AiRoutesPanel`: API chính + dự phòng cho Chữ/Ảnh/Dịch, `GET /Admin/ai-routes`, `PUT /Admin/ai-routes/{capability}` kèm `version`, 409 thì tải lại) và **Báo cáo** (`AiUsageReportsPanel`, UC-15). Không còn API mặc định, API riêng theo Studio hay nhà cung cấp dịch.
  - Tài nguyên & hạn mức (`?tab=resources`, `?tab=storage` cũ tự chuyển) — `modules/resources/ResourcesView.tsx` (OPS-20..23, gộp từ nhánh Danh 28/11), 4 tab: **Cấp phát theo Studio** (`GET /Admin/resources`: dùng/giới hạn/% Storage, token, ảnh, ngày reset AI, trạng thái Bình thường / Gần hết / Đã hết theo ngưỡng chính sách; tìm kiếm, lọc "Cần chú ý"; `ConfigureStudioModal` gọi `PUT /Admin/workspaces/{id}/resources`, bắt buộc lý do, cảnh báo khi thấp hơn mức đang dùng, 0 = không giới hạn), **Chính sách mặc định** (`GET/PUT /Admin/quota-policy`: 3 mức > 0, bật AI cho Studio mới, ngưỡng cảnh báo), **Yêu cầu tăng** (`/Admin/quota-requests` lọc trạng thái/loại; duyệt được cấp thấp hơn mức xin, từ chối bắt lý do), **Đối soát dung lượng** (`modules/StorageReconcileCard.tsx`, OPS-22: quét kho, tính lại dung lượng, xoá file mồ côi cũ hơn 7 ngày sau xác nhận 2 bước). Overview có 4 chỉ số tài nguyên và danh sách "Cần xử lý" dẫn về đúng tab. Bấm tên Studio mở `?tab=resources&studio=<id>` → `modules/details/AdminStudioDetailView.tsx` (OPS-31, `GET /Admin/workspaces/{id}`): tài nguyên, AI 30 ngày, cấu hình phiên, thành viên, Series (chỉ tên/số chương, BR-07), yêu cầu tăng hạn mức, nhật ký; nút cấu hình dùng lại `ConfigureStudioModal`.
  - Chính sách phiên — `modules/SessionPolicySettings.tsx` (CF1 V1.2).
  - Nhật ký hệ thống — `AdminAuditLogView.tsx` (UC-15). Thời gian đọc từ `timestampUtc`. Email lọc sẵn truyền qua history state (`auditUserEmail`), không lên URL; link cũ `?userEmail=` được đọc rồi xoá khỏi URL.
  - Tình trạng hệ thống (`?tab=system-health`) — `modules/details/SystemHealthView.tsx` (OPS-32, `GET /Admin/system-health`): gọi thử DB, kho file, service AI (độ trễ, hàng đợi, lý do lỗi), dòng Email (chưa cấu hình = Down, lần gửi gần nhất trong 24h lỗi = Degraded) và đếm việc nền kẹt/lỗi (luồng AI, lượt gọi AI, email lỗi 24h, export, đơn nạp chờ, yêu cầu hạn mức chờ); tự kiểm tra lại mỗi phút.
  - Cấu hình email (`?tab=email-settings`) — `modules/EmailSettingsView.tsx`: SMTP hệ thống, gửi thử báo đúng lý do lỗi (sai mật khẩu ứng dụng, không kết nối được, TLS, timeout…) kèm phản hồi gốc của SMTP; `modules/EmailDeliveryLogCard.tsx` (`GET /Admin/email-logs`) liệt kê nhật ký gửi mail (người nhận, loại thư, thời gian, kết quả, lý do), lọc theo kết quả / loại thư / email.
- **Ẩn khỏi menu**: `modules/MasterDataSettings.tsx` (chỉ có dữ liệu mẫu trong FE, chưa nối API). `AdminSystemSettingsView.tsx` không được render.

## 3. Giao diện

- Gốc Admin trong `AdminDashboard.tsx` và các modal/toast qua portal dùng phạm vi `.pf-admin` trong `src/styles/themes/v2.css`. Màu bề mặt, chữ, viền và nút cam đọc token `--studio-*` theo chế độ sáng/tối.
- Dùng các primitive từ `src/shared/ui`, gồm `Card`, `Badge`, `Button`, `Field`, `TableStateRow`, `Modal` và `ToastPortal`. Các hàng thông tin và nút quay lại dùng `DetailPrimitives.tsx`. Thanh tiêu thụ và trạng thái hạn mức dùng `ResourceMeters.tsx`. `adminUiStyles.ts` giữ class và hook dùng chung cho Admin.
- Không đưa tên policy/claim/route/mã UC lên giao diện.
