# Role: Artist (WorkspaceRole / TaskRole)

## 1. Mô tả

Họa sĩ (Artist) chịu trách nhiệm phác thảo bố cục (Thumbnail/Storyboard), vẽ chì (Pencil), đi nét (Ink), phối màu (Color), thiết kế khung tranh (Panel Layout) và đối chiếu với hình ảnh/phong cách chuẩn trong Series Bible.

## 2. Route & Màn hình

- **Route mặc định**: `/workspaces/:workspaceId/series/:seriesId/artist`
- **Chọn chương** (`ArtistChapterSelectionView`): bảng gọn `shared/features/chapter-list/CompactChapterList`, mỗi chương một dòng (số, tiêu đề, nhãn "Việc của tôi", lý do bị chặn, bản, trạng thái chương, quy mô, ngày, "Đọc demo", "Mở bàn vẽ"). Lọc Tất cả / Sẵn sàng vẽ / Đang sản xuất / Đã duyệt; chương bị chặn không mở được bàn vẽ.
- **Kịch bản tham chiếu**: `series/:seriesId/script` dùng màn chung `shared/features/script-list/ScriptChapterList` (bảng gọn, sắp xếp theo chương/tiêu đề/trạng thái/ngày, chỉ "Xem kịch bản" và "Đọc demo").
- **Màn hình chính**:
  - `ArtistDeskView.tsx`: Bàn làm việc Họa sĩ, ưu tiên trang truyện (laptop 1366×768):
    - **Toolbar chính (1 hàng)**: thu gọn cột trái · Chương / Trang · trạng thái việc thật (Được giao / Đang làm / Cần sửa / Chờ duyệt · Đã duyệt có khoá "Chỉ xem") · **Ảnh hiển thị** (dropdown công đoạn, chỉ đổi ảnh xem, không đổi công đoạn công việc) · **Sửa bố cục** (bật/tắt) · **Tải ảnh ▾** (Từng khung / Cả trang) · `ArtistLayoutToolbar` (Tải ảnh trang / Đổi ảnh, Tách khung / Tách lại, Cắt lại, Lưu bố cục / Lưu ảnh) · **Chi tiết** · **Trang ⋯** (Làm mới, Tham chiếu Bible, Tạo trang, Cài đặt trang, Xoá trang) · Zoom / Vừa khung.
    - **Sửa bố cục** (mặc định tắt): chỉ khi bật mới kéo/đổi cỡ/nhích phím khung, hiện tay nắm, nhãn kỹ thuật và thanh phụ `PanelLayoutToolbar` (Áp dụng mẫu khung, Thêm panel, Chia lại N khung, chọn tất cả, căn/giãn, cân đối bố cục, chia/xoá khung đang chọn). Thay đổi vẫn lưu khi thả chuột như cũ (không autosave mới).
    - **Cột trái** (188px, thu gọn được; drawer dưới 1024px): tab Trang (thumbnail đúng tỷ lệ, trạng thái, tạo trang, Nhiệm vụ chương) và Kịch bản (Bible theo khung, phân cảnh, dòng kịch bản).
    - **Cột Chi tiết** (mặc định đóng; inline từ 1280px, drawer có focus + Esc khi hẹp hơn): tab Khung (tải ảnh khung/Bắt đầu việc, thông số `PanelReadout`, toạ độ & thứ tự đọc, chia/xoá, phân cảnh, kiểm tra nhất quán AI), Phiên bản (nhóm theo công đoạn "Ink v1", đánh dấu bản đang xem, bấm để xem lớn — không đổi bản hiện hành), Phản hồi, Lớp.
    - **Cột Khung (phải, `SplitPanelStrip`, chốt 2026-12-04)**: inspector của khung đang chọn — lưới ô khung, chi tiết khung (xem/tải/gỡ), rồi Phiên bản ảnh (`ArtworkVersionStrip`, filmstrip v1·v2·v3 theo Lucian UX/UI #176), AI cho panel (`PanelAiTools` `embedded`), Kiểm tra thiết kế Vision (`ArtistVisualConsistencyPanel`, không còn cột riêng). Chưa chọn khung thì chỉ hiện gợi ý. Dải trang dưới ẩn khi ngăn Trang bên trái đang mở. Ô đang Chờ duyệt (TASK-38): vẫn tải ảnh cả trang và tách theo đúng khung hiện có để nộp bản mới (ảnh cũ còn trong Phiên bản); đổi số khung cần Rút bài trước vì Backend khoá bố cục khi Submitted.
    - Khung làm việc rộng (laptop 1366×768): ở bàn vẽ sidebar app tự thu gọn (nút mở chỉ có hiệu lực trong lần vào đó, không đổi lựa chọn đã lưu ở các màn khác); ngăn công cụ (Kịch bản…) chỉ mở sẵn từ 1536px trở lên hoặc khi URL có `?tab=`; trang giấy co theo cả chiều rộng lẫn chiều cao vùng canvas (container query) nên 100% luôn thấy trọn trang, đổi trang thì zoom về 100%. Rút bài / Quay lại sửa Pencil nằm trong menu ⋯ ở header (`withdrawInMenu`), không sát nút Nộp; nút Đọc demo chỉ còn ở header.
    - Lớp bóng thoại mặc định mờ (20%) để thấy tranh; nút **Thoại** ở thanh dưới (chỉ hiện khi trang có thoại) bật/tắt hiện rõ, lưu ở `localStorage` `pf.artist.showDialogue`. Chữ "Kéo thả hoặc nhấn để chọn" trên khung trống chỉ hiện khi rê chuột/focus. Cột Khung có thanh tiến độ "N/M khung có ảnh" và nút lọc "Chưa có ảnh (n)" (số khung giữ thứ tự đọc). Panel kịch bản ẩn tên phân cảnh mặc định "Default Scene" của Backend (hiện "Phân cảnh N") và ẩn nhãn biến thể "Mặc định" (`components/desk/scriptLabels.ts`).
    - Canvas tự "Vừa khung" khi đổi trang/đóng mở cột; không còn toolbar nổi hay nút đè lên tranh; thanh trạng thái mỏng phía dưới (ảnh đang xem, Chỉ xem, Lịch sử).
    - **AI sinh ảnh theo công đoạn (TASK-425)**: trong cột Khung, `PanelAiTools` nhận mức AI của Series (`aiImageLevel`) và công cụ AI của công đoạn (`aiImageTool`); Q45 (Plan 19): Artist không còn sinh hay dùng nháp ảnh AI (BE trả 403); Editor sinh ảnh panel trên màn `/series/:id/ai-images`. Nút Thumbnail chỉ hiện khi công đoạn cho phép TextToImage. Phiên bản ảnh có nhãn nguồn AI / "Dựa trên AI #n" / "từng tải AI #n". Nếu đã tải PNG AI ở khung/công đoạn này, thanh trên canvas cho chọn "Tôi không dùng ảnh AI đã tải" trước khi tải ảnh lên. Trước khi nộp, nếu Backend hỏi giữ nền AI thì mở `AiBackgroundQuestionsModal`.
    - `components/desk/ArtistDeskInspector.tsx` (nhánh tam, TASK-429: inspector có tab + Drawer &lt;1280px) chưa gắn vào bàn vẽ vì bố cục cột Khung chốt 2026-12-04 thay thế; các component con vẫn hỗ trợ prop `embedded`.
  - `ArtistWorkspace.tsx`: Bàn làm việc nhanh của họa sĩ tích hợp trong Spread Workbench.

## 3. Thành phần (Components)

- `ArtworkCanvas.tsx`: Trình hiển thị và kéo thả bản vẽ trong Task Editor đa vai trò.
- `PanelLayoutControls.tsx`: Bộ điều khiển bố cục khung tranh tương tác (thanh công cụ bố cục chỉ hiện khi "Sửa bố cục" với slot `leading`/`trailing`, căn chỉnh lề, lưới gióng guides, handles co giãn) và `PanelReadout` (vị trí/kích thước/lề khung, hiện trong Chi tiết → Khung).
- `ArtistLayoutToolbar.tsx` & `artistDeskSplit.ts`: Luồng "Cả trang" và tách khung trên `ArtistDeskView.tsx` phối hợp 2 tầng: Tầng 1 chạy trực tiếp trên trình duyệt tại `src/roles/artist/lib/panelDetection.ts` (hỗ trợ `rtl` / `ltr` / `vertical`, cắt chéo, rãnh tối), tự động fallback sang Tầng 2 Backend OpenCV (`POST /api/pages/{pageId}/split-artwork`) khi Tầng 1 trả ≤ 1 khung trên trang đã lưu; nút **"Cắt lại"** gọi Backend OpenCV khi ở `Pencil` chưa chỉnh tay, hoặc cắt lại trực tiếp theo khung hiện có (bảo toàn chỉnh sửa/mẫu khung/`corners`/`inset`) khi ở `Ink`/`Color` hoặc đã chỉnh tay bố cục. (`PageArtworkWorkflow.tsx` đã được gỡ bỏ; các hàm quy đổi toạ độ dùng chung được giữ tại `src/roles/artist/utils/splitDraft.ts`).


## 4. Modals nghiệp vụ

- `FrameTemplateModal.tsx`: Hộp thoại áp dụng mẫu khung tranh tiêu chuẩn (4-Koma, Shonen, Shoujo...).
- `NewPageCardModal.tsx`: Khởi tạo thẻ trang vẽ mới trong quy trình.
- `PageDetailModal.tsx`: Xem chi tiết thông tin trang và các thuộc tính giai đoạn.
  _(Lưu ý: `SpreadWorkbenchModal.tsx` được đặt tại `src/shared/modals/` do là bàn làm việc trang đôi dùng chung chuyển đổi linh hoạt giữa Writer, Editor và Artist)._
