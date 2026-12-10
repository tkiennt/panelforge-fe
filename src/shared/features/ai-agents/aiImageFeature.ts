/**
 * Quyết định 2026-12-10: AI sinh ảnh ẩn hoàn toàn khỏi giao diện. Code và API vẫn giữ;
 * đổi cờ này thành true để mở lại mọi lối vào.
 */
export const AI_IMAGE_UI_ENABLED = false;

/** Series dùng AI sinh ảnh chỉ khi tính năng đang hiện trên giao diện. */
export const isAiImageSeries = (level?: string | null): boolean =>
  AI_IMAGE_UI_ENABLED && !!level && level !== 'Off';
