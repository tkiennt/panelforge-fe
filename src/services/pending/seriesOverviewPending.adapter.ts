/**
 * Adapter cho các endpoint backend C1/C2 chưa có ở BE phục vụ P06 (Tổng quan series).
 * Mặc định trả dữ liệu rỗng (null/[]/0) theo quy tắc studio-ui-common.md.
 * Khi import.meta.env.VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu nhỏ từ mock HTML.
 */

export interface SeriesWeeklyThroughputDto {
  points: Array<{ week: string; count: number }>;
  goal: number;
}

export interface ChangeRequestReasonItemDto {
  reason: string;
  count: number;
}

const isMock = (): boolean => {
  return import.meta.env.VITE_PENDING_API_MOCK === 'true';
};

export const seriesOverviewPendingAdapter = {
  // GET /api/series/{seriesId}/throughput (C2b)
  getSeriesThroughput: async (_seriesId: string): Promise<SeriesWeeklyThroughputDto> => {
    if (isMock()) {
      return {
        goal: 20,
        points: [
          { week: 'T41', count: 14 },
          { week: 'T42', count: 18 },
          { week: 'T43', count: 12 },
          { week: 'T44', count: 22 },
          { week: 'T45', count: 16 },
          { week: 'T46', count: 20 },
          { week: 'T47', count: 15 },
          { week: 'T48', count: 24 },
        ],
      };
    }
    return { points: [], goal: 0 };
  },

  // GET /api/change-requests/reasons?seriesId={seriesId} (C2b)
  getChangeRequestReasons: async (_seriesId: string): Promise<ChangeRequestReasonItemDto[]> => {
    if (isMock()) {
      return [
        { reason: 'Sai thiết kế nhân vật', count: 12 },
        { reason: 'Chữ tràn / sai lời', count: 8 },
        { reason: 'Phối cảnh', count: 5 },
        { reason: 'Lệch kịch bản', count: 3 },
      ];
    }
    return [];
  },

  // GET /api/series/{seriesId}/change-requests/disputed (C2b)
  getSeriesDisputedCrCount: async (_seriesId: string): Promise<number | null> => {
    if (isMock()) {
      return 2;
    }
    return null;
  },
};
