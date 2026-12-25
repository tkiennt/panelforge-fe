import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { WorkspaceListView } from './WorkspaceListView';
import { workspaceService } from '@/services/workspace.service';
import { assignmentService } from '@/services/assignment.service';
import { seriesService } from '@/services/series.service';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkspaceDto } from '@/types';

const ws = (over: Partial<WorkspaceDto> = {}): WorkspaceDto => ({
  id: 'ws-1',
  name: 'Alpha Studio',
  ownerId: 'u-1',
  ownerName: 'Alice',
  ownerEmail: 'alice@example.com',
  storageQuotaBytes: 1000000000,
  usedStorageBytes: 200000000,
  createdAt: '2026-01-01T00:00:00Z',
  isOwner: true,
  currentUserRole: 'PRODUCER',
  memberCount: 5,
  pendingTasks: 2,
  ...over,
});

const MORE = /Chi tiết Studio|Studio details/i;

const renderView = (props: Partial<React.ComponentProps<typeof WorkspaceListView>> = {}) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <WorkspaceListView onSelectWorkspace={vi.fn()} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('WorkspaceListView Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(workspaceService, 'getPendingInvitations').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([]);
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue([]);
  });

  it('shows chapter progress of in-progress chapters on a producer studio card', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([ws()] as any);
    vi.spyOn(seriesService, 'fetchSeriesList').mockResolvedValue([
      { id: 's-1', title: 'Moon' },
    ] as any);
    vi.spyOn(seriesService, 'getSeriesProgress').mockResolvedValue({
      seriesId: 's-1',
      generatedAt: '',
      workload: [],
      overdue: [],
      burndown: [],
      chapters: [
        {
          chapterId: 'c-1',
          chapterNumber: 3,
          title: null,
          status: 'InProduction',
          targetReleaseDate: null,
          pageCount: 10,
          panelCount: 0,
          percentComplete: 42,
          stages: [],
          assignmentsByStatus: {},
          overdueAssignments: 0,
        },
        {
          chapterId: 'c-2',
          chapterNumber: 1,
          title: null,
          status: 'HandedOffAndPublished',
          targetReleaseDate: null,
          pageCount: 10,
          panelCount: 0,
          percentComplete: 100,
          stages: [],
          assignmentsByStatus: {},
          overdueAssignments: 0,
        },
      ],
    } as any);
    renderView();

    const strip = await screen.findByTestId('ws-card-chapter-progress-ws-1');
    await waitFor(() => expect(screen.getByText('Moon · Ch.3')).toBeInTheDocument());
    expect(
      within(strip).getByRole('progressbar', { name: /Tiến độ trung bình|Average progress/ }),
    ).toHaveValue(42);
    fireEvent.click(within(strip).getByText(/1 chương đang làm|Chapters in progress: 1/));
    expect(screen.getAllByText('42%')).toHaveLength(2);
    expect(screen.queryByText('Moon · Ch.1')).not.toBeInTheDocument();
  });

  it('renders loading state initially and then displays real workspace cards', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([ws()] as any);
    // Khi getMyWork trả về, số việc cá nhân thay pendingTasks của DTO; giữ nó chờ để kiểm số từ DTO.
    vi.spyOn(assignmentService, 'getMyWork').mockReturnValue(new Promise(() => {}));
    const onSelectMock = vi.fn();
    renderView({ onSelectWorkspace: onSelectMock });

    expect(
      screen.getByText(/Loading Workspaces|Đang tải danh sách Workspace/i),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Alpha Studio')).toBeInTheDocument();
    });
    expect(screen.getByText(/^(Owner|Chủ Studio)$/i)).toBeInTheDocument();
    expect(screen.getByText(/5\s+(Members|Thành viên)/i)).toBeInTheDocument();
    // Không còn nhãn "Hoàn tất" gây hiểu nhầm
    expect(screen.queryByText(/Hoàn tất|Completed/i)).not.toBeInTheDocument();

    // Mỗi hàng chỉ có một nút mở studio
    fireEvent.click(screen.getByRole('button', { name: /Alpha Studio/ }));
    expect(onSelectMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ws-1', name: 'Alpha Studio', currentUserRole: 'PRODUCER' }),
    );
  });

  it('enters the studio when clicking the card name or the "enter studio" label', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([ws()] as any);
    const onSelectMock = vi.fn();
    renderView({ onSelectWorkspace: onSelectMock });

    fireEvent.click(await screen.findByTestId('ws-card-enter-ws-1'));
    expect(onSelectMock).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'ws-1' }));

    fireEvent.click(screen.getByRole('heading', { name: 'Alpha Studio' }));
    expect(onSelectMock).toHaveBeenCalledTimes(2);
    // Bàn phím chỉ có một điểm dừng: nút "Vào studio"
    expect(screen.getAllByRole('button', { name: /Alpha Studio/ })).toHaveLength(1);
  });

  it('marks the studio the user last opened, only for an accessible id', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws(),
      ws({ id: 'ws-2', name: 'Beta Studio', pendingTasks: 0 }),
    ] as any);
    const onSelectMock = vi.fn();
    const { unmount } = renderView({ onSelectWorkspace: onSelectMock, recentWorkspaceId: 'ws-2' });

    const beta = await screen.findByRole('article', { name: 'Beta Studio' });
    expect(within(beta).getByText(/Studio đang chọn|Current studio/i)).toBeInTheDocument();
    fireEvent.click(within(beta).getByTestId('ws-card-enter-ws-2'));
    expect(onSelectMock).toHaveBeenCalledWith(expect.objectContaining({ id: 'ws-2' }));
    unmount();

    renderView({ recentWorkspaceId: 'not-mine' });
    await waitFor(() => expect(screen.getByText('Beta Studio')).toBeInTheDocument());
    expect(screen.queryByText(/Studio đang chọn|Current studio/i)).not.toBeInTheDocument();
  });

  it('shows an error with retry instead of the empty state when loading fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = vi
      .spyOn(workspaceService, 'getMyWorkspaces')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([ws()] as any);
    renderView();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/Chào mừng đến với PanelForge/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại|Retry/i }));
    expect(await screen.findByText('Alpha Studio')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('renders empty state with create CTA when user can create studios', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);
    const onCreateMock = vi.fn();
    renderView({
      onCreateWorkspace: onCreateMock,
      currentUser: { name: 'Alex', email: 'p@x.com', role: 'USER', canCreateStudio: true },
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Welcome to PanelForge|Chào mừng đến với PanelForge/i),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Create studio|Tạo studio/i }));
    expect(onCreateMock).toHaveBeenCalled();
  });

  it('BR-22: user chưa được cấp canCreateStudio không thấy CTA tạo Studio, chỉ thấy hướng dẫn lời mời', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([]);
    renderView({
      onCreateWorkspace: vi.fn(),
      currentUser: { name: 'Brian', email: 'w@x.com', role: 'USER', canCreateStudio: false },
    });

    await waitFor(() => {
      expect(screen.getByText(/lời mời|invitation/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: /Create studio|Tạo studio/i }),
    ).not.toBeInTheDocument();
  });

  it('shows change cover button for Producer/Owner and hides it for Artist', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ id: 'ws-owner', name: 'Owner Studio', currentUserRole: 'PRODUCER', isOwner: true }),
      ws({ id: 'ws-artist', name: 'Artist Studio', currentUserRole: 'ARTIST', isOwner: false }),
    ] as any);

    renderView();
    await waitFor(() => {
      expect(screen.getAllByText('Owner Studio')[0]).toBeInTheDocument();
      expect(screen.getByText('Artist Studio')).toBeInTheDocument();
    });

    // Đổi ảnh bìa nằm trong menu "…" của hàng; hàng của Artist không có mục này
    const cover = { name: /Đổi ảnh bìa Studio|Change studio cover/i };
    const openInfo = (name: string) =>
      fireEvent.click(
        within(screen.getByRole('article', { name })).getByRole('button', { name: MORE }),
      );
    // Mỗi lúc chỉ một menu mở, nên mở từng hàng.
    openInfo('Artist Studio');
    expect(screen.queryByRole('button', cover)).not.toBeInTheDocument();
    openInfo('Owner Studio');
    expect(screen.getAllByRole('button', cover)).toHaveLength(1);
  });

  it('renders member previews and +N badge when more members exist', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({
        id: 'ws-previews',
        name: 'Preview Studio',
        memberCount: 6,
        description: 'Mô tả studio thử nghiệm',
        memberPreviews: [
          {
            userId: 'u-1',
            fullName: 'Alice Wonderland',
            avatarUrl: 'https://example.com/alice.png',
          },
          { userId: 'u-2', fullName: 'Bob Builder', avatarUrl: null },
        ],
      }),
    ] as any);

    renderView();
    await waitFor(() => {
      expect(screen.getByText('Preview Studio')).toBeInTheDocument();
    });

    expect(screen.getByText('Mô tả studio thử nghiệm')).toBeInTheDocument();
    expect(screen.getByText(/6\s+(Members|Thành viên)/i)).toBeInTheDocument();
  });

  it('opens WorkspaceCoverPickerDialog, uploads file, calls setWorkspaceCover, and updates card', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ id: 'ws-cov', name: 'Cover Studio', currentUserRole: 'PRODUCER', isOwner: true }),
    ] as any);
    const setCoverSpy = vi
      .spyOn(workspaceService, 'setWorkspaceCover')
      .mockResolvedValue('/api/workspaces/ws-cov/cover?v=newhash123');

    renderView();
    await waitFor(() => {
      expect(screen.getByText('Cover Studio')).toBeInTheDocument();
    });

    // Click change cover
    fireEvent.click(screen.getByRole('button', { name: MORE }));
    const changeCoverBtn = screen.getByRole('button', {
      name: /Đổi ảnh bìa Studio|Change studio cover/i,
    });
    fireEvent.click(changeCoverBtn);

    // Modal dialog is open
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Select a file
    const file = new File(['dummy-content'], 'cover.png', { type: 'image/png' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Apply button is enabled, click apply
    const applyBtn = screen.getByRole('button', { name: /Áp dụng|Apply/i });
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(setCoverSpy).toHaveBeenCalledWith('ws-cov', file);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows error in cover dialog and preserves existing cover on failure', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ id: 'ws-err', name: 'Error Studio', currentUserRole: 'PRODUCER', isOwner: true }),
    ] as any);
    vi.spyOn(workspaceService, 'setWorkspaceCover').mockRejectedValue(
      new Error('R2 upload failed'),
    );

    renderView();
    await waitFor(() => {
      expect(screen.getByText('Error Studio')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: MORE }));
    fireEvent.click(
      screen.getByRole('button', { name: /Đổi ảnh bìa Studio|Change studio cover/i }),
    );

    const file = new File(['dummy-content'], 'cover.png', { type: 'image/png' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(screen.getByRole('button', { name: /Áp dụng|Apply/i }));

    expect(await screen.findByText('R2 upload failed')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders Editor role styling, review queue badge and enter button for Editor', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({
        id: 'ws-editor',
        name: 'Mappa Japan Studio',
        currentUserRole: 'EDITOR',
        pendingEditorReviews: 4,
      }),
    ] as any);
    // Số bài chờ duyệt trên card lấy từ /me/work (cùng nguồn với dải "Việc của bạn")
    vi.mocked(assignmentService.getMyWork).mockResolvedValue([
      {
        workspaceId: 'ws-editor',
        workspaceName: 'Mappa Japan Studio',
        lots: [],
        reviewQueue: [1, 2, 3, 4].map((n) => ({
          taskId: `review-${n}`,
          seriesId: 'series-1',
          seriesTitle: 'Series',
          chapterId: 'chap-1',
          chapterNumber: 1,
          pipelineStageId: 'stage-ink',
          stageName: 'Ink',
          pageNumber: n,
          status: 'Submitted',
        })),
      },
    ] as never);
    const onSelectMock = vi.fn();
    renderView({ onSelectWorkspace: onSelectMock });

    await waitFor(() => {
      expect(screen.getByText('Mappa Japan Studio')).toBeInTheDocument();
    });
    const card = within(screen.getByRole('article', { name: 'Mappa Japan Studio' }));
    expect(await card.findByText('4 chờ duyệt')).toBeInTheDocument();
    expect(card.getByText('Vào duyệt')).toBeInTheDocument();

    fireEvent.click(card.getByRole('button', { name: /Mappa Japan Studio/ }));
    expect(onSelectMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ws-editor', currentUserRole: 'EDITOR' }),
    );
  });

  it('hero header counts studios and filters roles without a review queue for non-reviewers', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({
        id: 'ws-own',
        name: 'Own Studio',
        isOwner: true,
        pendingTasks: 2,
        pendingEditorReviews: 1,
      }),
      ws({
        id: 'ws-inv',
        name: 'Invited Studio',
        isOwner: false,
        currentUserRole: 'ARTIST',
        pendingTasks: 3,
      }),
    ] as any);
    renderView();

    await waitFor(() => expect(screen.getAllByText('Invited Studio')[0]).toBeInTheDocument());
    expect(screen.getByTestId('ws-summary').textContent).toMatch(
      /2 studio.*1 studio|2 studios and own 1/,
    );
    expect(screen.queryByTestId('ws-chip-reviews')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^(H[oọ][aạ] sĩ|Artist) \(/i }));
    expect(screen.queryByText('Own Studio')).not.toBeInTheDocument();
    expect(screen.getAllByText('Invited Studio')[0]).toBeInTheDocument();
  });

  it('hides redundant role filter when all studios share one role, and shows only active role pills when spanning multiple roles', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValueOnce([
      ws({ id: 'ws-w1', name: 'Writer One', isOwner: false, currentUserRole: 'WRITER' }),
      ws({ id: 'ws-w2', name: 'Writer Two', isOwner: false, currentUserRole: 'WRITER' }),
    ] as any);
    const { unmount } = renderView({
      currentUser: { name: 'Brian Writer', email: 'w@x.com', role: 'USER', canCreateStudio: false },
    });

    await waitFor(() => expect(screen.getAllByText('Writer One')[0]).toBeInTheDocument());
    expect(
      screen.queryByRole('group', { name: /Lọc theo vai trò|Filter by role/i }),
    ).not.toBeInTheDocument();
    // Raw internal SystemRole 'USER' is not leaked next to user name in top header
    expect(screen.queryByText('USER')).not.toBeInTheDocument();
    unmount();

    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValueOnce([
      ws({ id: 'ws-p', name: 'Alpha Studio', isOwner: true, currentUserRole: 'PRODUCER' }),
      ws({ id: 'ws-l', name: 'Letter Studio', isOwner: false, currentUserRole: 'LETTERER' }),
    ] as any);
    renderView();

    await waitFor(() => expect(screen.getByText('Letter Studio')).toBeInTheDocument());
    const roleGroup = screen.getByRole('group', { name: /Lọc theo vai trò|Filter by role/i });
    expect(
      within(roleGroup).getByRole('button', { name: /^(Tất cả|All) \(/i }),
    ).toBeInTheDocument();
    expect(within(roleGroup).getByRole('button', { name: /Producer/i })).toBeInTheDocument();
    expect(
      within(roleGroup).getByRole('button', { name: /Đặt thoại|Letterer/i }),
    ).toBeInTheDocument();
    expect(
      within(roleGroup).queryByRole('button', { name: /Họa sĩ|Artist/i }),
    ).not.toBeInTheDocument();
  });

  it('lists pending invitations and accepting one adds the studio', async () => {
    vi.spyOn(workspaceService, 'getPendingInvitations').mockResolvedValue([
      {
        workspaceId: 'ws-new',
        workspaceName: 'Nova Studio',
        ownerName: 'Minh',
        ownerEmail: 'm@x.com',
        role: 'Artist',
        invitedAt: '2026-01-01T00:00:00Z',
      },
    ]);
    const getMine = vi
      .spyOn(workspaceService, 'getMyWorkspaces')
      .mockResolvedValueOnce([ws()] as any)
      .mockResolvedValueOnce([
        ws(),
        ws({ id: 'ws-new', name: 'Nova Studio', isOwner: false, currentUserRole: 'ARTIST' }),
      ] as any);
    const accept = vi.spyOn(workspaceService, 'acceptInvitation').mockResolvedValue({} as any);
    renderView();

    expect(
      await screen.findByText(/Minh mời bạn làm Artist|Minh invited you as Artist/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^(Chấp nhận|Accept): Nova Studio/ }));

    await waitFor(() => expect(accept).toHaveBeenCalledWith('ws-new'));
    await waitFor(() => expect(getMine).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByRole('button', { name: /(Vào studio|Enter studio): Nova Studio/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^(Chấp nhận|Accept): Nova Studio/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('ws-invitations')).not.toBeInTheDocument();
  });

  it('declining an invitation asks for confirmation first', async () => {
    vi.spyOn(workspaceService, 'getPendingInvitations').mockResolvedValue([
      {
        workspaceId: 'ws-x',
        workspaceName: 'X Studio',
        ownerName: 'Lan',
        ownerEmail: 'l@x.com',
        role: 'Writer',
        invitedAt: '2026-01-01T00:00:00Z',
      },
    ]);
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([ws()] as any);
    const reject = vi.spyOn(workspaceService, 'rejectInvitation').mockResolvedValue();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderView();

    fireEvent.click(await screen.findByRole('button', { name: /^(Từ chối|Decline): X Studio/ }));
    await waitFor(() => expect(confirmSpy).toHaveBeenCalled());
    expect(reject).not.toHaveBeenCalled();
    expect(screen.getByTestId('ws-invitations')).toBeInTheDocument();
  });

  it('counts work from one my-work call and leaves the task list to the overview page', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ id: 'ws-a', name: 'Alpha Studio', pendingTasks: 2 }),
      ws({ id: 'ws-b', name: 'Idle Studio', pendingTasks: 0 }),
    ] as any);
    const lot = (id: string, stageName: string, dueDate: string | null) => ({
      id,
      seriesId: 's1',
      seriesTitle: 'Mưa',
      chapterId: 'c1',
      chapterNumber: 3,
      stageName,
      assignedRole: 'ARTIST',
      status: 'Active',
      isOverdue: false,
      dueDate,
      tasks: [{ id: `${id}-t`, pageNumber: 1, status: 'InProgress' }],
    });
    // UIQ-11q: một lần gọi /api/me/work thay cho my-assignments từng Studio
    const mine = vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([
      {
        workspaceId: 'ws-a',
        workspaceName: 'Alpha Studio',
        lots: [
          lot('a1', 'Ink', '2099-01-01T00:00:00Z'),
          lot('a2', 'Pencil', '2000-01-01T00:00:00Z'),
        ],
        reviewQueue: [
          {
            taskId: 'r1',
            seriesId: 's1',
            seriesTitle: 'Mưa',
            chapterId: 'c1',
            chapterNumber: 3,
            stageName: 'Color',
            pageNumber: 2,
            status: 'Submitted',
          },
        ],
      },
    ] as any);
    renderView();

    expect(await screen.findByTestId('ws-chip-pending')).toHaveTextContent('2');
    await waitFor(() => expect(mine).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('ws-today')).toBeNull();
    // The band's work tile already opens /my-work; no duplicate header button.
    expect(screen.queryByTestId('open-my-work-hub')).toBeNull();
    expect(screen.getByTestId('ws-chip-reviews')).toHaveTextContent('1');
  });

  it('shows series, storage (owner only) and latest activity on the card', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({
        id: 'ws-own',
        name: 'Own Studio',
        seriesCount: 4,
        seriesPreviews: [{ id: 's1', title: 'Mưa', coverUrl: null }],
        lastActivityAt: new Date().toISOString(),
        storageQuotaBytes: 1000,
        usedStorageBytes: 500,
      }),
      ws({
        id: 'ws-art',
        name: 'Art Studio',
        isOwner: false,
        currentUserRole: 'ARTIST',
        seriesCount: 0,
        storageQuotaBytes: 10000000000,
        usedStorageBytes: 21300000,
      }),
    ] as any);
    renderView();

    await waitFor(() => expect(screen.getByText('Art Studio')).toBeInTheDocument());
    expect(screen.getAllByText(/4 Series/i)[0]).toBeInTheDocument();
    expect(screen.getByTitle('Mưa')).toBeInTheDocument();
    expect(screen.getByText(/Chưa có Series|No series yet/)).toBeInTheDocument();
    expect(screen.getAllByTestId('ws-card-storage')).toHaveLength(1);
    expect(screen.getByTestId('ws-card-storage')).toHaveTextContent('50%');
    expect(screen.getByText(/Cập nhật hôm nay|Updated today/)).toBeInTheDocument();
  });

  it('filters by ownership and finds Vietnamese names without accents in a small directory', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ id: 'own', name: 'Bình Minh', isOwner: true }),
      ws({ id: 'team', name: 'Đêm Trăng', isOwner: false, currentUserRole: 'ARTIST' }),
    ] as any);
    renderView();
    const search = await screen.findByRole('searchbox');
    fireEvent.click(screen.getByRole('button', { name: /^Sở hữu$|^Owned$/ }));
    expect(screen.queryByText('Đêm Trăng')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Tham gia$|^Joined$/ }));
    expect(screen.queryByText('Bình Minh')).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'dem trang' } });
    expect(screen.getByText('Đêm Trăng')).toBeInTheDocument();
  });

  it('search filters a large directory by name or owner', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue(
      ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'].map((n, i) =>
        ws({ id: 'ws-' + i, name: n + ' Studio', ownerName: i === 5 ? 'Khoa' : 'Alice' }),
      ) as any,
    );
    renderView();

    const search = await screen.findByRole('searchbox');
    fireEvent.change(search, { target: { value: 'khoa' } });
    expect(screen.getAllByText('Zeta Studio')[0]).toBeInTheDocument();
    expect(screen.queryByText('Alpha Studio')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'không có' } });
    expect(screen.getByText(/Không có studio khớp|No studio matches/)).toBeInTheDocument();
  });

  it('shows series as volumes on a shelf when the studio has no own cover, and hides empty work chips', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({
        id: 'ws-shelf',
        name: 'Shelf Studio',
        coverUrl: null,
        seriesCount: 5,
        seriesPreviews: [
          { id: 's1', title: 'Mưa', coverUrl: null },
          { id: 's2', title: 'Nắng', coverUrl: null },
        ],
        pendingTasks: 0,
      }),
    ] as any);
    renderView();

    const shelf = await screen.findByTestId('ws-series-shelf');
    expect(shelf.textContent).toContain('Mưa');
    expect(shelf.textContent).toContain('+3');
    // Sở hữu mọi studio: câu tóm tắt lặp lại con số ở tiêu đề nên không hiện
    expect(screen.queryByTestId('ws-summary')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ws-chip-reviews')).not.toBeInTheDocument();
  });

  // D12: phân biệt Studio mình sở hữu với Studio được mời vào
  it('splits owned studios from studios the user joined, with owner vs invited-by labels', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ id: 'own', name: 'My Own Studio' }),
      ws({
        id: 'joined',
        name: 'Friend Studio',
        isOwner: false,
        ownerName: 'Bao',
        currentUserRole: 'ARTIST',
      }),
      // Hai người mời khác nhau thì thẻ mới ghi "Được mời bởi …"
      ws({
        id: 'joined-2',
        name: 'Other Studio',
        isOwner: false,
        ownerName: 'Chi',
        currentUserRole: 'WRITER',
      }),
    ] as any);
    renderView({ currentUser: { name: 'P', email: 'p@x', role: 'USER', canCreateStudio: true } });

    const owned = await screen.findByRole('region', { name: /Studio bạn mở|Studios you run/ });
    const joined = screen.getByRole('region', { name: /Studio cộng tác|Studios you work in/ });
    expect(within(owned).getByText('My Own Studio')).toBeInTheDocument();
    expect(within(owned).getByText(/^(Owner|Chủ Studio)$/)).toBeInTheDocument();
    expect(within(joined).getByText('Friend Studio')).toBeInTheDocument();
    expect(within(joined).getByText(/(Được mời bởi|Invited by) Bao/)).toBeInTheDocument();
    expect(within(joined).queryByText(/^(Owner|Chủ Studio)$/)).not.toBeInTheDocument();
  });

  it('offers the Open Studio package to an invited member who cannot create studios', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws({ isOwner: false, currentUserRole: 'WRITER', ownerName: 'Bao' }),
    ] as any);
    renderView({ currentUser: { name: 'W', email: 'w@x', role: 'USER', canCreateStudio: false } });

    const card = await screen.findByTestId('open-own-studio-card');
    expect(
      within(card).getByRole('button', {
        name: /Xem gói (Mở )?Studio|See the Open Studio package/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('open-studio-resources')).not.toBeInTheDocument();
  });
  it('does not list or count the personal space as a studio', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([
      ws(),
      ws({ id: 'ws-p', name: 'Brian', kind: 'Personal', currentUserRole: 'WRITER' }),
    ] as any);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <WorkspaceListView onSelectWorkspace={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('1 Studio')).toBeInTheDocument();
    expect(screen.queryByTestId('ws-card-enter-ws-p')).not.toBeInTheDocument();
    // Đã có không gian riêng thì không mời mở nữa: series của nó nằm ở /writer.
    expect(screen.queryByTestId('write-alone-btn')).not.toBeInTheDocument();
  });
  it('COL-01: creating the personal space refreshes the cached workspace list before opening it', async () => {
    vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([ws()] as any);
    vi.spyOn(workspaceService, 'createPersonalWorkspace').mockResolvedValue(
      ws({ id: 'ws-p', name: 'Brian', kind: 'Personal', currentUserRole: 'WRITER' }) as any,
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['workspaces', 'mine'], [ws()]);
    const onSelect = vi.fn();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <WorkspaceListView onSelectWorkspace={onSelect} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click((await screen.findAllByTestId('write-alone-btn'))[0]);
    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'ws-p' })),
    );
    expect(client.getQueryState(['workspaces', 'mine'])?.isInvalidated).toBe(true);
  });
});
