# Role: Editor (WorkspaceRole)

## 1. Mô tả

Biên tập viên kiểm soát chất lượng tại các cổng duyệt (CF3): đọc bản nộp, gắn nhận xét vào đúng phiên bản và vùng, xác minh yêu cầu sửa, phân loại phát hiện nhất quán và quyết định trả bài hoặc duyệt. Editor không có công cụ sáng tác (không sửa câu chữ của Writer, không vẽ).

## 2. Route & Màn hình

| Route (dưới `/workspaces/:workspaceId/series/:seriesId`) | View                         | Việc                                                                                                                                                        |
| -------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editor/dashboard`                                       | `EditorSeriesDashboardView`  | Tổng quan duyệt cả Series: chờ duyệt, chờ xác minh, yêu cầu sửa mở, lỗi nhất quán, tỉ lệ duyệt lần đầu theo chương (`GET /series/{id}/editor/review-stats`) |
| `editor/dashboard/:chapterId`                            | `EditorChapterDashboardView` | Tổng quan duyệt một chương: yêu cầu sửa chờ xác minh / còn mở, lỗi nhất quán chưa xử lý                                                                     |
| `review-queue` (cấp workspace)                           | `EditorReviewQueueView`      | Hàng đợi bài chờ duyệt phân loại theo giai đoạn (E02)                                                                                                       |
| `editor/desk`                                            | `EditorDeskView`             | Bàn duyệt cũ cấp Series cho Producer; Editor được chuyển sang `review-queue`                                                                                |
| `script`                                                 | `ScriptChapterList` (shared) | Danh sách kịch bản chung (bảng gọn, có sắp xếp); bấm chương mở `ScriptReviewView`                                                                           |
| `chapters/:chapterId/script/review?assignmentId=`        | `ScriptReviewView`           | Duyệt kịch bản: nhận xét theo dòng/phân cảnh                                                                                                                |
| `chapters/:chapterId/review/:taskId`                     | `ReviewView`                 | Duyệt tranh của một việc Page/Panel; link cả chương và việc Review cấp chương chuyển sang màn Sản xuất chương                                               |
| `editor/bible`                                           | chuyển hướng `../bible`      | Duyệt thiết kế Series Bible: Artist nộp concept → Editor xác nhận (`WriterEndorsed`) hoặc yêu cầu vẽ lại (`ReworkRequired`); Producer khoá canon            |

## 2B. Cấp Studio (Editor UI v2, TASK-19 lượt 2)

- **Tổng quan** (`views/studio/EditorStudioOverview`): header "Chào {tên}" + số mục chờ. KPI có hình: Chờ bạn duyệt kèm vòng tròn theo loại việc (`QueueKindRing`), Yêu cầu sửa đang mở, Đang tranh luận, Thời gian duyệt TB kèm cột 7 ngày (`MiniBars`). Ô không có số liệu (nguồn chưa có hoặc lỗi) thì ẩn, không hiện "—".
- **Làm ngay** dùng `NeedsYouPanel` dùng chung với Producer (8/12 cột): tranh luận hoặc chờ quá 48 giờ là mức gấp (rose), còn lại amber; hiện 8 mục, bấm "Xem tất cả" để mở hết. **Tình trạng việc theo series** ở 4/12 cột.
- **Series bạn phụ trách duyệt** dùng `SeriesCompactList` (bảng gọn chung với Producer); cột cuối là số việc chờ Editor (`attention`) thay cho CR mở.
- **Cần duyệt** (`EditorReviewQueueView`): 3 cột theo giai đoạn giữ nguyên; lọc Series ▸ Chương ▸ Loại bằng select trên URL (`?series=&chapter=&kind=`, đổi series thì bỏ chương, có "Xoá lọc"); cột có nhiều series chia làn theo series gập được; thời gian chờ trên thẻ đổi màu (>24h amber, >48h rose).
- **Lịch hạn**: dùng chung `StudioScheduleView` với mọi vai (CTR-10, `defaultScope='mine'`, `readOnly`): mặc định chỉ series mình tham gia, có công tắc Của tôi / Cả studio (`?scope=studio`), khối Cần chú ý, lọc `?series=`; không có form đặt hạn.

## 2C. Cấp Series (Editor UI v2, TASK-19 lượt 3)

- **Tổng quan series** (`views/series/EditorSeriesOverview`): KPI Chờ bạn duyệt kèm vòng tròn theo loại việc của series; ô CR mở ẩn khi lỗi số liệu (đã có Alert), ô Vòng sửa TB ẩn khi chưa có số. Panel **Việc chờ bạn ở series** dùng `NeedsYouPanel` dạng `compact` (tối đa 5, rỗng = 1 dòng emerald). **Tiến độ công đoạn** lấy từ lưới việc của chương đang sản xuất qua `buildPipelineSummary` (bỏ công đoạn tắt, có vạch cổng `StageGateMarker` dùng chung với Producer); tên công đoạn và đoạn thanh mở `production?tab=grid&stage=`. Hạn đã qua tô rose ở bảng chương.
- **Ê-kíp**: popup chỉ xem `SeriesCrewDialog` mở từ nút trên `SeriesHeader` (RDS-V02); không còn màn Nhân sự riêng.
- **Màn duyệt kịch bản chuẩn** là `ScriptReviewView` (`chapters/:id/script/review`, đọc đúng bản Writer đã gửi): hàng đợi (E08), thông báo và danh sách tiền sản xuất ở tổng quan series cùng dẫn về đây. Tab Kịch bản trong sản xuất chương là bản xem nhanh, có link "Mở màn duyệt đầy đủ".
- Dòng hàng đợi → `NeedsYouItem` dùng chung ở `utils/queueNeedsYou.ts` cho cả cấp Studio và Series.

## 3. Bố cục chung của màn duyệt

Bản nộp ở giữa, cột phải có hai tab **Nhận xét** / **Kiểm tra**, thanh quyết định ở đáy cột phải.

- **Nhận xét = yêu cầu sửa.** Nhận xét (dòng kịch bản, hoặc vùng khoanh trên tranh) được giữ làm nháp theo từng lần nộp và chỉ gửi khi trả bài; mỗi nhận xét thành một `ChangeRequest`.
- **Trả bài** bắt buộc có nhận xét chung (BR-06). **Duyệt** bị khoá khi còn nháp chưa gửi hoặc còn yêu cầu sửa `Open`/`Resolved`; lý do hiện bằng chữ.
- Yêu cầu sửa `Resolved`: **Đạt** (Verified) hoặc **Chưa đạt** (mở lại, bắt buộc lý do). Yêu cầu `Open`: **Bỏ yêu cầu** (Rejected, bắt buộc lý do).
- Phát hiện nhất quán: Bỏ qua / Cần làm rõ bắt buộc ghi lý do (BR-21). Lý do nhập tại chỗ (`shared/components/ReasonForm`), không dùng `window.prompt`.
- Người nhận việc không duyệt được việc của mình; backend chặn (403), giao diện chỉ báo lý do.
- `ReviewView` và tab Duyệt trang dùng chung kiểu: trạng thái là chữ kèm chấm vuông (`StatusText`, tông theo `review-shared/statusTone`: cam cần xử lý, xám đang chờ, đen đã xong, đỏ phải sửa lại), nút viền mực, mỗi màn một nút cam. Dưới 1024px các cột xếp dọc và cuộn cả trang.
- Độ lệch hình ảnh ghi **Ảnh cũ đã chấm** khi khung hoặc trang đã có bản mới hơn ảnh được chấm (`shared/features/visual-consistency/replacedArtwork`).

## 3B. Màn Sản xuất chương của Editor (`production`, `EditorChapterProductionView`)

Bố cục theo màn Producer (`ChapterProductionView`):

- **Đầu trang gọn** (`ChapterFrame appearance='head'`): `ChapterSwitcher` (có số việc của bạn ở từng chương), số trang và hạn, nút tiến độ (`ChapterFrameStepper variant='menu'`), Phản hồi xem trước, Lịch sử, rồi hàng tab. Không còn cột chương bên trái.
- **Mỗi thông tin ghi một chỗ:** số trang tô đen là trang đang mở, vạch dưới số là trạng thái; bên cạnh là trạng thái bằng chữ (`StatusText`). Nút cam duy nhất là Duyệt.
- **Đồ thị AI** (`shared/features/ai-agents/AiVersionGraphModal`): bên trái là các bản theo từng bước (trục đen là bản chính, nhánh xám là nháp AI), bên phải là ảnh so sánh A/B.
- **Tab Duyệt trang** (`views/production/ChapterReviewTab`): một hàng điều hướng trang duy nhất (‹ dải trang ›, trạng thái trang, phím tắt, Đồ thị AI, "Trang chờ duyệt tiếp"). Cột phải rộng 340px, cột tranh `min-w-0` để không tràn trên màn cao.
- **Đầu tab ghi cổng duyệt của trang đang mở:** `Bố cục › Tranh và chữ` (cổng đã qua có dấu ✓) kèm một dòng trạng thái. Trang chưa nộp hoặc đã duyệt xong thì chỉ xem: ẩn form yêu cầu sửa và nút Duyệt, phiếu sửa và phân loại nhất quán vẫn thao tác được. Bản dịch (chữ gốc và chữ dịch đặt trên tranh Ink/Color đã ghép) duyệt ở tab Bản dịch.
- **Công cụ thêm ở cột phải** (`views/production/PageReviewTools`): trạng thái từng công đoạn của trang kèm nút Mở lại ô đã duyệt; chạy Kiểm tra nét vẽ / Kiểm tra kịch bản và xem khung lệch theo ngưỡng (trong mục Kiểm tra nhất quán, mở sẵn bằng `?sub=consistency`); Danh sách tự kiểm lưu trên máy theo chương; Trả về việc cho đúng một công đoạn đang chờ duyệt với nhận xét riêng từng khung.
- **Final chờ đủ Ink/Color và Letter, trả về theo lớp (Q41):** chọn lớp Tranh thì chỉ Artist nộp lại Ink/Color, lớp Chữ thì chỉ Letterer nộp lại Letter; dòng gợi ý dưới ô Lớp ghi rõ ai nộp lại. Lớp không có ô đang chờ (vd Ink đã tự duyệt) thì phiếu gửi qua ô đang chờ của lớp kia, backend chuyển sang ô đúng lớp (`getTargetTaskForLayer`).
- **Trả sửa lớp Chữ theo bóng thoại (BR-39):** chọn lớp Chữ thì ảnh trang hiện khung từng bóng thoại (`BalloonPickOverlay`, `reviewBalloons`); bấm bóng tạo vùng khoanh trùng khung bóng, gắn vào khung tranh chứa bóng, bấm lại để bỏ. Trả lớp Chữ làm được ngay khi Letter đã nộp, không chờ Ink/Color (chỉ Duyệt mới chờ đủ nhánh). Bàn đặt chữ của Letterer khoanh đỏ các bóng còn phiếu Chữ `Open` (`letterReworkMarks`).
- **Tab Đọc chương và duyệt cả chương (Q42)** (`shared/features/production/ReadTab`, `ChapterReviewBar`): nút chuyển Từng trang / Cả chương. Cả hai chế độ hiện tranh đã ghép thoại và SFX (`chapter-reader/letteredPage.renderLetteredPage`). Khi series bật công đoạn Review cấp chương (vai Editor), thanh "Duyệt cả chương" ở đầu tab đếm số trang đã qua Final; nút **Xác nhận duyệt chương** chỉ bật khi mọi trang đã qua Final, gọi `POST /chapters/{id}/task-grid/chapter-review/confirm`. Bảng việc của Producer tách cột Duyệt trang (trang đã nộp chờ duyệt) và Duyệt cả chương; thẻ duyệt chương mở thẳng tab Đọc chương cho Editor. Lưới ô việc ghi nhãn cổng là Duyệt từng trang hoặc Duyệt cả chương.
- **Duyệt phác thảo (Gate 1) là giao diện riêng:** khi trang đang chờ duyệt bố cục, ẩn chế độ xem (Tranh + chữ / Chỉ tranh / So với phác thảo), nút Chỉ SFX và ô chọn Lớp. Chỉ còn ảnh phác thảo, chọn/khoanh khung và banner "Duyệt bố cục". Các công đoạn sau vẫn có đủ công cụ.
- Hàng đợi (`hooks/editorQueueText.ts`): tên mục Bible không kèm mã, loại Bible và tên ngôn ngữ được dịch; ô lọc loại có 0 mục bị ẩn (trừ ô đang chọn).
- Việc của tôi: mục Editor mở thẳng tab Duyệt trang của chương. Link Bible có `rev=` mở đúng era chứa bản đó; Editor không có `era` thì mở era đang chờ duyệt.

## 4. Cấu trúc thư mục

- `views/review-shared/`: trạng thái yêu cầu sửa, lưu nháp theo lần nộp, `ReasonForm`, `DecisionBar`.
- `views/script-review/`: bản thảo đọc theo cảnh, tab Nhận xét, tab Kiểm tra (Bible Gate, nhất quán, đóng băng của Producer).
- `views/artwork-review/`: `useSubmissionArtworks` (ghép trang từ ảnh Panel, lớp chữ của việc Letter, link ảnh ngắn hạn BR-16), canvas khoanh vùng, tab Nhận xét, tab Nhất quán hình ảnh (`VisualChecksTab`).
- Đối chiếu ảnh Vision (`ReviewView` / `VisualChecksTab` và `PageReviewTools` / `ConsistencyChecks` của tab Duyệt trang): dùng chung `VisionFindingImages` + `withDesignSheets` (`src/shared/features/visual-consistency/`). Series Bible chỉ tải qua `useQuery` khi có phát hiện (lỗi tải Bible vẫn hiện ảnh đã chấm, không vỡ tab). Ảnh gập sẵn trong `<details>` (`ConsistencyChecks`: mọi phát hiện; `VisualChecksTab`: phát hiện `Stale`) và chỉ gọi lấy link ảnh khi mở. Bấm ảnh phóng to bằng `ImageViewerLightbox`.
