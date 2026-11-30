import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingReaderSections } from './LandingReaderSections';
import {
  filterLandingSeries,
  fromPublicChapter,
  LANDING_MOCK_SERIES,
  latestUpdated,
  matchGenre,
  topOfWeek,
} from './landingSeries';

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
    expect(filterLandingSeries(LANDING_MOCK_SERIES, { ...base, query: 'kiem si' })).toHaveLength(1);
    const webtoon = filterLandingSeries(LANDING_MOCK_SERIES, { ...base, format: 'webtoon' });
    expect(webtoon.length).toBeGreaterThan(0);
    expect(webtoon.every((s) => s.format === 'webtoon')).toBe(true);
    const mystery = filterLandingSeries(LANDING_MOCK_SERIES, { ...base, genre: 'mystery' });
    expect(mystery.every((s) => s.genre === 'mystery')).toBe(true);
  });
});

describe('Top tuần / Mới cập nhật', () => {
  it('chỉ xếp truyện có lượt đọc thật 7 ngày, nhiều nhất trước', () => {
    const [a, b] = LANDING_MOCK_SERIES;
    const list = [
      { ...a, id: 'x', viewsLast7Days: 10 },
      { ...b, id: 'y', viewsLast7Days: 50 },
      { ...a, id: 'z', viewsLast7Days: null },
    ];
    expect(topOfWeek(list).map((s) => s.id)).toEqual(['y', 'x']);
  });

  it('mới cập nhật xếp chương phát hành gần nhất trước, bỏ truyện chưa có ngày', () => {
    const [a] = LANDING_MOCK_SERIES;
    const list = [
      { ...a, id: 'old', latestPublishedAt: '2026-01-01T00:00:00Z' },
      { ...a, id: 'new', latestPublishedAt: '2026-11-01T00:00:00Z' },
      { ...a, id: 'none', latestPublishedAt: null },
    ];
    expect(latestUpdated(list).map((s) => s.id)).toEqual(['new', 'old']);
  });
});

describe('LandingReaderSections', () => {
  it('catalog lỗi thì hiện truyện mẫu; khách đọc thử không cần đăng nhập, mở khóa thì qua cổng đăng nhập', async () => {
    catalog.getPublicSeries.mockRejectedValue(new Error('offline'));
    render(
      <MemoryRouter>
        <LandingReaderSections searchQuery='' onSearchChange={() => {}} />
      </MemoryRouter>,
    );

    const cards = await screen.findAllByRole('button', { name: /Kiếm Sĩ Phố Cổ/ });
    const card = cards[cards.length - 1];
    fireEvent.click(card);

    const drawer = await screen.findByRole('dialog');
    const rows = within(drawer).getAllByRole('listitem');
    // Ch.1 miễn phí: mở trình đọc mẫu ngay, không gọi requireAuth.
    fireEvent.click(within(rows[0]).getByRole('button'));
    await waitFor(() => expect(screen.getAllByRole('img').length).toBeGreaterThan(0));
    expect(gate.requireAuth).not.toHaveBeenCalled();
    expect(gate.openReader).not.toHaveBeenCalled();
  });

  it('chương khóa của truyện mẫu đi qua requireAuth BUY_CHAPTER', async () => {
    catalog.getPublicSeries.mockResolvedValue({ items: [] });
    render(
      <MemoryRouter>
        <LandingReaderSections searchQuery='Kiếm Sĩ' onSearchChange={() => {}} />
      </MemoryRouter>,
    );
    const cards = await screen.findAllByRole('button', { name: /Kiếm Sĩ Phố Cổ/ });
    fireEvent.click(cards[cards.length - 1]);
    const drawer = await screen.findByRole('dialog');
    const rows = within(drawer).getAllByRole('listitem');
    fireEvent.click(within(rows[2]).getByRole('button'));
    expect(gate.requireAuth).toHaveBeenCalledWith({
      type: 'BUY_CHAPTER',
      seriesId: 'mock-kiem-si-pho-co',
      chapterId: 'mock-kiem-si-pho-co-ch3',
    });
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
