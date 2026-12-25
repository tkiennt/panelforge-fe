import { workNotificationCopy } from '@/shared/lib/workDisplay';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Button, Pagination } from '@/shared/ui';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RefreshCw, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/format';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { normalizeWorkspaceRole, type NotificationDto } from '@/types';
import { notificationService } from '@/services/notification.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  PRIORITY_ORDER,
  buildNotificationWorkIndex,
  findNotificationLot,
  findStuckCells,
  stuckKind,
  prioritizeNotifications,
  groupNotifications,
  type NotificationGroup,
  type StuckCellGroup,
  type PrioritizedNotification,
} from '@/shared/lib/notificationDetails';
import {
  NotificationDetailPane,
  NotificationListRow,
  NotificationPaneFrame,
  type NotificationContext,
} from './NotificationDetailCard';
import {
  CONNECTED_POLL_INTERVAL_MS,
  DISCONNECTED_POLL_INTERVAL_MS,
  notificationHubService,
} from '@/services/notificationHub.service';
import { resolveNotificationTargetPath } from '@/shared/features/collaboration/notificationBadge';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { formatRelativeTime } from '@/shared/features/collaboration/collaborationRules';
import { PendingInvitations, type PendingInvitation } from './WorkspaceShelfSections';

interface NotificationCenterViewProps {
  onClose?: () => void;
  /**
   * Màn bọc ngoài tự hiện lời mời vào Studio (vd. Reader: nhận lời mời phải đổi phiên và sang màn chào).
   * Truyền vào thì thay khối lời mời có sẵn và không tải lại danh sách lời mời; `null` là không có lời mời.
   */
  invitationsSlot?: React.ReactNode;
}

const NOTIFICATION_PAGE_SIZE = 50;
export const NotificationCenterView: React.FC<NotificationCenterViewProps> = ({
  onClose,
  invitationsSlot,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'trash'>('all');
  const [page, setPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const changeFilter = (next: 'all' | 'unread' | 'trash') => {
    setFilter(next);
    setPage(1);
  };
  const [hubConnected, setHubConnected] = useState<boolean>(() =>
    notificationHubService.isConnected(),
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [innerId, setInnerId] = useState<string | null>(null);
  const pane = React.useRef<HTMLDivElement>(null);
  const activeTab = React.useRef<HTMLButtonElement>(null);
  const trigger = React.useRef<HTMLButtonElement | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const writing = React.useRef(false);
  const request = React.useRef(0);
  const refill = React.useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const clearSelection = () => {
    setSelectedKey(null);
    setInnerId(null);
    setActionError(null);
  };
  useEffect(() => {
    if (selectedKey && pane.current) {
      pane.current.scrollTop = 0;
      pane.current.focus();
    }
  }, [selectedKey, innerId]);

  const mutate = async (
    items: NotificationDto[],
    action: 'read' | 'unread' | 'trash' | 'restore' | 'all',
  ) => {
    if (writing.current) return false;
    writing.current = true;
    request.current++;
    setBusy(true);
    setActionError(null);
    try {
      if (action === 'all') {
        if (!(await notificationService.markAllAsRead())) throw new Error();
        const now = new Date().toISOString();
        if (filter !== 'trash')
          setNotifications((prev) => prev.map((item) => ({ ...item, readAt: item.readAt || now })));
        setUnreadCount(0);
        if (filter === 'unread') {
          clearSelection();
          setListTotal(0);
          setPage(1);
        }
        return true;
      }
      const successful = new Set<string>();
      // Limit concurrent per-id writes and keep failed entries retryable.
      for (let i = 0; i < items.length; i += 5) {
        await Promise.allSettled(
          items.slice(i, i + 5).map(async ({ id }) => {
            if (action === 'read') {
              if (!(await notificationService.markAsRead(id))) return;
            } else if (action === 'unread') await notificationService.markAsUnread(id);
            else if (action === 'restore') await notificationService.restore(id);
            else await notificationService.moveToTrash(id);
            successful.add(id);
          }),
        );
      }
      const removed = action === 'trash' || action === 'restore';
      const now = new Date().toISOString();
      setNotifications((prev) =>
        removed
          ? prev.filter((n) => !successful.has(n.id))
          : prev.map((n) =>
              successful.has(n.id) ? { ...n, readAt: action === 'read' ? now : null } : n,
            ),
      );
      const unreadChanged = items.filter((n) => successful.has(n.id) && !n.readAt).length;
      const delta =
        action === 'unread'
          ? successful.size
          : action === 'restore'
            ? unreadChanged
            : filter === 'trash'
              ? 0
              : -unreadChanged;
      setUnreadCount((prev) => Math.max(0, prev + delta));
      if (removed || filter === 'unread') {
        const total = Math.max(0, listTotal + (filter === 'unread' ? delta : -successful.size));
        setListTotal(total);
        if (listTotal > page * NOTIFICATION_PAGE_SIZE && total < listTotal) refill.current = true;
        if (page > 1 && total <= (page - 1) * NOTIFICATION_PAGE_SIZE)
          setPage((p) => Math.max(1, p - 1));
      }
      if (removed && successful.size) {
        setInnerId(null);
        if (successful.size === items.length && !innerId) {
          clearSelection();
          requestAnimationFrame(() => activeTab.current?.focus());
        }
      }
      if (successful.size !== items.length) throw new Error();
      return true;
    } catch {
      const key =
        action === 'unread'
          ? 'markUnreadError'
          : action === 'read' || action === 'all'
            ? 'readError'
            : action + 'Error';
      setActionError(t('notifications.center.' + key));
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  const openTarget = async (n: NotificationDto) => {
    if (filter !== 'trash' && !n.readAt) await mutate([n], 'read');
    const path = await resolveNotificationTargetPath(n);
    onClose?.();
    navigate(path);
  };
  const fetchNotifications = useCallback(
    async (silent = false) => {
      if (writing.current) return;
      const id = ++request.current;
      if (!silent) setLoading(true);
      try {
        const res = await notificationService.getNotifications(
          filter === 'unread',
          page,
          NOTIFICATION_PAGE_SIZE,
          filter === 'trash',
        );
        if (id !== request.current) return;
        refill.current = false;
        setLoadError(null);
        setNotifications(res?.items || []);
        setListTotal(res?.totalCount || 0);
        setUnreadCount(res?.unreadCount || 0);
      } catch (err) {
        if (id === request.current)
          setLoadError((err as Error)?.message || t('notifications.center.loadError'));
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [filter, page, t],
  );

  useEffect(() => {
    refill.current = false;
    void fetchNotifications(false);
    return notificationHubService.subscribe(() => void fetchNotifications(true), setHubConnected);
  }, [fetchNotifications]);

  useEffect(() => {
    const intervalMs = hubConnected ? CONNECTED_POLL_INTERVAL_MS : DISCONNECTED_POLL_INTERVAL_MS;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        if (!hubConnected) notificationHubService.ensureConnected();
        void fetchNotifications(true);
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [fetchNotifications, hubConnected]);

  // Bối cảnh để thẻ thông báo nói rõ việc gì, ở đâu, hạn bao giờ (chuông góc trên chỉ hiện tiêu đề).
  const myWorkQuery = useQuery({
    queryKey: ['me', 'work'],
    queryFn: () => assignmentService.getMyWork(),
    staleTime: 30 * 1000,
  });
  const workspacesQuery = useQuery({
    queryKey: ['workspaces', 'mine'],
    queryFn: () => workspaceService.getMyWorkspaces(),
    staleTime: 5 * 60 * 1000,
  });
  const workIndex = useMemo(
    () => buildNotificationWorkIndex(myWorkQuery.data ?? []),
    [myWorkQuery.data],
  );
  const prioritized = useMemo(
    () => prioritizeNotifications(notifications, workIndex),
    [notifications, workIndex],
  );

  // Thông báo không khớp việc của tôi (vd. Producer/Editor nhận tin chương): tra chương và series.
  const chapterIds = useMemo(
    () => [
      ...new Set(
        prioritized
          .filter((p) => !p.work && p.notification.chapterId)
          .map((p) => p.notification.chapterId as string),
      ),
    ],
    [prioritized],
  );
  const chapterQueries = useQueries({
    queries: chapterIds.map((id) => ({
      queryKey: ['chapter', id, 'notificationContext'],
      queryFn: () => chapterService.getChapterById(id),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })),
  });
  const chapterById = useMemo(() => {
    const map = new Map<string, ChapterDto>();
    chapterIds.forEach((id, i) => {
      const data = chapterQueries[i]?.data as ChapterDto | null | undefined;
      if (data) map.set(id, data);
    });
    return map;
  }, [chapterIds, chapterQueries]);
  const seriesIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of prioritized) {
      if (p.work) continue;
      const sid =
        p.notification.seriesId ||
        (p.notification.chapterId ? chapterById.get(p.notification.chapterId)?.seriesId : null);
      if (sid) ids.add(sid);
    }
    return [...ids];
  }, [prioritized, chapterById]);
  const seriesQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'notificationContext'],
      queryFn: () => seriesService.getSeriesById(id),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })),
  });
  const seriesById = useMemo(() => {
    const map = new Map<string, { title: string; workspaceId: string }>();
    seriesIds.forEach((id, i) => {
      const data = seriesQueries[i]?.data;
      if (data) map.set(id, data);
    });
    return map;
  }, [seriesIds, seriesQueries]);
  const contextLoading =
    myWorkQuery.isPending ||
    chapterQueries.some((q) => q.isPending) ||
    seriesQueries.some((q) => q.isPending);

  const contextFor = (p: PrioritizedNotification): NotificationContext | undefined => {
    if (p.work) return p.work;
    const n = p.notification;
    const chapter = n.chapterId ? chapterById.get(n.chapterId) : undefined;
    const seriesId = n.seriesId || chapter?.seriesId;
    const series = seriesId ? seriesById.get(seriesId) : undefined;
    if (!chapter && !series) return undefined;
    return {
      workspaceName: series
        ? workspacesQuery.data?.find((w) => w.id === series.workspaceId)?.name
        : undefined,
      seriesTitle: series?.title,
      chapterNumber: chapter?.chapterNumber,
      chapterTitle: chapter?.title,
      releaseDate: chapter?.targetReleaseDate,
    };
  };

  const rows = useMemo(() => groupNotifications(prioritized), [prioritized]);
  const visibleRows = rows.filter(
    (row) =>
      filter !== 'unread' ||
      row.key === selectedKey ||
      row.items.some((p) => !p.notification.readAt),
  );
  const picked = visibleRows.find((row) => row.key === selectedKey);
  useEffect(() => {
    if (!picked && !busy && refill.current) {
      refill.current = false;
      void fetchNotifications(true);
    }
  }, [picked, busy, fetchNotifications]);
  const sectionOf = (row: NotificationGroup) =>
    filter === 'trash'
      ? 'trash'
      : row.items[0].completed
        ? 'completed'
        : PRIORITY_ORDER.find((priority) => row.items.some((item) => item.priority === priority))!;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ completed: true });
  const sections = (filter === 'trash' ? ['trash'] : [...PRIORITY_ORDER, 'completed'])
    .map((key) => ({ key, items: visibleRows.filter((row) => sectionOf(row) === key) }))
    .filter(({ items }) => items.length > 0);
  // Chưa chọn gì thì khung phải xem trước tin đầu danh sách; xem trước không đánh dấu đã đọc.
  const current = picked ?? sections.find(({ key }) => !collapsed[key])?.items[0];
  const selected =
    current?.items.length === 1
      ? current.items[0]
      : current?.items.find((p) => p.notification.id === innerId);
  const sectionLabel = (key: string) =>
    t(
      'notifications.center.' +
        (key === 'completed'
          ? 'completedGroup'
          : key === 'trash'
            ? 'trash'
            : 'priorityGroup.' + key),
    );
  /** Dòng bên trái hiện số lần ở ô riêng nên không ghép vào tiêu đề. */
  const titleFor = (row: NotificationGroup, inList = false) => {
    const count = row.items.length;
    const title = workNotificationCopy(row.items[0].notification, lang).title;
    if (count === 1 || (inList && !row.canon)) return title;
    return row.canon
      ? t('notifications.center.canon', { count })
      : t('notifications.center.repeat', { title, count });
  };
  const unread =
    current?.items.filter((p) => !p.notification.readAt).map((p) => p.notification) ?? [];
  const goBack = () => {
    if (innerId && current && current.items.length > 1) {
      setInnerId(null);
      return;
    }
    clearSelection();
    requestAnimationFrame(() => {
      if (trigger.current?.isConnected) trigger.current.focus();
      else activeTab.current?.focus();
    });
  };
  // Producer cần biết ngay ô nào kẹt và ai phụ trách: chỉ tra lưới của thông báo đang mở.
  const selectedChapterId = selected?.notification.chapterId ?? '';
  const selectedKind = selected && !selected.completed ? stuckKind(selected.notification) : null;
  const gridQuery = useQuery({
    queryKey: ['task-grid', selectedChapterId, 'notificationContext'],
    queryFn: () => assignmentService.getTaskGrid(selectedChapterId),
    enabled: selectedKind !== null,
    staleTime: 30 * 1000,
    retry: false,
  });
  const selectedSeriesId =
    selected?.notification.seriesId || chapterById.get(selectedChapterId)?.seriesId;
  const selectedWorkspaceId =
    selected?.work?.workspaceId ||
    (selectedSeriesId ? seriesById.get(selectedSeriesId)?.workspaceId : undefined) ||
    '';
  const membersQuery = useQuery({
    queryKey: ['workspace', selectedWorkspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(selectedWorkspaceId),
    enabled: selectedKind !== null && selectedWorkspaceId !== '',
    staleTime: 5 * 60 * 1000,
  });
  const withAssignee = (group: StuckCellGroup) => {
    const member = membersQuery.data?.find((m) => m.userId === group.assigneeUserId);
    return { ...group, assigneeName: member?.fullName || member?.email };
  };
  const stuckCells =
    selected && selectedKind && gridQuery.data
      ? findStuckCells(selected.notification, gridQuery.data).map(withAssignee)
      : [];
  const lot =
    selected && selectedKind === 'lot' && gridQuery.data
      ? findNotificationLot(selected.notification, gridQuery.data)
      : undefined;

  // Lời mời vào Studio: BE chưa sinh Notification cho lời mời nên lấy từ pending-invitations.
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [inviteBusyId, setInviteBusyId] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const ownInvitations = invitationsSlot === undefined;
  useEffect(() => {
    if (!ownInvitations) return;
    let active = true;
    workspaceService
      .getPendingInvitations()
      .then((list) => active && setInvitations(list || []))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [ownInvitations]);
  const respondInvitation = async (inv: PendingInvitation, accept: boolean) => {
    if (!accept) {
      const ok = await confirm({
        title: t('workspace.shelf.invitations.rejectConfirmTitle'),
        description: t('workspace.shelf.invitations.rejectConfirm', { name: inv.workspaceName }),
        confirmText: t('workspace.shelf.invitations.reject'),
        cancelText: t('workspace.shelf.cancel'),
        variant: 'warning',
      });
      if (!ok) return;
    }
    setInviteBusyId(inv.workspaceId);
    setInviteError(null);
    try {
      if (accept) await workspaceService.acceptInvitation(inv.workspaceId);
      else await workspaceService.rejectInvitation(inv.workspaceId);
      setInvitations((prev) => prev.filter((i) => i.workspaceId !== inv.workspaceId));
      if (accept) void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    } catch (err) {
      setInviteError((err as Error)?.message || t('workspace.shelf.invitations.error'));
    } finally {
      setInviteBusyId(null);
    }
  };
  const invitationRoleLabel = (role: string) => {
    const key = `workspace.shelf.role.${(normalizeWorkspaceRole(role) || 'member').toLowerCase()}`;
    const translated = t(key);
    return translated !== key ? translated : role;
  };
  return (
    <div className='mx-auto w-full max-w-7xl space-y-5 p-4 text-studio-ink sm:p-6 lg:p-8 v3:max-w-none'>
      <header className='flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-studio-line'>
        <h1 className='text-xl font-bold'>{t('notifications.title')}</h1>
        <div data-filter-tabs className='flex flex-wrap gap-4 text-sm'>
          {(['all', 'unread', 'trash'] as const).map((key) => (
            <button
              type='button'
              key={key}
              ref={filter === key ? activeTab : undefined}
              aria-pressed={filter === key}
              disabled={busy}
              data-testid={key === 'trash' ? 'notification-tab-trash' : undefined}
              className={cn(
                'focus-ring cursor-pointer min-h-12 border-b-2',
                filter === key
                  ? 'font-bold border-studio-ink'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink',
              )}
              onClick={() => {
                clearSelection();
                changeFilter(key);
              }}
            >
              {t(
                key === 'all'
                  ? 'notifications.tabAll'
                  : key === 'unread'
                    ? 'notifications.unreadTab'
                    : 'notifications.center.trash',
              )}
              {key === 'unread' && unreadCount > 0 && (
                <span className='ml-1 font-bold tabular-nums text-studio-accent-text'>
                  {unreadCount}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className='ml-auto flex flex-wrap items-center gap-1 py-1'>
          <Button
            size='icon'
            variant='ghost'
            className='rounded-none'
            disabled={busy || loading}
            title={t('notifications.refreshTooltip')}
            aria-label={t('notifications.refresh')}
            onClick={() => void fetchNotifications()}
          >
            <RefreshCw aria-hidden />
          </Button>
          <Button
            size='sm'
            variant='secondary'
            className='rounded-none'
            disabled={!unreadCount || busy || loading}
            onClick={() => void mutate([], 'all')}
          >
            {t('notifications.markAllAsRead')}
          </Button>
          {onClose && (
            <Button
              variant='ghost'
              size='icon'
              className='rounded-none'
              onClick={onClose}
              aria-label={t('common.actions.close')}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      </header>
      {!ownInvitations && invitationsSlot}
      {ownInvitations && invitations.length > 0 && (
        <PendingInvitations
          invitations={invitations}
          busyId={inviteBusyId}
          error={inviteError}
          t={t}
          roleLabel={invitationRoleLabel}
          timeAgo={(date) => formatRelativeTime(date)}
          onAccept={(inv) => void respondInvitation(inv, true)}
          onReject={(inv) => void respondInvitation(inv, false)}
        />
      )}

      {loadError && (
        <p role='alert' className='text-studio-danger'>
          {loadError}{' '}
          <button
            type='button'
            className='focus-ring underline'
            onClick={() => void fetchNotifications()}
          >
            {t('notifications.refresh')}
          </button>
        </p>
      )}
      {actionError && !picked && (
        <p role='alert' className='text-studio-danger'>
          {actionError}
        </p>
      )}
      {loading ? (
        <div role='status' className='flex items-center gap-2 text-sm'>
          <Spinner tone='muted' />
          {t('notifications.loading')}
        </div>
      ) : (
        <div className='grid grid-cols-1 border-2 border-studio-ink bg-studio-paper-pure lg:h-[calc(100dvh-12rem)] lg:min-h-[30rem] lg:grid-cols-2'>
          <div className={cn('flex min-h-0 min-w-0 flex-col', picked && 'max-lg:hidden')}>
            {/* relative: giữ nhãn sr-only trong vùng cuộn, không kéo dài cả trang. */}
            <div className='relative min-h-0 flex-1 lg:overflow-y-auto'>
              {!visibleRows.length && !loadError && (
                <p className='p-4 text-sm text-studio-ink-muted'>
                  {t(
                    filter === 'trash'
                      ? 'notifications.center.emptyTrash'
                      : filter === 'unread'
                        ? 'notifications.emptyUnread'
                        : 'notifications.emptyAll',
                  )}
                </p>
              )}
              {sections.map(({ key, items }) => {
                return (
                  <section key={key} aria-labelledby={`notif-group-${key}`}>
                    <h2
                      id={`notif-group-${key}`}
                      className='sticky top-0 z-10 bg-studio-paper-pure'
                    >
                      <button
                        type='button'
                        className='focus-ring flex w-full cursor-pointer items-center gap-2.5 !min-h-12 !bg-transparent border-b-2 border-studio-ink px-4 text-left font-bold'
                        aria-expanded={!collapsed[key]}
                        data-testid={`notification-priority-${key}`}
                        onClick={() => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))}
                      >
                        {sectionLabel(key)}{' '}
                        <span
                          className={cn(
                            'grid h-6 min-w-6 place-items-center border border-studio-ink px-1.5 text-xs font-bold tabular-nums',
                            key === 'urgent' && 'bg-studio-ink text-studio-paper-pure',
                          )}
                        >
                          {items.reduce((sum, row) => sum + row.items.length, 0)}
                        </span>
                        <ChevronRight
                          aria-hidden
                          className={cn('ml-auto size-4', !collapsed[key] && 'rotate-90')}
                        />
                      </button>
                    </h2>
                    {!collapsed[key] && (
                      <ul className='divide-y divide-studio-line border-b border-studio-line'>
                        {items.map((row) => {
                          const p = row.items[0];
                          return (
                            <li key={row.key}>
                              <NotificationListRow
                                notification={p.notification}
                                title={titleFor(row, true)}
                                context={contextFor(p)}
                                priority={p.priority}
                                completed={p.completed}
                                unread={row.items.some((item) => !item.notification.readAt)}
                                count={row.canon ? 1 : row.items.length}
                                selected={row === current}
                                onSelect={(event) => {
                                  if (busy) return;
                                  trigger.current = event.currentTarget;
                                  setActionError(null);
                                  setSelectedKey(row.key);
                                  setInnerId(null);
                                  if (
                                    filter !== 'trash' &&
                                    row.items.length === 1 &&
                                    !p.notification.readAt
                                  )
                                    void mutate([p.notification], 'read');
                                }}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
            {listTotal > NOTIFICATION_PAGE_SIZE && (
              <Pagination
                compact
                page={page}
                totalPages={Math.ceil(listTotal / NOTIFICATION_PAGE_SIZE)}
                onPageChange={(next) => {
                  clearSelection();
                  setPage(next);
                }}
                disabled={busy}
                className='min-h-16 shrink-0 border-t border-studio-ink px-4 py-2'
              />
            )}
          </div>
          <div
            key={current?.key}
            ref={pane}
            tabIndex={-1}
            className={cn(
              'focus-ring flex min-h-0 min-w-0 flex-col text-sm [overflow-wrap:anywhere] lg:border-l-2 lg:border-studio-ink',
              !picked && 'max-lg:hidden',
            )}
          >
            {actionError && picked && (
              <p role='alert' className='px-4 pt-3 text-studio-danger'>
                {actionError}
              </p>
            )}
            {current && (
              <button
                type='button'
                className={cn(
                  'focus-ring flex min-h-11 shrink-0 cursor-pointer items-center gap-1 border-b border-studio-line px-4 text-sm font-semibold',
                  (!innerId || current.items.length === 1) && 'lg:hidden',
                )}
                onClick={goBack}
              >
                <ArrowLeft aria-hidden className='size-4' />
                {t('notifications.center.backToList')}
              </button>
            )}
            {current && selected ? (
              <NotificationDetailPane
                key={selected.notification.id}
                notification={selected.notification}
                urgent={selected.priority === 'urgent' && !selected.completed}
                copy={workNotificationCopy(selected.notification, lang)}
                section={sectionLabel(sectionOf(current))}
                context={contextFor(selected)}
                contextLoading={contextLoading}
                stuckCells={stuckCells}
                stuckKind={selectedKind}
                lot={lot && withAssignee(lot)}
                completed={selected.completed}
                trashed={filter === 'trash'}
                busy={busy}
                onOpen={() => void openTarget(selected.notification)}
                onMarkUnread={() => void mutate([selected.notification], 'unread')}
                onTrash={() => void mutate([selected.notification], 'trash')}
                onRestore={() => void mutate([selected.notification], 'restore')}
              />
            ) : current ? (
              <NotificationPaneFrame
                id={current.items[0].notification.id}
                type={String(current.items[0].notification.type)}
                urgent={sectionOf(current) === 'urgent'}
                section={sectionLabel(sectionOf(current))}
                createdAt={current.items[0].notification.createdAt}
                title={titleFor(current)}
                footer={
                  <>
                    {filter !== 'trash' && unread.length > 0 && (
                      <Button
                        className='rounded-none !whitespace-normal h-auto min-h-9'
                        size='sm'
                        disabled={busy}
                        onClick={() => void mutate(unread, 'read')}
                      >
                        {t('notifications.center.readGroup', { count: unread.length })}
                      </Button>
                    )}
                    <Button
                      variant='ghost'
                      className='rounded-none !whitespace-normal h-auto min-h-9'
                      size='sm'
                      disabled={busy}
                      onClick={() =>
                        void mutate(
                          current.items.map((p) => p.notification),
                          filter === 'trash' ? 'restore' : 'trash',
                        )
                      }
                    >
                      {t(
                        filter === 'trash'
                          ? 'notifications.center.restoreGroup'
                          : 'notifications.center.trashGroup',
                        { count: current.items.length },
                      )}
                    </Button>
                  </>
                }
              >
                <ul className='divide-y divide-studio-line border border-studio-line-strong'>
                  {current.items.map(({ notification: n }) => {
                    const copy = workNotificationCopy(n, lang);
                    return (
                      <li key={n.id} className='flex items-center gap-2 pl-3'>
                        <button
                          type='button'
                          className='focus-ring min-w-0 flex-1 cursor-pointer py-2 text-left min-h-[60px]'
                          disabled={busy}
                          data-testid={`notification-open-${n.id}`}
                          onClick={() => void openTarget(n)}
                        >
                          <span className={cn('block', !n.readAt && 'font-bold')}>
                            {copy.title}
                          </span>
                          {current.items.some((p) => p.notification.message !== n.message) && (
                            <span className='block'>{copy.message}</span>
                          )}
                          <span className='block text-xs text-studio-ink-muted'>
                            {formatDateTime(n.createdAt)} ·{' '}
                            {t(n.readAt ? 'notifications.center.read' : 'notifications.unreadTab')}
                          </span>
                        </button>
                        <button
                          type='button'
                          className='focus-ring cursor-pointer p-2'
                          disabled={busy}
                          aria-label={t('notifications.center.preview', { title: copy.title })}
                          onClick={() => {
                            setSelectedKey(current.key);
                            setInnerId(n.id);
                            if (filter !== 'trash' && !n.readAt) void mutate([n], 'read');
                          }}
                        >
                          <ChevronRight aria-hidden className='size-4' />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </NotificationPaneFrame>
            ) : (
              <p className='p-4 text-studio-ink-muted'>{t('notifications.center.selectHint')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
