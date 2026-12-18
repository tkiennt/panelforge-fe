import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogUpdates } from './CatalogUpdates';
import { catalogService } from '@/services/catalog.service';
import { catalogRankingService } from '@/services/catalogRanking.service';

vi.mock('@/services/catalogRanking.service', () => ({
  catalogRankingService: {
    getRecentlyReleased: vi.fn(),
    getGenres: vi.fn(),
  },
}));

vi.mock('@/services/catalog.service', () => ({
  catalogService: {
    getPublicSeriesDetail: vi.fn(),
  },
  resolveCatalogImageUrl: (url: string) => url,
}));

function renderUpdates() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CatalogUpdates />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CatalogUpdates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogRankingService.getGenres).mockResolvedValue([]);
    vi.mocked(catalogService.getPublicSeriesDetail).mockResolvedValue(null as never);
  });

  it('shows originAuthorName when set and hides it when null', async () => {
    vi.mocked(catalogRankingService.getRecentlyReleased).mockResolvedValue([
      {
        seriesId: 'series-co',
        seriesTitle: 'Truyện Hợp Tác',
        seriesCoverUrl: null,
        studioName: 'North Studio',
        originAuthorName: 'Minh Khôi',
        genres: ['Action'],
        publicationStatus: 'ONGOING',
        latestChapter: {
          chapterId: 'chap-1',
          chapterNumber: 1,
          title: 'Mở đầu',
          publishedAt: '2026-10-10T00:00:00Z',
        },
        latestChapterCoverUrl: null,
      },
      {
        seriesId: 'series-studio',
        seriesTitle: 'Truyện Studio',
        seriesCoverUrl: null,
        studioName: 'South Studio',
        originAuthorName: null,
        genres: ['Drama'],
        publicationStatus: 'ONGOING',
        latestChapter: {
          chapterId: 'chap-2',
          chapterNumber: 2,
          title: 'Tiếp nối',
          publishedAt: '2026-10-09T00:00:00Z',
        },
        latestChapterCoverUrl: null,
      },
    ]);

    renderUpdates();

    expect(await screen.findByText('Nguyên tác: Minh Khôi')).toBeInTheDocument();
    expect(screen.getAllByText(/Nguyên tác:/)).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Truyện Studio' })).toBeInTheDocument();
  });
});
