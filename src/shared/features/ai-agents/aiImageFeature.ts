/**
 * 2026-12-14: AI sinh ảnh mở lại. Key ảnh cấu hình một chỗ ở Admin (Cấu hình AI → API + tuyến Ảnh), dùng cho mọi Studio.
 */
export const AI_IMAGE_UI_ENABLED = true;

/** Hạn mức ảnh theo từng Studio: ẩn, key ảnh dùng chung cả hệ thống không cấu hình riêng cho Studio. */
export const AI_IMAGE_STUDIO_QUOTA_UI_ENABLED = false;

/** Series dùng AI sinh ảnh chỉ khi tính năng đang hiện trên giao diện. */
export const isAiImageSeries = (level?: string | null): boolean =>
  AI_IMAGE_UI_ENABLED && !!level && level !== 'Off';

/** Query key trạng thái nộp chương ảnh AI (Plan 19 §6). */
export const aiSubmissionKey = (chapterId: string) => ['ai-submission', chapterId] as const;
