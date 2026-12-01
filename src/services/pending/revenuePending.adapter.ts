/**
 * Adapter cho các endpoint doanh thu (C1/C2) chưa có sẵn ở backend.
 * Phục vụ P04 (Doanh thu studio) và P09 (Doanh thu series).
 * Mặc định trả null khi chưa có API.
 * Khi import.meta.env.VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu nhỏ từ mock HTML.
 */

export interface StudioMonthlyRevenueDto {
  months: string[]; // e.g. ['T6', 'T7', 'T8', 'T9', 'T10', 'T11']
  seriesBreakdown: Array<{
    seriesId: string;
    seriesTitle: string;
    monthlyAmounts: number[]; // VNĐ theo từng tháng
  }>;
}

export interface StudioLanguageRevenueDto {
  languages: Array<{
    code: string;
    monthAmountVnd: number;
    totalAmountVnd: number;
    seriesTitles: string[];
  }>;
}

export interface SeriesChapterRevenueItemDto {
  chapterId: string;
  chapterNumber: number;
  title: string;
  releaseDate: string;
  revenueByLanguage: Record<string, number>;
  totalRevenueVnd: number;
  editionStatusByLanguage?: Record<string, string>;
}

export interface SeriesRevenueDetailDto {
  seriesId: string;
  languages: string[];
  totalRevenueVnd: number;
  totalReads: number;
  chapters: SeriesChapterRevenueItemDto[];
}

export interface SeriesStorageDto {
  seriesId: string;
  provider: string;
  bucket: string;
  usedGb: number;
  quotaGb: number;
}

const isMock = (): boolean => {
  return import.meta.env.VITE_PENDING_API_MOCK === 'true';
};

export const revenuePendingAdapter = {
  /**
   * GET /api/workspaces/{id}/revenue?months=6 (C1)
   * Tạm thời trả null nếu VITE_PENDING_API_MOCK !== 'true'.
   */
  getStudioRevenueMonthly: async (
    _workspaceId: string,
    _months = 6,
  ): Promise<StudioMonthlyRevenueDto | null> => {
    if (isMock()) {
      return {
        months: ['T6', 'T7', 'T8', 'T9', 'T10', 'T11'],
        seriesBreakdown: [
          {
            seriesId: 's1',
            seriesTitle: 'Kiếm Sĩ Gió',
            monthlyAmounts: [
              22_000_000, 25_000_000, 27_000_000, 31_000_000, 34_000_000, 38_000_000,
            ],
          },
          {
            seriesId: 's2',
            seriesTitle: 'Tiệm Trà Đêm',
            monthlyAmounts: [9_000_000, 11_000_000, 13_000_000, 15_000_000, 17_000_000, 20_000_000],
          },
          {
            seriesId: 's3',
            seriesTitle: 'Robot Số 9',
            monthlyAmounts: [
              10_000_000, 10_000_000, 11_000_000, 12_000_000, 13_000_000, 13_000_000,
            ],
          },
        ],
      };
    }
    return null;
  },

  /**
   * GET /api/workspaces/{id}/revenue/languages (C1)
   */
  getStudioRevenueLanguages: async (
    _workspaceId: string,
  ): Promise<StudioLanguageRevenueDto | null> => {
    if (isMock()) {
      return {
        languages: [
          {
            code: 'vi',
            monthAmountVnd: 45_000_000,
            totalAmountVnd: 240_000_000,
            seriesTitles: ['Kiếm Sĩ Gió', 'Tiệm Trà Đêm', 'Robot Số 9'],
          },
          {
            code: 'en',
            monthAmountVnd: 18_000_000,
            totalAmountVnd: 85_000_000,
            seriesTitles: ['Kiếm Sĩ Gió', 'Tiệm Trà Đêm'],
          },
          {
            code: 'ja',
            monthAmountVnd: 8_000_000,
            totalAmountVnd: 35_000_000,
            seriesTitles: ['Kiếm Sĩ Gió'],
          },
        ],
      };
    }
    return null;
  },

  /**
   * GET /api/series/{seriesId}/revenue?language= (C1)
   */
  getSeriesRevenue: async (
    seriesId: string,
    language?: string,
  ): Promise<SeriesRevenueDetailDto | null> => {
    if (isMock()) {
      return {
        seriesId,
        languages: ['vi', 'en', 'ja'],
        totalRevenueVnd: 142_000_000,
        totalReads: 54_200,
        chapters: [
          {
            chapterId: 'ch-11',
            chapterNumber: 11,
            title: 'Hồi kết bến cũ',
            releaseDate: '15/11',
            revenueByLanguage: {
              vi: 18_000_000,
              en: 6_000_000,
              ja: 3_000_000,
            },
            totalRevenueVnd: 27_000_000,
            editionStatusByLanguage: {
              vi: 'Published',
              en: 'Approved',
              ja: 'InTranslation',
            },
          },
          {
            chapterId: 'ch-10',
            chapterNumber: 10,
            title: 'Gió đổi chiều',
            releaseDate: '01/11',
            revenueByLanguage: {
              vi: 16_000_000,
              en: 5_000_000,
              ja: 2_000_000,
            },
            totalRevenueVnd: 23_000_000,
            editionStatusByLanguage: {
              vi: 'Published',
              en: 'Published',
              ja: 'Published',
            },
          },
          {
            chapterId: 'ch-9',
            chapterNumber: 9,
            title: 'Bóng đao dưới trăng',
            releaseDate: '15/10',
            revenueByLanguage: {
              vi: 15_000_000,
              en: 4_500_000,
              ja: 0,
            },
            totalRevenueVnd: 19_500_000,
            editionStatusByLanguage: {
              vi: 'Published',
              en: 'Published',
              ja: 'None',
            },
          },
        ],
      };
    }
    return null;
  },

  /**
   * GET /api/series/{id}/storage (C2a)
   */
  getSeriesStorage: async (seriesId: string): Promise<SeriesStorageDto | null> => {
    if (isMock()) {
      return {
        seriesId,
        provider: 'Cloudflare R2',
        bucket: 'pf-kiem-si-gio',
        usedGb: 38,
        quotaGb: 100,
      };
    }
    return null;
  },
};
