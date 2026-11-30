import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesSettingsView } from './SeriesSettingsView';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { revenuePendingAdapter } from '@/services/pending/revenuePending.adapter';

const mockShowToast = vi.fn();
vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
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

  const mockSeries = {
    id: 'ser-1',
    title: 'Dragon Quest',
    format: 'Webtoon',
    originalLanguage: 'vi',
    releaseLanguages: ['en'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(seriesService.getSeriesById).mockResolvedValue(mockSeries as any);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({ items: [], total: 0 } as any);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue([
      { id: 'stg-1', name: 'Phác thảo', order: 1 } as any,
      { id: 'stg-2', name: 'Đi nét', order: 2 } as any,
    ]);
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
    expect(screen.getByText('Phác thảo')).toBeInTheDocument();
    expect(screen.getByText('Đi nét')).toBeInTheDocument();
    expect(screen.getByText('45 GB')).toBeInTheDocument();
    expect(screen.getByText('Ổn')).toBeInTheDocument();
  });

  it('toggles release languages and calls seriesService.updateSeriesLanguages', async () => {
    vi.mocked(seriesService.updateSeriesLanguages).mockResolvedValue({
      ...mockSeries,
      releaseLanguages: ['en', 'ja'],
    } as any);

    renderComponent();

    // Find Japanese checkbox (Tiếng Nhật)
    const jaCheckbox = await screen.findByRole('checkbox', { name: /Tiếng Nhật/i });
    expect(jaCheckbox).not.toBeChecked();

    fireEvent.click(jaCheckbox);

    await waitFor(() => {
      expect(seriesService.updateSeriesLanguages).toHaveBeenCalledWith(
        'ser-1',
        'vi',
        expect.arrayContaining(['en', 'ja']),
      );
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringMatching(/Đã thêm ngôn ngữ Tiếng Nhật/i),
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
});
