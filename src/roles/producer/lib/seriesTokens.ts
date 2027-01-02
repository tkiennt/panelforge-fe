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
    bgClass: 'bg-studio-chart-1',
    textClass: 'text-studio-chart-1',
    fillClass: 'fill-studio-chart-1',
    get hex() {
      return getThemeColor('chartAccent');
    },
  },
  {
    bgClass: 'bg-studio-chart-2',
    textClass: 'text-studio-chart-2',
    fillClass: 'fill-studio-chart-2',
    hex: '#3B82F6',
  },
  {
    bgClass: 'bg-studio-chart-3',
    textClass: 'text-studio-chart-3',
    fillClass: 'fill-studio-chart-3',
    get hex() {
      return getThemeColor('chartResource');
    },
  },
  {
    bgClass: 'bg-studio-chart-4',
    textClass: 'text-studio-chart-4',
    fillClass: 'fill-studio-chart-4',
    get hex() {
      return getThemeColor('chartViolet');
    },
  },
  {
    bgClass: 'bg-studio-chart-6',
    textClass: 'text-studio-chart-6',
    fillClass: 'fill-studio-chart-6',
    hex: '#F43F5E',
  },
  {
    bgClass: 'bg-studio-chart-5',
    textClass: 'text-studio-chart-5',
    fillClass: 'fill-studio-chart-5',
    get hex() {
      return getThemeColor('chartAmber');
    },
  },
  {
    bgClass: 'bg-studio-chart-7',
    textClass: 'text-studio-chart-7',
    fillClass: 'fill-studio-chart-7',
    hex: '#14B8A6',
  },
  {
    bgClass: 'bg-studio-chart-8',
    textClass: 'text-studio-chart-8',
    fillClass: 'fill-studio-chart-8',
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
