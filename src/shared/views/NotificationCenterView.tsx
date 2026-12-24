import { workNotificationCopy } from '@/shared/lib/workDisplay';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Alert, Button, Pagination } from '@/shared/ui';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  X,
  CheckCheck,
  RefreshCw,
  Clock,
  Layers,
  Sparkles,
  Inbox,
  Filter,
  Palette,
  Trash2,
} from 'lucide-react';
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
  findLotStageName,
  findStuckCells,
  stuckKind,
  prioritizeNotifications,
  type NotificationPriority,
  type PrioritizedNotification,
} from '@/shared/lib/notificationDetails';
import {
  NotificationDetailPane,
  NotificationListRow,
  type NotificationContext,
  type NotificationTypeStyle,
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
import { CountChip } from '@/shared/ui/CountChip';

interface NotificationCenterViewProps {
  onClose?: () => void;
  /**
   * Màn bọc ngoài tự hiện lời mời vào Studio (vd. Reader: nhận lời mời phải đổi phiên và sang màn chào).
   * Truyền vào thì thay khối lời mời có sẵn và không tải lại danh sách lời mời; `null` là không có lời mời.
   */
  invitationsSlot?: React.ReactNode;
}

const TYPE_CONFIG: Record<
  string,
  { labelKey: string; icon: React.ComponentType<{ className?: string }>; color: string; bg: string }
> = {
  AssignmentAssigned: {
    labelKey: 'notifications.types.AssignmentAssigned',
    icon: Layers,
    color: 'text-blue-600',
    bg: 'bg-blue-50 border-blue-200',
  },
  AssignmentUnassigned: {
    labelKey: 'notifications.types.AssignmentUnassigned',
    icon: AlertTriangle,
    color: 'text-studio-ink-muted',
    bg: 'bg-studio-paper-warm border-studio-line-soft',
  },
  AssignmentUpdated: {
    labelKey: 'notifications.types.AssignmentUpdated',
    icon: RefreshCw,
    color: 'text-sky-600',
    bg: 'bg-sky-50 border-sky-200',
  },
  AssignmentSubmitted: {
    labelKey: 'notifications.types.AssignmentSubmitted',
    icon: Clock,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  AssignmentApproved: {
    labelKey: 'notifications.types.AssignmentApproved',
    icon: CheckCircle2,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50 border-emerald-200',
  },
  AssignmentChangesRequested: {
    labelKey: 'notifications.types.AssignmentChangesRequested',
    icon: AlertTriangle,
    color: 'text-rose-600',
    bg: 'bg-rose-50 border-rose-200',
  },
  AssignmentReady: {
    labelKey: 'workspace.notifications.assignmentReady',
    icon: CheckCircle2,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50 border-emerald-200',
  },
  ChangeRequestResolved: {
    labelKey: 'notifications.types.ChangeRequestResolved',
    icon: CheckCircle2,
    color: 'text-teal-600',
    bg: 'bg-teal-50 border-teal-200',
  },
  ChangeRequestReopened: {
    labelKey: 'notifications.types.ChangeRequestReopened',
    icon: AlertTriangle,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  ChapterReadyForPublication: {
    labelKey: 'notifications.types.ChapterReadyForPublication',
    icon: Sparkles,
    color: 'text-purple-600',
    bg: 'bg-purple-50 border-purple-200',
  },
  ChapterReopened: {
    labelKey: 'notifications.types.ChapterReopened',
    icon: AlertTriangle,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  ChapterPublished: {
    labelKey: 'notifications.types.ChapterPublished',
    icon: Sparkles,
    color: 'text-purple-600',
    bg: 'bg-purple-50 border-purple-200',
  },
  AssignmentDueSoon: {
    labelKey: 'notifications.types.AssignmentDueSoon',
    icon: Clock,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  AssignmentOverdue: {
    labelKey: 'notifications.types.AssignmentOverdue',
    icon: AlertTriangle,
    color: 'text-rose-600',
    bg: 'bg-rose-50 border-rose-200',
  },
  ChangeRequestDueSoon: {
    labelKey: 'notifications.types.ChangeRequestDueSoon',
    icon: Clock,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  ChangeRequestOverdue: {
    labelKey: 'notifications.types.ChangeRequestOverdue',
    icon: AlertTriangle,
    color: 'text-rose-600',
    bg: 'bg-rose-50 border-rose-200',
  },
  ConceptCommentAdded: {
    labelKey: 'notifications.types.ConceptCommentAdded',
    icon: Bell,
    color: 'text-sky-600',
    bg: 'bg-sky-50 border-sky-200',
  },
  ConceptCommentReplied: {
    labelKey: 'notifications.types.ConceptCommentReplied',
    icon: Bell,
    color: 'text-sky-600',
    bg: 'bg-sky-50 border-sky-200',
  },
  BibleConceptSubmitted: {
    labelKey: 'notifications.types.BibleConceptSubmitted',
    icon: Clock,
    color: 'text-orange-600',
    bg: 'bg-orange-50 border-orange-200',
  },
  BibleConceptReworkRequested: {
    labelKey: 'notifications.types.BibleConceptReworkRequested',
    icon: AlertTriangle,
    color: 'text-rose-600',
    bg: 'bg-rose-50 border-rose-200',
  },
  BibleCanonLocked: {
    labelKey: 'notifications.types.BibleCanonLocked',
    icon: CheckCircle2,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50 border-emerald-200',
  },
  BibleDesignAssigned: {
    labelKey: 'notifications.types.BibleDesignAssigned',
    icon: Palette,
    color: 'text-violet-600',
    bg: 'bg-violet-50 border-violet-200',
  },
  ReworkLoopWarning: {
    labelKey: 'notifications.types.ReworkLoopWarning',
    icon: AlertTriangle,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  BibleChangeAffectsChapters: {
    labelKey: 'notifications.types.BibleChangeAffectsChapters',
    icon: AlertTriangle,
    color: 'text-amber-700',
    bg: 'bg-amber-50 border-amber-200',
  },
  AiImageQuotaWarning: {
    labelKey: 'notifications.types.AiImageQuotaWarning',
    icon: AlertTriangle,
    color: 'text-amber-600',
    bg: 'bg-amber-50 border-amber-200',
  },
  CollaborationProposed: {
    labelKey: 'notifications.types.CollaborationProposed',
    icon: Bell,
    color: 'text-studio-accent-text',
    bg: 'bg-studio-accent-soft border-studio-line-soft',
  },
  CollaborationAccepted: {
    labelKey: 'notifications.types.CollaborationAccepted',
    icon: CheckCircle2,
    color: 'text-studio-ink-muted',
    bg: 'bg-studio-hover border-studio-line-soft',
  },
  CollaborationDeclined: {
    labelKey: 'notifications.types.CollaborationDeclined',
    icon: Bell,
    color: 'text-studio-ink-muted',
    bg: 'bg-studio-hover border-studio-line-soft',
  },
};

const PRIORITY_TILE: Record<
  NotificationPriority,
  { icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  urgent: { icon: AlertTriangle, tone: 'text-rose-700' },
  action: { icon: Clock, tone: 'text-amber-700' },
  info: { icon: CheckCircle2, tone: 'text-studio-ink-muted' },
};

const NOTIFICATION_PAGE_SIZE = 20;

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
  const [totalCount, setTotalCount] = useState<number>(0);
  const [trashCount, setTrashCount] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'trash'>('all');
  const [page, setPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const changeFilter = (next: 'all' | 'unread' | 'trash') => {
    setFilter(next);
    setPage(1);
  };
  const [markingAll, setMarkingAll] = useState<boolean>(false);
  const [hubConnected, setHubConnected] = useState<boolean>(() =>
    notificationHubService.isConnected(),
  );

  const fetchNotifications = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await notificationService.getNotifications(
          filter === 'unread',
          page,
          NOTIFICATION_PAGE_SIZE,
          filter === 'trash',
        );
        setNotifications(res?.items || []);
        setListTotal(res?.totalCount || 0);
        setUnreadCount(res?.unreadCount || 0);
        if (filter === 'trash') setTrashCount(res?.totalCount || 0);
        else setTotalCount(res?.totalCount || 0);
      } catch (err) {
        console.warn('Lỗi khi tải thông báo từ API:', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filter, page],
  );

  useEffect(() => {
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

  // Kiểu hộp thư: chọn một thông báo thì mở ở khung phải và coi như đã đọc.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const handleSelect = async (n: NotificationDto) => {
    setSelectedId(n.id);
    if (n.readAt) return;
    const marked = await notificationService.markAsRead(n.id);
    if (marked > 0) {
      const now = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, readAt: now } : item)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await notificationService.markAllAsRead();
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((item) => ({ ...item, readAt: item.readAt || now })));
      setUnreadCount(0);
    } catch (err) {
      console.warn('Lỗi khi đánh dấu đọc tất cả:', err);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleMarkUnread = async (n: NotificationDto) => {
    setActionError(null);
    try {
      await notificationService.markAsUnread(n.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, readAt: null } : item)),
      );
      setUnreadCount((prev) => prev + 1);
    } catch {
      setActionError(t('notifications.center.markUnreadError'));
    }
  };

  // Thùng rác: xoá mềm phía BE, khôi phục được. Bỏ khỏi danh sách đang xem ngay khi API thành công.
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const handleTrash = async (n: NotificationDto, restore: boolean) => {
    setTrashBusyId(n.id);
    setActionError(null);
    try {
      if (restore) await notificationService.restore(n.id);
      else await notificationService.moveToTrash(n.id);
      setNotifications((prev) => prev.filter((item) => item.id !== n.id));
      setSelectedId(null);
      const delta = restore ? -1 : 1;
      setTrashCount((prev) => (prev === null ? prev : Math.max(0, prev + delta)));
      setTotalCount((prev) => Math.max(0, prev - delta));
      if (!n.readAt) setUnreadCount((prev) => Math.max(0, prev - delta));
    } catch {
      setActionError(
        t(restore ? 'notifications.center.restoreError' : 'notifications.center.trashError'),
      );
    } finally {
      setTrashBusyId(null);
    }
  };

  const handleItemClick = async (n: NotificationDto) => {
    if (!n.readAt) {
      await notificationService.markAsRead(n.id);
      const now = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, readAt: now } : item)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }

    if (onClose) {
      onClose();
    }

    navigate(await resolveNotificationTargetPath(n));
  };

  const displayedNotifications = useMemo(() => {
    if (filter === 'unread') {
      // Thông báo đang mở vừa được đánh dấu đọc vẫn ở lại danh sách tới lần tải sau.
      return notifications.filter((n) => !n.readAt || n.id === selectedId);
    }
    return notifications;
  }, [notifications, filter, selectedId]);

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
    () => prioritizeNotifications(displayedNotifications, workIndex),
    [displayedNotifications, workIndex],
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

  const [priorityFilter, setPriorityFilter] = useState<NotificationPriority | 'all' | 'completed'>(
    'all',
  );
  const selected = prioritized.find((p) => p.notification.id === selectedId);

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
  const stuckCells =
    selected && selectedKind && gridQuery.data
      ? findStuckCells(selected.notification, gridQuery.data).map((group) => {
          const member = membersQuery.data?.find((m) => m.userId === group.assigneeUserId);
          return { ...group, assigneeName: member?.fullName || member?.email };
        })
      : [];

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
  const priorityCounts = useMemo(() => {
    const counts: Record<NotificationPriority, { total: number; unread: number }> = {
      urgent: { total: 0, unread: 0 },
      action: { total: 0, unread: 0 },
      info: { total: 0, unread: 0 },
    };
    for (const p of prioritized) {
      if (p.completed) continue;
      counts[p.priority].total += 1;
      if (!p.notification.readAt) counts[p.priority].unread += 1;
    }
    return counts;
  }, [prioritized]);
  // Nhóm theo mức ưu tiên; việc đã hoàn thành gom riêng ở cuối. Thùng rác là một danh sách phẳng.
  const groups: { key: string; label: string; tone: string; items: PrioritizedNotification[] }[] =
    filter === 'trash'
      ? [
          {
            key: 'trash',
            label: t('notifications.center.trash'),
            tone: 'text-studio-ink-muted',
            items: prioritized,
          },
        ]
      : [
          ...PRIORITY_ORDER.filter((p) => priorityFilter === 'all' || p === priorityFilter).map(
            (priority) => ({
              key: priority,
              label: t(`notifications.center.priorityGroup.${priority}`),
              tone: PRIORITY_TILE[priority].tone,
              items: prioritized.filter((p) => !p.completed && p.priority === priority),
            }),
          ),
          {
            key: 'completed',
            label: t('notifications.center.completedGroup'),
            tone: 'text-emerald-700',
            items:
              priorityFilter === 'all' || priorityFilter === 'completed'
                ? prioritized.filter((p) => p.completed)
                : [],
          },
        ];
  const completedCount = prioritized.filter((p) => p.completed).length;
  const visibleGroups = groups.filter((g) => g.items.length > 0);

  const typeStyleFor = (n: NotificationDto): NotificationTypeStyle => {
    const config = TYPE_CONFIG[String(n.type)] || {
      labelKey: 'notifications.types.default',
      icon: Bell,
      color: 'text-studio-ink-subtle',
      bg: 'bg-[#F1EEE8] border-studio-line',
    };
    return { label: t(config.labelKey), icon: config.icon, color: config.color, bg: config.bg };
  };

  return (
    <div className='w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-5 v3:max-w-none animate-in fade-in duration-150'>
      {/* Editorial Header */}
      <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-studio-line v3:border-studio-ink'>
        <div>
          <div className='flex items-center gap-3'>
            <div className='w-10 h-10 rounded-xl bg-studio-accent-soft border border-studio-accent/30 flex items-center justify-center text-studio-accent shrink-0 v3:hidden'>
              <Bell className='w-5 h-5' />
            </div>
            <div>
              <div className='flex items-center gap-2.5'>
                <h1 className='text-2xl font-serif font-bold text-studio-ink tracking-tight v3:text-3xl'>
                  {t('notifications.title')}
                </h1>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className='flex items-center gap-2 self-start sm:self-auto'>
          <Button
            size='icon'
            radius='xl'
            variant='ghost'
            className='rounded-[6px]'
            onClick={() => void fetchNotifications()}
            disabled={loading}
            title={t('notifications.refreshTooltip')}
            aria-label={t('notifications.refresh')}
          >
            <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden='true' />
          </Button>
          <Button
            size='sm'
            radius='xl'
            className='min-h-9 rounded-[6px]'
            onClick={() => void handleMarkAllAsRead()}
            disabled={unreadCount === 0 || markingAll}
            leadingIcon={<CheckCheck aria-hidden='true' />}
          >
            {t('notifications.markAllAsRead')}
          </Button>
          {onClose && (
            <button
              type='button'
              onClick={onClose}
              aria-label={t('common.actions.close')}
              className='p-2 rounded-lg hover:bg-[#EFECE6] border border-transparent hover:border-studio-line text-studio-ink-muted hover:text-studio-ink transition-colors cursor-pointer'
            >
              <X className='w-5 h-5' />
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        data-filter-tabs
        className='flex items-center gap-2 border-b border-[#E7E2D9] v3:border-studio-line pb-1 text-xs'
      >
        <button
          type='button'
          aria-pressed={filter === 'all'}
          onClick={() => {
            changeFilter('all');
            setPriorityFilter('all');
          }}
          className={`px-3 py-1.5 rounded-[6px] font-medium transition-colors cursor-pointer ${
            filter === 'all'
              ? 'bg-[#1C1917] text-[#FCFBF8] v3:bg-studio-accent-soft v3:text-studio-accent-text'
              : 'text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
          }`}
        >
          {t('notifications.allCount', { count: totalCount })}
        </button>
        <button
          type='button'
          aria-pressed={filter === 'unread'}
          onClick={() => changeFilter('unread')}
          className={`px-3 py-1.5 rounded-[6px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            filter === 'unread'
              ? 'bg-[#1C1917] text-[#FCFBF8] v3:bg-studio-accent-soft v3:text-studio-accent-text'
              : 'text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
          }`}
        >
          <span>{t('notifications.unreadTab')}</span>
          {unreadCount > 0 && <CountChip className='tabular-nums'>{unreadCount}</CountChip>}
        </button>
        <button
          type='button'
          onClick={() => {
            changeFilter('trash');
            setSelectedId(null);
          }}
          aria-pressed={filter === 'trash'}
          data-testid='notification-tab-trash'
          className={`ml-auto px-3 py-1.5 rounded-[6px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            filter === 'trash'
              ? 'bg-[#1C1917] text-[#FCFBF8] v3:bg-studio-accent-soft v3:text-studio-accent-text'
              : 'text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
          }`}
        >
          <Trash2 className='size-3.5' aria-hidden='true' />
          <span>{t('notifications.center.trash')}</span>
          {trashCount !== null && trashCount > 0 && (
            <span className='tabular-nums text-studio-ink-subtle'>{trashCount}</span>
          )}
        </button>
      </div>

      {/* Lời mời vào Studio: ngăn riêng nổi bật trên cùng, nhận/từ chối ngay tại đây. */}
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

      {actionError && <Alert tone='danger'>{actionError}</Alert>}

      {/* Mức ưu tiên dạng chip gọn; bấm để chỉ xem mức đó. */}
      {!loading && filter !== 'trash' && prioritized.length > 0 && (
        <div
          className='flex flex-wrap gap-2'
          role='group'
          aria-label={t('notifications.center.priorityFilter')}
        >
          {PRIORITY_ORDER.map((priority) => {
            const TileIcon = PRIORITY_TILE[priority].icon;
            const active = priorityFilter === priority;
            return (
              <button
                key={priority}
                type='button'
                aria-pressed={active}
                data-testid={`notification-priority-${priority}`}
                onClick={() => setPriorityFilter(active ? 'all' : priority)}
                className={`focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-studio-ink bg-studio-hover'
                    : priority === 'urgent' && priorityCounts.urgent.total > 0
                      ? 'border-rose-200 bg-rose-50/60 hover:border-rose-300'
                      : 'border-studio-line bg-studio-paper-card hover:bg-studio-hover'
                }`}
              >
                <TileIcon className={`size-3.5 ${PRIORITY_TILE[priority].tone}`} />
                <span className='text-studio-ink'>
                  {t(`notifications.center.priorityGroup.${priority}`)}
                </span>
                <span className={`tabular-nums ${PRIORITY_TILE[priority].tone}`}>
                  {priorityCounts[priority].total}
                </span>
                {priorityCounts[priority].unread > 0 && (
                  <span className='font-normal text-studio-ink-subtle'>
                    (
                    {t('notifications.center.newCount', { count: priorityCounts[priority].unread })}
                    )
                  </span>
                )}
              </button>
            );
          })}
          <button
            type='button'
            aria-pressed={priorityFilter === 'completed'}
            data-testid='notification-priority-completed'
            onClick={() => setPriorityFilter(priorityFilter === 'completed' ? 'all' : 'completed')}
            className={`focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
              priorityFilter === 'completed'
                ? 'border-studio-ink bg-studio-hover'
                : 'border-studio-line bg-studio-paper-card hover:bg-studio-hover'
            }`}
          >
            <CheckCircle2 className='size-3.5 text-emerald-700' />
            <span className='text-studio-ink'>{t('notifications.center.completedGroup')}</span>
            <span className='tabular-nums text-emerald-700'>{completedCount}</span>
          </button>
        </div>
      )}

      {/* Kiểu hộp thư: danh sách bên trái, chi tiết bên phải (màn hẹp: chi tiết thay danh sách). */}
      {loading ? (
        <div className='py-6 text-center text-studio-ink-subtle flex flex-col items-center justify-center gap-3'>
          <Spinner size='lg' tone='brand' />
          <span className='text-sm font-medium text-studio-ink-muted'>
            {t('notifications.loading')}
          </span>
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className='py-6 text-center text-studio-ink-subtle flex flex-col items-center justify-center gap-3'>
          <div className='w-14 h-14 rounded-2xl bg-studio-paper flex items-center justify-center text-studio-ink-faint'>
            <Inbox className='w-7 h-7' />
          </div>
          <div className='space-y-1'>
            <h3 className='text-base font-semibold text-studio-ink'>
              {filter === 'unread'
                ? t('notifications.emptyUnread')
                : filter === 'trash'
                  ? t('notifications.center.emptyTrash')
                  : t('notifications.emptyAll')}
            </h3>
          </div>
        </div>
      ) : (
        <div className='grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]'>
          <div className={selected ? 'max-lg:hidden' : undefined}>
            {visibleGroups.map((group) => (
              <section key={group.key} aria-labelledby={`notif-group-${group.key}`}>
                <h2
                  id={`notif-group-${group.key}`}
                  className={`flex items-center gap-2 border-b border-studio-line-soft bg-studio-paper-warm px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${group.tone}`}
                >
                  {group.key === 'completed' && (
                    <CheckCircle2 className='size-3.5' aria-hidden='true' />
                  )}
                  {group.key === 'trash' && <Trash2 className='size-3.5' aria-hidden='true' />}
                  {group.label}
                  <span className='font-normal tabular-nums text-studio-ink-subtle'>
                    {group.items.length}
                  </span>
                </h2>
                <ul className='divide-y divide-studio-line-soft'>
                  {group.items.map((p) => (
                    <li key={p.notification.id}>
                      <NotificationListRow
                        notification={p.notification}
                        title={workNotificationCopy(p.notification, lang).title}
                        priority={p.priority}
                        typeStyle={typeStyleFor(p.notification)}
                        context={contextFor(p)}
                        completed={p.completed}
                        selected={p.notification.id === selectedId}
                        onSelect={() => void handleSelect(p.notification)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {listTotal > NOTIFICATION_PAGE_SIZE && (
              <Pagination
                compact
                page={page}
                totalPages={Math.ceil(listTotal / NOTIFICATION_PAGE_SIZE)}
                onPageChange={setPage}
                disabled={loading}
                className='border-t border-studio-line-soft px-3 py-2'
              />
            )}
          </div>

          <div className={`lg:sticky lg:top-4 ${selected ? '' : 'max-lg:hidden'}`}>
            {selected ? (
              <NotificationDetailPane
                key={selected.notification.id}
                notification={selected.notification}
                copy={workNotificationCopy(selected.notification, lang)}
                priority={selected.priority}
                typeStyle={typeStyleFor(selected.notification)}
                context={contextFor(selected)}
                contextLoading={contextLoading}
                stuckCells={stuckCells}
                stuckKind={selectedKind}
                lotStage={gridQuery.data && findLotStageName(selected.notification, gridQuery.data)}
                completed={selected.completed}
                trashed={filter === 'trash'}
                busy={trashBusyId === selected.notification.id}
                onOpen={() => void handleItemClick(selected.notification)}
                onMarkUnread={() => void handleMarkUnread(selected.notification)}
                onTrash={() => void handleTrash(selected.notification, false)}
                onRestore={() => void handleTrash(selected.notification, true)}
                onBack={() => setSelectedId(null)}
              />
            ) : (
              <div className='flex min-h-72 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-studio-line bg-studio-paper-card/60 p-8 text-center'>
                <Inbox className='size-8 text-studio-ink-faint' aria-hidden='true' />
                <p className='text-sm font-semibold text-studio-ink'>
                  {t('notifications.center.selectHint')}
                </p>
                <p className='max-w-xs text-xs text-studio-ink-subtle'>
                  {t('notifications.center.selectHintDesc')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
