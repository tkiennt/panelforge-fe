import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioScheduleView } from './StudioScheduleView';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import type { MyWorkStudioDto } from '@/types/pipeline';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getMyWork: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

describe('StudioScheduleView (P02)', () => {
  let queryClient: QueryClient;

  const mockSeries1: SeriesDto = {
    id: 's1',
    workspaceId: 'ws-1',
    title: 'Series One',
    synopsis: 'Synopsis 1',
    readingDirection: 0,
    genre: 'action',
    format: 'webtoon',
    chaptersCount: 2,
    createdAt: '2026-11-01T00:00:00Z',
  };

  const mockSeries2: SeriesDto = {
    id: 's2',
    workspaceId: 'ws-1',
    title: 'Series Two',
    synopsis: 'Synopsis 2',
    readingDirection: 0,
    genre: 'action',
    format: 'webtoon',
    chaptersCount: 1,
    createdAt: '2026-11-01T00:00:00Z',
  };

  const mockChapter1: ChapterDto = {
    id: 'c1',
    seriesId: 's1',
    chapterNumber: 1,
    title: 'Khởi đầu',
    targetReleaseDate: '2026-11-20', // trễ
    versionVector: 1,
    createdAt: '2026-11-01T00:00:00Z',
    pagesCount: 20,
    status: 'InProduction',
  };

  const mockChapter2: ChapterDto = {
    id: 'c2',
    seriesId: 's1',
    chapterNumber: 2,
    title: 'Hành trình',
    targetReleaseDate: '2026-12-01', // sắp đến hạn
    versionVector: 1,
    createdAt: '2026-11-05T00:00:00Z',
    pagesCount: 18,
    status: 'PreProduction',
  };

  const mockPagedChapters1: PagedResult<ChapterDto> = {
    items: [mockChapter1, mockChapter2],
    totalCount: 2,
    pageIndex: 1,
    pageSize: 100,
    totalPages: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const renderComponent = (
    props: React.ComponentProps<typeof StudioScheduleView> = {},
    entry = '/workspaces/ws-1/schedule',
  ) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/schedule'
              element={<StudioScheduleView {...props} />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('renders schedule timeline grouped by series and shows overdue / due soon chips', async () => {
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1]);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockPagedChapters1);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [],
      overdue: [],
      burndown: [],
    });

    renderComponent();

    // Kiểm tra tiêu đề trang
    expect(await screen.findByRole('heading', { name: 'Lịch' })).toBeInTheDocument();

    // Nhóm theo series
    expect(await screen.findByText('Series One')).toBeInTheDocument();

    // Hàng chương
    expect(screen.getByText('Ch.1 · Khởi đầu')).toBeInTheDocument();
    expect(screen.getByText('Ch.2 · Hành trình')).toBeInTheDocument();

    // Chip trễ
    expect(screen.getAllByText('Trễ').length).toBeGreaterThanOrEqual(1);
  });

  it('navigates to production chapter when clicking chapter row', async () => {
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1]);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockPagedChapters1);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [],
      overdue: [],
      burndown: [],
    });

    renderComponent();

    const chapterBtn = await screen.findByText('Ch.1 · Khởi đầu');
    fireEvent.click(chapterBtn);

    expect(mockNavigate).toHaveBeenCalled();
    const navigatedUrl = mockNavigate.mock.calls[0][0];
    expect(navigatedUrl).toContain('/workspaces/ws-1/series/s1/production');
    expect(navigatedUrl).toContain('chapter=c1');
    expect(navigatedUrl).toContain('tab=grid'); // InProduction -> default tab grid
  });

  it('displays error and retry button when a series chapter fetch fails', async () => {
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries2]);
    vi.mocked(chapterService.getChaptersBySeries).mockRejectedValue(new Error('Network error'));
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 's2',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [],
      overdue: [],
      burndown: [],
    });

    renderComponent();

    // Hiện lỗi kèm nút thử lại
    expect(await screen.findByTestId('series-error-s2')).toBeInTheDocument();
    expect(screen.getByText('Thử lại')).toBeInTheDocument();

    // Thử lại
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [],
      totalCount: 0,
      pageIndex: 1,
      pageSize: 100,
      totalPages: 0,
    });
    fireEvent.click(screen.getByText('Thử lại'));

    await waitFor(() => {
      expect(chapterService.getChaptersBySeries).toHaveBeenCalledTimes(2);
    });
  });
  describe('phạm vi của tôi (CTR-10)', () => {
    const progress = {
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [],
      overdue: [],
      burndown: [],
    };
    beforeEach(() => {
      vi.mocked(seriesService.getSeriesList).mockResolvedValue([
        { ...mockSeries1, currentUserRole: 'EDITOR' },
        { ...mockSeries2, currentUserRole: null },
      ]);
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockPagedChapters1);
      vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(progress);
      vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
    });

    it('shows only my series and offers no whole-studio toggle', async () => {
      renderComponent({ readOnly: true, defaultScope: 'mine' });
      expect(await screen.findByText('Series One')).toBeInTheDocument();
      expect(screen.queryByText('Series Two')).not.toBeInTheDocument();
      expect(screen.getByText('Cần chú ý')).toBeInTheDocument();
      expect(screen.getByText('6 tuần')).toBeInTheDocument();

      expect(screen.queryByTestId('schedule-scope-studio')).not.toBeInTheDocument();
    });

    it('keeps the ?series= filter even outside my scope', async () => {
      renderComponent(
        { readOnly: true, defaultScope: 'mine' },
        '/workspaces/ws-1/schedule?series=s2',
      );
      expect(await screen.findByText('Series Two')).toBeInTheDocument();
      expect(screen.queryByText('Series One')).not.toBeInTheDocument();
    });

    it('shows an empty state when I am on no series and hides the toggle for Producer', async () => {
      vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries2]);
      renderComponent({ readOnly: true, defaultScope: 'mine' });
      expect(await screen.findByTestId('schedule-no-my-series')).toBeInTheDocument();
    });

    it('has no scope toggle in the default Producer mode', async () => {
      renderComponent();
      expect(await screen.findByRole('heading', { name: 'Lịch' })).toBeInTheDocument();
      expect(screen.queryByTestId('schedule-scope-mine')).not.toBeInTheDocument();
    });
  });
  describe('Hạn của tôi (CTR-03 #5)', () => {
    const progress = {
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [],
      overdue: [],
      burndown: [],
    };
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    // D10: Writer ở series One, Artist ở series Two trong cùng studio.
    const myWork: MyWorkStudioDto[] = [
      {
        workspaceId: 'ws-1',
        workspaceName: 'Studio 1',
        scriptChapters: [
          {
            seriesId: 's1',
            seriesTitle: 'Series One',
            chapterId: 'c1',
            chapterNumber: 3,
            chapterTitle: 'Kịch bản',
            dueDate: inDays(3).slice(0, 10),
            status: 'Draft',
          },
        ],
        lots: [
          {
            id: 'lot-a',
            seriesId: 's2',
            seriesTitle: 'Series Two',
            chapterId: 'c9',
            chapterNumber: 5,
            pipelineStageId: 'st-ink',
            stageName: 'Ink',
            stageOrder: 2,
            assignedRole: 'ARTIST',
            dueDate: inDays(5),
            status: 'Active',
            isOverdue: false,
            tasks: [
              {
                id: 't1',
                pageNumber: 2,
                status: 'InProgress',
                isStartable: true,
                isInputOutdated: false,
              },
            ],
          },
          {
            id: 'lot-undated',
            seriesId: 's2',
            seriesTitle: 'Series Two',
            chapterId: 'c9',
            chapterNumber: 5,
            pipelineStageId: 'st-color',
            stageName: 'Color',
            stageOrder: 3,
            assignedRole: 'ARTIST',
            dueDate: null,
            status: 'Active',
            isOverdue: false,
            tasks: [
              {
                id: 't2',
                pageNumber: 3,
                status: 'NotStarted',
                isStartable: false,
                isInputOutdated: false,
              },
            ],
          },
        ],
        reviewQueue: [],
      },
      {
        workspaceId: 'ws-other',
        workspaceName: 'Studio 2',
        scriptChapters: [
          {
            seriesId: 's-x',
            seriesTitle: 'Other Studio Series',
            chapterId: 'cx',
            chapterNumber: 1,
            dueDate: inDays(2).slice(0, 10),
            status: 'Draft',
          },
        ],
        lots: [],
        reviewQueue: [],
      },
    ] as MyWorkStudioDto[];

    beforeEach(() => {
      vi.mocked(seriesService.getSeriesList).mockResolvedValue([
        { ...mockSeries1, currentUserRole: 'WRITER' },
        { ...mockSeries2, currentUserRole: 'ARTIST' },
      ]);
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockPagedChapters1);
      vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(progress);
    });

    it('merges Writer script deadlines and Artist grid deadlines across my series', async () => {
      vi.mocked(assignmentService.getMyWork).mockResolvedValue(myWork);
      renderComponent({ readOnly: true, defaultScope: 'mine' });

      const panel = await screen.findByTestId('schedule-my-deadlines');
      expect(await within(panel).findByTestId('my-todo-script-c1')).toBeInTheDocument();
      expect(within(panel).getByTestId('my-todo-lot-lot-a')).toBeInTheDocument();
      expect(within(panel).getByText('Writer')).toBeInTheDocument();
      expect(within(panel).getByText('Artist')).toBeInTheDocument();
      // Việc chưa có hạn và việc ở studio khác không lên lịch hạn của studio này.
      expect(within(panel).queryByTestId('my-todo-lot-lot-undated')).not.toBeInTheDocument();
      expect(within(panel).queryByText(/Other Studio Series/)).not.toBeInTheDocument();
    });

    it('narrows my deadlines to the ?series= filter', async () => {
      vi.mocked(assignmentService.getMyWork).mockResolvedValue(myWork);
      renderComponent(
        { readOnly: true, defaultScope: 'mine' },
        '/workspaces/ws-1/schedule?series=s2',
      );
      const panel = await screen.findByTestId('schedule-my-deadlines');
      expect(await within(panel).findByTestId('my-todo-lot-lot-a')).toBeInTheDocument();
      expect(within(panel).queryByTestId('my-todo-script-c1')).not.toBeInTheDocument();
    });

    it('hides my deadlines when none of my work has a deadline', async () => {
      vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
      renderComponent({ readOnly: true, defaultScope: 'mine' });
      expect(await screen.findByTestId('gantt-timeline')).toBeInTheDocument();
      expect(screen.queryByTestId('schedule-my-deadlines')).not.toBeInTheDocument();
    });

    it('shows one calm empty state and undated chapters once when nothing has a due date', async () => {
      vi.mocked(assignmentService.getMyWork).mockResolvedValue([]);
      vi.mocked(chapterService.getChaptersBySeries).mockImplementation(async (seriesId) => ({
        items:
          seriesId === 's1'
            ? [
                { ...mockChapter1, targetReleaseDate: null },
                { ...mockChapter2, targetReleaseDate: null },
              ]
            : [],
        totalCount: seriesId === 's1' ? 2 : 0,
        pageIndex: 1,
        pageSize: 100,
        totalPages: seriesId === 's1' ? 1 : 0,
      }));
      renderComponent({ readOnly: true, defaultScope: 'mine' });
      const panel = await screen.findByTestId('schedule-empty-dated');
      expect(within(panel).getByText('Chưa có hạn nào')).toBeInTheDocument();
      expect(within(panel).getAllByText('Ch.1 · Khởi đầu')).toHaveLength(1);
      expect(screen.queryByText('Chương chưa có hạn')).not.toBeInTheDocument();
      expect(screen.queryByText('6 tuần')).not.toBeInTheDocument();
      expect(screen.queryByTestId('schedule-my-deadlines')).not.toBeInTheDocument();
      expect(screen.queryByText('Cần chú ý')).not.toBeInTheDocument();
    });

    it('shows a retryable error when my work fails to load', async () => {
      vi.mocked(assignmentService.getMyWork).mockRejectedValueOnce(new Error('boom'));
      renderComponent({ readOnly: true, defaultScope: 'mine' });
      expect(await screen.findByTestId('schedule-my-deadlines-error')).toBeInTheDocument();
      vi.mocked(assignmentService.getMyWork).mockResolvedValue(myWork);
      fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
      expect(await screen.findByTestId('my-todo-script-c1')).toBeInTheDocument();
    });

    it('keeps the Producer schedule without my deadlines', async () => {
      renderComponent();
      expect(await screen.findByRole('heading', { name: 'Lịch' })).toBeInTheDocument();
      expect(screen.queryByTestId('schedule-my-deadlines')).not.toBeInTheDocument();
      expect(assignmentService.getMyWork).not.toHaveBeenCalled();
    });
  });
});
