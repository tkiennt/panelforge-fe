import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RankingBoard } from './RankingBoard';
import {
  catalogRankingService,
  type RankingEntryDto,
  type RankingOverviewDto,
  type RankingPageDto,
  type TrendingResponseDto,
} from '@/services/catalogRanking.service';

// Chỉ dựng dữ liệu giả trong test (mock service), không chạm DB thật.
const entry = (over: Partial<RankingEntryDto>): RankingEntryDto => ({
  entryType: 'series',
  rank: 1,
  metric: 'views',
  metricValue: 1,
  readCount: 1,
  movement: { state: 'UNAVAILABLE', previousRank: null, delta: null },
  seriesId: 's1',
  seriesTitle: 'Series 1',
  seriesCoverUrl: null,
  studioName: 'Studio',
  genres: ['Fantasy'],
  publicationStatus: 'ONGOING',
  latestChapter: null,
  chapterId: null,
  chapterNumber: null,
  chapterTitle: null,
  chapterCoverUrl: null,
  chapterPublishedAt: null,
  ...over,
});

const page = (items: RankingEntryDto[], over: Partial<RankingPageDto> = {}): RankingPageDto => ({
  items,
  totalCount: items.length,
  pageIndex: 1,
  pageSize: 20,
  totalPages: items.length ? 1 : 0,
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
  historyStartsAt: '2026-11-13T00:00:00Z',
  timeZone: 'Asia/Ho_Chi_Minh',
  generatedAt: '2026-12-10T00:00:00Z',
  ...over,
});

const overview = (over: Partial<RankingOverviewDto> = {}): RankingOverviewDto => ({
  period: 'week',
  metric: 'views',
  genre: null,
  isPlatformWide: true,
  periodStart: null,
  periodEnd: null,
  timeZone: 'Asia/Ho_Chi_Minh',
  totalReads: 17,
  eligibleSeriesCount: 7,
  eligibleChapterCount: 26,
  rankedSeriesCount: 2,
  rankedChapterCount: 6,
  seriesMovingUpCount: 1,
  seriesNewCount: 0,
  chapterMovingUpCount: 3,
  chapterNewCount: 2,
  movementAvailable: true,
  movementUnavailableReason: null,
  historyStartsAt: null,
  generatedAt: '2026-12-10T00:00:00Z',
  ...over,
});

const trending = (over: Partial<TrendingResponseDto> = {}): TrendingResponseDto => ({
  available: true,
  unavailableReason: null,
  currentWindowStart: '',
  currentWindowEnd: '',
  previousWindowStart: '',
  previousWindowEnd: '',
  minCurrentReads: 3,
  genre: null,
  historyStartsAt: null,
  items: [],
  ...over,
});

const renderBoard = (props: Partial<React.ComponentProps<typeof RankingBoard>> = {}) =>
  render(
    <MemoryRouter initialEntries={['/catalog?tab=ranking']}>
      <RankingBoard onOpenSeries={vi.fn()} onOpenChapter={vi.fn()} {...props} />
    </MemoryRouter>,
  );

describe('RankingBoard', () => {
  beforeEach(() => {
    vi.spyOn(catalogRankingService, 'getGenres').mockResolvedValue([
      { id: 'Fantasy', name: 'Fantasy', seriesCount: 1 },
    ]);
    vi.spyOn(catalogRankingService, 'getOverview').mockResolvedValue(overview());
    vi.spyOn(catalogRankingService, 'getTrending').mockResolvedValue(trending());
    vi.spyOn(catalogRankingService, 'getRecentlyReleased').mockResolvedValue([]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('renders API ranks with reads and movement; UNAVAILABLE never shows as 0', async () => {
    vi.spyOn(catalogRankingService, 'getRankings').mockResolvedValue(
      page([
        entry({
          rank: 1,
          seriesId: 'a',
          seriesTitle: 'Alpha',
          readCount: 16,
          movement: { state: 'UP', previousRank: 2, delta: 1 },
        }),
        entry({
          rank: 2,
          seriesId: 'b',
          seriesTitle: 'Beta',
          readCount: 4,
          movement: { state: 'DOWN', previousRank: 1, delta: -1 },
        }),
        entry({
          rank: 3,
          seriesId: 'c',
          seriesTitle: 'Gamma',
          readCount: 2,
          movement: { state: 'NEW', previousRank: null, delta: null },
        }),
        entry({ rank: 4, seriesId: 'd', seriesTitle: 'Delta', readCount: 1 }),
      ]),
    );
    renderBoard();

    expect((await screen.findAllByText('Alpha')).length).toBeGreaterThan(0);
    expect(screen.getByText('Tăng 1 hạng')).toBeInTheDocument();
    expect(screen.getByText('Giảm 1 hạng')).toBeInTheDocument();
    expect(screen.getByText('Mới')).toBeInTheDocument();
    const delta = screen.getAllByText('Delta')[0].closest('button')!;
    expect(within(delta).queryByText(/hạng/)).not.toBeInTheDocument();
    expect(catalogRankingService.getRankings).toHaveBeenCalledWith(
      expect.objectContaining({ rankingType: 'series', period: 'week', pageIndex: 1 }),
    );
  });

  it('shows a real empty state when nobody read in the period', async () => {
    vi.spyOn(catalogRankingService, 'getRankings').mockResolvedValue(page([]));
    renderBoard();
    expect(await screen.findByText('Chưa có lượt đọc trong kỳ này')).toBeInTheDocument();
  });

  it('explains unavailable movement and shows — instead of 0 for not-comparable stats', async () => {
    vi.spyOn(catalogRankingService, 'getRankings').mockResolvedValue(
      page([entry({ readCount: 41 })], {
        period: 'all',
        movementAvailable: false,
        movementUnavailableReason: 'ALL_TIME_NO_SNAPSHOT',
      }),
    );
    vi.spyOn(catalogRankingService, 'getOverview').mockResolvedValue(
      overview({ seriesMovingUpCount: null, seriesNewCount: null, totalReads: 41 }),
    );
    renderBoard();

    expect(await screen.findByText(/không so sánh hạng với kỳ trước/)).toBeInTheDocument();
    expect(await screen.findAllByText('Chưa so sánh được')).toHaveLength(2);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('switches period and ranking type through the API, and opens chapters by id', async () => {
    const onOpenChapter = vi.fn();
    const spy = vi
      .spyOn(catalogRankingService, 'getRankings')
      .mockResolvedValue(
        page([
          entry({
            entryType: 'chapter',
            chapterId: 'ch-9',
            chapterNumber: 2,
            seriesTitle: 'Alpha',
          }),
        ]),
      );
    renderBoard({ onOpenChapter });

    fireEvent.click(await screen.findByRole('tab', { name: 'Tất cả' }));
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ period: 'all' })),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Chương' }));
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ rankingType: 'chapter' })),
    );

    fireEvent.click((await screen.findAllByText('Alpha'))[0]);
    expect(onOpenChapter).toHaveBeenCalledWith('ch-9');
  });

  it('filters by genre id from the genre list', async () => {
    const spy = vi.spyOn(catalogRankingService, 'getRankings').mockResolvedValue(page([]));
    renderBoard();
    const select = await screen.findByRole('combobox', { name: 'Thể loại' });
    await screen.findByRole('option', { name: /Fantasy/ });
    fireEvent.change(select, { target: { value: 'Fantasy' } });
    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ genre: 'Fantasy' })),
    );
    expect(
      await screen.findByText('Thể loại này chưa có lượt đọc nào trong kỳ.'),
    ).toBeInTheDocument();
  });

  it('trending: unavailable without history; zero baseline shows no percentage', async () => {
    vi.spyOn(catalogRankingService, 'getRankings').mockResolvedValue(page([]));
    vi.spyOn(catalogRankingService, 'getTrending').mockResolvedValue(
      trending({
        items: [
          {
            rank: 1,
            seriesId: 'z',
            seriesTitle: 'Zero Start',
            seriesCoverUrl: null,
            studioName: 'S',
            genres: [],
            publicationStatus: 'ONGOING',
            latestChapter: null,
            currentReads: 4,
            previousReads: 0,
            growth: 4,
            growthPercent: null,
            zeroBaseline: true,
          },
        ],
      }),
    );
    const { unmount } = renderBoard();
    expect(await screen.findByText(/\+4 lượt · Mới có lượt đọc/)).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    unmount();

    vi.spyOn(catalogRankingService, 'getTrending').mockResolvedValue(
      trending({ available: false, unavailableReason: 'INSUFFICIENT_HISTORY' }),
    );
    renderBoard();
    expect(
      await screen.findByText('Chưa đủ 14 ngày dữ liệu để tính xu hướng.'),
    ).toBeInTheDocument();
  });
});
