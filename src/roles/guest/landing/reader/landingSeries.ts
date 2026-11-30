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
  source: 'api' | 'mock';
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
): LandingFormat {
  const text = strip(format ?? '');
  if (text.includes('webtoon') || direction === 'Vertical') return 'webtoon';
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
    format: toLandingFormat(dto.format, dto.readingDirection),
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

interface MockSeed {
  slug: string;
  title: string;
  synopsis: string;
  genreLabel: string;
  genre: LandingGenre;
  format: LandingFormat;
  studioName: string;
  chapters: number;
  free: number;
  price: number;
  rating: number;
  views: number;
  views7d: number;
  hoursAgo: number;
  cover: string;
  coverPosition?: string;
  coverZoom?: number;
}

const MOCK_SEEDS: MockSeed[] = [
  {
    slug: 'kiem-si-pho-co',
    cover: '/images/hero-manga-color.jpg',
    coverPosition: '50% 8%',
    coverZoom: 1.18,
    title: 'Kiếm Sĩ Phố Cổ',
    synopsis:
      'Cậu thợ rèn ở phố Hàng Đồng nhặt được thanh kiếm biết nói, và từ đêm đó mọi con hẻm cũ đều mở ra một võ đường bí mật.',
    genreLabel: 'Hành động',
    genre: 'action',
    format: 'manga',
    studioName: 'Studio Mực Tàu',
    chapters: 12,
    free: 2,
    price: 5000,
    rating: 4.9,
    views: 128_000,
    views7d: 9800,
    hoursAgo: 3,
  },
  {
    slug: 'thu-vien-sao-bang',
    cover: '/presets/covers/cover-B2.png',
    coverPosition: '50% 30%',
    title: 'Thư Viện Sao Băng',
    synopsis:
      'Mỗi cuốn sách trong thư viện là một ngôi sao đã tắt. Thủ thư mười bảy tuổi phải trả chúng về trời trước mùa mưa sao.',
    genreLabel: 'Giả tưởng',
    genre: 'fantasy',
    format: 'webtoon',
    studioName: 'Nhà Giấy Lam',
    chapters: 24,
    free: 3,
    price: 3000,
    rating: 4.8,
    views: 96_400,
    views7d: 7400,
    hoursAgo: 20,
  },
  {
    slug: 'tram-ga-cuoi',
    cover: '/images/landing/journey-ink.webp',
    coverPosition: '50% 20%',
    title: 'Trạm Ga Cuối',
    synopsis:
      'Chuyến tàu đêm Hà Nội – Sài Gòn dừng ở một ga không có trên bản đồ. Hành khách xuống tàu đều quên mất mình là ai.',
    genreLabel: 'Trinh thám',
    genre: 'mystery',
    format: 'manga',
    studioName: 'Ô Cửa Sổ Studio',
    chapters: 9,
    free: 0,
    price: 6000,
    rating: 4.7,
    views: 54_200,
    views7d: 3100,
    hoursAgo: 52,
  },
  {
    slug: 'mua-he-o-hoi-an',
    cover: '/images/landing/journey-color.webp',
    coverPosition: '50% 18%',
    title: 'Mùa Hè Ở Hội An',
    synopsis:
      'Hai đứa trẻ mở lại tiệm đèn lồng của bà, học cách làm đèn và học cách nói lời tạm biệt trong một mùa hè dài.',
    genreLabel: 'Đời thường',
    genre: 'slice',
    format: 'webtoon',
    studioName: 'Tiệm Vẽ Chiều',
    chapters: 16,
    free: 16,
    price: 0,
    rating: 4.9,
    views: 71_800,
    views7d: 6200,
    hoursAgo: 8,
  },
  {
    slug: 'thanh-pho-may-2099',
    cover: '/presets/covers/cover-B4.png',
    coverPosition: '50% 30%',
    title: 'Thành Phố Mây 2099',
    synopsis:
      'Sài Gòn năm 2099 nổi trên mây. Một cô shipper drone phát hiện gói hàng cô giao mỗi ngày chứa ký ức của người khác.',
    genreLabel: 'Khoa học viễn tưởng',
    genre: 'scifi',
    format: 'comic',
    studioName: 'Studio Mực Tàu',
    chapters: 7,
    free: 2,
    price: 4000,
    rating: 4.6,
    views: 38_900,
    views7d: 2400,
    hoursAgo: 30,
  },
  {
    slug: 'vo-duong-cuoi-ngo',
    cover: '/presets/covers/cover-B3.png',
    coverPosition: '50% 25%',
    title: 'Võ Đường Cuối Ngõ',
    synopsis:
      'Võ đường sắp bị giải tỏa chỉ còn đúng một học trò. Cô có ba mươi ngày để thắng giải đấu thành phố và giữ lại mái nhà.',
    genreLabel: 'Hành động',
    genre: 'action',
    format: 'manga',
    studioName: 'Ô Cửa Sổ Studio',
    chapters: 20,
    free: 0,
    price: 5000,
    rating: 4.8,
    views: 87_300,
    views7d: 5600,
    hoursAgo: 75,
  },
  {
    slug: 'nguoi-gac-den-bien',
    cover: '/images/auth-manga-finished.jpg',
    coverPosition: '50% 12%',
    coverZoom: 1.12,
    title: 'Người Gác Đèn Biển',
    synopsis:
      'Ngọn hải đăng ở Lý Sơn chỉ sáng khi có người kể chuyện. Ông lão gác đèn đã hết chuyện để kể.',
    genreLabel: 'Giả tưởng',
    genre: 'fantasy',
    format: 'comic',
    studioName: 'Nhà Giấy Lam',
    chapters: 5,
    free: 0,
    price: 4000,
    rating: 4.5,
    views: 21_600,
    views7d: 900,
    hoursAgo: 120,
  },
  {
    slug: 'ho-so-quan-cafe',
    cover: '/presets/covers/cover-B1.png',
    coverPosition: '50% 30%',
    title: 'Hồ Sơ Quán Cà Phê',
    synopsis:
      'Mỗi vị khách quen của quán cà phê nhỏ trên đường Phan Đình Phùng đều mang theo một vụ án chưa có lời giải.',
    genreLabel: 'Trinh thám',
    genre: 'mystery',
    format: 'webtoon',
    studioName: 'Tiệm Vẽ Chiều',
    chapters: 14,
    free: 2,
    price: 3000,
    rating: 4.7,
    views: 45_100,
    views7d: 4100,
    hoursAgo: 14,
  },
];

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const escapeXml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Trang truyện mẫu: lưới khung tranh và bóng thoại để thử trình đọc khi chưa có BE. */
export function mockPageImage(series: LandingSeries, chapter: number, page: number): string {
  const seed = MOCK_SEEDS.find((s) => `mock-${s.slug}` === series.id) ?? MOCK_SEEDS[0];
  const ink = '#171717';
  const paper = '#F4EFE6';
  const layouts = [
    [
      [20, 20, 560, 300],
      [20, 336, 270, 420],
      [306, 336, 274, 420],
    ],
    [
      [20, 20, 274, 360],
      [306, 20, 274, 360],
      [20, 396, 560, 360],
    ],
    [
      [20, 20, 560, 230],
      [20, 266, 560, 230],
      [20, 512, 560, 244],
    ],
  ];
  const panels = layouts[(chapter + page) % layouts.length]
    .map(
      ([x, y, w, h], i) =>
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${i === 1 ? 'url(#d)' : paper}" stroke="${ink}" stroke-width="4"/>` +
        (i === 0
          ? `<ellipse cx="${x + w - 110}" cy="${y + 70}" rx="90" ry="44" fill="#fff" stroke="${ink}" stroke-width="3"/>`
          : ''),
    )
    .join('');
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 776" width="600" height="776">
<defs><pattern id="d" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2" fill="${ink}" opacity="0.2"/></pattern></defs>
<rect width="600" height="776" fill="#FFFFFF"/>${panels}
<text x="300" y="770" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" fill="${ink}" opacity="0.5">${escapeXml(seed.title)} · Ch.${chapter} · ${page}</text>
</svg>`,
  );
}

export const MOCK_PAGE_COUNT = 4;

/** Ảnh minh hoạ trong public/ của FE; ghép origin để resolveCatalogImageUrl không trỏ sang máy chủ API. */
const publicAsset = (path: string) =>
  typeof window === 'undefined' ? path : `${window.location.origin}${path}`;

const HOUR_MS = 60 * 60 * 1000;
const MOCK_NOW = Date.now();

export const LANDING_MOCK_SERIES: LandingSeries[] = MOCK_SEEDS.map((s) => ({
  id: `mock-${s.slug}`,
  source: 'mock',
  title: s.title,
  synopsis: s.synopsis,
  genreLabel: s.genreLabel,
  genre: s.genre,
  format: s.format,
  studioName: s.studioName,
  coverUrl: publicAsset(s.cover),
  coverPosition: s.coverPosition,
  coverZoom: s.coverZoom,
  chapterCount: s.chapters,
  freeChapterCount: s.free,
  hasPaidChapters: s.free < s.chapters,
  rating: s.rating,
  viewCount: s.views,
  viewsLast7Days: s.views7d,
  latestPublishedAt: new Date(MOCK_NOW - s.hoursAgo * HOUR_MS).toISOString(),
}));

const MOCK_CHAPTER_TITLES = [
  'Khởi đầu',
  'Lời hẹn',
  'Đêm không trăng',
  'Người lạ',
  'Cánh cửa thứ hai',
  'Mưa đầu mùa',
];

export function mockChapters(seriesId: string): LandingChapter[] {
  const seed = MOCK_SEEDS.find((s) => `mock-${s.slug}` === seriesId);
  if (!seed) return [];
  return Array.from({ length: seed.chapters }, (_, i) => ({
    id: `${seriesId}-ch${i + 1}`,
    number: i + 1,
    title: MOCK_CHAPTER_TITLES[i % MOCK_CHAPTER_TITLES.length],
    isFree: i < seed.free,
    priceVnd: i < seed.free ? 0 : seed.price,
  }));
}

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
