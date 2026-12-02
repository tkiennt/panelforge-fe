import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesRevenueView } from './SeriesRevenueView';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { monetizationService, type WorkspaceReaderStatsDto } from '@/services/payment.service';
import {
  revenuePendingAdapter,
  type SeriesRevenueDetailDto,
} from '@/services/pending/revenuePending.adapter';

vi.mock('@/services/series.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/series.service')>()),
  seriesService: { getSeriesById: vi.fn() },
}));

vi.mock('@/services/chapter.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/chapter.service')>()),
  chapterService: { getChaptersBySeries: vi.fn() },
}));

vi.mock('@/services/chapter-edition.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/chapter-edition.service')>()),
  chapterEditionService: { getChapterEditions: vi.fn() },
}));

vi.mock('@/services/payment.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/payment.service')>()),
  monetizationService: { getReaderStats: vi.fn() },
}));

vi.mock('@/services/pending/revenuePending.adapter', () => ({
  revenuePendingAdapter: { getSeriesRevenue: vi.fn() },
}));

const series: SeriesDetailDto = {
  id: 'ser-1',
  workspaceId: 'ws-1',
  title: 'Bến Cũ',
  format: 'Manga',
  genre: 'Drama',
  readingDirection: 'RTL',
  originalLanguage: 'vi',
  releaseLanguages: ['vi', 'en'],
  chaptersCount: 2,
  chapters: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const makeChapter = (over: Partial<ChapterDto>): ChapterDto => ({
  id: 'ch-1',
  seriesId: 'ser-1',
  chapterNumber: 1,
  title: 'Mở đầu',
  versionVector: 1,
  createdAt: '2026-01-01T00:00:00Z',
  scenesCount: 3,
  pagesCount: 20,
  ...over,
});

const paged = (items: ChapterDto[]): PagedResult<ChapterDto> => ({
  items,
  totalCount: items.length,
  pageIndex: 1,
  pageSize: 100,
  totalPages: 1,
});

const readerStats: WorkspaceReaderStatsDto = {
  totalViews: 0,
  totalUniqueReaders: 0,
  series: [],
};

const makeEdition = (over: Partial<ChapterEditionDto>): ChapterEditionDto => ({
  id: 'ed-1',
  chapterId: 'ch-1',
  languageCode: 'en',
  status: 'Draft',
  isPaid: false,
  priceVnd: 0,
  freePreviewPages: 0,
  version: 1,
  createdAt: '2026-11-01T00:00:00Z',
  ...over,
});

describe('SeriesRevenueView (P09)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.mocked(seriesService.getSeriesById).mockResolvedValue(series);
    vi.mocked(monetizationService.getReaderStats).mockResolvedValue(readerStats);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([]);
  });

  const renderView = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/revenue']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/revenue'
              element={<SeriesRevenueView />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('chưa có chương phát hành: chỉ hiện EmptyState "Chưa có chương phát hành."', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(
      paged([makeChapter({ status: 'InProduction' })]),
    );
    vi.mocked(revenuePendingAdapter.getSeriesRevenue).mockResolvedValue(null);

    renderView();

    expect(await screen.findByText('Chưa có chương phát hành.')).toBeInTheDocument();
    expect(screen.queryByText('Theo chương')).not.toBeInTheDocument();
    expect(chapterEditionService.getChapterEditions).not.toHaveBeenCalled();
  });

  it('ô ngôn ngữ dịch chưa có doanh thu hiện chip trạng thái bản dịch', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(
      paged([
        makeChapter({
          id: 'ch-1',
          chapterNumber: 1,
          title: 'Mở đầu',
          status: 'HandedOffAndPublished',
          publishedAt: '2026-11-10T00:00:00Z',
        }),
      ]),
    );
    const revenue: SeriesRevenueDetailDto = {
      seriesId: 'ser-1',
      languages: ['vi', 'en'],
      totalRevenueVnd: 3_000_000,
      totalReads: 1200,
      chapters: [
        {
          chapterId: 'ch-1',
          chapterNumber: 1,
          title: 'Mở đầu',
          releaseDate: '10/11',
          revenueByLanguage: { vi: 3_000_000 },
          totalRevenueVnd: 3_000_000,
        },
      ],
    };
    vi.mocked(revenuePendingAdapter.getSeriesRevenue).mockResolvedValue(revenue);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      makeEdition({ chapterId: 'ch-1', languageCode: 'en', status: 'InReview' }),
    ]);

    renderView();

    expect(await screen.findByText('Chờ duyệt')).toBeInTheDocument();
    expect(chapterEditionService.getChapterEditions).toHaveBeenCalledWith('ch-1');
  });

  it('series > 1 ngôn ngữ: bộ lọc là role="group" "Lọc theo ngôn ngữ" với aria-pressed (spec P09)', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(
      paged([
        makeChapter({ status: 'HandedOffAndPublished', publishedAt: '2026-11-10T00:00:00Z' }),
      ]),
    );
    vi.mocked(revenuePendingAdapter.getSeriesRevenue).mockResolvedValue(null);

    renderView();

    const group = await screen.findByRole('group', { name: 'Lọc theo ngôn ngữ' });
    expect(group.querySelector('[aria-pressed="true"]')).not.toBeNull();
  });

  it('ô ngôn ngữ dịch chưa có bản dịch hiện chip "Chưa có bản" (spec P09)', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(
      paged([
        makeChapter({
          id: 'ch-1',
          status: 'HandedOffAndPublished',
          publishedAt: '2026-11-10T00:00:00Z',
        }),
      ]),
    );
    vi.mocked(revenuePendingAdapter.getSeriesRevenue).mockResolvedValue({
      seriesId: 'ser-1',
      languages: ['vi', 'en'],
      totalRevenueVnd: 3_000_000,
      totalReads: 1200,
      chapters: [
        {
          chapterId: 'ch-1',
          chapterNumber: 1,
          title: 'Mở đầu',
          releaseDate: '10/11',
          revenueByLanguage: { vi: 3_000_000 },
          totalRevenueVnd: 3_000_000,
        },
      ],
    });

    renderView();

    expect(await screen.findByText('Theo chương')).toBeInTheDocument();
    expect(screen.getByText('Chưa có bản')).toBeInTheDocument();
  });
});
