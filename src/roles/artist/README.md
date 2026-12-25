# Role: Artist (WorkspaceRole / TaskRole)

## 1. Mô tả

Họa sĩ (Artist) chịu trách nhiệm phác thảo bố cục (Thumbnail/Storyboard), vẽ chì (Pencil), đi nét (Ink), phối màu (Color), thiết kế khung tranh (Panel Layout) và đối chiếu với hình ảnh/phong cách chuẩn trong Series Bible.

## 2. Bàn vẽ

Mở `/workspaces/:workspaceId/series/:seriesId/artist/desk?chapterId=…`. Đường dẫn chọn chương cũ chuyển hướng. Nếu chương chưa sẵn sàng, bàn vẽ hiển thị lý do và liên kết về chương.

- **Đầu trang** có nút về chương, bộ chọn chương, công đoạn trên màn hình rộng và Đọc thử. Khi có thay đổi cần lưu, ưu tiên Lưu bố cục hoặc Lưu ảnh. Khi được thay bản đang chờ duyệt, Nộp bản mới là thao tác chính, Nộp các trang khác nằm trong menu ⋯. Menu cũng chứa Tập trung, Rút bài và đổi ngôn ngữ.
- **Danh sách trang** hiển thị ảnh thu nhỏ, số trang và trạng thái ô việc. Vạch cam đánh dấu trang đang mở. Dưới 1024 px, danh sách cuộn ngang phía trên tranh và phần chi tiết nằm dưới tranh.
- **Trạng thái** dựa trên ô việc ở công đoạn đang xem. Trang đã nộp còn chờ duyệt cho phép thay ảnh theo khung hiện có. Muốn đổi bố cục phải rút bài trước. Trang đang duyệt, đã duyệt, chưa đến lượt và trang của người khác có thông báo riêng.
- **Thanh công cụ** cho phép chọn Cả trang hoặc Từng khung, tải hoặc đổi ảnh, tách, cắt, mở AI, bật thoại khi có và chỉnh mức thu phóng. Tên tệp nằm trong chú thích khi rê chuột. Khi đổi trang, mức thu phóng về 100%.
- **Trang này** lần lượt hiển thị yêu cầu sửa, khung, phiên bản ảnh, kịch bản trang và kiểm tra thiết kế. Chọn khung để xem, tải hoặc gỡ ảnh theo quyền. Bấm một phiên bản ảnh để mở nguồn gốc ngay tại chỗ: người tải lên, nguồn (tệp tải lên hay AI), tệp, các lần nộp kèm quyết định, và cảnh báo thiết kế đã chấm trên đúng bản đó. Cảnh báo cũ không khớp phiên bản nào đang hiện thì thu gọn trong mục kiểm tra thiết kế. Trình xem ảnh dùng phím ← → để chuyển phiên bản cùng khung hoặc cùng trang.
- **Hồ sơ** tra cứu nhân vật, bối cảnh và quy tắc. **Lịch sử** hiển thị sự kiện và khôi phục phiên bản trang, khác với phiên bản tệp ảnh. Menu ⋯ cạnh các thẻ mở kịch bản đầy đủ, mẫu khung và yêu cầu sửa theo quyền.

## 3. Thành phần (Components)

- `ArtistLayoutToolbar.tsx` & `artistDeskSplit.ts`: **Nạp ảnh cả trang là tự tách ngay** (chốt 2026-12-22) bằng Backend OpenCV, canvas hiện các khung vừa cắt và chỉ lưu khi bấm "Lưu bố cục"; Ink/Color hoặc ô Chờ duyệt thì cắt theo khung hiện có. Trang chưa có tranh mặc định ở "Cả trang", đã có tranh lưu thì ở "Từng khung". Nút bấm tay: Luồng "Cả trang" và tách khung trên `ArtistDeskView.tsx` phối hợp 2 tầng: Tầng 1 chạy trực tiếp trên trình duyệt tại `src/roles/artist/lib/panelDetection.ts` (hỗ trợ `rtl` / `ltr` / `vertical`, cắt chéo, rãnh tối), tự động fallback sang Tầng 2 Backend OpenCV (`POST /api/pages/{pageId}/split-artwork`) khi Tầng 1 trả ≤ 1 khung trên trang đã lưu; nút **"Cắt lại"** gọi Backend OpenCV khi ở `Pencil` chưa chỉnh tay, hoặc cắt lại trực tiếp theo khung hiện có (bảo toàn chỉnh sửa/mẫu khung/`corners`/`inset`) khi ở `Ink`/`Color` hoặc đã chỉnh tay bố cục. (`PageArtworkWorkflow.tsx` đã được gỡ bỏ; các hàm quy đổi toạ độ dùng chung được giữ tại `src/roles/artist/utils/splitDraft.ts`).

## 4. Modals nghiệp vụ

- `FrameTemplateModal.tsx`: Hộp thoại áp dụng mẫu khung tranh tiêu chuẩn (4-Koma, Shonen, Shoujo...).
- `PageDetailModal.tsx`: Xem chi tiết thông tin trang và các thuộc tính giai đoạn.
  _(Lưu ý: `SpreadWorkbenchModal.tsx` được đặt tại `src/shared/modals/` do là bàn làm việc trang đôi dùng chung chuyển đổi linh hoạt giữa Writer, Editor và Artist)._
