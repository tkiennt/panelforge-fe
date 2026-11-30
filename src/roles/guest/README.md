# Role: Guest (Khách vãng lai / Chưa đăng nhập)

## 1. Mô tả

Khách vãng lai (Guest) là người dùng truy cập PanelForge khi chưa xác thực danh tính. Role này có thể khám phá sản phẩm, tìm hiểu tính năng và tiến hành đăng nhập hoặc đăng ký tài khoản.

## 2. Route & Màn hình

- **Route mặc định**: `/` (`views/LandingPageView.tsx`): cổng đọc truyện cho khách, bọc trong `landing/LandingGate.tsx`.
  - `landing/LandingNav.tsx`: thanh điều hướng, cuộn tới từng khối; nút Mở Studio đi qua `requireAuth({ type: 'OPEN_STUDIO' })`.
  - `landing/HeroSplit.tsx`: màn đầu, `<h1>` + hai lối ngang nhau (Cho độc giả: đọc thử; Cho studio: nút cam duy nhất "Mua gói & Mở Studio" → `requireAuth({ type: 'OPEN_STUDIO' })`). Màu chỉ dùng token `studio-*` (có chế độ tối qua `data-theme="dark"`).
  - `landing/reader/LandingReaderSections.tsx`: truyện nổi bật (`HeroSpotlight`), truyện thịnh hành (`TrendingSection`), catalog đọc thử (`PreviewCatalogSection`), chi tiết truyện và drawer chương (`SeriesDetailPanel`, `SeriesChapterDrawer`). Dữ liệu ở `useLandingCatalog.ts`; truyện mẫu khi chưa có BE ở `landingSeries.ts`.
  - `landing/studio/LandingStudioSections.tsx`: khối Studio (`StudioValueStrip`), bảng giá gói Studio (`StudioPricingSection`), footer (`LandingFooter`).
  - id các khối (dùng chung cho nav và section) ở `landing/sections.ts` (`LANDING_SECTION_IDS`, `scrollToLandingSection` tôn trọng giảm chuyển động).
- **`/terms`**: `landing/studio/TermsPage.tsx`, Điều khoản sử dụng công khai (Ví, mở khóa chương, gói Studio).
- **Đăng nhập / đăng ký trang riêng**: `views/LoginPage.tsx`, `views/RegisterPage.tsx` trong `views/AuthLayout.tsx`.
- **Đọc thử không cần đăng nhập** (BR-24): chương miễn phí của truyện thật mở `ChapterReaderModal` qua `openReader(seriesId, chapterId)`; truyện mẫu dùng `landing/reader/SamplePreviewReader.tsx`. Chương khóa trong trình đọc đi qua `requireAuth({ type: 'BUY_CHAPTER' })`.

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
