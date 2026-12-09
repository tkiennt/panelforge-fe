export interface EditionProgressResult {
  translated: number;
  total: number;
  overflow?: number;
}

export interface EditionPageStateResult {
  pageNumber: number;
  state: 'todo' | 'doing' | 'review' | 'fix' | 'done';
}

/**
 * GET /api/chapters/{chapterId}/editions/{lang}/progress [pending - C1/C2]
 * Tiến độ bản dịch theo bóng thoại (số bóng đã dịch / tổng số bóng).
 * Mặc định trả null khi chưa có API backend.
 * Khi VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu từ mock html.
 */
export async function getEditionProgress(
  _chapterId: string,
  _lang: string,
): Promise<EditionProgressResult | null> {
  const isMock = import.meta.env.VITE_PENDING_API_MOCK === 'true';

  if (!isMock) {
    return null;
  }

  return {
    translated: 18,
    total: 24,
    overflow: 0,
  };
}

/**
 * GET /api/chapters/{chapterId}/editions/{lang}/pages/states [pending - C1/C2]
 * Trạng thái bản dịch từng trang.
 * Mặc định trả [] khi chưa có API backend.
 * Khi VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu từ mock html.
 */
export async function getEditionPageStates(
  _chapterId: string,
  _lang: string,
): Promise<EditionPageStateResult[]> {
  const isMock = import.meta.env.VITE_PENDING_API_MOCK === 'true';

  if (!isMock) {
    return [];
  }

  return [
    { pageNumber: 1, state: 'done' },
    { pageNumber: 2, state: 'done' },
    { pageNumber: 3, state: 'fix' },
    { pageNumber: 4, state: 'review' },
    { pageNumber: 5, state: 'doing' },
    { pageNumber: 6, state: 'todo' },
  ];
}
