/** Đường dẫn khu độc giả: chi tiết bộ truyện và trình đọc là trang riêng (không còn là modal). */

export const catalogSeriesPath = (seriesId: string): string =>
  `/catalog/series/${encodeURIComponent(seriesId)}`;

export const catalogReadPath = (
  chapterId: string,
  options: { lang?: string | null; page?: number | null } = {},
): string => {
  const params = new URLSearchParams();
  if (options.lang) params.set('lang', options.lang);
  if (options.page && options.page > 1) params.set('page', String(options.page));
  const query = params.toString();
  return `/catalog/read/${encodeURIComponent(chapterId)}${query ? `?${query}` : ''}`;
};
