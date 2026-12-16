import { getThemeColor } from '@/shared/lib/themeColors';
export interface SeriesColorToken {
  bgClass: string;
  textClass: string;
  fillClass: string;
  /** Cùng màu dạng hex cho thư viện biểu đồ (recharts) không đọc được class Tailwind. */
  hex: string;
}

export const SERIES_COLOR_TOKENS: readonly SeriesColorToken[] = [
  {
    bgClass: 'bg-orange-500',
    textClass: 'text-orange-500',
    fillClass: 'fill-orange-500',
    get hex() {
      return getThemeColor('chartAccent');
    },
  },
  {
    bgClass: 'bg-blue-500',
    textClass: 'text-blue-500',
    fillClass: 'fill-blue-500',
    hex: '#3B82F6',
  },
  {
    bgClass: 'bg-emerald-500',
    textClass: 'text-emerald-500',
    fillClass: 'fill-emerald-500',
    get hex() {
      return getThemeColor('chartResource');
    },
  },
  {
    bgClass: 'bg-violet-500',
    textClass: 'text-violet-500',
    fillClass: 'fill-violet-500',
    get hex() {
      return getThemeColor('chartViolet');
    },
  },
  {
    bgClass: 'bg-rose-500',
    textClass: 'text-rose-500',
    fillClass: 'fill-rose-500',
    hex: '#F43F5E',
  },
  {
    bgClass: 'bg-amber-500',
    textClass: 'text-amber-500',
    fillClass: 'fill-amber-500',
    get hex() {
      return getThemeColor('chartAmber');
    },
  },
  {
    bgClass: 'bg-teal-500',
    textClass: 'text-teal-500',
    fillClass: 'fill-teal-500',
    hex: '#14B8A6',
  },
  {
    bgClass: 'bg-pink-500',
    textClass: 'text-pink-500',
    fillClass: 'fill-pink-500',
    hex: '#EC4899',
  },
] as const;

/**
 * Chọn token màu cho series theo thứ tự ổn định trong studio.
 * Nếu có orderedIds, dùng index trong danh sách và quay vòng nếu > 8.
 * Nếu không có, dùng hash của seriesId để đảm bảo cùng seriesId luôn ra cùng màu.
 */
export function getSeriesToken(
  seriesId: string,
  orderedIds?: readonly string[] | null,
): SeriesColorToken {
  if (orderedIds && orderedIds.length > 0) {
    const index = orderedIds.indexOf(seriesId);
    if (index >= 0) {
      return SERIES_COLOR_TOKENS[index % SERIES_COLOR_TOKENS.length];
    }
  }

  if (!seriesId) {
    return SERIES_COLOR_TOKENS[0];
  }

  let hash = 0;
  for (let i = 0; i < seriesId.length; i++) {
    hash = (hash * 31 + seriesId.charCodeAt(i)) >>> 0;
  }
  return SERIES_COLOR_TOKENS[hash % SERIES_COLOR_TOKENS.length];
}
