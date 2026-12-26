import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RankingBoard } from './RankingBoard';
import { catalogRankingService } from '@/services/catalogRanking.service';

vi.mock('@/services/catalogRanking.service', () => ({
  catalogRankingService: {
    getRankings: vi.fn(),
    getOverview: vi.fn(),
    getTrending: vi.fn(),
    getRecentlyReleased: vi.fn(),
    getGenres: vi.fn(),
  },
}));

function renderBoard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RankingBoard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RankingBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(catalogRankingService.getOverview).mockResolvedValue({
      period: 'week',
      metric: 'views',
      genre: null,
      isPlatformWide: true,
      periodStart: null,
      periodEnd: null,
      timeZone: 'Asia/Ho_Chi_Minh',
      totalReads: 1000,
      eligibleSeriesCount: 2,
      eligibleChapterCount: 10,
      rankedSeriesCount: 2,
      rankedChapterCount: 10,
      seriesMovingUpCount: 1,
      seriesNewCount: 0,
      chapterMovingUpCount: 1,
      chapterNewCount: 0,
      movementAvailable: true,
      movementUnavailableReason: null,
      historyStartsAt: null,
      generatedAt: '2026-10-10T00:00:00Z',
    });
    vi.mocked(catalogRankingService.getGenres).mockResolvedValue([]);
  });

  it('shows originAuthorName when set and hides it when null', async () => {
    vi.mocked(catalogRankingService.getRankings).mockResolvedValue({
      items: [
        {
          entryType: 'series',
          rank: 1,
          metric: 'views',
          metricValue: 500,
          readCount: 500,
          movement: { state: 'UP', previousRank: 2, delta: 1 },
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
          chapterId: null,
          chapterNumber: null,
          chapterTitle: null,
          chapterCoverUrl: null,
          chapterPublishedAt: null,
        },
        {
          entryType: 'series',
          rank: 2,
          metric: 'views',
          metricValue: 300,
          readCount: 300,
          movement: { state: 'UNCHANGED', previousRank: 2, delta: 0 },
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
          chapterId: null,
          chapterNumber: null,
          chapterTitle: null,
          chapterCoverUrl: null,
          chapterPublishedAt: null,
        },
      ],
      totalCount: 2,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
      rankingType: 'series',
      period: 'week',
      metric: 'views',
      genre: null,
      periodStart: null,
      periodEnd: null,
      previousPeriodStart: null,
      previousPeriodEnd: null,
      movementAvailable: true,
      movementUnavailableReason: null,
      historyStartsAt: null,
      timeZone: 'Asia/Ho_Chi_Minh',
      generatedAt: '2026-10-10T00:00:00Z',
    });

    vi.mocked(catalogRankingService.getTrending).mockResolvedValue({
      available: true,
      unavailableReason: null,
      currentWindowStart: '2026-10-03T00:00:00Z',
      currentWindowEnd: '2026-10-10T00:00:00Z',
      previousWindowStart: '2026-09-26T00:00:00Z',
      previousWindowEnd: '2026-10-03T00:00:00Z',
      minCurrentReads: 10,
      genre: null,
      historyStartsAt: null,
      items: [
        {
          rank: 1,
          seriesId: 'series-co',
          seriesTitle: 'Truyện Hợp Tác',
          seriesCoverUrl: null,
          studioName: 'North Studio',
          originAuthorName: 'Minh Khôi',
          genres: ['Action'],
          publicationStatus: 'ONGOING',
          latestChapter: null,
          currentReads: 100,
          previousReads: 50,
          growth: 50,
          growthPercent: 100,
          zeroBaseline: false,
        },
        {
          rank: 2,
          seriesId: 'series-studio',
          seriesTitle: 'Truyện Studio',
          seriesCoverUrl: null,
          studioName: 'South Studio',
          originAuthorName: null,
          genres: ['Drama'],
          publicationStatus: 'ONGOING',
          latestChapter: null,
          currentReads: 80,
          previousReads: 60,
          growth: 20,
          growthPercent: 33,
          zeroBaseline: false,
        },
      ],
    });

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

    renderBoard();

    // Khung hạng đầu, thịnh hành và mới phát hành; hạng 1–3 không lặp lại ở danh sách chi tiết.
    const originLabels = await screen.findAllByText('Nguyên tác: Minh Khôi');
    expect(originLabels).toHaveLength(3);
    expect(screen.getAllByText(/Nguyên tác:/)).toHaveLength(3);
  });
});
