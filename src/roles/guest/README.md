# Role: Guest (Khách vãng lai / Chưa đăng nhập)

## 1. Mô tả

Khách vãng lai (Guest) là người dùng truy cập PanelForge khi chưa xác thực danh tính. Role này có thể khám phá sản phẩm, tìm hiểu tính năng và tiến hành đăng nhập hoặc đăng ký tài khoản.

## 2. Route & Màn hình

- **Route mặc định**: `/` (`views/LandingPageView.tsx`): cổng đọc truyện cho khách, bọc trong `landing/LandingGate.tsx`.
  - `landing/LandingNav.tsx`: thanh điều hướng, cuộn tới từng khối; nút Mở Studio đi qua `requireAuth({ type: 'OPEN_STUDIO' })`.
  - `landing/HeroCarousel.tsx`: màn đầu, `<h1>` + dải trượt ngang (scroll-snap, mũi tên, chấm chọn, tự chuyển 8s, dừng khi trỏ/focus/giảm chuyển động). Slide 1 giới thiệu Studio với nút cam duy nhất "Mua gói & Mở Studio" → `requireAuth({ type: 'OPEN_STUDIO' })`; các slide sau là truyện nổi bật thật. Màu chỉ dùng token `studio-*` (chế độ tối qua `data-theme="dark"`).
  - `landing/reader/LandingReaderSections.tsx`: xếp hạng tuần và hàng mới cập nhật cạnh/dưới banner (`reader/HeroRails.tsx`: `RankingAside`, `LatestRow`, khung trống khi chưa có dữ liệu), catalog đọc thử (`PreviewCatalogSection`), chi tiết truyện và drawer chương (`SeriesDetailPanel`, `SeriesChapterDrawer`). Dữ liệu ở `useLandingCatalog.ts`. **Không có dữ liệu mẫu trên UI**: catalog rỗng/lỗi hiện khung trống hoặc khung lỗi + Thử lại, hero giữ một khung truyện nổi bật; dữ liệu thật tự lấp vào khi API trả về. Bảng giá cũng không có gói mẫu.
  - `landing/studio/LandingStudioSections.tsx`: khối Studio (`StudioValueStrip`), bảng giá gói Studio (`StudioPricingSection`), footer (`LandingFooter`).
  - id các khối (dùng chung cho nav và section) ở `landing/sections.ts` (`LANDING_SECTION_IDS`, `scrollToLandingSection` tôn trọng giảm chuyển động).
- **`/terms`**: `landing/studio/TermsPage.tsx`, Điều khoản sử dụng công khai (Ví, mở khóa chương, gói Studio).
- **Đăng nhập / đăng ký trang riêng**: `views/LoginPage.tsx`, `views/RegisterPage.tsx` trong `views/AuthLayout.tsx`.
- **Đọc thử không cần đăng nhập** (BR-24): chương miễn phí của truyện thật mở `ChapterReaderModal` qua `openReader(seriesId, chapterId)`. Chương khóa trong trình đọc đi qua `requireAuth({ type: 'BUY_CHAPTER' })`.

## 3. Cổng đăng nhập (auth gate)

- `landing/LandingGate.tsx`: context `useLandingGate()` cung cấp `isAuthenticated`, `requireAuth(action, onAllowed?)`, `openAuth`, `openReader`. Đã đăng nhập thì chạy ngay; chưa thì lưu việc đang chờ rồi mở hộp đăng nhập.
- `landing/AuthGateModal.tsx`: hộp chia đôi, tab Đăng nhập / Tạo tài khoản dùng lại `LoginPage` / `RegisterPage` với prop `onSwitchMode` và `hideBrand` (Email + Mật khẩu, Google, 2FA, OTP vẫn như trang riêng).
- `landing/pendingAction.ts`: lưu việc đang chờ ở sessionStorage `pf_pending_action` (sống qua Google / 2FA), `consumePendingAction()` lấy và xoá một lần.
- Việc đang chờ → trang sau đăng nhập (`resumePathFor`):

| Việc | Trang |
|---|---|
| `BUY_CHAPTER` | `/catalog?series=&chapter=` (chuyển tiếp sang `/catalog/read/...`) |
| `UNLOCK_SERIES` | `/catalog?series=` (chuyển tiếp sang `/catalog/series/:id`) |
| `BUY_STUDIO_PLAN` | `/catalog/pricing?plan=` |
| `OPEN_STUDIO` | `/catalog/pricing` |
| `LOGIN` | trang mặc định theo tài khoản |
