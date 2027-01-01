import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioOverviewView } from './StudioOverviewView';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import axiosClient from '@/api/axiosClient';

const mockWorkspace = {
  id: 'ws-test',
  name: 'Panelforge Manga Studio',
  ownerId: 'u-1',
  ownerName: 'Studio Lead',
  ownerEmail: 'lead@panelforge.com',
  storageQuotaBytes: 10000000000,
  usedStorageBytes: 2500000000,
  createdAt: '2026-01-01T00:00:00Z',
  isOwner: true,
  currentUserRole: 'PRODUCER',
  memberCount: 4,
  pendingTasks: 3,
};

const mockSeriesList = [
  {
    id: 'series-1',
    title: 'Hành Trình Bất Tận',
    synopsis: 'Câu chuyện phiêu lưu kỳ ảo của nhóm thiếu niên.',
    storyArc: 'Arc 1: Khởi đầu',
    readingDirection: 0, // RTL (enum BE: 0 RightToLeft)
    genre: 'Action',
    format: 'Manga',
    chaptersCount: 12,
    createdAt: '2026-02-01T00:00:00Z',
    updatedAt: '2026-02-15T00:00:00Z',
  },
  {
    id: 'series-2',
    title: 'Thành Phố Hoàng Hôn',
    synopsis: 'Trinh thám đô thị với các vụ án ly kỳ.',
    storyArc: 'Arc 2: Bóng đêm',
    readingDirection: 1,
    readerLayout: 'VerticalScroll',
    genre: 'Mystery',
    format: 'Webtoon',
    chaptersCount: 5,
    createdAt: '2026-01-10T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
  },
];

const mockUsage = {
  workspaceId: 'ws-test',
  storage: {
    used: 2500000000,
    quota: 10000000000,
    percentUsed: 25,
    isUnlimited: false,
  },
  aiTokens: {
    used: 120000,
    quota: -1,
    percentUsed: 0,
    isUnlimited: true,
  },
  aiEnabled: true,
  images: {
    used: 15,
    quota: 100,
    percentUsed: 15,
    isUnlimited: false,
  },
  aiRequests: {
    used: 40,
    quota: 200,
    percentUsed: 20,
    isUnlimited: false,
  },
  requestsPerMinuteLimit: 10,
  activeSessions: {
    used: 2,
    quota: 5,
    percentUsed: 40,
    isUnlimited: false,
  },
};

const mockLargeLibrary = () => {
  const list = [
    ...mockSeriesList,
    ...Array.from({ length: 5 }, (_, i) => ({
      ...mockSeriesList[0],
      id: 'extra-' + i,
      title: 'Extra ' + i,
      updatedAt: '2025-01-01T00:00:00Z',
    })),
  ];
  vi.mocked(seriesService.getSeriesList).mockResolvedValue(list as any);
  vi.mocked(seriesService.fetchSeriesList).mockResolvedValue(list as any);
};

const LocationProbe = () => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <button type='button' data-testid='history-back' onClick={() => navigate(-1)}>
      {location.search}
    </button>
  );
};

const renderWithRouter = (workspaceId = 'ws-test', search = '') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/workspaces/${workspaceId}/series${search}`]}>
        {search && <LocationProbe />}
        <Routes>
          <Route path='/workspaces/:workspaceId/series' element={<StudioOverviewView />} />
          <Route
            path='/workspaces/:workspaceId/series/:seriesId'
            element={<div data-testid='series-entry' />}
          />
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/overview'
            element={<div data-testid='series-overview-entry' />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('StudioOverviewView Library UX/UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('userRole', 'USER');
    localStorage.setItem('activeWorkspace', JSON.stringify(mockWorkspace));

    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([mockWorkspace as any]);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'getWorkspaceUsage').mockResolvedValue(mockUsage as any);
    vi.spyOn(workspaceService, 'getWorkspaceAuditLogs').mockResolvedValue({ items: [] });
    vi.spyOn(workspaceService, 'getReaderStats').mockResolvedValue({
      totalViews: 1280,
      totalUniqueReaders: 450,
      series: [
        {
          seriesId: 'series-1',
          views: 1200,
          title: 'Hành Trình Bất Tận',
          uniqueReaders: 400,
          chapters: [],
        },
        {
          seriesId: 'series-2',
          views: 80,
          title: 'Thành Phố Hoàng Hôn',
          uniqueReaders: 50,
          chapters: [],
        },
      ],
    });
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue(mockSeriesList as any);
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue(mockSeriesList as any);
    vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([]);
    vi.spyOn(seriesService, 'getMySeries').mockResolvedValue([
      {
        workspaceId: 'ws-test',
        workspaceName: 'Studio',
        seriesId: 'series-1',
        title: 'Hành Trình Bất Tận',
        coverUrl: null,
        myRole: 'Artist',
        isCompleted: false,
        chaptersInProduction: 1,
        myCells: { done: 1, pendingReview: 0, inProgress: 1, rework: 0, notStarted: 0, total: 2 },
        nextDueDate: null,
        myWorkTypes: ['Artwork'],
      },
    ]);
  });

  it('renders Studio Library with header, metrics strip, and series cards', async () => {
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('producer-studio-overview')).toBeInTheDocument();
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
      expect(screen.getByTestId('series-card-series-2')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('series-view-grid')).toBeNull();
    expect(screen.queryByPlaceholderText('Tìm tên Series...')).toBeNull();
    expect(screen.queryByTestId('series-cover-btn-series-1')).toBeNull();
    expect(screen.queryByTestId('studio-quiet-strip')).toBeNull();
    expect(screen.queryByTestId('studio-series-risks')).toBeNull();
    // Thẻ series có role article cho từng bộ
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getAllByText('Hành Trình Bất Tận').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Thành Phố Hoàng Hôn').length).toBeGreaterThan(0);

    // Mặc định dạng danh sách: mở bộ truyện bằng nút tên truyện
    expect(screen.getByTestId('series-title-btn-series-1')).toHaveAttribute(
      'title',
      'Mở Series: Hành Trình Bất Tận',
    );

    // Số bộ nằm cạnh tiêu đề Series, không còn dòng riêng ở đầu trang
    expect(
      within(screen.getByRole('region', { name: 'Series' })).getByTestId('panel-count'),
    ).toHaveTextContent('2');

    // Không còn ô "Tạo bộ truyện" dashed khi đã có bộ truyện
    expect(screen.queryByTestId('series-create-tile')).not.toBeInTheDocument();
    // Bỏ thông tin lặp & avatar PD/ED giả
    expect(screen.queryByText('PD')).not.toBeInTheDocument();
    expect(screen.queryByText('ED')).not.toBeInTheDocument();

    // Overview KPIs and Panels
    expect(screen.getByTestId('kpi-revenue-studio')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-overdue-studio')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-waiting-review-studio')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-due-soon-studio')).toBeInTheDocument();
    expect(screen.queryByTestId('kpi-storage-studio')).not.toBeInTheDocument();
    expect(screen.getByTestId('panel-todos')).toBeInTheDocument();
    expect(screen.getByTestId('panel-work-status')).toBeInTheDocument();

    // Check PageHeader primary CTA
    const createBtn = screen.getByTestId('btn-create-series');
    expect(createBtn).toHaveTextContent('Tạo Series');

    // Menu 3 chấm trên thẻ bộ truyện dùng Popover API cho Producer
    const optionsBtn = screen.getByTestId('series-options-btn-series-1');
    const optionsMenu = screen.getByTestId('series-options-menu-series-1');
    expect(optionsMenu).toHaveAttribute('popover', 'auto');
    fireEvent.click(optionsBtn);
    expect(optionsMenu).not.toHaveTextContent('Cấu hình Pipeline');
    expect(optionsMenu).toHaveTextContent('Phân việc');
    expect(optionsMenu).toHaveTextContent('Chỉnh sửa thông tin');
    expect(optionsMenu).toHaveTextContent('Xoá Series');

    // Bấm nút Tạo bộ truyện trong PageHeader mở modal tạo series
    fireEvent.click(createBtn);
    expect(await screen.findByText('Khởi tạo Dự án Series mới')).toBeInTheDocument();
  });

  it('restores detail tabs from the URL and browser history without losing other parameters', async () => {
    renderWithRouter('ws-test', '?source=home&detail=resources');
    await screen.findByTestId('studio-usage-storage');
    expect(screen.queryByTestId('panel-work-status')).toBeNull();
    expect(workspaceService.getWorkspaceAuditLogs).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId('dashboard-tab-resources'), { key: 'ArrowLeft' });
    expect(await screen.findByTestId('studio-recent-activity')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-tab-activity')).toHaveFocus();
    expect(screen.queryByTestId('studio-resources')).toBeNull();
    expect(screen.getByTestId('history-back')).toHaveTextContent('?source=home&detail=activity');
    expect(screen.getByRole('button', { name: 'Nhật ký kiểm toán' })).toBeInTheDocument();
    expect(within(screen.getByTestId('studio-recent-activity')).queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByTestId('history-back'));
    await screen.findByTestId('studio-resources');
    expect(screen.getByTestId('history-back')).toHaveTextContent('?source=home&detail=resources');
  });

  it('filters audit records on the server before the 50-record limit', async () => {
    renderWithRouter('ws-test', '?detail=activity');
    fireEvent.click(await screen.findByRole('button', { name: 'Nhật ký kiểm toán' }));
    fireEvent.change(await screen.findByPlaceholderText(/Lọc theo Entity/), {
      target: { value: 'Series' },
    });
    await waitFor(() =>
      expect(workspaceService.getWorkspaceAuditLogs).toHaveBeenCalledWith('ws-test', {
        entityName: 'Series',
        pageSize: 50,
      }),
    );
  });

  it('keeps the saved grid preference while showing a list at the six-series limit', async () => {
    localStorage.setItem('pf.studioSeriesView', 'grid');
    const six = Array.from({ length: 6 }, (_, i) => ({ ...mockSeriesList[0], id: 'six-' + i }));
    vi.mocked(seriesService.fetchSeriesList).mockResolvedValue(six as any);
    renderWithRouter();
    await screen.findByTestId('series-card-six-5');
    expect(screen.queryByTestId('series-cover-btn-six-5')).toBeNull();
    expect(screen.queryByTestId('series-view-grid')).toBeNull();
    expect(localStorage.getItem('pf.studioSeriesView')).toBe('grid');
  });

  it('filters series by title search keyword', async () => {
    mockLargeLibrary();
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('Tìm tên Series…');
    fireEvent.change(searchInput, { target: { value: 'Hoàng Hôn' } });

    await waitFor(() => {
      expect(screen.queryByTestId('series-card-series-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('series-card-series-2')).toBeInTheDocument();
    });

    // Clear the search via the search box's own clear button
    const clearBtn = screen.getByRole('button', { name: 'Xoá tìm kiếm' });
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
      expect(screen.getByTestId('series-card-series-2')).toBeInTheDocument();
    });
  });

  it('filters series by genre and reading direction', async () => {
    mockLargeLibrary();
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    });

    const genreSelect = screen.getByLabelText('Thể loại');
    fireEvent.change(genreSelect, { target: { value: 'Action' } });

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
      expect(screen.queryByTestId('series-card-series-2')).not.toBeInTheDocument();
    });

    // Change direction to VERTICAL while genre is Action (should be empty)
    const dirSelect = screen.getByLabelText('Định dạng đọc');
    fireEvent.change(dirSelect, { target: { value: 'VERTICAL' } });

    await waitFor(() => {
      expect(screen.getByText('Không có kết quả')).toBeInTheDocument();
      expect(screen.getByText(/X[oó][aá] tất cả bộ lọc/i)).toBeInTheDocument();
    });
  });

  it('shows Producer storage and AI token usage only under Resources', async () => {
    renderWithRouter();

    fireEvent.click(await screen.findByTestId('dashboard-tab-resources'));
    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
      expect(screen.getByTestId('studio-usage-storage')).toHaveTextContent('2.33 GB / 9.31 GB');
    });
    // Số liệu chỉ ở khối Kho Studio; dải quản trị cuối trang không lặp lại.
    expect(screen.getByTestId('studio-usage-ai')).toHaveTextContent('Token AI');
    expect(screen.queryByTestId('studio-governance-bar')).toBeNull();
  });

  it('sends aiEnabled only when the Producer turns AI off for a series (plan 28 AIU-11)', async () => {
    const updateSeries = vi
      .spyOn(seriesService, 'updateSeries')
      .mockResolvedValue({ ...mockSeriesList[0], aiEnabled: false } as any);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    });
    const card = screen.getByTestId('series-card-series-1');
    fireEvent.click(within(card).getByText('Chỉnh sửa thông tin'));

    const toggle = await screen.findByTestId('edit-series-ai-enabled');
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(updateSeries).toHaveBeenCalledWith(
        'series-1',
        expect.objectContaining({ aiEnabled: false, aiImageLevel: undefined }),
      );
    });
  });

  it('sends aiImageLevel when Producer turns AI image generation on in EditSeriesModal (TASK-445)', async () => {
    const updateSeries = vi
      .spyOn(seriesService, 'updateSeries')
      .mockResolvedValue({ ...mockSeriesList[0], aiImageLevel: 'DraftPerStep' } as any);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    });
    const card = screen.getByTestId('series-card-series-1');
    fireEvent.click(within(card).getByText('Chỉnh sửa thông tin'));

    const toggle = await screen.findByTestId('edit-series-ai-image-switch');
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(updateSeries).toHaveBeenCalledWith(
        'series-1',
        expect.objectContaining({ aiImageLevel: 'DraftPerStep' }),
      );
    });
  });

  it('sends aiTriesPerPageStage only when changed and AI switch is on, omitting when unchanged or off (TASK-456.18)', async () => {
    const aiSeries = [
      {
        ...mockSeriesList[0],
        aiImageLevel: 'DraftPerStep',
        aiTriesPerPageStage: 5,
      },
      mockSeriesList[1],
    ];
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue(aiSeries as any);
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue(aiSeries as any);
    const updateSeries = vi
      .spyOn(seriesService, 'updateSeries')
      .mockResolvedValue({ ...aiSeries[0], aiTriesPerPageStage: 12 } as any);

    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    });

    // 1. Không đổi giá trị -> không gửi aiTriesPerPageStage
    fireEvent.click(
      within(screen.getByTestId('series-card-series-1')).getByText('Chỉnh sửa thông tin'),
    );
    const triesInput1 = await screen.findByTestId('edit-series-ai-tries');
    expect(triesInput1).toHaveValue(5);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(updateSeries).toHaveBeenLastCalledWith(
        'series-1',
        expect.objectContaining({ aiTriesPerPageStage: undefined }),
      );
    });

    // 2. Đổi sang 12 khi công tắc đang bật -> gửi aiTriesPerPageStage: 12
    fireEvent.click(
      within(screen.getByTestId('series-card-series-1')).getByText('Chỉnh sửa thông tin'),
    );
    const triesInput2 = await screen.findByTestId('edit-series-ai-tries');
    fireEvent.change(triesInput2, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(updateSeries).toHaveBeenLastCalledWith(
        'series-1',
        expect.objectContaining({ aiTriesPerPageStage: 12 }),
      );
    });

    // 3. Tắt công tắc AI vẽ ảnh dù vừa gõ số mới -> không gửi aiTriesPerPageStage
    fireEvent.click(
      within(screen.getByTestId('series-card-series-1')).getByText('Chỉnh sửa thông tin'),
    );
    const triesInput3 = await screen.findByTestId('edit-series-ai-tries');
    fireEvent.change(triesInput3, { target: { value: '20' } });
    fireEvent.click(screen.getByTestId('edit-series-ai-image-switch'));
    expect(screen.queryByTestId('edit-series-ai-tries')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(updateSeries).toHaveBeenLastCalledWith(
        'series-1',
        expect.objectContaining({
          aiImageLevel: 'Off',
          aiTriesPerPageStage: undefined,
        }),
      );
    });
  });

  it('opens the Producer series library as a cover grid by default, switches to list and remembers it', async () => {
    mockLargeLibrary();
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    });
    // Mặc định là lưới bìa như trang chọn truyện của Reader
    expect(screen.getByTestId('series-view-grid')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('series-cover-btn-series-1')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('series-view-list'));

    expect(screen.getByTestId('series-view-list')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('series-cover-btn-series-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
    expect(localStorage.getItem('pf.studioSeriesView')).toBe('list');
  });

  it('displays empty state when studio has no series', async () => {
    vi.spyOn(seriesService, 'getSeriesList').mockResolvedValue([]);
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue([]);
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getByText('Chưa có Series nào')).toBeInTheDocument();
      expect(screen.getByTestId('btn-create-series')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-create-series-now')).toBeNull();
    });
  });

  it('displays error banner with retry button on network failure', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockRejectedValueOnce(
      new Error('Mạng bị gián đoạn'),
    );
    renderWithRouter();

    await waitFor(() => {
      expect(screen.getAllByText('Mạng bị gián đoạn').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Thử lại').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('TASK-98.12 N10: series tải lỗi thì báo lỗi, không hiện như Studio trống', async () => {
    vi.spyOn(seriesService, 'fetchSeriesList').mockRejectedValue(new Error('Network Error'));
    renderWithRouter();

    expect(
      await screen.findByText(
        'Chưa tải được thành viên hoặc series của Studio. Danh sách dưới đây có thể thiếu.',
      ),
    ).toBeInTheDocument();
  });

  it('does not call getWorkspaceUsage when current role in workspace is not Producer', async () => {
    const artistWorkspace = {
      ...mockWorkspace,
      isOwner: false,
      currentUserRole: 'Artist',
    };
    localStorage.setItem('activeWorkspace', JSON.stringify(artistWorkspace));
    localStorage.setItem('workspaceRole', 'ARTIST');
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([artistWorkspace as any]);
    const usageSpy = vi.spyOn(workspaceService, 'getWorkspaceUsage');

    renderWithRouter();

    // CTR-03: non-Producer roles get the merged contributor studio overview
    expect(await screen.findByTestId('studio-series-series-1')).toHaveTextContent(
      'Hành Trình Bất Tận',
    );

    expect(usageSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Tài nguyên Studio/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('producer-studio-overview')).not.toBeInTheDocument();
  });

  // B1: link mở series trỏ vào route chỉ mục, nơi chọn điểm đáp theo khe việc.
  it('opens the series entry when a studio member clicks Open series (CTR-03, B1)', async () => {
    const memberWorkspace = { ...mockWorkspace, isOwner: false, currentUserRole: null };
    localStorage.setItem('activeWorkspace', JSON.stringify(memberWorkspace));
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([memberWorkspace]);

    renderWithRouter();

    fireEvent.click(await screen.findByRole('link', { name: 'Vào Series' }));
    expect(await screen.findByTestId('series-entry')).toBeInTheDocument();
  });

  it('calls getWorkspaceUsage only once for Producer even under StrictMode and when activeWorkspace updates', async () => {
    localStorage.removeItem('activeWorkspace');
    const usageSpy = vi.spyOn(workspaceService, 'getWorkspaceUsage');

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <React.StrictMode>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={['/workspaces/ws-test/series']}>
            <Routes>
              <Route path='/workspaces/:workspaceId/series' element={<StudioOverviewView />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </React.StrictMode>,
    );

    fireEvent.click(await screen.findByTestId('dashboard-tab-resources'));
    await waitFor(() => {
      expect(screen.getByTestId('series-card-series-1')).toBeInTheDocument();
      expect(screen.getByTestId('studio-usage-storage')).toHaveTextContent('2.33 GB / 9.31 GB');
    });

    expect(usageSpy).toHaveBeenCalledTimes(1);
    expect(usageSpy).toHaveBeenCalledWith('ws-test');
  });

  it('shows exact 409 Conflict message inline when changing role of member with unfinished work (TASK-345)', async () => {
    localStorage.setItem(
      'user',
      JSON.stringify({ id: 'u-1', email: 'lead@panelforge.com', canCreateStudio: true }),
    );
    const conflictMsg =
      'Thành viên còn 3 việc chưa xong theo vai trò Writer. Hãy giao lại hoặc hoàn tất các việc đó trước khi đổi vai trò.';
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([
      {
        userId: 'u-2',
        fullName: 'Minh Writer',
        email: 'minh@panelforge.com',
        role: 'Writer',
        isOwner: false,
        joinedAt: '2026-01-02T00:00:00Z',
        isEmailConfirmed: true,
        status: 'Active',
      },
    ]);
    vi.spyOn(axiosClient, 'put').mockRejectedValueOnce({
      response: { status: 409, data: { message: conflictMsg } },
    });

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-test/series?tab=members']}>
        <Routes>
          <Route path='/workspaces/:workspaceId/series' element={<StudioOverviewView />} />
        </Routes>
      </MemoryRouter>,
    );

    const adjustBtn = await screen.findByRole('button', { name: 'Sửa quyền' });
    fireEvent.click(adjustBtn);

    const artistOption = screen.getByLabelText(/Artist chính/);
    fireEvent.click(artistOption);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu vai trò' }));

    const alert = await screen.findByTestId('edit-member-role-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent(conflictMsg);

    // Changing role clears the previous conflict alert; happy path closes modal
    vi.spyOn(axiosClient, 'put').mockResolvedValueOnce({ data: {} });
    fireEvent.click(screen.getByLabelText(/^Editor/));
    expect(screen.queryByTestId('edit-member-role-error')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Lưu vai trò' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Lưu vai trò' })).not.toBeInTheDocument();
    });
  });

  it('displays Pending badge for re-invited member even when isEmailConfirmed is true (TASK-345)', async () => {
    localStorage.setItem(
      'user',
      JSON.stringify({ id: 'u-1', email: 'lead@panelforge.com', canCreateStudio: true }),
    );
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([
      {
        userId: 'u-3',
        fullName: 'Reinvited Artist',
        email: 'reinvited@panelforge.com',
        role: 'Artist',
        isOwner: false,
        joinedAt: '2026-01-03T00:00:00Z',
        isEmailConfirmed: true,
        status: 'Pending',
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-test/series?tab=members']}>
        <Routes>
          <Route path='/workspaces/:workspaceId/series' element={<StudioOverviewView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Reinvited Artist')).toBeInTheDocument();
      expect(screen.getByText('Chờ xác nhận')).toBeInTheDocument();
    });
  });

  describe('Studio Governance Quota Bar (OPS-04 / BR-22)', () => {
    it('renders storage, AI tokens and quota meters together in Resources', async () => {
      renderWithRouter();

      fireEvent.click(await screen.findByTestId('dashboard-tab-resources'));
      await screen.findByTestId('studio-usage-ai');

      const list = within(screen.getByTestId('studio-usage-chips'));
      expect(list.getAllByRole('listitem')).toHaveLength(3);
      expect(screen.queryByTestId('studio-resource-details')).toBeNull();
      expect(list.queryByTestId('studio-usage-images')).toBeNull();
      expect(list.getAllByRole('progressbar')).toHaveLength(2);
      expect(
        within(list.getByTestId('studio-usage-storage')).getByRole('progressbar'),
      ).toHaveAttribute('aria-valuenow', '25');
      expect(list.getByTestId('studio-usage-ai')).toHaveTextContent('120.000 · không giới hạn');
      const requestMeter = list.getByTestId('ai-request-meter');
      expect(requestMeter).toHaveTextContent('Lượt gọi AI');
      expect(requestMeter).toHaveTextContent('40 / 200');
      expect(within(requestMeter).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20');
      expect(requestMeter).toHaveTextContent('Tối đa 10 lượt/phút');
    });

    it('shows shared token and near-limit notes without a zero rate limit', async () => {
      vi.mocked(workspaceService.getWorkspaceUsage).mockResolvedValue({
        ...mockUsage,
        sharedTokenPool: true,
        requestsPerMinuteLimit: 0,
        aiTokens: { used: 13331, quota: 1000000, percentUsed: null, isUnlimited: false },
        aiRequests: { used: 150, quota: 200, percentUsed: null, isUnlimited: false },
      });
      renderWithRouter('ws-test', '?detail=resources');
      const tokens = await screen.findByTestId('studio-usage-ai');
      expect(tokens).toHaveTextContent('13.331 / 1.000.000');
      expect(tokens).toHaveTextContent('Kho token chung');
      expect(screen.getByTestId('studio-usage-near-limit')).toHaveTextContent('75%');
      expect(screen.getByTestId('ai-request-meter')).toHaveTextContent('Sắp chạm giới hạn: 75%');
      expect(screen.getByTestId('ai-request-meter')).not.toHaveTextContent('lượt/phút');
    });

    it('treats quota 0 as unlimited without rendering 0% or NaN bars', async () => {
      const unlimitedWorkspace = {
        ...mockWorkspace,
        storageQuotaBytes: 0,
        usedStorageBytes: 524288000,
      };
      localStorage.setItem('activeWorkspace', JSON.stringify(unlimitedWorkspace));
      vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([unlimitedWorkspace as any]);
      vi.spyOn(workspaceService, 'getWorkspaceUsage').mockResolvedValue({
        workspaceId: 'ws-test',
        storage: {
          used: 524288000,
          quota: 0,
          percentUsed: null,
          isUnlimited: false,
        },
        aiTokens: {
          used: 4500,
          quota: 0,
          percentUsed: null,
          isUnlimited: false,
        },
        aiEnabled: true,
        images: {
          used: 8,
          quota: 0,
          percentUsed: null,
          isUnlimited: false,
        },
      } as any);

      renderWithRouter();

      fireEvent.click(await screen.findByTestId('dashboard-tab-resources'));
      const bar = await screen.findByTestId('studio-usage-chips');
      expect(within(bar).queryByRole('progressbar')).toBeNull();
      expect(bar.textContent?.match(/không giới hạn/g)).toHaveLength(2);
      expect(screen.getByTestId('ai-request-meter')).toHaveTextContent('Chưa có hạn mức');
      expect(screen.getByTestId('ai-request-meter')).toHaveTextContent('Liên hệ quản trị viên');
      expect(bar.textContent).not.toContain('NaN');
    });

    it('does not render StudioGovernanceBar for non-Producer series roles', async () => {
      const writerWorkspace = {
        ...mockWorkspace,
        isOwner: false,
        currentUserRole: 'Writer',
      };
      localStorage.setItem('activeWorkspace', JSON.stringify(writerWorkspace));
      localStorage.setItem('workspaceRole', 'WRITER');
      vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([writerWorkspace as any]);

      renderWithRouter();

      await waitFor(() => {
        expect(screen.getByText('Hành Trình Bất Tận')).toBeInTheDocument();
      });

      expect(screen.queryByTestId('studio-governance-bar')).not.toBeInTheDocument();
    });
  });
});
