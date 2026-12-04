# Role: Artist (WorkspaceRole / TaskRole)

## 1. Mô tả

Họa sĩ (Artist) chịu trách nhiệm phác thảo bố cục (Thumbnail/Storyboard), vẽ chì (Pencil), đi nét (Ink), phối màu (Color), thiết kế khung tranh (Panel Layout) và đối chiếu với hình ảnh/phong cách chuẩn trong Series Bible.

## 2. Route & Màn hình

- **Route mặc định**: `/workspaces/:workspaceId/series/:seriesId/artist`
- **Màn hình chính**:
  - `ArtistDeskView.tsx`: Bàn làm việc Họa sĩ theo bố cục workbench 3 cột (`DESIGN_RULES §3.4`, `h-[calc(100vh-4rem)] flex overflow-hidden`):
    - **Cột trái**: `ArtistCanvaSidebar` (rail + ngăn kéo: Quản lý Trang — bấm thẻ trang hiện tại cũng bỏ chọn khung, Kịch bản, Hồ sơ truyện, Mẫu khung, Thoại, Sửa đổi, Lịch sử).
    - **Cột giữa**: CHỈ chứa canvas trang (`ArtistCanvasViewport`, luôn giữ ≥ 50% chiều cao viewport, không bị khối AI ép mất) kèm thanh công cụ chế độ `Cả trang / Từng khung`, Chọn bố cục mẫu và nút mở Inspector Drawer ở `<1280px`; bên dưới là dải trang `ArtistBottomPageStrip` (`shrink-0`, luôn hiện).
    - **Cột phải (`ArtistDeskInspector`)**: rộng `w-96` cuộn độc lập ở `>=1280px`, tự chuyển sang `Drawer` phải (`src/shared/ui`) ở `<1280px`, dùng `Tabs` của `src/shared/ui`:
      - Chưa chọn khung (mức trang): tab **Khung** (`SplitPanelStrip` dọc) và **Vision (n)** (`ArtistVisualConsistencyPanel`).
      - Đã chọn khung: header có breadcrumb `Trang N › Khung M` + nút `← Về cả trang` (Esc không khi đang gõ/IME và bấm lại khung đang chọn cũng bỏ chọn); tab **Phiên bản** (gộp `ArtworkVersionStrip` và cột Thủ công cũ thành một danh sách duy nhất), tab **AI** (`PanelAiTools` + `AiImageDraftsSection` xếp 1 cột: 1 nút chính `Sinh nháp AI`, thao tác phụ trong menu `Thêm` dùng Popover API, tuỳ chọn thu gọn, thẻ nháp gọn xem ảnh lớn bằng `ArtworkPreviewDialog`), và tab **Vision (n)** lọc theo khung đang chọn.
  - `ArtistWorkspace.tsx`: Bàn làm việc nhanh của họa sĩ tích hợp trong Spread Workbench.

## 3. Thành phần (Components)

- `ArtworkCanvas.tsx`: Trình hiển thị và kéo thả bản vẽ trong Task Editor đa vai trò.
- `PanelLayoutControls.tsx`: Bộ điều khiển bố cục khung tranh tương tác (thanh công cụ bố cục chỉ hiện khi "Sửa bố cục" với slot `leading`/`trailing`, căn chỉnh lề, lưới gióng guides, handles co giãn) và `PanelReadout` (vị trí/kích thước/lề khung, hiện trong Chi tiết → Khung).
- `PageArtworkWorkflow.tsx`: Hiện không được gắn vào màn nào (unmounted component). Luồng "Tải cả trang" và tách khung ở bàn làm việc Họa sĩ (`ArtistDeskView.tsx`) sử dụng trực tiếp thuật toán nhận diện trên trình duyệt tại `src/roles/artist/lib/panelDetection.ts` (không gọi API backend `/split-artwork`).


## 4. Modals nghiệp vụ

- `FrameTemplateModal.tsx`: Hộp thoại áp dụng mẫu khung tranh tiêu chuẩn (4-Koma, Shonen, Shoujo...).
- `NewPageCardModal.tsx`: Khởi tạo thẻ trang vẽ mới trong quy trình.
- `PageDetailModal.tsx`: Xem chi tiết thông tin trang và các thuộc tính giai đoạn.
  _(Lưu ý: `SpreadWorkbenchModal.tsx` được đặt tại `src/shared/modals/` do là bàn làm việc trang đôi dùng chung chuyển đổi linh hoạt giữa Writer, Editor và Artist)._
