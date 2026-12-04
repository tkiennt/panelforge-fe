# Thư mục Shared (`src/shared/`)

## 1. Mô tả

Thư mục `src/shared/` chứa toàn bộ các màn hình (views), tính năng phức hợp (features), thành phần giao diện cơ bản (`ui/`), và các hộp thoại (modals) được sử dụng chung bởi nhiều role hoặc thuộc phạm vi toàn bộ người dùng đã đăng nhập trong PanelForge.

## 2. Cấu trúc thư mục

### 2.1 Views chung (`src/shared/views/`)

- `WorkspaceListView.tsx` (+ test): Danh sách các Studio Workspace người dùng tham gia hoặc sở hữu. Header dạng hero card (pill Studio Hub, tiêu đề serif, KPI thật: tổng studio, bạn sở hữu, việc chờ bạn, bài chờ duyệt), lọc Tất cả / Bạn sở hữu / Được mời khi có cả hai loại, card Level 1 trắng; token theo DESIGN_RULES (`workspaceShelf.css`). Dưới header: khối Lời mời đang chờ (chấp nhận/từ chối), dải "Việc của bạn" (việc chưa xong trên mọi studio, gần hạn trước; `WorkspaceShelfSections.tsx`, `workspaceShelfTasks.ts`); card hiện số series + ảnh bìa nhỏ, thanh dung lượng (Owner/Producer), "Cập nhật ... trước" từ `lastActivityAt`; tìm kiếm & sắp xếp khi có từ 6 studio. Header nằm thẳng trên nền giấy, tiêu đề "Studio của bạn" + số studio trên một dòng, câu tóm tắt chỉ hiện khi có studio được mời (không lặp lại số khi bạn sở hữu tất cả), chip việc chờ/bài chờ duyệt (chỉ khi > 0); ô tìm kiếm/sắp xếp là một hàng dính ngay dưới header (không bọc card); chân mỗi card luôn có avatar thành viên + "Vào studio →" (bấm tên hoặc nhãn cũng vào studio, bàn phím dùng nút bìa); bìa card tỉ lệ 5:2, dung lượng (Owner/Producer) là vạch mảnh sát đáy bìa + số liệu cùng hàng series; huy hiệu Chủ Studio nền trắng chữ cam; nút đổi bìa chỉ hiện khi rê chuột/focus (luôn hiện trên máy cảm ứng); studio chưa có ảnh bìa riêng thì bìa card là dải bìa series thật, chưa có ảnh nào (hoặc ảnh lỗi) thì là bìa screentone theo tông riêng của studio (DESIGN_RULES §4.10).
- `studio-overview/ScreentoneCover.tsx`: bìa screentone dùng chung khi thiếu/lỗi ảnh bìa (`ScreentoneCover` 3:4 cho series, `StudioToneThumb` ô vuông cho menu chuyển studio `components/StudioSwitcher.tsx`); 8 tông/4 hoa văn; studio của một người chia tông theo thứ tự id (`studio-overview/studioTones.ts`, `studioToneMap`) nên tối đa 8 studio không trùng màu và menu chuyển studio khớp màu thẻ; series vẫn băm theo id; tên dài thu nhỏ chữ trên bìa (`toneTitleLength` → `data-len` long/xlong) thay vì bị cắt; CSS ở `workspaceShelf.css`. `studio-overview/MemberSeriesPortal.tsx`: màn chọn series của thành viên dạng lưới bìa 3:4; số "Việc được giao" gộp việc kiểu cũ (`my-assignments`) với ô Task Grid còn mở từ `/api/me/work` (`studio-overview/gridTasks.ts`), cùng nguồn với dải "Việc của bạn" ở `/workspaces`.
- `NotificationCenterView.tsx`: Trung tâm thông báo hệ thống và tác vụ.
- `UserProfileView.tsx`: Trang hồ sơ cá nhân. Thẻ đầu là ảnh bìa, avatar, tên và 6 ảnh bìa để chọn (`utils/profileCovers.ts`, ID khớp Backend), bấm là lưu ngay. Các thẻ dưới: Thông tin cá nhân (sửa thẳng trong ô, nút Lưu chỉ hiện khi có thay đổi), Bảo mật, Studio của tôi (chỉ thành viên studio). Avatar tải từ máy qua `PUT /api/users/me/avatar` hoặc chọn mẫu. Admin chỉ xem (Backend cũng trả 403).

### 2.2 Features phức hợp (`src/shared/features/`)

- **`series-bible/`**: Series Bible (`SeriesBibleView.tsx`): header dạng hero card kèm KPI (Chờ duyệt / Cần vẽ lại / Đã khoá Canon), sidebar trái gồm danh mục và quy trình khoá Canon (spec V2.6 §5.2), nội dung bên phải. Modal: `AddEntityModal.tsx`, `AddRevisionModal.tsx`, `ReworkModal.tsx`, `BibleEntityDetailModal.tsx`; danh mục dùng chung ở `bibleCategory.tsx`. Workbench một mục (`BibleEntityDetailModal`, toàn trang): sidebar gồm mục cùng danh mục, giai đoạn và "Xuất hiện trong kịch bản" (API `/bible/entries/{id}/usages`); vùng chính gồm dải trạng thái vòng đời (ai đang chờ, "Đến lượt bạn"), hai cột Đặc tả | Bản vẽ (ẩn bản vẽ với mục chỉ văn bản), rồi Phiên bản & nhật ký. Trường đặc tả theo danh mục khai báo một nơi ở `bibleSpec.ts` (lưu `detailsJson.attributes`); Artist xem đặc tả chỉ đọc khi nộp Concept.
- **`pipeline-board/`**: Bảng điều phối tiến độ sản xuất dạng Kanban qua các giai đoạn kịch bản, nét vẽ, màu sắc, thoại và phê duyệt : màn Quy trình sản xuất chỉ còn Lưới Giao Việc (`TaskGridBoard.tsx`), ma trận Trang × Công đoạn có thanh tiêu đề dính, khung cuộn độc lập, khu Lô công việc thu gọn được, và ngăn kéo Chi tiết công việc (`Drawer`) để Producer/Editor xem lịch sử nộp và mở `ImageViewerLightbox` mà không làm giãn ô lưới. `productionBoard.utils.ts` giữ các hàm dùng chung (nhãn trạng thái, công đoạn).
- **`production-workspace/`**: Khung bàn làm việc sản xuất và trình biên tập tác vụ đa năng (`WorkspaceView.tsx`, `TaskEditorView.tsx`, `ProducerSharedHeader.tsx` hỗ trợ `mode="chapter" | "series"`).
- **`chapter-list/`**: Bảng chương gọn dùng chung (`CompactChapterList.tsx`) cho màn Kịch bản, màn chọn chương của Artist và Letterer: ô tìm, nút lọc có đếm (bộ lọc do màn gọi truyền vào), tiêu đề cột sắp xếp được (`aria-sort`), cột ẩn theo container query, dòng bị chặn có `aria-disabled` + tooltip lý do, trạng thái tải/lỗi (thử lại)/rỗng/không khớp. Màn gọi truyền `renderStatus`, `renderActions`, `renderNote`, `getBlockReason`. Logic sắp xếp/tìm ở `chapterListModel.ts`, chuỗi ở `features.chapterList`.
- **`script-list/`**: Màn "Kịch bản" chung cho mọi vai trò ở route `series/:seriesId/script` (Writer, Editor, Artist, Letterer; Producer xem kịch bản trong tab Sản xuất chương). `ScriptChapterList.tsx` là bảng gọn, mỗi chương một dòng: số chương, tiêu đề (Writer/Editor thấy thêm đề cương nếu có), bản `v{n}`, chip trạng thái (kịch bản đã khóa thắng trạng thái chương; Writer/Editor thấy mã băm SHA-256 rút gọn), quy mô cảnh/trang, ngày (hạn phát hành, không có thì ngày cập nhật), nút "Đọc demo" và nút chính ("Viết kịch bản" chỉ cho Writer khi chưa khóa/chưa nộp, còn lại "Xem kịch bản"). Sắp xếp bằng tiêu đề cột (Chương, Tiêu đề, Trạng thái, Ngày, có `aria-sort`); lọc Tất cả / Đang viết / Đã khóa / Đã duyệt kịch bản. Cột ẩn theo chiều rộng khung (container query): khung hẹp gộp bản/quy mô/ngày vào dòng phụ dưới tiêu đề và hiện ô chọn sắp xếp. Định dạng series hiện một lần ở eyebrow header. `CreateChapterModal.tsx` (chỉ Producer), bảng dựng trên `chapter-list/CompactChapterList`, trạng thái/bộ lọc kịch bản ở `scriptListModel.ts`, chuỗi riêng ở `features.scriptList`.
- **`account/`**: Quản lý tài khoản cá nhân, xác thực hai lớp và đổi mật khẩu (`ChangePasswordModal.tsx`, `TwoFactorSetupModal.tsx`).
- **`provenance/`** (CF4): Lịch sử & nguồn gốc chương: bản duyệt (snapshot), Provenance Report (Producer/Editor), lịch sử AI và lịch sử canvas từng trang có so sánh / khôi phục cho Producer, Artist (`ChapterProvenanceModal.tsx`, `PageHistoryPanel.tsx`, `provenanceRules.ts`).
- **`ai-agents/`**: AI nằm trong màn làm việc của từng vai trò, mọi kết quả qua Chấp nhận / Từ chối (`SuggestionCard`), quyền do Backend kiểm. `AiAssistPanel` chạy một workflow theo Scene: Writer (Script, Storyboard), Artist (mô tả vẽ ImagePrompt), Editor (báo cáo review, không truyền `suggestionKind` vì không có đề xuất). `PanelAiTools` gắn dưới dải Panel ở bàn vẽ Artist (mô tả vẽ + Thumbnail AI cho Panel đang chọn). `PublisherMetadataModal` trong menu chương của Producer (gợi ý metadata phát hành; chỉ Producer chạy được theo `AiWorkflowPolicy`). Kiểm nhất quán ảnh của Editor dùng kiểm cấp chương ở tab Kiểm tra hình ảnh.

### 2.3 UI primitives (`src/shared/ui/`)

- `Button` / `IconButton`: hành động có biến thể ngữ nghĩa, kích thước và trạng thái loading dùng chung.
- `Badge` / `StatusBadge`: pill ngữ nghĩa và trạng thái nghiệp vụ đọc từ `shared/lib/statusTone.ts`.
- `Field` / `Input` / `Textarea` / `Select` / `SearchInput`: nhập liệu có label, hint, lỗi và ARIA thống nhất.
- `Tabs`: tab nội trang có roving focus và điều khiển Arrow/Home/End.
- `EmptyState` / `Skeleton`: trạng thái trống và đang tải theo nền giấy ấm.
- `ProgressBar`: tiến độ có ARIA và chặn phép chia cho 0.
- `AvatarInitials` (`ui/dashboard`): ảnh hoặc chữ cái đầu có màu ổn định theo id.
- `CountChip`: chip đếm bằng màu giấy kraft dùng cho header và tab.
- `PageHeader` / `SectionHeader` / `Card` / `CardHeader` / `CardBody`: bề mặt và phân cấp header theo DESIGN_RULES §4.8. `PageHeader` có prop tuỳ chọn `media` (vd bìa series) đặt thay ô icon.
- `features/series-list/SeriesCompactList.tsx`: thư viện series Producer (Danh sách/Lưới). Ở lưới, nhãn trạng thái trên bìa hiện đủ chữ; menu ⋮ chỉ hiện khi rê chuột/focus (luôn hiện trên máy cảm ứng); dòng dưới tên theo trạng thái: hoàn thành → số chương, tiền kỳ → "Chưa có chương", đang sản xuất → số chương đang làm + hạn.
- `Modal` / `Drawer` / `ConfirmDialog` / `Alert` / `Toast`: overlay và phản hồi dùng chung.
- `features/collaboration/WorkspaceOverview.tsx`: khối tổng quan dùng chung cho màn "Công việc của tôi" của mọi vai trò (`OverviewMetrics`, `ContinueCard`, `OverviewPanel`, `OverviewRow`, `DesignStatus`, `DesignThumb`, `OverviewLinkButton`). Writer và Artist cùng bố cục: `PageHeader` → hàng số liệu (bấm để mở/cuộn tới mục) → thẻ "Tiếp tục" → hai panel → danh sách công việc. Chỉ dùng token studio, không hex cứng.
 Danh sách Task Grid của Artist gom theo chương (series · Chương N), không lặp dòng "Người nhận" với việc của chính mình, nút chính "Mở Bàn Vẽ", liên kết phụ "Xem lưới công việc"; số liệu "Việc chưa xong" chỉ đếm ô chưa duyệt/huỷ.

### 2.4 Modals dùng chung (`src/shared/modals/`)

- `AuditLogModal.tsx`: Xem nhật ký kiểm toán hành động trong hệ thống.
- `ProvenanceModals.tsx`: Xem lịch sử phiên bản (`VersionHistoryModal`) và nguồn gốc sáng tạo AI (`AIProvenanceModal`).
- `VectorStatusModal.tsx`: Trạng thái đồng bộ chỉ mục véc-tơ cho AI context.
- `CommandPaletteModal.tsx`: Hộp lệnh điều hướng nhanh (Ctrl+K).
- `PreviewLinksModal.tsx`: Producer tạo / thu hồi link xem thử; link sao chép dạng `{origin}/review/invite/{token}`.
- `ReviewHandoffModal.tsx`: Cầu nối Web → Mobile cho trang review công khai: QR chứa `/review/invite/{token}` (app Mobile tự bóc token ở cuối URL), mã token kèm nút Copy và hướng dẫn.
- `SpreadWorkbenchModal.tsx`: Bàn làm việc trang đôi đa năng chuyển đổi giữa Writer, Editor và Artist.
