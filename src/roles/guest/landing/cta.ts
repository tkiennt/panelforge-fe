/** Nút kêu gọi của landing: khối phẳng viền đậm, trỏ vào thì đổi màu. */
const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 px-5 text-sm font-bold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-4';

/** Hành động chính (cam): nền cam, trỏ vào thì đậm hơn. */
export const CTA_PRIMARY = `${BASE} border-studio-accent-dark bg-[var(--studio-action)] text-studio-accent-ink hover:bg-[var(--studio-action-hover)] focus-visible:outline-studio-accent`;

/** Hành động phụ: mặt giấy, viền xám mực; trỏ vào thì viền đậm lên thành mực. */
export const CTA_SECONDARY = `${BASE} border-studio-line-strong bg-studio-paper-pure text-studio-ink hover:border-studio-ink focus-visible:outline-studio-ink`;

/** Bản nhỏ cho thanh điều hướng. */
export const CTA_SMALL = 'min-h-9 px-4';

/** Mặt thẻ của landing: viền mảnh, bo mềm, không bóng. */
export const SURFACE = 'rounded-2xl border border-studio-line-soft bg-studio-paper-pure';
