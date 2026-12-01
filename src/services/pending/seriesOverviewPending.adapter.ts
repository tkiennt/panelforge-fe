/**
 * Adapter cho các chức năng chưa có endpoint ở backend phục vụ P06 (Tổng quan series).
 * Mặc định trả null khi chưa có API theo quy chuẩn task prod-08a-fix.
 * Khi import.meta.env.VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu nhỏ từ mock HTML.
 */

export interface SeriesWeeklyThroughputDto {
  points: Array<{ week: string; count: number }>;
  goal: number | null;
}

export interface ChangeRequestReasonItemDto {
  reason: string;
  count: number;
}

const isMock = (): boolean => {
  return import.meta.env.VITE_PENDING_API_MOCK === 'true';
};

export const seriesOverviewPendingAdapter = {
  // Tạm thời trả null vì backend chưa có endpoint throughput (dự kiến C2b)
  getSeriesThroughput: async (_seriesId: string): Promise<SeriesWeeklyThroughputDto | null> => {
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
    return null;
  },

  // Tạm thời trả null vì backend chưa có endpoint lý do yêu cầu sửa (dự kiến C2b)
  getChangeRequestReasons: async (
    _seriesId: string,
  ): Promise<ChangeRequestReasonItemDto[] | null> => {
    if (isMock()) {
      return [
        { reason: 'Sai thiết kế nhân vật', count: 12 },
        { reason: 'Chữ tràn / sai lời', count: 8 },
        { reason: 'Phối cảnh', count: 5 },
        { reason: 'Lệch kịch bản', count: 3 },
      ];
    }
    return null;
  },

  // Tạm thời trả null vì backend chưa có endpoint số yêu cầu sửa tranh luận (dự kiến C2b)
  getSeriesDisputedCrCount: async (_seriesId: string): Promise<number | null> => {
    if (isMock()) {
      return 2;
    }
    return null;
  },
};
