import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditorChapterProductionView } from './EditorChapterProductionView';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import * as editorQueueHook from '@/roles/editor/hooks/useEditorQueue';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/roles/editor/hooks/useEditorQueue', () => ({
  useEditorQueue: vi.fn(),
}));

vi.mock('@/shared/features/provenance/PageHistoryPanel', () => ({
  PageHistoryPanel: () => <div data-testid='page-history-panel'>Lịch sử trang mock</div>,
}));

describe('EditorChapterProductionView', () => {
  let queryClient: QueryClient;

  const mockChapters = [
    {
      id: 'ch-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'Draft', // Pre-production
      pagesCount: 20,
      targetReleaseDate: '2026-12-01',
      versionVector: 1,
      createdAt: '2026-11-01',
      scenesCount: 3,
    },
    {
      id: 'ch-2',
      seriesId: 'ser-1',
      chapterNumber: 2,
      title: 'Cơn bão',
      status: 'InProduction', // Production
      pagesCount: 24,
      targetReleaseDate: '2026-12-15',
      versionVector: 1,
      createdAt: '2026-11-05',
      scenesCount: 4,
    },
    {
      id: 'ch-3',
      seriesId: 'ser-1',
      chapterNumber: 3,
      title: 'Đã xuất bản',
      status: 'Published', // Published
      pagesCount: 22,
      publishedAt: '2026-11-20',
      targetReleaseDate: '2026-11-20',
      versionVector: 1,
      createdAt: '2026-10-01',
      scenesCount: 5,
    },
  ];

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: mockChapters,
      pageIndex: 1,
      pageSize: 20,
      totalCount: 3,
      totalPages: 1,
    } as any);

    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'ser-1',
      title: 'Kiếm Sĩ Gió',
    } as any);

    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 'ser-1',
      chapters: [
        { chapterId: 'ch-1', percentComplete: 20 },
        { chapterId: 'ch-2', percentComplete: 50 },
        { chapterId: 'ch-3', percentComplete: 100 },
      ],
    } as any);

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'ch-2',
      pages: [
        { id: 'p-1', pageNumber: 1 },
        { id: 'p-2', pageNumber: 2 },
      ],
      stages: [],
      tasks: [],
      lots: [],
    } as any);

    vi.mocked(editorQueueHook.useEditorQueue).mockReturnValue({
      countsByChapter: { 'ch-2': 3 },
      queue: [],
      waitingOnOthers: [],
      countsByKind: {} as any,
      countsBySeries: {},
      queueCountsBySeries: [],
      queueCountsByChapter: [],
      openChangeRequests: 0,
      resubmittedCount: 0,
      disputedCount: null,
      avgReviewHours: null,
      avgReviewHoursPrevWeek: null,
      processedByDay: [],
      errors: {},
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  const renderView = (initialUrl = '/workspaces/ws-1/series/ser-1/production') => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialUrl]}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/production'
              element={<EditorChapterProductionView />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('chọn tab mặc định theo giai đoạn: preProduction -> script, production -> review', async () => {
    // 1. Khi chọn chương Tiền sản xuất ch-1 (status: Draft)
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-1');

    const scriptTab = await screen.findByRole('tab', { name: 'Kịch bản' });
    expect(scriptTab).toHaveAttribute('aria-selected', 'true');

    const reviewTab = screen.getByRole('tab', { name: 'Duyệt trang' });
    expect(reviewTab).toHaveAttribute('aria-selected', 'false');
  });

  it('chọn tab mặc định theo giai đoạn: production -> review', async () => {
    // 2. Khi chọn chương Sản xuất ch-2 (status: InProduction)
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2');

    const reviewTab = await screen.findByRole('tab', { name: 'Duyệt trang' });
    expect(reviewTab).toHaveAttribute('aria-selected', 'true');
  });

  it('đổi chương reset page về 1', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-1&tab=review&page=5');

    // Chờ render
    await screen.findByText('Sản xuất chương');

    // Trang 5 đang hiển thị
    expect(screen.getByText('Trang 5')).toBeInTheDocument();

    // Tìm radio card của Ch.2
    const radioCh2 = screen.getByRole('radio', { name: /Ch\.2 · Cơn bão/i });
    fireEvent.click(radioCh2);

    // Kiểm tra card Ch.2 được chọn
    expect(radioCh2).toHaveAttribute('aria-checked', 'true');

    // Trang đã được reset về Trang 1
    expect(screen.getByText('Trang 1')).toBeInTheDocument();
  });

  it('select chương đã phát hành khi tab đang script sẽ chuyển script -> review', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-1&tab=script');

    await screen.findByText('Sản xuất chương');

    // Tìm select chương đã phát hành
    const select = screen.getByRole('combobox', { name: 'Chọn chương đã phát hành' });
    expect(select).toBeInTheDocument();

    // Chọn chương ch-3 đã phát hành
    fireEvent.change(select, { target: { value: 'ch-3' } });

    // Tab chuyển sang Duyệt trang (review)
    const reviewTab = screen.getByRole('tab', { name: 'Duyệt trang' });
    expect(reviewTab).toHaveAttribute('aria-selected', 'true');
  });

  it('tuyệt đối không có nút "+ Chương mới"', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production');

    await screen.findByText('Sản xuất chương');

    expect(screen.queryByText('+ Chương mới')).not.toBeInTheDocument();
    expect(screen.queryByText(/Chương mới/i)).not.toBeInTheDocument();
  });

  it('E10 là chế độ chỉ xem, không có nút duyệt hoặc form yêu cầu sửa', async () => {
    renderView('/workspaces/ws-1/series/ser-1/production?chapter=ch-2&tab=review');

    await screen.findByText('Sản xuất chương');

    // Khẳng định không có nút duyệt
    expect(screen.queryByRole('button', { name: /Duyệt trang/i })).not.toBeInTheDocument();

    // Khẳng định không có form yêu cầu sửa
    expect(screen.queryByLabelText(/Cần sửa gì/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Yêu cầu sửa \d/i })).not.toBeInTheDocument();

    // Có dòng trạng thái chỉ xem
    expect(screen.getByText('Chế độ xem lại — chỉ xem.')).toBeInTheDocument();

    // Có nút lịch sử trang
    expect(screen.getByRole('button', { name: /Lịch sử trang 1/i })).toBeInTheDocument();
  });
});
