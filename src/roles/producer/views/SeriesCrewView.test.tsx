import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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
import { assignmentService } from '@/services/assignment.service';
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
    updateSeriesMember: vi.fn(),
    removeSeriesMember: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
  },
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

  it('hiển thị danh sách nhân sự gồm Tên, Vai trò, Email, SĐT và nút Xóa (không hiển thị bảng phân công)', async () => {
    vi.mocked(seriesService.removeSeriesMember).mockResolvedValue(undefined as never);

    renderComponent();

    const crewRows = await screen.findByTestId('crew-table-body');
    expect(crewRows).toHaveTextContent('Minh Anh');
    expect(crewRows).toHaveTextContent('minhanh@test.com');
    expect(crewRows).toHaveTextContent('Hà Vy');
    expect(crewRows).toHaveTextContent('havy@test.com');
    expect(screen.queryByText('+ Phân công')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('remove-crew-member-u1'));
    const modal = await screen.findByTestId('lucian-confirm-modal');
    fireEvent.click(within(modal).getByTestId('confirm-accept-btn'));

    await waitFor(() => {
      expect(seriesService.removeSeriesMember).toHaveBeenCalledWith('ws-1', 's1', 'u1');
    });
  });

  it('cho phép đổi vai trò thành viên trong series trực tiếp từ bảng nhân sự', async () => {
    vi.mocked(seriesService.updateSeriesMember).mockResolvedValue({
      ...mockMembers[0],
      seriesRole: 'Editor',
    });

    renderComponent();

    const roleSelect = (await screen.findByTestId('crew-role-select-u1')) as HTMLSelectElement;
    expect(roleSelect.value).toBe('Artist');

    fireEvent.change(roleSelect, { target: { value: 'Editor' } });

    await waitFor(() => {
      expect(seriesService.updateSeriesMember).toHaveBeenCalledWith('ws-1', 's1', 'u1', {
        seriesRole: 'Editor',
      });
    });
  });

  it('renders workload table by person', async () => {
    renderComponent();

    // Header bảng khối lượng
    expect(await screen.findByText('Khối lượng theo người')).toBeInTheDocument();

    // Link "Bảng việc"
    expect(screen.getByText('Bảng việc')).toBeInTheDocument();

    // Dữ liệu từ workload trong bảng workload
    const rows = screen.getByTestId('workload-table-body');
    await waitFor(() => {
      expect(rows).toHaveTextContent('Minh Anh');
      expect(rows).toHaveTextContent('Hà Vy');
      expect(rows).toHaveTextContent('5'); // Open tasks of Minh Anh
    });
  });
});
