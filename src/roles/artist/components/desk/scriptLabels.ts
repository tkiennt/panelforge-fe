const DEFAULT_VARIANT_NAMES = new Set(['mặc định', 'default']);

/** Biến thể nhân vật mặc định không cần nhãn riêng trên từng câu thoại. */
export const isDefaultVariant = (variant?: string | null): boolean =>
  !variant || DEFAULT_VARIANT_NAMES.has(variant.trim().toLowerCase());
