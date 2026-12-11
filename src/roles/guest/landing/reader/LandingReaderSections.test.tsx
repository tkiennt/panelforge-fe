import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingReaderSections } from './LandingReaderSections';
import {
  filterLandingSeries,
  fromPublicChapter,
  latestUpdated,
  matchGenre,
  topOfWeek,
  type LandingSeries,
} from './landingSeries';

/** Dữ liệu chỉ dùng trong test (UI không còn truyện mẫu). */
const series = (over: Partial<LandingSeries>): LandingSeries => ({
  id: 'id',
  source: 'api',
  title: 'T',
  synopsis: '',
  genreLabel: '',
  genre: null,
  format: 'manga',
  studioName: 'S',
  coverUrl: null,
  chapterCount: 3,
  freeChapterCount: 1,
  hasPaidChapters: true,
  rating: null,
  viewCount: null,
  viewsLast7Days: null,
  latestPublishedAt: null,
  ...over,
});
const FIXTURES: LandingSeries[] = [
  series({ id: '1', title: 'Kiếm Sĩ Phố Cổ', genre: 'action', format: 'manga' }),
  series({ id: '2', title: 'Thư Viện Sao Băng', genre: 'fantasy', format: 'webtoon' }),
  series({ id: '3', title: 'Trạm Ga Cuối', genre: 'mystery', format: 'webtoon' }),
];

const gate = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  openReader: vi.fn(),
  openAuth: vi.fn(),
  isAuthenticated: false,
}));
vi.mock('../LandingGate', () => ({ useLandingGate: () => gate }));

const catalog = vi.hoisted(() => ({
  getPublicSeries: vi.fn(),
  getPublicSeriesDetail: vi.fn(),
}));
vi.mock('@/services/catalog.service', () => ({
  catalogService: catalog,
  resolveCatalogImageUrl: (u: string) => u,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('landingSeries helpers', () => {
  it('nhận thể loại tiếng Việt lẫn tiếng Anh', () => {
    expect(matchGenre('Hành động')).toBe('action');
    expect(matchGenre('Sci-Fi')).toBe('scifi');
    expect(matchGenre('Trinh thám')).toBe('mystery');
    expect(matchGenre('Lịch sử')).toBeNull();
  });

  it('chương miễn phí khi isFree hoặc mọi ấn bản giá 0', () => {
    expect(fromPublicChapter({ id: 'a', chapterNumber: 1, isFree: true }).isFree).toBe(true);
    expect(
      fromPublicChapter({
        id: 'b',
        chapterNumber: 2,
        languages: [
          { language: 'vi', priceVnd: 5000 },
          { language: 'en', priceVnd: 7000 },
        ],
      }),
    ).toMatchObject({ isFree: false, priceVnd: 5000 });
  });

  it('lọc theo thể loại, định dạng, đọc thử và tìm không dấu', () => {
    const base = { genre: 'all', format: 'all', previewOnly: false, query: '' } as const;
    expect(filterLandingSeries(FIXTURES, { ...base, query: 'kiem si' })).toHaveLength(1);
    const webtoon = filterLandingSeries(FIXTURES, { ...base, format: 'webtoon' });
    expect(webtoon.length).toBeGreaterThan(0);
    expect(webtoon.every((s) => s.format === 'webtoon')).toBe(true);
    const mystery = filterLandingSeries(FIXTURES, { ...base, genre: 'mystery' });
    expect(mystery.every((s) => s.genre === 'mystery')).toBe(true);
  });
});

describe('Top tuần / Mới cập nhật', () => {
  it('chỉ xếp truyện có lượt đọc thật 7 ngày, nhiều nhất trước', () => {
    const [a, b] = FIXTURES;
    const list = [
      { ...a, id: 'x', viewsLast7Days: 10 },
      { ...b, id: 'y', viewsLast7Days: 50 },
      { ...a, id: 'z', viewsLast7Days: null },
    ];
    expect(topOfWeek(list).map((s) => s.id)).toEqual(['y', 'x']);
  });

  it('mới cập nhật xếp chương phát hành gần nhất trước, bỏ truyện chưa có ngày', () => {
    const [a] = FIXTURES;
    const list = [
      { ...a, id: 'old', latestPublishedAt: '2026-01-01T00:00:00Z' },
      { ...a, id: 'new', latestPublishedAt: '2026-11-01T00:00:00Z' },
      { ...a, id: 'none', latestPublishedAt: null },
    ];
    expect(latestUpdated(list).map((s) => s.id)).toEqual(['new', 'old']);
  });
});

describe('LandingReaderSections', () => {
  it('catalog lỗi thì hiện khung lỗi + Thử lại, không dùng truyện mẫu', async () => {
    catalog.getPublicSeries.mockRejectedValueOnce(new Error('offline'));
    catalog.getPublicSeries.mockResolvedValueOnce({ items: [] });
    render(
      <MemoryRouter>
        <LandingReaderSections searchQuery='' onSearchChange={() => {}} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Chưa tải được danh sách truyện|Could not load/)).toBeTruthy();
    expect(screen.queryByText(/Kiếm Sĩ Phố Cổ/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại|Try again/ }));
    await waitFor(() => expect(catalog.getPublicSeries).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText(/Chưa có truyện phát hành|No series published yet/),
    ).toBeTruthy();
  });

  it('chưa có truyện: hero giữ khung truyện nổi bật, nút Mở Studio đi qua cổng đăng nhập', async () => {
    catalog.getPublicSeries.mockResolvedValue({ items: [] });
    render(
      <MemoryRouter>
        <LandingReaderSections searchQuery='' onSearchChange={() => {}} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/Truyện nổi bật sẽ hiện ở đây|Featured series will appear here/),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId('hero-open-studio'));
    expect(gate.requireAuth).toHaveBeenCalledWith({ type: 'OPEN_STUDIO' });
  });

  it('truyện thật mở ChapterReaderModal qua openReader', async () => {
    catalog.getPublicSeries.mockResolvedValue({
      items: [
        {
          id: 's1',
          title: 'Bộ Thật',
          genre: 'Action',
          format: 'Manga',
          readingDirection: 'RightToLeft',
          studioName: 'Studio A',
          publishedChapterCount: 2,
        },
      ],
    });
    catalog.getPublicSeriesDetail.mockResolvedValue({
      id: 's1',
      title: 'Bộ Thật',
      genre: 'Action',
      format: 'Manga',
      readingDirection: 'RightToLeft',
      studioName: 'Studio A',
      chapters: [
        { id: 'c1', chapterNumber: 1, isFree: true },
        { id: 'c2', chapterNumber: 2, priceVnd: 5000, isLocked: true },
      ],
    });
    render(
      <MemoryRouter>
        <LandingReaderSections searchQuery='' onSearchChange={() => {}} />
      </MemoryRouter>,
    );
    const readFirst = await screen.findByRole('button', {
      name: /Đọc thử Chương 1|Read chapter 1/,
    });
    fireEvent.click(readFirst);
    await waitFor(() => expect(gate.openReader).toHaveBeenCalledWith('s1', 'c1'));
  });
});
