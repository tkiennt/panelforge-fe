import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesSettingsView } from './SeriesSettingsView';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { pipelineService, PipelineStageDto } from '@/services/pipeline.service';
import { revenuePendingAdapter } from '@/services/pending/revenuePending.adapter';
import { languageService } from '@/services/language.service';

const CATALOG = [
  { code: 'vi', nativeName: 'Tiếng Việt', nameVi: 'Tiếng Việt', nameEn: 'Vietnamese', isOriginal: true },
  { code: 'en', nativeName: 'English', nameVi: 'Tiếng Anh', nameEn: 'English', isOriginal: false },
  { code: 'ja', nativeName: '日本語', nameVi: 'Tiếng Nhật', nameEn: 'Japanese', isOriginal: false },
];


const mockShowToast = vi.fn();
vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    updateSeries: vi.fn(),
    updateSeriesLanguages: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
  },
}));

vi.mock('@/services/pending/revenuePending.adapter', () => ({
  revenuePendingAdapter: {
    getSeriesStorage: vi.fn(),
  },
}));

describe('SeriesSettingsView (P10)', () => {
  let queryClient: QueryClient;

  const mockSeries: SeriesDetailDto = {
    id: 'ser-1',
    workspaceId: 'ws-1',
    title: 'Dragon Quest',
    format: 'Webtoon',
    genre: 'Action',
    readingDirection: 'RTL',
    originalLanguage: 'vi',
    releaseLanguages: ['en'],
    chaptersCount: 0,
    chapters: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const mockStages: PipelineStageDto[] = [
    {
      id: 'stg-1',
      name: 'Phác thảo',
      slug: 'sketch',
      stageOrder: 1,
      isApprovalGate: false,
      isInitial: true,
      isTerminal: false,
    },
    {
      id: 'stg-2',
      name: 'Đi nét',
      slug: 'ink',
      stageOrder: 2,
      isApprovalGate: false,
      isInitial: false,
      isTerminal: false,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(languageService, 'getContentLanguages').mockResolvedValue(CATALOG);
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(seriesService.getSeriesById).mockResolvedValue(mockSeries);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [],
      totalCount: 0,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
    });
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue(mockStages);
    vi.mocked(revenuePendingAdapter.getSeriesStorage).mockResolvedValue({
      seriesId: 'ser-1',
      usedGb: 45,
      quotaGb: 100,
      provider: 'GCS',
      bucket: 'panelforge-storage',
    });
  });

  const renderComponent = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/settings']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/settings'
              element={<SeriesSettingsView />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('renders pipeline stages, languages checkboxes, and storage quota', async () => {
    renderComponent();

    expect(await screen.findByTestId('series-settings-view')).toBeInTheDocument();
    expect(await screen.findByText('Phác thảo')).toBeInTheDocument();
    expect(screen.getByText('Đi nét')).toBeInTheDocument();
    expect(screen.getByText('45 GB')).toBeInTheDocument();
    expect(screen.getByText('Ổn')).toBeInTheDocument();
  });

  it('toggles release languages and calls seriesService.updateSeriesLanguages', async () => {
    vi.mocked(seriesService.updateSeriesLanguages).mockResolvedValue({
      ...mockSeries,
      releaseLanguages: ['en', 'ja'],
    });

    renderComponent();

    const jaCheckbox = await screen.findByRole('checkbox', { name: /日本語/ });
    expect(jaCheckbox).not.toBeChecked();

    fireEvent.click(jaCheckbox);

    await waitFor(() => {
      expect(seriesService.updateSeriesLanguages).toHaveBeenCalledWith(
        'ser-1',
        'vi',
        expect.arrayContaining(['en', 'ja']),
      );
      expect(mockShowToast).toHaveBeenCalledWith(
        'Đã thêm 日本語',
        undefined,
        expect.objectContaining({ tone: 'success' }),
      );
    });
  });

  it('shows "Sắp đầy" badge when storage usage reaches or exceeds 80%', async () => {
    vi.mocked(revenuePendingAdapter.getSeriesStorage).mockResolvedValue({
      seriesId: 'ser-1',
      usedGb: 85,
      quotaGb: 100,
      provider: 'GCS',
      bucket: 'panelforge-storage',
    });

    renderComponent();

    expect(await screen.findByText('85 GB')).toBeInTheDocument();
    expect(screen.getByText('Sắp đầy')).toBeInTheDocument();
  });

  it('allows Producer to switch Series aiImageLevel via seriesService.updateSeries (TASK-425.10)', async () => {
    vi.mocked(seriesService.updateSeries).mockResolvedValue({
      ...mockSeries,
      aiImageLevel: 'DraftPerStep',
    });

    renderComponent();

    const aiSwitch = await screen.findByTestId('series-ai-image-switch');
    fireEvent.click(aiSwitch);

    await waitFor(() => {
      expect(seriesService.updateSeries).toHaveBeenCalledWith(
        'ser-1',
        expect.objectContaining({ aiImageLevel: 'DraftPerStep' }),
      );
    });
  });

  it('allows Producer to switch Series aiReviewMode (HoldForReview | PassWithMark) via seriesService.updateSeries (TASK-425.40)', async () => {
    vi.mocked(seriesService.updateSeries).mockResolvedValue({
      ...mockSeries,
      aiReviewMode: 'PassWithMark',
    });

    renderComponent();

    const passOpt = await screen.findByTestId('ai-review-mode-PassWithMark');
    fireEvent.click(passOpt);

    await waitFor(() => {
      expect(seriesService.updateSeries).toHaveBeenCalledWith(
        'ser-1',
        expect.objectContaining({ aiReviewMode: 'PassWithMark' }),
      );
    });
  });
});
