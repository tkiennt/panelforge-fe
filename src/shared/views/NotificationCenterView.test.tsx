import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { NotificationCenterView } from './NotificationCenterView';
import { notificationService } from '@/services/notification.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/services/notification.service', () => ({
  notificationService: {
    getNotifications: vi.fn(),
    markAsRead: vi.fn(),
    markAsUnread: vi.fn(),
    markAllAsRead: vi.fn(),
    moveToTrash: vi.fn(),
    restore: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChapterById: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getMyWork: vi.fn().mockResolvedValue([]),
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMyWorkspaces: vi.fn().mockResolvedValue([]),
    getPendingInvitations: vi.fn().mockResolvedValue([]),
    getMembers: vi.fn().mockResolvedValue([]),
    acceptInvitation: vi.fn().mockResolvedValue({}),
    rejectInvitation: vi.fn().mockResolvedValue(undefined),
  },
}));

const renderWithClient = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );

describe('NotificationCenterView Component', () => {
  const mockNotifications = [
    {
      id: 'notif-1',
      type: 'AssignmentAssigned',
      title: 'Phân công công việc mới',
      message: 'Bạn được giao Inking Trang 12',
      chapterId: 'chap-1',
      assignmentId: 'assign-1',
      readAt: null,
      createdAt: '2026-10-19T10:00:00Z',
    },
    {
      id: 'notif-2',
      type: 'AssignmentApproved',
      title: 'Tác vụ đã được duyệt',
      message: 'Bản vẽ Chì Trang 5 đã được Producer chấp thuận',
      chapterId: 'chap-1',
      assignmentId: 'assign-2',
      readAt: '2026-10-19T10:30:00Z',
      createdAt: '2026-10-19T10:15:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items: mockNotifications,
      totalCount: 2,
      unreadCount: 1,
      pageIndex: 1,
      pageSize: 50,
    });
    vi.mocked(notificationService.markAsRead).mockResolvedValue(1);
    vi.mocked(notificationService.markAllAsRead).mockResolvedValue(1);
  });

  it('tải và hiển thị danh sách thông báo từ API khi mount', async () => {
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Đang tải danh sách thông báo/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText('Phân công công việc mới')[0]).toBeInTheDocument();
      expect(screen.getByText('Tác vụ đã được duyệt')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Chưa đọc\s*1/ })).toBeInTheDocument();
    });
  });

  it('xếp việc khẩn lên đầu và hiện chi tiết việc được giao (studio, công đoạn, trang, hạn, nhận xét)', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items: [
        {
          id: 'n-info',
          type: 'AssignmentApproved',
          title: 'Tác vụ đã được duyệt',
          message: '',
          readAt: null,
          createdAt: '2026-12-07T10:00:00Z',
        },
        {
          id: 'n-fix',
          type: 'AssignmentChangesRequested',
          title: 'Cần sửa trang 6',
          message: 'Editor yêu cầu sửa',
          assignmentId: 't-6',
          readAt: null,
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      totalCount: 2,
      unreadCount: 2,
      pageIndex: 1,
      pageSize: 50,
    });
    vi.mocked(assignmentService.getMyWork).mockResolvedValueOnce([
      {
        workspaceId: 'ws',
        workspaceName: 'Moon Studio',
        reviewQueue: [],
        lots: [
          {
            id: 'lot',
            seriesId: 's',
            seriesTitle: 'Moon',
            chapterId: 'c',
            chapterNumber: 3,
            pipelineStageId: 'st',
            stageName: 'Inking',
            stageOrder: 1,
            assignedRole: 'Artist',
            dueDate: '2030-01-01',
            status: 'InProgress',
            isOverdue: false,
            tasks: [
              {
                id: 't-6',
                pageNumber: 6,
                status: 'ReworkRequired',
                isStartable: true,
                isInputOutdated: false,
                lastDecisionComment: 'Sửa tay nhân vật',
              },
            ],
          },
        ],
      },
    ] as any);

    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    // Danh sách bên trái: việc khẩn đứng đầu; khung phải xem trước tin đầu mà không đánh dấu đã đọc.
    await screen.findByTestId('notification-center-item-n-fix');
    const cards = screen.getAllByTestId(/^notification-center-item-/);
    expect(cards.map((c) => c.getAttribute('data-priority'))).toEqual(['urgent', 'info']);
    expect(screen.getByTestId('notification-priority-urgent')).toHaveTextContent('1');
    expect(screen.getByTestId('notification-pane-n-fix')).toBeInTheDocument();
    expect(notificationService.markAsRead).not.toHaveBeenCalled();

    // Đợi "Việc của tôi" ghép xong (dòng hiện series) rồi mở chi tiết ở khung phải.
    await waitFor(() => expect(cards[0]).toHaveTextContent('Moon'));
    fireEvent.click(cards[0]);
    const details = await screen.findByTestId('notification-details-n-fix');
    expect(details).toHaveTextContent('Moon Studio');
    expect(details).toHaveTextContent('Inking');
    expect(details).toHaveTextContent(/Trang 6|Page 6/);
    expect(screen.getByText(/Sửa tay nhân vật/)).toBeInTheDocument();
  });

  it('hiện lời mời vào Studio ở ngăn riêng trên cùng', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValueOnce([
      {
        workspaceId: 'ws-x',
        workspaceName: 'X Studio',
        ownerName: 'Minh',
        ownerEmail: 'minh@example.com',
        role: 'Artist',
        invitedAt: '2026-12-07T00:00:00Z',
      },
    ]);
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    const section = await screen.findByTestId('ws-invitations');
    expect(section).toHaveTextContent('X Studio');
    // Ngăn lời mời đứng trước danh sách thông báo.
    const firstItem = await screen.findByTestId('notification-center-item-notif-1');
    expect(
      section.compareDocumentPosition(firstItem) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('màn bọc ngoài truyền khối lời mời riêng thì không hiện khối lời mời chung lần nữa', async () => {
    vi.mocked(workspaceService.getPendingInvitations).mockClear();
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView invitationsSlot={<p>Lời mời của Reader</p>} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Lời mời của Reader')).toBeInTheDocument();
    await screen.findByTestId('notification-center-item-notif-1');
    expect(screen.queryByTestId('ws-invitations')).not.toBeInTheDocument();
    expect(workspaceService.getPendingInvitations).not.toHaveBeenCalled();
  });

  it('chọn một thông báo thì mở chi tiết và đánh dấu đã đọc', async () => {
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('notification-center-item-notif-1'));

    await waitFor(() => {
      expect(notificationService.markAsRead).toHaveBeenCalledWith('notif-1');
    });
    expect(screen.getByTestId('notification-pane-notif-1')).toHaveTextContent(
      'Bạn được giao Inking Trang 12',
    );
  });

  it('lô trễ hạn: một badge Quá hạn, ẩn UUID, nêu ô kẹt và người phụ trách, đánh dấu chưa đọc được', async () => {
    const lotId = '9c5e5d1d-1f20-4c81-b2d1-ff98bfaa4426';
    vi.mocked(notificationService.markAsUnread).mockResolvedValue();
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items: [
        {
          id: 'n-lot',
          type: 'AssignmentOverdue',
          title: 'Lô việc trễ hạn quá 24 giờ',
          message: `Hạn 2026-11-25 10:00 UTC · lô ${lotId}. Gia hạn, chia lại hoặc nhắc người làm.`,
          chapterId: 'chap-1',
          readAt: '2026-11-26T10:00:00Z',
          createdAt: '2026-11-26T10:00:00Z',
        },
      ],
      totalCount: 1,
      unreadCount: 0,
      pageIndex: 1,
      pageSize: 20,
    } as never);
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'chap-1',
      seriesId: 'se-1',
      chapterNumber: 1,
    } as never);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'se-1',
      title: 'Truyện',
      workspaceId: 'ws-1',
    } as never);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      { userId: 'u-1', fullName: 'Minh Anh' },
    ] as never);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [{ id: 's-1', name: 'Color' }],
      pages: [
        { id: 'p-1', pageNumber: 13 },
        { id: 'p-2', pageNumber: 14 },
      ],
      lots: [{ id: lotId, pipelineStageId: 's-1', assigneeUserId: 'u-1' }],
      tasks: [
        { id: 't-1', pipelineStageId: 's-1', pageId: 'p-1', lotId, status: 'Approved' },
        { id: 't-2', pipelineStageId: 's-1', pageId: 'p-2', lotId, status: 'InProgress' },
      ],
    } as never);
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('notification-center-item-n-lot'));
    const stuck = await screen.findByTestId('notification-stuck-n-lot');
    expect(stuck).toHaveTextContent('Ô trang 14');
    await waitFor(() => expect(stuck).toHaveTextContent('Phụ trách: Minh Anh'));
    const pane = screen.getByTestId('notification-pane-n-lot');
    expect(pane).not.toHaveTextContent(lotId);
    expect(pane).toHaveTextContent('Cần xử lý ngay');
    expect(pane).not.toHaveTextContent('#9C5E');
    expect(screen.queryByTitle(lotId)).toBeNull();
    const facts = screen.getByTestId('notification-details-n-lot');
    expect(facts).toHaveTextContent('Người phụ tráchMinh Anh');
    expect(facts).toHaveTextContent(/25\/11\/2026/);

    fireEvent.click(screen.getByTestId('notification-unread-n-lot'));
    await waitFor(() => expect(notificationService.markAsUnread).toHaveBeenCalledWith('n-lot'));
    await waitFor(() => expect(screen.queryByTestId('notification-unread-n-lot')).toBeNull());
  });

  it('thông báo có việc đã hoàn thành được tick "Hoàn thành" và xếp xuống nhóm cuối', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items: [
        { ...mockNotifications[0], id: 'done', type: 'AssignmentOverdue', isCompleted: true },
        mockNotifications[1],
      ],
      totalCount: 2,
      unreadCount: 1,
      pageIndex: 1,
      pageSize: 50,
    });
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('notification-priority-completed'));
    const done = await screen.findByTestId('notification-center-item-done');
    expect(done).toHaveAttribute('data-completed', 'true');
    const rows = screen.getAllByTestId(/^notification-center-item-/);
    expect(rows[rows.length - 1]).toBe(done);
    expect(screen.getByRole('heading', { name: /Đã hoàn thành/ })).toBeInTheDocument();
  });

  it('mở nhóm không ghi, chỉ trừ số đã đọc thành công và giữ mục lỗi khi chuyển nhóm vào thùng rác', async () => {
    const items = ['a', 'b'].map((id, i) => ({
      ...mockNotifications[0],
      id,
      type: 'ReviewQueueStale',
      chapterId: null,
      seriesId: 's',
      bibleEntryId: id,
      title: 'Concept ' + id + ' chờ khoá Canon quá 48 giờ',
      createdAt: '2026-12-0' + (i + 1) + 'T10:00:00Z',
    }));
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items,
      totalCount: 62,
      unreadCount: 34,
      pageIndex: 1,
      pageSize: 50,
    });
    vi.mocked(notificationService.markAsRead).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    vi.mocked(notificationService.moveToTrash)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error());
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );
    const row = await screen.findByTestId('notification-center-item-b');
    expect(row).toHaveTextContent('2 thiết kế chờ khoá Canon');
    fireEvent.click(row);
    expect(notificationService.markAsRead).not.toHaveBeenCalled();
    expect(screen.getByText(items[0].title)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Đánh dấu cả nhóm đã đọc (2)'));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: /Chưa đọc\s*33/ })).toBeInTheDocument();
    expect(screen.getByText('Đánh dấu cả nhóm đã đọc (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Chuyển cả nhóm vào thùng rác (2)'));
    await screen.findByTestId('notification-pane-a');
    expect(screen.getByRole('alert')).toHaveTextContent('Không chuyển');
    expect(screen.queryByText(items[1].title)).toBeNull();
    expect(notificationService.markAsRead).toHaveBeenCalledTimes(2);
  });

  it('chỉ mở một lần chạy AI trong nhóm và đóng khung khi điều hướng', async () => {
    const items = ['a', 'b'].map((id) => ({
      ...mockNotifications[0],
      id,
      type: 'AiRunCompleted',
      title: 'Workflow AI đã hoàn tất',
      message: id,
    }));
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items,
      totalCount: 2,
      unreadCount: 2,
      pageIndex: 1,
      pageSize: 50,
    });
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'chap-1',
      seriesId: 's',
    } as never);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 's',
      workspaceId: 'ws',
    } as never);
    const close = vi.fn();
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView invitationsSlot={null} onClose={close} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByTestId('notification-center-item-a'));
    expect(notificationService.markAsRead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('notification-open-b'));
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(notificationService.markAsRead).toHaveBeenCalledTimes(1);
    expect(notificationService.markAsRead).toHaveBeenCalledWith('b');
  });
  it('chuyển thông báo vào thùng rác rồi khôi phục từ tab Thùng rác', async () => {
    vi.mocked(notificationService.moveToTrash).mockResolvedValue();
    vi.mocked(notificationService.restore).mockResolvedValue();
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('notification-center-item-notif-1'));
    const trash = await screen.findByTestId('notification-trash-notif-1');
    await waitFor(() => expect(trash).toBeEnabled());
    fireEvent.click(trash);
    await waitFor(() => {
      expect(notificationService.moveToTrash).toHaveBeenCalledWith('notif-1');
      expect(screen.queryByTestId('notification-center-item-notif-1')).not.toBeInTheDocument();
    });

    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      items: [{ ...mockNotifications[0], deletedAt: '2026-12-08T00:00:00Z' }],
      totalCount: 1,
      unreadCount: 0,
      pageIndex: 1,
      pageSize: 50,
    });
    fireEvent.click(screen.getByTestId('notification-tab-trash'));
    await waitFor(() =>
      expect(notificationService.getNotifications).toHaveBeenLastCalledWith(false, 1, 50, true),
    );
    fireEvent.click(await screen.findByTestId('notification-center-item-notif-1'));
    const restore = await screen.findByTestId('notification-restore-notif-1');
    await waitFor(() => expect(restore).toBeEnabled());
    fireEvent.click(restore);
    await waitFor(() => {
      expect(notificationService.restore).toHaveBeenCalledWith('notif-1');
      expect(screen.queryByTestId('notification-center-item-notif-1')).not.toBeInTheDocument();
    });
  });

  it('đánh dấu tất cả thông báo là đã đọc khi bấm nút Đánh dấu tất cả đã đọc', async () => {
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Đánh dấu tất cả đã đọc')).toBeInTheDocument();
    });

    const readAllBtn = screen.getByText('Đánh dấu tất cả đã đọc');
    fireEvent.click(readAllBtn);

    await waitFor(() => {
      expect(notificationService.markAllAsRead).toHaveBeenCalled();
    });
  });

  it('lọc chỉ xem thông báo chưa đọc khi chọn tab Chưa đọc', async () => {
    renderWithClient(
      <MemoryRouter>
        <NotificationCenterView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Phân công công việc mới')[0]).toBeInTheDocument();
    });

    const unreadTab = screen.getByRole('button', { name: /Chưa đọc/i });
    fireEvent.click(unreadTab);

    await waitFor(() => {
      expect(notificationService.getNotifications).toHaveBeenCalledWith(true, 1, 50, false);
    });
  });

  it('TASK-362: bấm thông báo "Chương X sẵn sàng chốt" hoặc "có ô bị ngâm" (chỉ có chapterId) điều hướng đến lưới giao việc của chương đó', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValueOnce({
      items: [
        {
          id: 'notif-lock',
          type: 'AssignmentUpdated',
          title: 'Chương 5 sẵn sàng chốt',
          message: 'Mọi ô đã duyệt và không còn điều kiện chặn. Mở chương để duyệt/chốt.',
          chapterId: 'chap-5',
          assignmentId: null,
          readAt: null,
          createdAt: '2026-11-26T15:00:00Z',
        },
      ],
      totalCount: 1,
      unreadCount: 1,
      pageIndex: 1,
      pageSize: 50,
    });
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'chap-5',
      seriesId: 'series-9',
    } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'series-9',
      workspaceId: 'ws-9',
    } as any);

    const LocationEcho = () => {
      const loc = useLocation();
      return <div data-testid='center-location'>{loc.pathname + loc.search}</div>;
    };

    renderWithClient(
      <MemoryRouter initialEntries={['/notifications']}>
        <Routes>
          <Route path='/notifications' element={<NotificationCenterView />} />
          <Route path='*' element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    // Tiêu đề có ở cả danh sách và khung xem trước; dòng trong danh sách đứng trước.
    const [cardTitle] = await screen.findAllByText('Chương 5 sẵn sàng chốt');
    fireEvent.click(cardTitle);
    // Chọn mở chi tiết ở khung phải, rồi bấm nút mở màn làm việc.
    const open = await screen.findByRole('button', { name: /Mở chi tiết công việc/ });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);

    await waitFor(() => {
      expect(notificationService.markAsRead).toHaveBeenCalledWith('notif-lock');
      expect(screen.getByTestId('center-location')).toHaveTextContent(
        '/workspaces/ws-9/series/series-9/production?chapter=chap-5&tab=grid',
      );
    });
  });

  it('hiển thị BibleChangeAffectsChapters và điều hướng Editor sang màn duyệt chương tab Nhất quán (TASK-417)', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValueOnce({
      items: [
        {
          id: 'notif-bible-change',
          type: 'BibleChangeAffectsChapters',
          title: 'Bible thay đổi ảnh hưởng chương',
          message: 'Chương 5 có lỗi ảnh cần kiểm lại.',
          assignmentId: null,
          chapterId: 'chap-5',
          seriesId: 'series-9',
          bibleEntryId: 'entry-2',
          readAt: null,
          createdAt: '2026-11-30T08:00:00Z',
        },
      ],
      totalCount: 1,
      unreadCount: 1,
      pageIndex: 1,
      pageSize: 50,
    });
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'series-9',
      workspaceId: 'ws-9',
      currentUserRole: 'Editor',
    } as any);

    const LocationEcho = () => {
      const loc = useLocation();
      return <div data-testid='center-location'>{loc.pathname + loc.search}</div>;
    };

    renderWithClient(
      <MemoryRouter initialEntries={['/notifications']}>
        <Routes>
          <Route path='/notifications' element={<NotificationCenterView />} />
          <Route path='*' element={<LocationEcho />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click((await screen.findAllByText('Bible thay đổi ảnh hưởng chương'))[0]);
    const open = await screen.findByRole('button', { name: /Mở chi tiết công việc/ });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);

    await waitFor(() => {
      expect(screen.getByTestId('center-location')).toHaveTextContent(
        '/workspaces/ws-9/series/series-9/chapters/chap-5/review?tab=consistency',
      );
    });
  });
});
