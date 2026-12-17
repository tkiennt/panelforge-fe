import { useState } from 'react';

/**
 * Phân trang phía client cho danh sách API trả về trọn vẹn.
 * Trang quay về 1 khi `resetKey` đổi (truyền chuỗi bộ lọc); mặc định là độ dài danh sách, vì mảng
 * lọc lại mỗi lần render nên không so được theo tham chiếu.
 */
export function useClientPagination<T>(
  items: readonly T[],
  pageSize: number,
  resetKey: unknown = items.length,
) {
  const [state, setState] = useState({ page: 1, key: resetKey });
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Object.is(state.key, resetKey) ? Math.min(state.page, totalPages) : 1;
  const start = (page - 1) * pageSize;

  return {
    page,
    totalPages,
    pageItems: items.slice(start, start + pageSize),
    total: items.length,
    setPage: (next: number) =>
      setState({ page: Math.min(Math.max(1, next), totalPages), key: resetKey }),
  };
}
