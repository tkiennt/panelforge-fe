/** Tên phân cảnh Backend đặt sẵn khi chương chưa chia cảnh (Scene.DefaultSceneHeading). */
const PLACEHOLDER_SCENE_TITLES = new Set(['default scene']);

/** Ẩn tên phân cảnh mặc định (tiếng Anh, do hệ thống tạo) để giao diện dùng "Phân cảnh N". */
export const displaySceneTitle = (title?: string | null): string | null => {
  const trimmed = title?.trim();
  if (!trimmed || PLACEHOLDER_SCENE_TITLES.has(trimmed.toLowerCase())) return null;
  return trimmed;
};

const DEFAULT_VARIANT_NAMES = new Set(['mặc định', 'default']);

/** Biến thể nhân vật mặc định không cần nhãn riêng trên từng câu thoại. */
export const isDefaultVariant = (variant?: string | null): boolean =>
  !variant || DEFAULT_VARIANT_NAMES.has(variant.trim().toLowerCase());
