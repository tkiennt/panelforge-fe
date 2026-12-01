import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesCrewView } from './SeriesCrewView';
import {
  seriesService,
  type SeriesDto,
  type SeriesDetailDto,
  type SeriesMemberDto,
  type SeriesProgressDto,
} from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { assignmentService, type AssignmentDto } from '@/services/assignment.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';

vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({
    showToast: vi.fn(),
  }),
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
    getSeriesMembers: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getAssignments: vi.fn(),
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
  },
}));

// Mock modal con để tránh mount phức tạp
vi.mock('../modals/ChapterAssignmentsModal', () => ({
  ChapterAssignmentsModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='chapter-assignments-modal'>Assignments Modal</div> : null,
}));

vi.mock('../modals/SeriesMembersModal', () => ({
  SeriesMembersModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='series-members-modal'>Series Members Modal</div> : null,
}));

describe('SeriesCrewView (P08)', () => {
  let queryClient: QueryClient;

  const mockSeries: SeriesDetailDto = {
    id: 's1',
    workspaceId: 'ws-1',
    title: 'Series Test',
    synopsis: '',
    readingDirection: 0,
    genre: 'action',
    format: 'webtoon',
    createdAt: '2026-11-01T00:00:00Z',
    chaptersCount: 2,
    chapters: [],
  };

  const mockChapter1: ChapterDto = {
    id: 'c1',
    seriesId: 's1',
    chapterNumber: 1,
    title: 'Chương 1',
    targetReleaseDate: '2026-12-01',
    versionVector: 1,
    createdAt: '2026-11-01T00:00:00Z',
    scenesCount: 5,
    pagesCount: 20,
    status: 'InProduction',
  };

  const mockChapter2: ChapterDto = {
    id: 'c2',
    seriesId: 's1',
    chapterNumber: 2,
    title: 'Chương 2',
    targetReleaseDate: '2026-12-15',
    versionVector: 1,
    createdAt: '2026-11-05T00:00:00Z',
    scenesCount: 4,
    pagesCount: 18,
    status: 'PreProduction',
  };

  const mockPagedChapters: PagedResult<ChapterDto> = {
    items: [mockChapter1, mockChapter2],
    totalCount: 2,
    pageIndex: 1,
    pageSize: 100,
    totalPages: 1,
  };

  const mockStages: PipelineStageDto[] = [
    {
      id: 'stg-1',
      name: 'Phác thảo',
      slug: 'phac-thao',
      stageOrder: 1,
      isApprovalGate: false,
      isInitial: true,
      isTerminal: false,
    },
    {
      id: 'stg-2',
      name: 'Đi nét',
      slug: 'di-net',
      stageOrder: 2,
      isApprovalGate: false,
      isInitial: false,
      isTerminal: false,
    },
  ];

  const mockMembers: SeriesMemberDto[] = [
    {
      id: 'sm1',
      seriesId: 's1',
      userId: 'u1',
      fullName: 'Minh Anh',
      email: 'minhanh@test.com',
      seriesRole: 'Artist',
      studioRole: 'Artist',
      joinedAt: '2026-10-01T00:00:00Z',
    },
    {
      id: 'sm2',
      seriesId: 's1',
      userId: 'u2',
      fullName: 'Hà Vy',
      email: 'havy@test.com',
      seriesRole: 'Writer',
      studioRole: 'Writer',
      joinedAt: '2026-10-02T00:00:00Z',
    },
  ];

  const mockProgress: SeriesProgressDto = {
    seriesId: 's1',
    generatedAt: '2026-11-29T00:00:00Z',
    chapters: [],
    workload: [
      {
        userId: 'u1',
        fullName: 'Minh Anh',
        role: 'Artist',
        open: 5,
        overdue: 1,
        waitingReview: 1,
        done: 10,
      },
      {
        userId: 'u2',
        fullName: 'Hà Vy',
        role: 'Writer',
        open: 3,
        overdue: 0,
        waitingReview: 0,
        done: 4,
      },
    ],
    overdue: [],
    burndown: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(seriesService.getSeriesById).mockResolvedValue(mockSeries);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockPagedChapters);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue(mockStages);
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue(mockMembers);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(mockProgress);
    vi.mocked(assignmentService.getAssignments).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: '',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });
  });

  const renderComponent = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/s1/crew']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/crew'
              element={<SeriesCrewView />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('renders chapter columns with PhasePill and crew members rows', async () => {
    // Ch.1 (InProduction) lấy từ task grid cho u1
    vi.mocked(assignmentService.getTaskGrid).mockImplementation(async (chapterId) => {
      if (chapterId === 'c1') {
        return {
          chapterId: 'c1',
          stages: [
            {
              id: 'stg-1',
              name: 'Phác thảo',
              stageOrder: 1,
              isApprovalGate: false,
              granularity: 'Page',
              isEnabled: true,
              prerequisiteStageIds: [],
            },
          ],
          pages: [{ id: 'p1', pageNumber: 1 }],
          tasks: [
            {
              id: 'task-1',
              pipelineStageId: 'stg-1',
              pageId: 'p1',
              status: 'InProgress',
              assigneeUserId: 'u1',
              isInputOutdated: false,
              isStartable: true,
              rowVersion: 1,
            },
          ],
          lots: [],
        };
      }
      return { chapterId, stages: [], pages: [], tasks: [], lots: [] };
    });

    renderComponent();

    // Tiêu đề & các cột chương (chờ data load xong)
    expect(await screen.findByText('Ch.1')).toBeInTheDocument();
    expect(await screen.findByText('Ch.2')).toBeInTheDocument();

    // Hàng thành viên trong bảng crew
    const crewRows = screen.getByTestId('crew-table-body');
    expect(crewRows).toHaveTextContent('Minh Anh');
    expect(crewRows).toHaveTextContent('Hà Vy');

    // Mô tả phân công của Minh Anh ở Ch.1
    expect(screen.getByText('Phác thảo · Tr.1')).toBeInTheDocument();

    // Ô chưa phân công hiển thị "—"
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });

  it('displays warning when chapters are missing required pipeline assignments', async () => {
    // Ch.1 và Ch.2 đều chưa có phân công nào
    vi.mocked(assignmentService.getAssignments).mockResolvedValue([]);

    renderComponent();

    // Cảnh báo chưa phân công đủ
    expect(await screen.findByText(/chưa phân công đủ Phác thảo \/ Đi nét/i)).toBeInTheDocument();
  });

  it('renders workload table by person transferred from SeriesDashboardView', async () => {
    vi.mocked(assignmentService.getAssignments).mockResolvedValue([]);

    renderComponent();

    // Header bảng khối lượng
    expect(await screen.findByText('Khối lượng theo người')).toBeInTheDocument();

    // Link "Việc đang làm"
    expect(screen.getByText('Việc đang làm')).toBeInTheDocument();

    // Dữ liệu từ workload trong bảng workload
    const rows = screen.getByTestId('workload-table-body');
    await waitFor(() => {
      expect(rows).toHaveTextContent('Minh Anh');
      expect(rows).toHaveTextContent('Hà Vy');
      expect(rows).toHaveTextContent('5'); // Open tasks of Minh Anh
    });
  });

  it('opens ChapterAssignmentsModal when clicking "+ Phân công"', async () => {
    vi.mocked(assignmentService.getAssignments).mockResolvedValue([]);

    renderComponent();

    const assignBtn = await screen.findByText('+ Phân công');
    fireEvent.click(assignBtn);

    expect(await screen.findByTestId('chapter-assignments-modal')).toBeInTheDocument();
  });
});
