/** Cờ bật tính năng phụ thuộc endpoint backend chưa có trên mọi môi trường. */
export const features = {
  /** POST /api/chapters/{chapterId}/change-requests/{id}/keep (nhánh BE trungkien-letterer-api). */
  crKeep: import.meta.env.VITE_FEATURE_CR_KEEP === 'true',
  /**
   * Tách khung trong trình duyệt (XY-cut, Tầng 1) ở bàn vẽ Artist. Bản deploy cắt sai nên tắt khi build
   * production và chỉ dùng OpenCV ở Backend; bật lại bằng VITE_FEATURE_BROWSER_PANEL_SPLIT=true.
   */
  browserPanelSplit:
    import.meta.env.DEV || import.meta.env.VITE_FEATURE_BROWSER_PANEL_SPLIT === 'true',
} as const;
