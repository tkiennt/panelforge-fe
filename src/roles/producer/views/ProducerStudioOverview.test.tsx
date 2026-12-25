import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProducerStudioOverview } from './ProducerStudioOverview';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { studioRevenueService } from '@/services/studioRevenue.service';
import * as ToastContext from '@/shared/context/ToastContext';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    fetchSeriesList: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    getChapterReadiness: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getSeriesReviewStats: vi.fn(),
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getWorkspaceUsage: vi.fn(),
    getMembers: vi.fn(),
    resendInvitation: vi.fn(),
    getReadershipDashboard: vi.fn(),
    getWorkspaceAuditLogs: vi.fn(),
  },
}));

vi.mock('@/services/studioRevenue.service', () => ({
  studioRevenueService: {
    getStudioRevenueMonthly: vi.fn(),
  },
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('ProducerStudioOverview.test.tsx', () => {
  let queryClient: QueryClient;
  const mockSuccess = vi.fn();
  const mockDanger = vi.fn();

  const mockSeries = [
    {
      id: 'ser-1',
      workspaceId: 'ws-1',
      title: 'Kiếm Sĩ Gió',
      format: 'MANGA',
      readingDirection: 0,
      genre: 'Action',
      chaptersCount: 2,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'ser-2',
      workspaceId: 'ws-1',
      title: 'Robot Số 9',
      format: 'WEBTOON',
      readingDirection: 1,
      readerLayout: 'VerticalScroll',
      genre: 'Sci-Fi',
      chaptersCount: 1,
      createdAt: '2026-01-02T00:00:00Z',
    },
  ];

  const mockChaptersSer1 = [
    {
      id: 'chap-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'HandedOffAndPublished',
      isHandedOff: true,
      publishedAt: '2026-01-05T00:00:00Z',
      pagesCount: 20,
      versionVector: 1,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'chap-2',
      seriesId: 'ser-1',
      chapterNumber: 2,
      title: 'Tập luyện',
      status: 'InProduction',
      isHandedOff: false,
      publishedAt: null,
      pagesCount: 24,
      versionVector: 1,
      createdAt: '2026-01-02T00:00:00Z',
    },
  ];

  const mockChaptersSer2 = [
    {
      id: 'chap-21',
      seriesId: 'ser-2',
      chapterNumber: 21,
      title: 'Nâng cấp',
      status: 'InProduction',
      isHandedOff: false,
      publishedAt: null,
      pagesCount: 30,
      versionVector: 1,
      createdAt: '2026-01-03T00:00:00Z',
    },
  ];

  const mockProgress = {
    seriesId: 'ser-1',
    overallPercent: 50,
    chapters: [
      {
        chapterId: 'chap-2',
        chapterNumber: 2,
        status: 'InProduction',
        percentComplete: 60,
        pageCount: 24,
        overdueAssignments: 0,
      },
    ],
  };

  const mockReviewStats = {
    seriesId: 'ser-1',
    generatedAt: '2026-01-01T00:00:00Z',
    chapters: [
      {
        chapterId: 'chap-2',
        chapterNumber: 2,
        status: 'InProduction',
        scriptStatus: 'Approved',
        waitingReview: 0,
        inReview: 0,
        openChangeRequests: 2,
        resolvedChangeRequests: 0,
        verifiedChangeRequests: 0,
        overdueChangeRequests: 0,
        openFindings: 0,
        blockingFindings: 0,
        approved: 10,
        rejected: 0,
        firstPassApproved: 0,
      },
    ],
    decisions: [],
  };

  const mockMembers = [
    {
      userId: 'user-1',
      workspaceId: 'ws-1',
      email: 'member@example.com',
      fullName: 'Minh Anh',
      role: 'WRITER',
      status: 'active',
      isEmailConfirmed: true,
      joinedAt: '2026-01-01T00:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.resetAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.spyOn(ToastContext, 'useToast').mockReturnValue({
      success: mockSuccess,
      danger: mockDanger,
    } as any);

    vi.mocked(studioRevenueService.getStudioRevenueMonthly).mockResolvedValue({
      months: [],
      seriesBreakdown: [],
    });
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue(mockSeries as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(mockProgress as any);
    vi.mocked(assignmentService.getSeriesReviewStats).mockResolvedValue(mockReviewStats as any);
    vi.mocked(workspaceService.getWorkspaceUsage).mockResolvedValue(null as any);
    vi.mocked(workspaceService.getMembers).mockResolvedValue(mockMembers as any);
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation((seriesId: string) => {
      if (seriesId === 'ser-1') return Promise.resolve(mockChaptersSer1 as any);
      return Promise.resolve(mockChaptersSer2 as any);
    });
    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue({
      canStartProduction: true,
      blockers: [],
    } as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-2',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    } as any);
  });

  const renderView = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ProducerStudioOverview
            workspaceId='ws-1'
            onCreateSeries={vi.fn()}
            onOpenMembers={vi.fn()}
            onPickCover={vi.fn()}
            onClearCover={vi.fn()}
            onEditSeries={vi.fn()}
            onDeleteSeries={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('tab Tiến độ chỉ có một hàng cho mỗi Series còn chương đang làm', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation((seriesId: string) =>
      Promise.resolve((seriesId === 'ser-1' ? mockChaptersSer1 : []) as any),
    );
    renderView();
    const panel = await screen.findByTestId('panel-work-status');
    await waitFor(() => expect(within(panel).getByText(/^Kiếm Sĩ/)).toBeInTheDocument());
    await waitFor(() => expect(within(panel).queryByText(/^Robot/)).not.toBeInTheDocument());
    expect(screen.queryByTestId('studio-chapters-chart')).not.toBeInTheDocument();
  });

  it('dải tóm tắt hiện doanh thu chương tháng này và mở màn doanh thu', async () => {
    vi.mocked(studioRevenueService.getStudioRevenueMonthly).mockResolvedValue({
      months: ['T12'],
      seriesBreakdown: [
        { seriesId: 'ser-1', seriesTitle: 'Kiếm Sĩ Gió', monthlyAmounts: [120000] },
        { seriesId: 'ser-2', seriesTitle: 'B', monthlyAmounts: [30000] },
      ],
    });
    renderView();
    const tile = await screen.findByTestId('kpi-revenue-studio');
    await waitFor(() => expect(tile).toHaveTextContent(/150\D?000/));
    fireEvent.click(tile);
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/revenue');
  });

  it('một series lỗi không làm mất series khác và tổng hiện "—"', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation((seriesId: string) => {
      if (seriesId === 'ser-1') {
        return Promise.resolve(mockChaptersSer1 as any);
      }
      return Promise.reject(new Error('Lỗi tải chapters series 2'));
    });

    renderView();

    await waitFor(() => {
      // Cả 2 series đều có thẻ trên giao diện
      expect(screen.getByTestId('series-card-ser-1')).toBeInTheDocument();
      expect(screen.getByTestId('series-card-ser-2')).toBeInTheDocument();
    });

    // KPI Chương đang làm hiển thị "—" kèm thông báo thiếu dữ liệu
    const inProgressKpi = within(screen.getByTestId('panel-work-status')).getByTestId(
      'panel-headline',
    );
    await waitFor(() => expect(inProgressKpi).toHaveTextContent('—'));
    const panel = screen.getByTestId('panel-work-status');
    expect(panel).toHaveTextContent(/Thiếu dữ liệu của 1 Series/);
    expect(panel).toHaveTextContent('Thử lại');

    // KPI Sắp đến hạn cũng dựa trên chương nên hiển thị "—"
    await waitFor(() => expect(screen.getByTestId('kpi-due-soon-studio')).toHaveTextContent('—'));
  });

  it('tải điều kiện lỗi không bị báo "chưa đạt"', async () => {
    // Chương 2 ở preProduction
    const preChap = {
      id: 'chap-2',
      seriesId: 'ser-1',
      chapterNumber: 2,
      title: 'Tập luyện',
      status: 'Draft',
      isHandedOff: false,
      publishedAt: null,
      pagesCount: 20,
      versionVector: 1,
      createdAt: '2026-01-02T00:00:00Z',
    };
    vi.mocked(chapterService.getChaptersBySeries).mockImplementation((seriesId: string) => {
      if (seriesId === 'ser-1') return Promise.resolve([preChap] as any);
      return Promise.resolve([]);
    });
    // getChapterReadiness bị lỗi
    vi.mocked(chapterService.getChapterReadiness).mockRejectedValue(new Error('Lỗi tải readiness'));

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('todo-item-start-production-chap-2')).toBeInTheDocument();
    });

    const todoItem = screen.getByTestId('todo-item-start-production-chap-2');
    expect(todoItem).toHaveTextContent('Chưa tải được điều kiện');
    expect(todoItem.textContent).not.toContain('chưa đạt');
    expect(todoItem).toHaveTextContent('Thử lại');
  });

  it('không hiện "Không có việc…" khi một nguồn lỗi', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockRejectedValue(new Error('Lỗi tải danh sách'));

    renderView();

    await waitFor(() => {
      const todosPanel = screen.getByTestId('panel-todos');
      expect(todosPanel).toHaveTextContent('Không thể tải danh sách việc');
      expect(todosPanel).not.toHaveTextContent('Không có việc cần bạn quyết định');
    });
  });

  it('không có biểu đồ tuần; số liệu doanh thu chỉ nằm trong tab của bảng điều khiển', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockChaptersSer1 as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-ser-1')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Trang hoàn thành theo tuần/i)).toBeNull();
    expect(screen.getByTestId('panel-studio-dashboard')).toBeInTheDocument();
    expect(workspaceService.getReadershipDashboard).not.toHaveBeenCalled();
    expect(workspaceService.getWorkspaceAuditLogs).not.toHaveBeenCalled();
    expect(screen.queryByTestId('dashboard-sales-totals')).toBeNull();
    vi.mocked(workspaceService.getReadershipDashboard).mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByTestId('dashboard-tab-sales'));
    const panel = screen.getByRole('tabpanel');
    await within(panel).findByText('Chưa tải được số liệu bán hàng.');
    fireEvent.click(within(panel).getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(workspaceService.getReadershipDashboard).toHaveBeenCalledTimes(2));
  });

  it('bấm menu thẻ không điều hướng', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockChaptersSer1 as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('series-menu-ser-1')).toBeInTheDocument();
    });

    const menuContainer = screen.getByTestId('series-menu-ser-1');
    const menuButton = menuContainer.querySelector('button');
    expect(menuButton).toBeInTheDocument();

    if (menuButton) {
      fireEvent.click(menuButton);
    }

    // Không điều hướng
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('gửi lại lời mời lỗi thì không báo thành công', async () => {
    const pendingMembers = [
      {
        userId: 'user-2',
        workspaceId: 'ws-1',
        email: 'invited@example.com',
        fullName: 'Gia Huy',
        role: 'WRITER',
        status: 'pending',
        isEmailConfirmed: false,
        invitedAt: '2026-01-01T00:00:00Z',
      },
    ];
    vi.mocked(workspaceService.getMembers).mockResolvedValue(pendingMembers as any);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockChaptersSer1 as any);
    vi.mocked(workspaceService.resendInvitation).mockRejectedValue(new Error('Lỗi gửi lại'));

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('todo-item-invite-user-2')).toBeInTheDocument();
    });

    const resendBtn = screen.getByRole('button', { name: /Gửi lại/i });
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(workspaceService.resendInvitation).toHaveBeenCalledWith('ws-1', 'user-2');
    });

    // Không báo thành công
    expect(mockSuccess).not.toHaveBeenCalled();
    expect(mockDanger).toHaveBeenCalled();
  });

  it('gọi getChaptersBySeries với phân trang (seriesId, 1, 100); danh sách ít Series giữ gọn, không có lượt đọc', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: mockChaptersSer1,
      totalCount: mockChaptersSer1.length,
      page: 1,
      pageSize: 100,
    } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ProducerStudioOverview
            workspaceId='ws-1'
            viewsBySeries={{ 'ser-1': 1500 }}
            onCreateSeries={vi.fn()}
            onOpenMembers={vi.fn()}
            onPickCover={vi.fn()}
            onClearCover={vi.fn()}
            onEditSeries={vi.fn()}
            onDeleteSeries={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('series-card-ser-1')).toBeInTheDocument();
    });

    expect(chapterService.getChaptersBySeries).toHaveBeenCalledWith('ser-1', 1, 100);
    expect(screen.queryByTestId('series-views-ser-1')).not.toBeInTheDocument();
  });

  it('khi getSeriesProgress lỗi thì KPI chapters không bị xóa và thẻ vẫn hiển thị', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockChaptersSer1 as any);
    vi.mocked(seriesService.getSeriesProgress).mockRejectedValue(new Error('Progress failed'));

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-ser-1')).toBeInTheDocument();
    });

    // KPI vẫn tính được chapters từ getChaptersBySeries (2 chương đang sản xuất)
    const inProgressKpi = within(screen.getByTestId('panel-work-status')).getByTestId(
      'panel-headline',
    );
    await waitFor(() => expect(inProgressKpi).toHaveTextContent('2'));
  });

  it('khi getSeriesReviewStats lỗi thì KPI open CR hiện "—" do thiếu dữ liệu', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(mockChaptersSer1 as any);
    vi.mocked(assignmentService.getSeriesReviewStats).mockRejectedValue(
      new Error('Review stats failed'),
    );

    renderView();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-ser-1')).toBeInTheDocument();
    });

    await waitFor(() => expect(screen.getByTestId('kpi-due-soon-studio')).toHaveTextContent('—'));
  });

  it('chỉ có một nút Tạo Series khi chưa có Series nào', async () => {
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue([]);
    const onCreateSeriesMock = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ProducerStudioOverview
            workspaceId='ws-1'
            canCreateSeries={true}
            onCreateSeries={onCreateSeriesMock}
            onOpenMembers={vi.fn()}
            onPickCover={vi.fn()}
            onClearCover={vi.fn()}
            onEditSeries={vi.fn()}
            onDeleteSeries={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('series-empty-card')).toBeInTheDocument();
    });

    const createBtn = screen.getByRole('button', { name: /^Tạo Series$/i });
    expect(createBtn).toBeInTheDocument();
    fireEvent.click(createBtn);
    expect(onCreateSeriesMock).toHaveBeenCalled();
  });
});
