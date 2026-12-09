import type {
  PublicChapterDto,
  PublicSeriesDetailDto,
  PublicSeriesDto,
} from '@/services/catalog.service';

/** Bộ lọc thể loại trên landing; khóa cố định, nhãn lấy từ i18n. */
export const LANDING_GENRES = ['action', 'fantasy', 'scifi', 'slice', 'mystery'] as const;
export type LandingGenre = (typeof LANDING_GENRES)[number];
export type LandingFormat = 'manga' | 'webtoon' | 'comic';

/** Mô hình hiển thị chung cho truyện thật (catalog công khai) và truyện mẫu. */
export interface LandingSeries {
  id: string;
  source: 'api';
  title: string;
  synopsis: string;
  genreLabel: string;
  genre: LandingGenre | null;
  format: LandingFormat;
  studioName: string;
  coverUrl: string | null;
  /** object-position cho ảnh bìa (truyện mẫu dùng chung ảnh minh hoạ). */
  coverPosition?: string;
  /** Phóng ảnh để cắt viền giấy của ảnh minh hoạ có khung sẵn. */
  coverZoom?: number;
  chapterCount: number;
  /** Số chương đọc miễn phí; null khi chưa biết (truyện thật trước khi mở chi tiết). */
  freeChapterCount: number | null;
  hasPaidChapters: boolean;
  rating: number | null;
  viewCount: number | null;
  /** Lượt đọc thật 7 ngày (BR-32); null khi BE không trả. */
  viewsLast7Days: number | null;
  latestPublishedAt: string | null;
}

export type LandingFormatFilter = 'all' | 'manga' | 'webtoon';

/** Truyện thật chưa biết số chương miễn phí: mọi ấn bản đều có trang đọc thử (BR-33). */
const hasPreview = (s: LandingSeries) =>
  s.freeChapterCount == null ? s.chapterCount > 0 : s.freeChapterCount > 0;

export function filterLandingSeries(
  list: LandingSeries[],
  opts: {
    genre: LandingGenre | 'all';
    format: LandingFormatFilter;
    previewOnly: boolean;
    query: string;
  },
): LandingSeries[] {
  const q = strip(opts.query.trim());
  return list.filter(
    (s) =>
      (opts.genre === 'all' || s.genre === opts.genre) &&
      (opts.format === 'all' || s.format === opts.format) &&
      (!opts.previewOnly || hasPreview(s)) &&
      (!q || strip(`${s.title} ${s.studioName} ${s.genreLabel}`).includes(q)),
  );
}

export interface LandingChapter {
  id: string;
  number: number;
  title: string | null;
  isFree: boolean;
  priceVnd: number;
}

const strip = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/gi, 'd')
    .toLowerCase();

const GENRE_PATTERNS: Record<LandingGenre, RegExp> = {
  action: /action|hanh dong|vo thuat|martial/,
  fantasy: /fantasy|gia tuong|huyen|phep thuat|magic/,
  scifi: /sci|khoa hoc|vien tuong|cyber|mecha/,
  slice: /slice|doi thuong|life|hoc duong|school|romance|tinh cam/,
  mystery: /mystery|trinh tham|detective|kinh di|horror|thriller/,
};

export function matchGenre(raw: string | null | undefined): LandingGenre | null {
  if (!raw) return null;
  const text = strip(raw);
  return LANDING_GENRES.find((g) => GENRE_PATTERNS[g].test(text)) ?? null;
}

export function toLandingFormat(
  format: string | null | undefined,
  direction?: string | null,
  readerLayout?: string | null,
): LandingFormat {
  const text = strip(format ?? '');
  if (text.includes('webtoon') || readerLayout === 'VerticalScroll') return 'webtoon';
  if (text.includes('manga') || direction === 'RightToLeft') return 'manga';
  return 'comic';
}

export function fromPublicSeries(dto: PublicSeriesDto): LandingSeries {
  return {
    id: dto.id,
    source: 'api',
    title: dto.title,
    synopsis: dto.synopsis ?? '',
    genreLabel: dto.genre,
    genre: matchGenre(dto.genre),
    format: toLandingFormat(dto.format, dto.readingDirection, dto.readerLayout),
    studioName: dto.studioName,
    coverUrl: dto.coverUrl ?? null,
    chapterCount: dto.publishedChapterCount,
    freeChapterCount: null,
    hasPaidChapters: false,
    rating: null,
    viewCount: dto.viewCount ?? null,
    viewsLast7Days: dto.viewsLast7Days ?? null,
    latestPublishedAt: dto.latestPublishedAt ?? null,
  };
}

/** Chương miễn phí khi BE đánh dấu isFree hoặc mọi ấn bản đều giá 0 (BR-33). */
export function fromPublicChapter(dto: PublicChapterDto): LandingChapter {
  const prices = dto.languages?.map((l) => l.priceVnd) ?? [];
  const priceVnd = dto.priceVnd ?? (prices.length ? Math.min(...prices) : 0);
  const isFree = dto.isFree === true || (!dto.isLocked && priceVnd <= 0);
  return {
    id: dto.id,
    number: dto.chapterNumber,
    title: dto.title ?? null,
    isFree,
    priceVnd: isFree ? 0 : priceVnd,
  };
}

export function fromPublicDetail(
  base: LandingSeries,
  detail: PublicSeriesDetailDto,
): { series: LandingSeries; chapters: LandingChapter[] } {
  const chapters = detail.chapters.map(fromPublicChapter).sort((a, b) => a.number - b.number);
  return {
    series: {
      ...base,
      synopsis: detail.synopsis ?? base.synopsis,
      coverUrl: detail.coverUrl ?? base.coverUrl,
      chapterCount: chapters.length,
      freeChapterCount: chapters.filter((c) => c.isFree).length,
      hasPaidChapters: chapters.some((c) => !c.isFree),
      rating: detail.ratingAverage ?? base.rating,
      viewCount: detail.viewCount ?? base.viewCount,
    },
    chapters,
  };
}

/* ------------------------------------------------------------------ */
/* Truyện mẫu: hiện khi catalog công khai lỗi hoặc chưa có truyện nào. */
/* ------------------------------------------------------------------ */

/** Top tuần theo lượt đọc thật 7 ngày; bỏ truyện chưa có lượt đọc để không dựng số ảo. */
export function topOfWeek(list: LandingSeries[], limit = 5): LandingSeries[] {
  return list
    .filter((s) => (s.viewsLast7Days ?? 0) > 0)
    .sort((a, b) => (b.viewsLast7Days ?? 0) - (a.viewsLast7Days ?? 0))
    .slice(0, limit);
}

/** Mới cập nhật: chương phát hành gần nhất trước. */
export function latestUpdated(list: LandingSeries[], limit = 8): LandingSeries[] {
  const time = (s: LandingSeries) => (s.latestPublishedAt ? Date.parse(s.latestPublishedAt) : 0);
  return list
    .filter((s) => s.latestPublishedAt)
    .sort((a, b) => time(b) - time(a))
    .slice(0, limit);
}
