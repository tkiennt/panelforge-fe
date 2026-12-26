import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { catalogService } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import HomePage from './HomePage';

vi.mock('@/services/catalog.service', () => ({
  resolveCatalogImageUrl: (url: string) => url,
  catalogService: { getPublicSeries: vi.fn(), getPublicSeriesDetail: vi.fn() },
}));
vi.mock('@/services/readerLibrary.service', () => ({
  readerLibraryService: { get: vi.fn(), set: vi.fn() },
}));

function mount(count: number, signedIn = false) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: 's' + i,
    title: 'Truyện ' + i,
    genre: i === 0 ? 'A' : 'B',
    publishedChapterCount: 5,
    coverUrl: '/cover-' + i + '.webp',
    format: 'Webtoon',
    latestPublishedAt: '2026-12-07T12:00:00Z',
    viewsLast7Days: i,
  }));
  vi.mocked(catalogService.getPublicSeries).mockResolvedValue({ items } as never);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <HomePage
          signedIn={signedIn}
          userId={signedIn ? 'user' : undefined}
          studioPath='/catalog/open-studio'
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogService.getPublicSeriesDetail).mockResolvedValue({
      chapters: [
        {
          id: 'last',
          chapterNumber: 5,
          title: 'Chương 5: Khách quen',
          publishedAt: '2026-12-07T12:00:00Z',
          isFree: true,
        },
        { id: 'paid', chapterNumber: 4, isFree: false, priceVnd: 5000 },
        { id: 'owned', chapterNumber: 3, isFree: false, isUnlocked: true, priceVnd: 5000 },
        { id: 'second', chapterNumber: 2, isFree: true },
        { id: 'first', chapterNumber: 1 },
      ],
    } as never);
  });
  it('shows one title once, hides the single genre and links to the earliest chapter', async () => {
    mount(1);
    expect(await screen.findAllByRole('article')).toHaveLength(1);
    expect(screen.queryByText('Truyện tiêu điểm')).toBeNull();
    expect(screen.queryByText('Tất cả thể loại')).toBeNull();
    await waitFor(() =>
      expect(screen.getByText('Đọc ngay').closest('a')).toHaveAttribute(
        'href',
        '/catalog/read/first',
      ),
    );
    expect(readerLibraryService.get).not.toHaveBeenCalled();
  });
  it('shares one detail query between the latest four chapters and the first chapter link', async () => {
    mount(8);
    expect(await screen.findByText('WEBTOON')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(5);
    const cover = screen.getByRole('img', { name: 'Truyện 7' });
    expect(cover).toHaveAttribute('src', '/cover-7.webp');
    expect(cover).toHaveAttribute('loading', 'lazy');
    expect((await screen.findByText('Khách quen')).closest('a')).toHaveAttribute(
      'href',
      '/catalog/read/last',
    );
    const date = new Intl.DateTimeFormat('vi', { day: '2-digit', month: '2-digit' }).format(
      new Date('2026-12-07T12:00:00Z'),
    );
    expect(screen.getByText(date + ' · Miễn phí')).toBeInTheDocument();
    expect(screen.getByText(/5\.000\s*₫/)).toBeInTheDocument();
    expect(screen.getByText('Đã mở khoá')).toBeInTheDocument();
    expect(screen.getByText('Chương 2')).toBeInTheDocument();
    expect(screen.queryByText('Chương 1')).toBeNull();
    expect(screen.getByText('Đọc ngay').closest('a')).toHaveAttribute(
      'href',
      '/catalog/read/first',
    );
    expect(catalogService.getPublicSeriesDetail).toHaveBeenCalledTimes(1);
    expect(catalogService.getPublicSeriesDetail).toHaveBeenCalledWith('s7');
  });

  it('keeps the series link and paper title when a cover fails', async () => {
    mount(2);
    const cover = await screen.findByRole('img', { name: 'Truyện 0' });
    const link = screen.getByRole('link', { name: 'Truyện 0' });
    fireEvent.error(cover);
    expect(cover).not.toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/catalog/series/s0');
    expect(screen.getAllByText('Truyện 0')).toHaveLength(2);
    expect(link.querySelector('button')).toBeNull();
  });

  it('separates the weekly feature, filters the shelf and suggests accentless matches', async () => {
    mount(4);
    expect((await screen.findByText('Truyện tiêu điểm')).closest('a')).toHaveAttribute(
      'href',
      '/catalog/series/s3',
    );
    expect(screen.getAllByText('Truyện 3')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Tất cả thể loại'), { target: { value: 'A' } });
    expect(screen.queryByText('Truyện tiêu điểm')).toBeNull();
    expect(screen.queryByText('Truyện 3')).toBeNull();
    expect(screen.getByText('Truyện 0')).toBeInTheDocument();
    expect(screen.queryByText('Truyện 1')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'truyen 1' } });
    expect(screen.getByText('Truyện 1')).toHaveAttribute('href', '/catalog/series/s1');
  });
  it('updates the signed-in library through the reader API', async () => {
    vi.mocked(readerLibraryService.get).mockResolvedValue({
      readLater: [],
      following: [],
      favorites: [],
      history: [],
    });
    vi.mocked(readerLibraryService.set).mockResolvedValue(undefined);
    mount(1, true);
    const button = await screen.findByRole('button', { name: /Đọc sau/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'));
    expect(readerLibraryService.set).toHaveBeenCalledWith('read-later', 's0', true);
    fireEvent.click(button);
    await waitFor(() =>
      expect(readerLibraryService.set).toHaveBeenCalledWith('read-later', 's0', false),
    );
  });
  it('renders the empty catalog without demo content', async () => {
    mount(0);
    expect(await screen.findByText('Chưa có truyện được phát hành.')).toBeInTheDocument();
    expect(catalogService.getPublicSeriesDetail).not.toHaveBeenCalled();
  });
});
