/**
 * Nút kêu gọi của landing: khối có chiều sâu kiểu ô truyện in, bóng cứng lệch xuống dưới;
 * trỏ vào thì nhấc lên 1px, bấm thì ấn xuống sát bóng. Chỉ đổi transform/box-shadow, không animate kích thước.
 */
const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 px-5 text-sm font-bold transition-[transform,box-shadow,background-color,color] duration-150 hover:-translate-y-px active:translate-y-[2px] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-4';

/** Hành động chính (cam): nền chuyển sắc trên-dưới, viền đậm, bóng cam đậm + quầng nhẹ. */
export const CTA_PRIMARY = `${BASE} border-studio-accent-dark bg-linear-to-b from-studio-accent to-studio-accent-hover text-studio-accent-ink shadow-[0_3px_0_0_var(--color-studio-accent-dark),0_14px_28px_-12px_var(--color-studio-accent)] hover:shadow-[0_4px_0_0_var(--color-studio-accent-dark),0_18px_36px_-12px_var(--color-studio-accent)] active:shadow-[0_1px_0_0_var(--color-studio-accent-dark)] focus-visible:outline-studio-accent`;

/** Hành động phụ: mặt giấy, viền xám mực, bóng mảnh; trỏ vào thì đậm lên thành mực. */
export const CTA_SECONDARY = `${BASE} border-studio-line-strong bg-studio-paper-pure text-studio-ink shadow-[0_3px_0_0_var(--color-studio-line-strong)] hover:border-studio-ink hover:shadow-[0_4px_0_0_var(--color-studio-ink)] active:shadow-[0_1px_0_0_var(--color-studio-ink)] focus-visible:outline-studio-ink`;

/** Bản nhỏ cho thanh điều hướng. */
export const CTA_SMALL = 'min-h-9 px-4';

/** Mặt thẻ nổi của landing: viền mảnh, bo mềm, sáng nhẹ từ trên xuống, bóng đổ theo nền (đậm hơn trên dải tối). */
export const SURFACE =
  'rounded-2xl border border-studio-line-soft bg-linear-to-b from-studio-paper-pure to-studio-paper-card shadow-studio-3';
