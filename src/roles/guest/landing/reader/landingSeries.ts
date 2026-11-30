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
  chapterCount: number;
  /** Số chương đọc miễn phí; null khi chưa biết (truyện thật trước khi mở chi tiết). */
  freeChapterCount: number | null;
  hasPaidChapters: boolean;
  rating: number | null;
  viewCount: number | null;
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
  paper: string;
  ink: string;
  accent: string;
}

const MOCK_SEEDS: MockSeed[] = [
  {
    slug: 'kiem-si-pho-co',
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
    paper: '#F4EDE1',
    ink: '#171717',
    accent: '#F97316',
  },
  {
    slug: 'thu-vien-sao-bang',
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
    paper: '#E9EEF2',
    ink: '#1E293B',
    accent: '#8B5CF6',
  },
  {
    slug: 'tram-ga-cuoi',
    title: 'Trạm Ga Cuối',
    synopsis:
      'Chuyến tàu đêm Hà Nội – Sài Gòn dừng ở một ga không có trên bản đồ. Hành khách xuống tàu đều quên mất mình là ai.',
    genreLabel: 'Trinh thám',
    genre: 'mystery',
    format: 'manga',
    studioName: 'Ô Cửa Sổ Studio',
    chapters: 9,
    free: 1,
    price: 6000,
    rating: 4.7,
    views: 54_200,
    paper: '#EFE8DD',
    ink: '#262626',
    accent: '#DC2626',
  },
  {
    slug: 'mua-he-o-hoi-an',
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
    paper: '#FBF1DF',
    ink: '#3F2A1D',
    accent: '#F59E0B',
  },
  {
    slug: 'thanh-pho-may-2099',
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
    paper: '#E6ECEA',
    ink: '#0F172A',
    accent: '#10B981',
  },
  {
    slug: 'vo-duong-cuoi-ngo',
    title: 'Võ Đường Cuối Ngõ',
    synopsis:
      'Võ đường sắp bị giải tỏa chỉ còn đúng một học trò. Cô có ba mươi ngày để thắng giải đấu thành phố và giữ lại mái nhà.',
    genreLabel: 'Hành động',
    genre: 'action',
    format: 'manga',
    studioName: 'Ô Cửa Sổ Studio',
    chapters: 20,
    free: 2,
    price: 5000,
    rating: 4.8,
    views: 87_300,
    paper: '#F2ECE4',
    ink: '#1C1917',
    accent: '#EA580C',
  },
  {
    slug: 'nguoi-gac-den-bien',
    title: 'Người Gác Đèn Biển',
    synopsis:
      'Ngọn hải đăng ở Lý Sơn chỉ sáng khi có người kể chuyện. Ông lão gác đèn đã hết chuyện để kể.',
    genreLabel: 'Giả tưởng',
    genre: 'fantasy',
    format: 'comic',
    studioName: 'Nhà Giấy Lam',
    chapters: 5,
    free: 1,
    price: 4000,
    rating: 4.5,
    views: 21_600,
    paper: '#E8EEF0',
    ink: '#172554',
    accent: '#F97316',
  },
  {
    slug: 'ho-so-quan-cafe',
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
    paper: '#F1EADF',
    ink: '#292524',
    accent: '#F59E0B',
  },
];

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const escapeXml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Bìa mẫu dạng mực trên giấy, chia tên truyện thành tối đa 3 dòng. */
function mockCover(seed: MockSeed): string {
  const words = seed.title.split(' ');
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && (last + ' ' + w).length <= 11) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  const text = lines
    .slice(0, 3)
    .map(
      (l, i) =>
        `<text x="24" y="${292 + i * 40}" font-family="Playfair Display, Georgia, serif" font-size="36" font-weight="700" fill="${seed.ink}">${escapeXml(l)}</text>`,
    )
    .join('');
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="300" height="400">
<defs><pattern id="d" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.6" fill="${seed.ink}" opacity="0.18"/></pattern></defs>
<rect width="300" height="400" fill="${seed.paper}"/>
<rect x="0" y="0" width="300" height="230" fill="url(#d)"/>
<circle cx="214" cy="104" r="62" fill="${seed.accent}" opacity="0.9"/>
<path d="M0 230 L70 150 L120 196 L190 120 L300 220 L300 230 Z" fill="${seed.ink}"/>
<rect x="24" y="250" width="44" height="4" fill="${seed.accent}"/>
${text}
<text x="24" y="384" font-family="JetBrains Mono, monospace" font-size="12" fill="${seed.ink}" opacity="0.6">${escapeXml(seed.studioName.toUpperCase())}</text>
</svg>`,
  );
}

/** Trang truyện mẫu: lưới khung tranh và bóng thoại để thử trình đọc khi chưa có BE. */
export function mockPageImage(series: LandingSeries, chapter: number, page: number): string {
  const seed = MOCK_SEEDS.find((s) => `mock-${s.slug}` === series.id) ?? MOCK_SEEDS[0];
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
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${i === 1 ? 'url(#d)' : seed.paper}" stroke="${seed.ink}" stroke-width="4"/>` +
        (i === 0
          ? `<ellipse cx="${x + w - 110}" cy="${y + 70}" rx="90" ry="44" fill="#fff" stroke="${seed.ink}" stroke-width="3"/>`
          : ''),
    )
    .join('');
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 776" width="600" height="776">
<defs><pattern id="d" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2" fill="${seed.ink}" opacity="0.2"/></pattern></defs>
<rect width="600" height="776" fill="#FFFFFF"/>${panels}
<text x="300" y="770" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="12" fill="${seed.ink}" opacity="0.5">${escapeXml(seed.title)} · Ch.${chapter} · ${page}</text>
</svg>`,
  );
}

export const MOCK_PAGE_COUNT = 4;

export const LANDING_MOCK_SERIES: LandingSeries[] = MOCK_SEEDS.map((s) => ({
  id: `mock-${s.slug}`,
  source: 'mock',
  title: s.title,
  synopsis: s.synopsis,
  genreLabel: s.genreLabel,
  genre: s.genre,
  format: s.format,
  studioName: s.studioName,
  coverUrl: mockCover(s),
  chapterCount: s.chapters,
  freeChapterCount: s.free,
  hasPaidChapters: s.free < s.chapters,
  rating: s.rating,
  viewCount: s.views,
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
