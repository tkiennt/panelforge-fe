// src/services/catalogRanking.service.ts
// Bảng xếp hạng công khai (BE TASK-35) — hợp đồng: PanelForge_FA26SE251/docs/api/catalog-ranking-api.md.
// Mọi con số đến từ lượt đọc thật; FE không tự tính hạng hay độn dữ liệu.
import axiosClient from '../api/axiosClient';

export type RankingType = 'series' | 'chapter';
export type RankingPeriodKey = 'day' | 'week' | 'month' | 'all';
export type MovementState = 'UP' | 'DOWN' | 'UNCHANGED' | 'NEW' | 'UNAVAILABLE';
export type MovementUnavailableReason = 'ALL_TIME_NO_SNAPSHOT' | 'INSUFFICIENT_HISTORY';

export interface RankingMovementDto {
  state: MovementState;
  /** null khi NEW / UNAVAILABLE. */
  previousRank: number | null;
  /** previousRank − rank (dương = tăng hạng); null khi NEW / UNAVAILABLE — không bao giờ coi là 0. */
  delta: number | null;
}

export interface RankingChapterRefDto {
  chapterId: string;
  chapterNumber: number;
  title: string | null;
  publishedAt: string | null;
}

export interface RankingEntryDto {
  entryType: RankingType;
  rank: number;
  metric: string;
  metricValue: number;
  readCount: number;
  movement: RankingMovementDto;
  seriesId: string;
  seriesTitle: string;
  seriesCoverUrl: string | null;
  studioName: string;
  originAuthorName?: string | null;
  genres: string[];
  publicationStatus: 'ONGOING' | 'COMPLETED';
  /** Chỉ có ở entryType = series. */
  latestChapter: RankingChapterRefDto | null;
  /** Các trường chapter* chỉ có ở entryType = chapter. */
  chapterId: string | null;
  chapterNumber: number | null;
  chapterTitle: string | null;
  chapterCoverUrl: string | null;
  chapterPublishedAt: string | null;
}

export interface RankingPageDto {
  items: RankingEntryDto[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
  rankingType: RankingType;
  period: RankingPeriodKey;
  metric: string;
  genre: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  previousPeriodStart: string | null;
  previousPeriodEnd: string | null;
  movementAvailable: boolean;
  movementUnavailableReason: MovementUnavailableReason | null;
  historyStartsAt: string | null;
  timeZone: string;
  generatedAt: string;
}

export interface RankingOverviewDto {
  period: RankingPeriodKey;
  metric: string;
  genre: string | null;
  /** false khi có lọc thể loại — không được ghi là "toàn nền tảng". */
  isPlatformWide: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  timeZone: string;
  totalReads: number;
  eligibleSeriesCount: number;
  eligibleChapterCount: number;
  rankedSeriesCount: number;
  rankedChapterCount: number;
  /** null = không so sánh được (all-time / thiếu lịch sử). */
  seriesMovingUpCount: number | null;
  seriesNewCount: number | null;
  chapterMovingUpCount: number | null;
  chapterNewCount: number | null;
  movementAvailable: boolean;
  movementUnavailableReason: MovementUnavailableReason | null;
  historyStartsAt: string | null;
  generatedAt: string;
}

export interface TrendingSeriesDto {
  rank: number;
  seriesId: string;
  seriesTitle: string;
  seriesCoverUrl: string | null;
  studioName: string;
  originAuthorName?: string | null;
  genres: string[];
  publicationStatus: 'ONGOING' | 'COMPLETED';
  latestChapter: RankingChapterRefDto | null;
  currentReads: number;
  previousReads: number;
  growth: number;
  /** null khi 7 ngày trước đó = 0 (zeroBaseline). */
  growthPercent: number | null;
  zeroBaseline: boolean;
}

export interface TrendingResponseDto {
  available: boolean;
  unavailableReason: MovementUnavailableReason | null;
  currentWindowStart: string;
  currentWindowEnd: string;
  previousWindowStart: string;
  previousWindowEnd: string;
  minCurrentReads: number;
  genre: string | null;
  historyStartsAt: string | null;
  items: TrendingSeriesDto[];
}

export interface RecentlyReleasedSeriesDto {
  seriesId: string;
  seriesTitle: string;
  seriesCoverUrl: string | null;
  studioName: string;
  originAuthorName?: string | null;
  genres: string[];
  publicationStatus: 'ONGOING' | 'COMPLETED';
  latestChapter: RankingChapterRefDto;
  latestChapterCoverUrl: string | null;
}

export interface CatalogGenreDto {
  /** Giá trị gửi nguyên văn cho tham số genre. */
  id: string;
  name: string;
  seriesCount: number;
}

export interface RankingQuery {
  rankingType?: RankingType;
  period?: RankingPeriodKey;
  genre?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

async function get<T>(
  url: string,
  params?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await axiosClient.get<T>(url, { params, signal });
  return response.data;
}

const genreParam = (genre?: string | null) => (genre ? { genre } : {});

export const catalogRankingService = {
  /** GET /api/catalog/rankings */
  getRankings: (q: RankingQuery = {}, signal?: AbortSignal) =>
    get<RankingPageDto>(
      '/catalog/rankings',
      {
        rankingType: q.rankingType,
        period: q.period,
        pageIndex: q.pageIndex,
        pageSize: q.pageSize,
        ...genreParam(q.genre),
      },
      signal,
    ),

  /** GET /api/catalog/rankings/overview — số liệu của toàn phạm vi lọc. */
  getOverview: (
    q: { period?: RankingPeriodKey; genre?: string | null } = {},
    signal?: AbortSignal,
  ) =>
    get<RankingOverviewDto>(
      '/catalog/rankings/overview',
      {
        period: q.period,
        ...genreParam(q.genre),
      },
      signal,
    ),

  /** GET /api/catalog/rankings/trending */
  getTrending: (q: { limit?: number; genre?: string | null } = {}, signal?: AbortSignal) =>
    get<TrendingResponseDto>(
      '/catalog/rankings/trending',
      {
        limit: q.limit,
        ...genreParam(q.genre),
      },
      signal,
    ),

  /** GET /api/catalog/recently-released */
  getRecentlyReleased: (q: { limit?: number; genre?: string | null } = {}, signal?: AbortSignal) =>
    get<RecentlyReleasedSeriesDto[]>(
      '/catalog/recently-released',
      {
        limit: q.limit,
        ...genreParam(q.genre),
      },
      signal,
    ),

  /** GET /api/catalog/genres */
  getGenres: (signal?: AbortSignal) => get<CatalogGenreDto[]>('/catalog/genres', undefined, signal),
};
