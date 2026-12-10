/** Đường dẫn khu độc giả: chi tiết bộ truyện và trình đọc là trang riêng (không còn là modal). */

export const catalogSeriesPath = (seriesId: string, language?: string): string => {
  const path = `/catalog/series/${encodeURIComponent(seriesId)}`;
  return language ? `${path}?${new URLSearchParams({ lang: language })}` : path;
};

export const catalogBackPath = (state: unknown): string => {
  if (state && typeof state === 'object' && 'catalogBackTo' in state) {
    const { catalogBackTo } = state;
    if (typeof catalogBackTo === 'string' && catalogBackTo.startsWith('/catalog?')) {
      const params = new URLSearchParams(catalogBackTo.slice('/catalog?'.length));
      const tab = params.get('tab');
      const allowed =
        tab === 'ranking'
          ? ['tab', 'rankType', 'rankPeriod', 'rankGenre']
          : ['tab', 'updateGenre', 'updatePeriod', 'updateSort', 'updateView'];
      if (
        (tab === 'ranking' || tab === 'updates') &&
        [...params.keys()].every((key) => allowed.includes(key))
      ) {
        return '/catalog?' + params.toString();
      }
    }
    if (
      typeof catalogBackTo === 'string' &&
      (catalogBackTo === '/catalog/library' ||
        /^\/(?:catalog)?(?:\?tab=(?:home|updates|ranking|browse))?$/.test(catalogBackTo))
    ) {
      return catalogBackTo;
    }
  }
  return '/catalog';
};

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
