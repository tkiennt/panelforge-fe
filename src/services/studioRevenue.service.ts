import axiosClient from '@/api/axiosClient';
import { workspaceService } from './workspace.service';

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
  releaseDate?: string;
  views?: number;
  uniqueReaders?: number;
  revenueByLanguage: Record<string, number>;
  totalRevenueVnd: number;
  editionStatusByLanguage?: Record<string, string>;
}

export interface SeriesRevenueDetailDto {
  seriesId: string;
  languages: string[];
  totalRevenueVnd: number;
  totalReads: number;
  uniqueReaders?: number;
  readsByLanguage?: Record<string, number>;
  chapters: SeriesChapterRevenueItemDto[];
}

interface StudioSale {
  seriesId: string;
  title: string;
  language: string;
  year: number;
  month: number;
  amount: number;
}

const requests = new Map<string, Promise<StudioSale[]>>();

function loadSales(workspaceId: string) {
  const pending = requests.get(workspaceId);
  if (pending) return pending;
  const request = axiosClient
    .get<StudioSale[]>('/workspaces/' + workspaceId + '/studio-sales')
    .then((response) => response.data)
    .finally(() => requests.delete(workspaceId));
  requests.set(workspaceId, request);
  return request;
}

export const studioRevenueService = {
  async getStudioRevenueMonthly(
    workspaceId: string,
    count: number,
  ): Promise<StudioMonthlyRevenueDto> {
    const rows = await loadSales(workspaceId);
    const now = new Date();
    const end = now.getUTCFullYear() * 12 + now.getUTCMonth();
    const start = end - count + 1;
    const months = Array.from({ length: count }, (_, i) => 'T' + (((start + i) % 12) + 1));
    const series = new Map<string, StudioMonthlyRevenueDto['seriesBreakdown'][number]>();
    for (const row of rows) {
      const index = row.year * 12 + row.month - 1 - start;
      if (index < 0 || index >= count) continue;
      const item = series.get(row.seriesId) ?? {
        seriesId: row.seriesId,
        seriesTitle: row.title,
        monthlyAmounts: Array<number>(count).fill(0),
      };
      item.monthlyAmounts[index] += row.amount;
      series.set(row.seriesId, item);
    }
    return { months, seriesBreakdown: [...series.values()] };
  },

  /** `count` tháng gần nhất cho `totalAmountVnd`, cùng kỳ với `getStudioRevenueMonthly`; bỏ trống = mọi tháng. */
  async getStudioRevenueLanguages(
    workspaceId: string,
    count?: number,
  ): Promise<StudioLanguageRevenueDto> {
    const rows = await loadSales(workspaceId);
    const now = new Date();
    const end = now.getUTCFullYear() * 12 + now.getUTCMonth();
    const languages = new Map<string, StudioLanguageRevenueDto['languages'][number]>();
    for (const row of rows) {
      const item = languages.get(row.language) ?? {
        code: row.language,
        monthAmountVnd: 0,
        totalAmountVnd: 0,
        seriesTitles: [] as string[],
      };
      if (row.year === now.getUTCFullYear() && row.month === now.getUTCMonth() + 1)
        item.monthAmountVnd += row.amount;
      const index = row.year * 12 + row.month - 1;
      if (count == null || (index <= end && index > end - count)) item.totalAmountVnd += row.amount;
      if (!item.seriesTitles.includes(row.title)) item.seriesTitles.push(row.title);
      languages.set(row.language, item);
    }
    return { languages: [...languages.values()] };
  },

  async getSeriesRevenue(
    workspaceId: string,
    seriesId: string,
    language?: string,
  ): Promise<SeriesRevenueDetailDto> {
    const data = await workspaceService.getReadershipDashboard(workspaceId, { seriesId, language });
    return {
      seriesId,
      languages: data.byLanguage.map((row) => row.language),
      totalRevenueVnd: data.totals.revenueVnd,
      totalReads: data.totals.views,
      uniqueReaders: data.totals.uniqueReaders,
      readsByLanguage: Object.fromEntries(
        data.byLanguage.map((row) => [row.language, row.stats.views]),
      ),
      chapters: (data.series.find((s) => s.seriesId === seriesId)?.chapters ?? []).map(
        (chapter) => ({
          chapterId: chapter.chapterId,
          chapterNumber: chapter.chapterNumber,
          title: chapter.title ?? '',
          views: chapter.stats.views,
          uniqueReaders: chapter.stats.uniqueReaders,
          revenueByLanguage: chapter.revenueByLanguage ?? {},
          totalRevenueVnd: chapter.stats.revenueVnd,
        }),
      ),
    };
  },
};
