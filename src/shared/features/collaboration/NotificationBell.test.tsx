import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { NotificationDto, NotificationListDto } from '@/types';
import { notificationService } from '@/services/notification.service';
import { notificationHubService } from '@/services/notificationHub.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import type { ComponentProps } from 'react';
import { NotificationBell } from './NotificationBell';
import { getNotificationBadge, resolveNotificationTargetPath } from './notificationBadge';
import { formatRelativeTime } from './collaborationRules';

vi.mock('@/services/notification.service', () => ({
  notificationService: {
    getNotifications: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChapterById: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getPendingInvitations: vi.fn(),
    getMyWorkspaces: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
  },
}));

const notification = (over: Partial<NotificationDto> = {}): NotificationDto => ({
  id: 'n1',
  type: 'AssignmentAssigned',
  title: 'Bạn được giao việc mới',
  message: 'Vẽ pencil trang 1',
  assignmentId: 'asg-1',
  chapterId: 'chap-1',
  readAt: null,
  createdAt: new Date().toISOString(),
  ...over,
});

const list = (
  items: NotificationDto[],
  unreadCount = items.filter((i) => !i.readAt).length,
): NotificationListDto => ({
  items,
  totalCount: items.length,
  unreadCount,
  pageIndex: 1,
  pageSize: 20,
});

const Where = () => {
  const loc = useLocation();
  return <div data-testid='location'>{loc.pathname + loc.search}</div>;
};

const renderBell = (props: Partial<ComponentProps<typeof NotificationBell>> = {}) =>
  render(
    <MemoryRouter initialEntries={['/workspaces/ws-1/series/se-1/dashboard']}>
      <NotificationBell {...props} />
      <Routes>
        <Route path='*' element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(notificationService.markAsRead).mockResolvedValue(1);
    vi.mocked(notificationService.markAllAsRead).mockResolvedValue(2);
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'chap',
      seriesId: 'se-1',
    } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'se-1',
      workspaceId: 'ws-1',
      currentUserRole: 'Producer',
    } as any);
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([]);
  });

  it('lời mời vào Studio đang chờ hiện trong chuông, cộng vào số chưa đọc và mở trang Workspace', async () => {
    const user = userEvent.setup();
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([], 0));
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([
      {
        workspaceId: 'ws-9',
        workspaceName: 'E2E Test Studio',
        ownerName: 'Producer A',
        ownerEmail: 'producer@example.test',
        role: 'Artist',
        invitedAt: new Date().toISOString(),
      },
    ]);
    renderBell();

    expect(await screen.findByTestId('notification-badge')).toHaveTextContent('1');
    await user.click(screen.getByTestId('notification-bell'));
    const row = await screen.findByTestId('notification-invitation-ws-9');
    expect(row).toHaveTextContent('Lời mời Studio');
    expect(row).toHaveTextContent('Mời bạn vào E2E Test Studio (Artist)');
    expect(screen.queryByText('Chưa có thông báo nào.')).not.toBeInTheDocument();

    await user.click(row);
    expect(screen.getByTestId('location')).toHaveTextContent('/workspaces');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hiện số chưa đọc lấy từ Backend, không hiện chấm khi bằng 0', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([notification()], 3));
    renderBell();

    expect(await screen.findByTestId('notification-badge')).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: 'Thông báo, 3 chưa đọc' })).toBeInTheDocument();
  });

  it('không có chấm khi không còn thông báo chưa đọc', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([notification({ readAt: '2026-10-06T00:00:00Z' })], 0),
    );
    renderBell();

    await waitFor(() => expect(notificationService.getNotifications).toHaveBeenCalled());
    expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thông báo' })).toBeInTheDocument();
  });

  it('chặn số quá lớn thành 99+', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([], 250));
    renderBell();

    expect(await screen.findByTestId('notification-badge')).toHaveTextContent('99+');
  });

  it('mở danh sách thì liệt kê thông báo với nhãn theo loại', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n1',
          type: 'AssignmentChangesRequested',
          title: 'Việc của bạn bị trả về',
        }),
        notification({
          id: 'n2',
          type: 'AssignmentApproved',
          title: 'Việc của bạn đã được duyệt',
          readAt: '2026-10-06T00:00:00Z',
        }),
      ]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));

    expect(await screen.findByText('Việc của bạn bị trả về')).toBeInTheDocument();
    expect(screen.getByText('Cần sửa')).toBeInTheDocument();
    expect(screen.getByText('Đã duyệt')).toBeInTheDocument();
  });

  it('hiển thị nhãn Sắp đến hạn và Đã quá hạn chuẩn cho việc đến hạn', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'due1',
          type: 'AssignmentDueSoon',
          title: 'Việc sắp đến hạn',
          message: 'Vẽ thumbnail trang 2 (hạn 2026-10-08 10:00 UTC)',
        }),
        notification({
          id: 'over1',
          type: 'AssignmentOverdue',
          title: 'Việc đã quá hạn',
          message: 'Vẽ pencil trang 1 (hạn 2026-10-06 10:00 UTC)',
        }),
      ]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));

    expect(await screen.findByText('Sắp đến hạn')).toBeInTheDocument();
    expect(screen.getByText('Đã quá hạn')).toBeInTheDocument();
    expect(screen.getByText('Việc sắp đến hạn')).toBeInTheDocument();
    expect(screen.getByText('Việc đã quá hạn')).toBeInTheDocument();
  });

  it('nút Xem tất cả mở Trung tâm thông báo và đóng chuông', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([]));
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(screen.getByTestId('notification-view-all'));

    expect(screen.getByTestId('location')).toHaveTextContent('/notifications');
    expect(screen.getByTestId('notification-bell')).toHaveAttribute('aria-expanded', 'false');
  });

  it('danh sách rỗng hiện thông báo trống', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([]));
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));

    expect(await screen.findByText('Chưa có thông báo nào.')).toBeInTheDocument();
  });

  it('bấm thông báo chưa đọc thì đánh dấu đã đọc, giảm số và mở đúng việc', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([notification()]));
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n1'));

    expect(notificationService.markAsRead).toHaveBeenCalledWith('n1');
    await waitFor(() => expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/my-work?chapterId=chap-1&assignmentId=asg-1',
      ),
    );
  });

  it('bấm thông báo Lưới giao việc V3 (assignmentId = null, chapterId có giá trị) thì mở thẳng lưới V3 theo chapterId', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-v3',
          type: 'AssignmentReady',
          assignmentId: null,
          chapterId: 'chap-v3',
        }),
      ]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-v3'));

    expect(notificationService.markAsRead).toHaveBeenCalledWith('n-v3');
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/production?chapter=chap-v3&tab=grid',
      ),
    );
  });

  it.each([
    'AssignmentAssigned',
    'AssignmentApproved',
    'AssignmentChangesRequested',
    'AssignmentUpdated',
    'AssignmentReady',
    'AssignmentUnassigned',
  ] as const)(
    'VIỆC 2: bấm thông báo %s có assignmentId = null và chapterId mở màn lưới V3 của chương đó (không mở Assignment V2 với id null)',
    async (notifType) => {
      vi.mocked(notificationService.getNotifications).mockResolvedValue(
        list([
          notification({
            id: `n-${notifType}`,
            type: notifType,
            assignmentId: null,
            chapterId: 'chap-42',
          }),
        ]),
      );
      const user = userEvent.setup();
      renderBell();

      await user.click(await screen.findByTestId('notification-bell'));
      await user.click(await screen.findByTestId(`notification-n-${notifType}`));

      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent(
          '/workspaces/ws-1/series/se-1/production?chapter=chap-42&tab=grid',
        );
      });
      expect(screen.getByTestId('location').textContent).not.toContain('my-work');
    },
  );

  it('TASK-390 (D): bấm thông báo AssignmentSubmitted mở link duyệt trang đúng chương + công đoạn + trang', async () => {
    vi.mocked(chapterService.getChapterById).mockResolvedValueOnce({
      id: 'chap-99',
      seriesId: 'se-resolved',
    } as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce({
      chapterId: 'chap-99',
      stages: [
        {
          id: 'stg-pencil',
          name: 'Pencil',
          stageOrder: 1,
          isApprovalGate: true,
          granularity: 'Page',
          isEnabled: true,
          prerequisiteStageIds: [],
        },
        {
          id: 'stg-letter',
          name: 'Letter',
          stageOrder: 4,
          isApprovalGate: true,
          granularity: 'Page',
          isEnabled: true,
          prerequisiteStageIds: ['stg-pencil'],
        },
      ],
      pages: [
        { id: 'page-1', pageNumber: 1 },
        { id: 'page-3', pageNumber: 3 },
      ],
      tasks: [
        {
          id: 'tk-p3',
          pipelineStageId: 'stg-pencil',
          pageId: 'page-3',
          status: 'Submitted',
          isInputOutdated: false,
          isStartable: true,
          rowVersion: 1,
        },
      ],
      lots: [],
    });
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-sub-editor',
          type: 'AssignmentSubmitted',
          assignmentId: null,
          chapterId: 'chap-99',
        }),
      ]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-sub-editor'));

    await waitFor(() => {
      expect(chapterService.getChapterById).toHaveBeenCalledWith('chap-99');
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-resolved/chapters/chap-99/review/scroll?pageId=page-3&stage=stg-pencil',
      );
    });
  });

  it('TASK-390 (D): có pageId/stageId thì mở link duyệt trang, thiếu thì mở hộp duyệt của chương', async () => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValueOnce(null as any);
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-sub-direct',
          type: 'AssignmentSubmitted',
          assignmentId: null,
          chapterId: 'chap-42',
          stageId: 'stg-letter',
          pageId: 'page-7',
        }),
        notification({
          id: 'n-sub-fallback',
          type: 'AssignmentSubmitted',
          assignmentId: null,
          chapterId: 'chap-42',
        }),
      ]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-sub-direct'));
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/chapters/chap-42/review/scroll?pageId=page-7&stage=stg-letter',
      );
    });

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-sub-fallback'));
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/editor/desk?chapter=chap-42',
      );
    });
  });

  it('TASK-362: thông báo "Chương X sẵn sàng chốt", "có ô bị ngâm" và "Lô việc trễ hạn quá N giờ" mở đúng chương / lưới giao việc của chương đó (kể cả khi đang xem bộ truyện khác)', async () => {
    const { seriesService } = await import('@/services/series.service');
    vi.mocked(chapterService.getChapterById)
      .mockResolvedValueOnce({ id: 'chap-lock', seriesId: 'se-other' } as any)
      .mockResolvedValueOnce({ id: 'chap-stale', seriesId: 'se-1' } as any)
      .mockResolvedValueOnce({ id: 'chap-escalated', seriesId: 'se-1' } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      id: 'se-other',
      workspaceId: 'ws-2',
    } as any);

    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-ready-lock',
          type: 'AssignmentUpdated',
          title: 'Chương 5 sẵn sàng chốt',
          message: 'Mọi ô đã duyệt và không còn điều kiện chặn. Mở chương để duyệt/chốt.',
          assignmentId: null,
          chapterId: 'chap-lock',
        }),
        notification({
          id: 'n-stale-cells',
          type: 'AssignmentUpdated',
          title: 'Chương 6: có ô bị ngâm',
          message: 'Có ô đã giao và đủ điều kiện quá 48 giờ mà chưa bắt đầu.',
          assignmentId: null,
          chapterId: 'chap-stale',
        }),
        notification({
          id: 'n-lot-escalated',
          type: 'AssignmentOverdue',
          title: 'Lô việc trễ hạn quá 48 giờ',
          message: 'Hạn 2026-11-25 10:00 UTC · lô lot-1.',
          assignmentId: null,
          chapterId: 'chap-escalated',
        }),
      ]),
    );

    const user = userEvent.setup();
    renderBell();

    // 1. Chương sẵn sàng chốt (thuộc bộ truyện/Studio khác se-other / ws-2)
    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-ready-lock'));
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-2/series/se-other/production?chapter=chap-lock&tab=grid',
      );
    });

    // 2. Có ô bị ngâm
    await user.click(screen.getByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-stale-cells'));
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/production?chapter=chap-stale&tab=grid',
      );
    });

    // 3. Lô việc trễ hạn quá N giờ
    await user.click(screen.getByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-lot-escalated'));
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/production?chapter=chap-escalated&tab=grid',
      );
    });
  });

  it('bấm thông báo đã đọc thì không gọi đánh dấu lại', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([notification({ readAt: '2026-10-06T00:00:00Z' })]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n1'));

    expect(notificationService.markAsRead).not.toHaveBeenCalled();
  });

  it('không tra được series của thông báo thì về Bàn việc của tôi, vẫn đánh dấu đã đọc', async () => {
    vi.mocked(chapterService.getChapterById).mockResolvedValueOnce(null as any);
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([notification()]));
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n1'));

    expect(notificationService.markAsRead).toHaveBeenCalledWith('n1');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/my-work$/));
  });

  it('"Đánh dấu đã đọc tất cả" gọi Backend và xoá số chưa đọc', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([notification({ id: 'n1' }), notification({ id: 'n2' })]),
    );
    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByRole('button', { name: /Đọc hết/ }));

    expect(notificationService.markAllAsRead).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument());
  });

  it('polling: hỏi lại Backend theo chu kỳ và dừng khi gỡ component', async () => {
    vi.useFakeTimers();
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([]));
    const { unmount } = renderBell({ pollIntervalMs: 30_000 });

    await act(async () => {
      await Promise.resolve();
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(2);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(2);
  });

  it('TASK-406: nhận sự kiện NotificationsChanged từ SignalR thì gọi lại GET /api/notifications ngay lập tức', async () => {
    let emitChanged: (() => void) | null = null;
    const subSpy = vi
      .spyOn(notificationHubService, 'subscribe')
      .mockImplementation((onChanged, onConn) => {
        emitChanged = onChanged;
        onConn?.(true);
        return () => {};
      });

    vi.mocked(notificationService.getNotifications)
      .mockResolvedValueOnce(list([], 0))
      .mockResolvedValueOnce(list([notification({ id: 'n-live', title: 'Tin mới realtime' })], 1));

    renderBell();
    await waitFor(() => expect(notificationService.getNotifications).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('notification-badge')).not.toBeInTheDocument();

    await act(async () => {
      emitChanged?.();
    });

    expect(await screen.findByTestId('notification-badge')).toHaveTextContent('1');
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(2);
    subSpy.mockRestore();
  });

  it('TASK-406: giãn chu kỳ polling sang 90s khi SignalR đang kết nối và quay về 30s khi mất kết nối', async () => {
    vi.useFakeTimers();
    let setConn: ((connected: boolean) => void) | null = null;
    const subSpy = vi
      .spyOn(notificationHubService, 'subscribe')
      .mockImplementation((_onChanged, onConn) => {
        setConn = onConn ?? null;
        onConn?.(true);
        return () => {};
      });
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([]));

    renderBell({ pollIntervalMs: 30_000, connectedPollIntervalMs: 90_000 });
    await act(async () => {
      await Promise.resolve();
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(1);

    // Đang kết nối SignalR: sau 30s chưa poll, sau 90s mới poll 1 lần
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(2);

    // Mất kết nối SignalR: quay về chu kỳ 30s
    await act(async () => {
      setConn?.(false);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(3);

    subSpy.mockRestore();
  });

  it.each([
    ['ConceptCommentAdded', 'Góp ý concept mới'],
    ['ConceptCommentReplied', 'Trả lời góp ý concept'],
    ['BibleConceptSubmitted', 'Concept chờ duyệt'],
    ['BibleConceptReworkRequested', 'Concept cần vẽ lại'],
    ['BibleCanonLocked', 'Đã khoá Canon'],
    ['ReworkLoopWarning', 'Cảnh báo vòng sửa'],
  ] as const)(
    'TASK-406: bấm thông báo Series Bible (%s) mở đúng Series Bible của seriesId và chọn đúng bibleEntryId',
    async (notifType, expectedLabel) => {
      vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
        id: 'se-bible',
        workspaceId: 'ws-bible',
      } as any);
      vi.mocked(notificationService.getNotifications).mockResolvedValue(
        list([
          notification({
            id: `n-${notifType}`,
            type: notifType,
            title: `Thông báo ${notifType}`,
            chapterId: null,
            assignmentId: null,
            seriesId: 'se-bible',
            bibleEntryId: 'entry-42',
          }),
        ]),
      );

      const user = userEvent.setup();
      renderBell();

      await user.click(await screen.findByTestId('notification-bell'));
      expect(await screen.findByText(expectedLabel)).toBeInTheDocument();

      await user.click(screen.getByTestId(`notification-n-${notifType}`));
      await waitFor(() => {
        expect(seriesService.getSeriesById).toHaveBeenCalledWith('se-bible');
        expect(screen.getByTestId('location')).toHaveTextContent(
          '/workspaces/ws-bible/series/se-bible/bible?workbench=entry-42',
        );
      });
    },
  );

  it('TASK-406: ReworkLoopWarning gắn chapterId (ô việc, không có bibleEntryId) vẫn mở lưới V3 của chương', async () => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-loop-cell',
          type: 'ReworkLoopWarning',
          title: 'Ô việc trả sửa lần 3',
          chapterId: 'chap-loop',
          assignmentId: null,
          seriesId: null,
          bibleEntryId: null,
        }),
      ]),
    );

    const user = userEvent.setup();
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-loop-cell'));

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/production?chapter=chap-loop&tab=grid',
      );
    });
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-10-06T12:00:00Z');

  it.each([
    ['2026-10-06T11:59:40Z', 'vừa xong'],
    ['2026-10-06T11:45:00Z', '15 phút trước'],
    ['2026-10-06T09:00:00Z', '3 giờ trước'],
    ['2026-10-04T12:00:00Z', '2 ngày trước'],
  ])('%s → %s', (iso, expected) => {
    expect(formatRelativeTime(iso, now)).toBe(expected);
  });
});

describe('getNotificationBadge', () => {
  it('trả về Clock với tông cam cho thông báo Chờ duyệt', () => {
    const badge = getNotificationBadge('AssignmentSubmitted');
    expect(badge.bg).toBe('bg-studio-accent-soft');
    expect(badge.text).toBe('text-studio-accent-text');
    expect(badge.border).toBe('border-studio-accent-border');
    expect(badge.containerClass).toContain(
      'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border',
    );

    const publication = getNotificationBadge('ChapterReadyForPublication');
    expect(publication.containerClass).toContain(
      'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border',
    );
  });

  it('trả về FileEdit với tông xanh dương cho thông báo Đã sửa xong', () => {
    const badge = getNotificationBadge('ChangeRequestResolved');
    expect(badge.bg).toBe('bg-studio-info-soft');
    expect(badge.text).toBe('text-studio-info');
    expect(badge.border).toBe('border-studio-info-line');
    expect(badge.containerClass).toContain('bg-studio-info-soft text-studio-info border-studio-info-line');
  });

  it('trả về CheckCircle2 với tông xanh lá cho Đã duyệt và Chương đã xuất bản', () => {
    const approved = getNotificationBadge('AssignmentApproved');
    const published = getNotificationBadge('ChapterPublished');
    expect(approved.bg).toBe('bg-studio-mint-soft');
    expect(approved.text).toBe('text-studio-success');
    expect(published.containerClass).toContain('bg-studio-mint-soft text-studio-success border-studio-success/30');
  });

  it('trả về AlertCircle với tông đỏ cho thông báo từ chối / trả về / quá hạn', () => {
    const rejected = getNotificationBadge('AssignmentChangesRequested');
    const overdue = getNotificationBadge('AssignmentOverdue');
    const reopened = getNotificationBadge('ChangeRequestReopened');
    expect(rejected.containerClass).toContain('bg-studio-danger-soft text-studio-danger border-studio-danger/30');
    expect(overdue.containerClass).toContain('bg-studio-danger-soft text-studio-danger border-studio-danger/30');
    expect(reopened.containerClass).toContain('bg-studio-danger-soft text-studio-danger border-studio-danger/30');
  });

  it('trả về Clock với tông vàng hổ phách cho thông báo sắp đến hạn', () => {
    const dueSoon = getNotificationBadge('AssignmentDueSoon');
    expect(dueSoon.containerClass).toContain('bg-studio-warning-soft text-studio-warning border-studio-warning-line');
  });

  it('trả về Bell với tông indigo / stone cho việc mới và thông báo mặc định', () => {
    const assigned = getNotificationBadge('AssignmentAssigned');
    const fallback = getNotificationBadge('UnknownType');
    expect(assigned.containerClass).toContain('bg-studio-info-soft text-studio-info border-studio-info-line');
    expect(fallback.containerClass).toContain(
      'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
    );
  });

  it('trả về tông cảnh báo nhất quán cho BibleChangeAffectsChapters (TASK-417)', () => {
    const badge = getNotificationBadge('BibleChangeAffectsChapters');
    expect(badge.containerClass).toContain('bg-studio-warning-soft text-studio-warning border-studio-warning-line');
  });
});

describe('NotificationBell — BibleChangeAffectsChapters routing (TASK-417)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(notificationService.markAsRead).mockResolvedValue(1);
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([]);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'se-1',
      workspaceId: 'ws-1',
      currentUserRole: 'Editor',
    } as any);
  });

  it('Writer bấm thông báo có chapterId mở màn duyệt kịch bản tab Nhất quán', async () => {
    const user = userEvent.setup();
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-bible-w',
          type: 'BibleChangeAffectsChapters',
          title: 'Series Bible thay đổi',
          message: 'Chương 1 phát sinh 2 lỗi kịch bản mới sau khi khoá Kaito v2.',
          seriesId: 'se-1',
          bibleEntryId: 'entry-9',
          chapterId: 'chap-1',
          assignmentId: null,
        }),
      ]),
    );
    vi.mocked(seriesService.getSeriesById).mockResolvedValueOnce({
      id: 'se-1',
      workspaceId: 'ws-1',
      currentUserRole: 'Writer',
    } as any);
    // Vai đọc từ series, không từ localStorage (còn vai Editor của series trước).
    localStorage.setItem('workspaceRole', 'EDITOR');
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    const row = await screen.findByTestId('notification-n-bible-w');
    expect(row).toHaveTextContent('Bible đổi, cần kiểm tra nhất quán');
    expect(row).toHaveTextContent('Chương 1 phát sinh 2 lỗi kịch bản mới');

    await user.click(row);
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/script/editor?chapterId=chap-1&tab=checks',
      );
    });
  });

  it('Editor bấm thông báo có chapterId mở màn duyệt chương tab Nhất quán', async () => {
    const user = userEvent.setup();
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-bible-e',
          type: 'BibleChangeAffectsChapters',
          title: 'Series Bible thay đổi',
          message: 'Chương 1 có 1 lỗi ảnh cần kiểm lại.',
          seriesId: 'se-1',
          bibleEntryId: 'entry-9',
          chapterId: 'chap-1',
          assignmentId: null,
        }),
      ]),
    );
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-bible-e'));

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/chapters/chap-1/review?tab=consistency',
      );
    });
  });

  it('khi không có chapterId (ảnh hưởng nhiều chương) thì mở mục Bible trong Series Bible', async () => {
    const user = userEvent.setup();
    vi.mocked(notificationService.getNotifications).mockResolvedValue(
      list([
        notification({
          id: 'n-bible-multi',
          type: 'BibleChangeAffectsChapters',
          title: 'Series Bible thay đổi',
          message: 'Chương 1, 2 bị ảnh hưởng.',
          seriesId: 'se-1',
          bibleEntryId: 'entry-9',
          chapterId: null,
          assignmentId: null,
        }),
      ]),
    );
    renderBell();

    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId('notification-n-bible-multi'));

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-1/series/se-1/bible?workbench=entry-9',
      );
    });
  });
});

describe('NotificationBell — thông báo của studio khác (TASK-42.6 #3, plan 17 §4.3)', () => {
  const renderInStudioA = () =>
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-A/series/se-A/overview']}>
        <NotificationBell />
        <Routes>
          <Route path='*' element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // Đang đứng ở studio A với vai Editor: cả hai không được dùng để mở thông báo của studio B.
    localStorage.setItem('activeWorkspace', JSON.stringify({ id: 'ws-A' }));
    localStorage.setItem('workspaceRole', 'EDITOR');
    vi.mocked(notificationService.markAsRead).mockResolvedValue(1);
    vi.mocked(workspaceService.getPendingInvitations).mockResolvedValue([]);
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'chap-B',
      seriesId: 'se-B',
    } as any);
  });

  const seriesB = (role: string) =>
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'se-B',
      workspaceId: 'ws-B',
      currentUserRole: role,
    } as any);

  const clickOnly = async (n: NotificationDto) => {
    vi.mocked(notificationService.getNotifications).mockResolvedValue(list([n]));
    const user = userEvent.setup();
    renderInStudioA();
    await user.click(await screen.findByTestId('notification-bell'));
    await user.click(await screen.findByTestId(`notification-${n.id}`));
  };

  it.each(['Writer', 'Artist', 'Letterer'])(
    '%s ở series của studio B: thông báo có chương mở khung chương của studio B, tab Việc của tôi',
    async (role) => {
      seriesB(role);
      await clickOnly(
        notification({
          id: 'n-b',
          type: 'AssignmentReady',
          assignmentId: null,
          chapterId: 'chap-B',
        }),
      );

      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent(
          '/workspaces/ws-B/series/se-B/production?chapter=chap-B&tab=mine',
        );
      });
      expect(chapterService.getChapterById).toHaveBeenCalledWith('chap-B');
      expect(seriesService.getSeriesById).toHaveBeenCalledWith('se-B');
    },
  );

  it('việc V2 có assignmentId cũng mở khung chương của studio B, không mở màn chọn chương cũ', async () => {
    seriesB('Artist');
    await clickOnly(
      notification({
        id: 'n-v2',
        type: 'AssignmentApproved',
        assignmentId: 'asg-B',
        chapterId: 'chap-B',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-B/series/se-B/production?chapter=chap-B&tab=mine',
      );
    });
  });

  it('thông báo chỉ có series (không chương) mở tổng quan series ở studio B', async () => {
    seriesB('Letterer');
    await clickOnly(
      notification({
        id: 'n-series',
        type: 'AssignmentUpdated',
        assignmentId: null,
        chapterId: null,
        seriesId: 'se-B',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        /^\/workspaces\/ws-B\/series\/se-B\/overview$/,
      );
    });
    expect(chapterService.getChapterById).not.toHaveBeenCalled();
  });

  it('Bible của series ở studio B mở Bible của studio B đúng mục', async () => {
    seriesB('Artist');
    await clickOnly(
      notification({
        id: 'n-bible-b',
        type: 'BibleConceptReworkRequested',
        assignmentId: null,
        chapterId: null,
        seriesId: 'se-B',
        bibleEntryId: 'entry-B',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-B/series/se-B/bible?workbench=entry-B',
      );
    });
  });

  it('vai ở series B là Editor thì vẫn theo màn của Editor, dù đang đứng ở series A với vai khác', async () => {
    localStorage.setItem('workspaceRole', 'WRITER');
    seriesB('Editor');
    await clickOnly(
      notification({
        id: 'n-bc',
        type: 'BibleChangeAffectsChapters',
        assignmentId: null,
        chapterId: 'chap-B',
        seriesId: 'se-B',
        bibleEntryId: 'entry-B',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/workspaces/ws-B/series/se-B/chapters/chap-B/review?tab=consistency',
      );
    });
  });

  it.each([
    'AiChapterSubmitted',
    'AiPageReturned',
    'AiChapterApproved',
    'AiChapterReopened',
  ] as const)(
    'TASK-456.17: thông báo nộp chương AI cũ (%s) điều hướng an toàn sang màn sản xuất, không mở ai-images',
    async (notifType) => {
      seriesB('Producer');
      await clickOnly(
        notification({
          id: `n-ai-${notifType}`,
          type: notifType,
          assignmentId: null,
          chapterId: 'chap-ai',
          seriesId: 'se-B',
        }),
      );

      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent(
          '/workspaces/ws-B/series/se-B/production?chapter=chap-ai&tab=grid',
        );
      });
      expect(screen.getByTestId('location').textContent).not.toContain('ai-images');
    },
  );
});

describe('resolveNotificationTargetPath — hợp tác (COL-05)', () => {
  it('đề nghị bị từ chối mở nguyên tác ở không gian viết riêng', async () => {
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-own', kind: 'Personal' },
    ] as never);
    await expect(
      resolveNotificationTargetPath(
        notification({ type: 'CollaborationDeclined', seriesId: 'se-1', chapterId: null }),
      ),
    ).resolves.toBe('/workspaces/ws-own/series/se-1/overview');
  });
});
