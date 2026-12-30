// src/services/catalog.service.ts
import axiosClient from '../api/axiosClient';
import { isAxiosError } from 'axios';
import { translate } from '@/lib/i18n';
import { getServiceErrorMessage } from '@/lib/api-error';

export interface PublicSeriesDto {
  id: string;
  title: string;
  synopsis?: string | null;
  genre: string;
  format: string;
  readingDirection: 'RightToLeft' | 'LeftToRight';
  readerLayout?: 'Paged' | 'VerticalScroll';
  studioName: string;
  /** COL-07: tên Writer nguyên tác của Series CoProduced. */
  originAuthorName?: string | null;
  publishedChapterCount: number;
  latestPublishedAt?: string | null;
  coverUrl?: string | null;
  isCompleted?: boolean;
  createdAt?: string | null;
  viewCount?: number;
  viewsLast1Day?: number;
  viewsLast7Days?: number;
  viewsLast30Days?: number;
}

export interface PublicChapterLanguageDto {
  language: string;
  priceVnd: number;
  isUnlocked?: boolean;
  unlocked?: boolean;
}

export interface PublicChapterDto {
  id: string;
  chapterNumber: number;
  title?: string | null;
  publishedAt?: string | null;
  coverUrl?: string | null;
  isLocked?: boolean;
  priceVnd?: number;
  isUnlocked?: boolean;
  isFree?: boolean;
  languages?: PublicChapterLanguageDto[];
}

export interface PublicSeriesDetailDto {
  id: string;
  title: string;
  synopsis?: string | null;
  genre: string;
  format: string;
  readingDirection: 'RightToLeft' | 'LeftToRight';
  readerLayout?: 'Paged' | 'VerticalScroll';
  studioName: string;
  /** COL-07: tên Writer nguyên tác của Series CoProduced. */
  originAuthorName?: string | null;
  language?: string;
  chapters: PublicChapterDto[];
  coverUrl?: string | null;
  isCompleted?: boolean;
  viewCount?: number;
  ratingAverage?: number;
  ratingCount?: number;
}

export interface PublicPageReadDto {
  id: string;
  pageNumber: number;
  width?: number;
  height?: number;
  /** null khi trang nằm ngoài phần xem trước của ấn bản trả phí chưa mở khóa (BR-33). */
  imageUrl?: string | null;
  isLocked?: boolean;
  isUnlocked?: boolean;
  isPreview?: boolean;
}

export interface PublicAiStageDto {
  slug?: string | null;
  name?: string | null;
}

export interface PublicChapterReadDto {
  id: string;
  seriesId: string;
  seriesTitle: string;
  readingDirection: 'RightToLeft' | 'LeftToRight';
  readerLayout?: 'Paged' | 'VerticalScroll';
  chapterNumber: number;
  title?: string | null;
  publishedAt?: string | null;
  pages: PublicPageReadDto[];
  coverUrl?: string | null;
  language?: string;
  languages?: PublicChapterLanguageDto[];
  availableLanguages?: PublicChapterLanguageDto[];
  currentLanguage?: string;
  isLocked?: boolean;
  priceVnd?: number;
  isUnlocked?: boolean;
  isFree?: boolean;
  aiStages?: PublicAiStageDto[] | null;
  translationAiAssisted?: boolean | null;
}

export interface PublicCatalogPagedResult {
  items: PublicSeriesDto[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Đổi đường dẫn ảnh tương đối trả về từ BE (vd "/api/catalog/chapters/.../pages/.../image") thành URL tuyệt đối
 */
export function resolveCatalogImageUrl(relativeUrl: string): string {
  if (!relativeUrl) return '';
  if (/^https?:\/\//i.test(relativeUrl)) return relativeUrl;
  const base = axiosClient.defaults.baseURL ?? '';
  const origin = /^https?:\/\//i.test(base) ? base : window.location.origin;
  return new URL(relativeUrl, origin).toString();
}

function extractError(error: any, defaultMsg: string): string {
  return getServiceErrorMessage(error, defaultMsg);
}

/** Body beacon đọc — khớp `ReadHeartbeatRequest` của Backend. */
export interface ReadHeartbeatPayload {
  sessionId: string;
  pageIndex: number;
  dwellSeconds: number;
  completed: boolean;
  platform: 'web' | 'mobile';
  languageCode?: string;
}

/** Khớp `ChapterRatingSummaryDto` của Backend. */
export interface ChapterRatingSummaryDto {
  chapterId: string;
  ratingAverage: number;
  ratingCount: number;
  myRating: number | null;
}

/** Lọc trạng thái và thứ tự cho GET /api/catalog/series (`?status=` / `?sort=`). */
export type PublicCatalogStatus = 'all' | 'ongoing' | 'completed';
export type PublicCatalogSort = 'updated' | 'views' | 'newest';

export const catalogService = {
  /**
   * Lấy danh sách truyện đã xuất bản công khai (AllowAnonymous) (BR-23 / BR-24)
   * GET /api/catalog/series
   */
  getPublicSeries: async (params?: {
    search?: string;
    genre?: string;
    pageIndex?: number;
    pageSize?: number;
    /** all (mặc định) | ongoing | completed */
    status?: PublicCatalogStatus;
    /** updated (mặc định, chương mới nhất) | views | newest */
    sort?: PublicCatalogSort;
  }): Promise<PublicCatalogPagedResult> => {
    try {
      const response = await axiosClient.get('/catalog/series', { params });
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.catalog.getPublicSeriesFailed')),
      );
    }
  },

  /**
   * Xem chi tiết truyện và danh sách các chương đã xuất bản (AllowAnonymous)
   * GET /api/catalog/series/{seriesId}?lang=
   */
  getPublicSeriesDetail: async (
    seriesId: string,
    lang?: string,
  ): Promise<PublicSeriesDetailDto> => {
    try {
      const response = await axiosClient.get(`/catalog/series/${seriesId}`, {
        params: lang ? { lang } : undefined,
      });
      return response.data;
    } catch (error) {
      // Giữ mã HTTP để trang chi tiết phân biệt "không có truyện" (404) với lỗi mạng.
      throw Object.assign(
        new Error(
          extractError(error, translate('errors.services.catalog.getPublicSeriesDetailFailed')),
        ),
        { status: isAxiosError(error) ? error.response?.status : undefined },
      );
    }
  },

  /**
   * Đọc nội dung chương truyện công khai (AllowAnonymous)
   * GET /api/catalog/chapters/{chapterId}
   */
  /**
   * Lấy URL ảnh bìa chương công khai (AllowAnonymous)
   * GET /api/catalog/chapters/{chapterId}/cover
   */
  getPublicChapterCoverUrl: (chapterId: string, versionHash?: string | null): string => {
    const vParam = versionHash ? `?v=${encodeURIComponent(versionHash)}` : '';
    return resolveCatalogImageUrl(`/api/catalog/chapters/${chapterId}/cover${vParam}`);
  },

  getPublicChapter: async (chapterId: string, lang?: string): Promise<PublicChapterReadDto> => {
    try {
      const response = await axiosClient.get(`/catalog/chapters/${chapterId}`, {
        params: lang ? { lang } : undefined,
      });
      return response.data;
    } catch (error) {
      const code = isAxiosError<{ code?: string }>(error) ? error.response?.data?.code : undefined;
      throw Object.assign(
        new Error(extractError(error, translate('errors.services.catalog.getPublicChapterFailed'))),
        { code },
      );
    }
  },

  /**
   * POST /api/catalog/chapters/{chapterId}/views?lang= — một lượt đọc thật (BR-32).
   * Server gộp lượt đọc lại trong 30 phút và trả 403 nếu chương trả phí chưa mở khóa.
   */
  recordChapterView: async (chapterId: string, lang?: string): Promise<void> => {
    await axiosClient.post(`/catalog/chapters/${chapterId}/views`, null, {
      params: lang ? { lang } : undefined,
    });
  },

  /**
   * POST /api/catalog/chapters/{chapterId}/read-heartbeat — beacon đọc (RDR-03, BR-32). `dwellSeconds` là thời gian
   * đọc lũy kế của phiên. `keepalive` để beacon cuối vẫn tới khi đóng tab (giữ interceptor: Bearer + CSRF header).
   */
  sendReadHeartbeat: async (
    chapterId: string,
    beat: ReadHeartbeatPayload,
    keepalive = false,
  ): Promise<void> => {
    await axiosClient.post(`/catalog/chapters/${chapterId}/read-heartbeat`, beat, {
      ...(keepalive ? { adapter: 'fetch', fetchOptions: { keepalive: true } } : {}),
    });
  },

  /** GET /api/catalog/chapters/{chapterId}/rating — điểm TB, số lượt và đánh giá của tôi (RDR-04). */
  getChapterRating: async (chapterId: string): Promise<ChapterRatingSummaryDto> => {
    const response = await axiosClient.get<ChapterRatingSummaryDto>(
      `/catalog/chapters/${chapterId}/rating`,
    );
    return response.data;
  },

  /** PUT /api/catalog/chapters/{chapterId}/rating — đánh giá 1–5 sao (cần đăng nhập, sửa được). */
  rateChapter: async (
    chapterId: string,
    stars: number,
    language?: string,
  ): Promise<ChapterRatingSummaryDto> => {
    const response = await axiosClient.put<ChapterRatingSummaryDto>(
      `/catalog/chapters/${chapterId}/rating`,
      {
        stars,
        language,
      },
    );
    return response.data;
  },

  /**
   * Tạo URL tải ảnh trang chương truyện
   */
  getPublicPageImageUrl: (chapterId: string, pageId: string, lang?: string): string => {
    const langQuery = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    const relativeUrl = `/catalog/chapters/${chapterId}/pages/${pageId}/image${langQuery}`;
    const base = axiosClient.defaults.baseURL ?? '';
    const origin = /^https?:\/\//i.test(base) ? base : window.location.origin;
    // Nếu baseURL có đuôi /api, nối chính xác
    const cleanBase = origin.replace(/\/+$/, '');
    const cleanRel = relativeUrl.replace(/^\/+/, '');
    return `${cleanBase}/${cleanRel}`;
  },
};
