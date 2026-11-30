/** Cờ bật tính năng phụ thuộc endpoint backend chưa có trên mọi môi trường. */
export const features = {
  /** POST /api/chapters/{chapterId}/change-requests/{id}/keep (nhánh BE trungkien-letterer-api). */
  crKeep: import.meta.env.VITE_FEATURE_CR_KEEP === 'true',
} as const;
