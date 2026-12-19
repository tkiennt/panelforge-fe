import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { catalogService } from '@/services/catalog.service';
import { readerLibraryService } from '@/services/readerLibrary.service';
import HomePage from './HomePage';

vi.mock('@/services/catalog.service', () => ({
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
    publishedChapterCount: 2,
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
        { id: 'last', chapterNumber: 2 },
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
  it('separates the weekly feature, filters the shelf and suggests accentless matches', async () => {
    mount(4);
    expect((await screen.findByText('Truyện tiêu điểm')).closest('a')).toHaveAttribute(
      'href',
      '/catalog/series/s3',
    );
    expect(screen.getAllByText('Truyện 3')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Tất cả thể loại'), { target: { value: 'A' } });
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
