import { workNotificationCopy } from '@/shared/lib/workDisplay';
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { notificationService } from '@/services/notification.service';
import {
  CONNECTED_POLL_INTERVAL_MS,
  DISCONNECTED_POLL_INTERVAL_MS,
  notificationHubService,
} from '@/services/notificationHub.service';
import { workspaceService } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { IconButton } from '@/shared/ui/Button';
import { CountChip } from '@/shared/ui/CountChip';
import { Popover } from '@/shared/ui/Popover';
import type { NotificationDto } from '@/types';
import { formatRelativeTime } from './collaborationRules';
import { getNotificationBadge, resolveNotificationTargetPath } from './notificationBadge';

interface NotificationBellProps {
  /** Chu kỳ polling dự phòng khi mất kết nối SignalR. Mặc định 30 giây. */
  pollIntervalMs?: number;
  /** Chu kỳ polling dự phòng khi SignalR đang kết nối. Mặc định 90 giây (60–120s). */
  connectedPollIntervalMs?: number;
}

const KNOWN_NOTIFICATION_TYPES = new Set<string>([
  'AssignmentAssigned',
  'AssignmentUnassigned',
  'AssignmentUpdated',
  'AssignmentSubmitted',
  'AssignmentApproved',
  'AssignmentChangesRequested',
  'ChangeRequestResolved',
  'ChangeRequestReopened',
  'ChangeRequestObjected',
  'ChapterReadyForPublication',
  'ChapterReopened',
  'ChapterPublished',
  'AssignmentDueSoon',
  'AssignmentOverdue',
  'ChangeRequestDueSoon',
  'ChangeRequestOverdue',
  'AssignmentReady',
  'ExportCompleted',
  'ExportFailed',
  'ChapterHandedOff',
  'EditionSentBack',
  'ScriptCommentAdded',
  'PageCommentAdded',
  'PageCommentResolved',
  'PageCommentReopened',
  'ConceptCommentAdded',
  'ConceptCommentReplied',
  'BibleConceptSubmitted',
  'BibleConceptReworkRequested',
  'BibleCanonLocked',
  'BibleDesignAssigned',
  'ReworkLoopWarning',
  'BibleChangeAffectsChapters',
  'AiRunCompleted',
  'AiRunFailed',
  'AiRunWaitingForHuman',
  'CollaborationProposed',
  'CollaborationDeclined',
  'CollaborationAccepted',
]);

type PendingInvitation = Awaited<ReturnType<typeof workspaceService.getPendingInvitations>>[number];

const tabClass =
  'h-7 shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-transparent px-2.5 text-xs font-semibold text-studio-ink-subtle transition-colors hover:bg-studio-paper hover:text-studio-ink focus-ring aria-selected:border-studio-accent-border aria-selected:bg-studio-accent-soft aria-selected:font-bold aria-selected:text-studio-accent-text';

const rowClass =
  'relative flex w-full cursor-pointer gap-2.5 rounded-lg py-2.5 pl-2.5 pr-6 text-left transition-colors hover:bg-studio-hover focus-ring';

const iconClass = 'grid size-8 shrink-0 place-items-center rounded-full border';

function UnreadDot() {
  return (
    <span
      aria-hidden='true'
      className='absolute right-2.5 top-4 size-2 rounded-full bg-studio-accent'
    />
  );
}

/**
 * Chuông thông báo (UC-14). Nghe SignalR `/api/hubs/notifications` (sự kiện NotificationsChanged)
 * và giữ polling dự phòng thích ứng.
 */
export const NotificationBell: React.FC<NotificationBellProps> = ({
  pollIntervalMs = DISCONNECTED_POLL_INTERVAL_MS,
  connectedPollIntervalMs = CONNECTED_POLL_INTERVAL_MS,
}) => {
  const { t, lang } = useTranslation('collaboration');
  const navigate = useNavigate();

  const [items, setItems] = useState<NotificationDto[]>([]);
  // Lời mời vào Studio đang chờ: BE chưa sinh Notification cho lời mời nên lấy từ pending-invitations
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeTab, setActiveTab] = useState<'all' | 'unread'>('all');
  const [hubConnected, setHubConnected] = useState<boolean>(() =>
    notificationHubService.isConnected(),
  );

  const refresh = useCallback(async () => {
    try {
      const [res, pending] = await Promise.all([
        notificationService.getNotifications(false, 1, 20),
        workspaceService.getPendingInvitations().catch(() => [] as PendingInvitation[]),
      ]);
      setItems(res?.items ?? []);
      setInvitations(pending ?? []);
      setUnreadCount((res?.unreadCount ?? 0) + (pending?.length ?? 0));
    } catch {
      // Bỏ qua lỗi polling mạng ngầm
    }
  }, []);

  useEffect(() => {
    void refresh();
    return notificationHubService.subscribe(() => void refresh(), setHubConnected);
  }, [refresh]);

  useEffect(() => {
    const intervalMs = hubConnected ? connectedPollIntervalMs : pollIntervalMs;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        if (!hubConnected) notificationHubService.ensureConnected();
        void refresh();
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [refresh, hubConnected, pollIntervalMs, connectedPollIntervalMs]);

  const handleItemClick = async (n: NotificationDto, close: () => void) => {
    if (!n.readAt) {
      const marked = await notificationService.markAsRead(n.id);
      if (marked > 0) {
        setItems((prev) =>
          prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    }
    close();
    navigate(await resolveNotificationTargetPath(n));
  };

  const handleReadAll = async () => {
    await notificationService.markAllAsRead();
    const now = new Date().toISOString();
    setItems((prev) => prev.map((x) => (x.readAt ? x : { ...x, readAt: now })));
    // Lời mời chỉ hết "chưa đọc" khi người dùng chấp nhận hoặc từ chối
    setUnreadCount(invitations.length);
  };

  const filteredItems = items.filter((n) => activeTab === 'all' || !n.readAt);

  return (
    <Popover
      placement='bottom-end'
      offset={8}
      role='region'
      aria-label={t('notificationBell.listAria')}
      className='flex w-[360px] flex-col'
      onOpenChange={(open) => {
        if (open) void refresh();
      }}
      trigger={(props) => (
        <IconButton
          {...props}
          variant='secondary'
          size='md'
          className='relative rounded-full'
          aria-label={
            unreadCount > 0
              ? t('notifications.bellAriaUnread', { count: unreadCount })
              : t('notifications.bellAria')
          }
          data-testid='notification-bell'
          icon={
            <>
              <Bell className='size-4' aria-hidden='true' />
              {unreadCount > 0 && (
                <CountChip
                  data-testid='notification-badge'
                  aria-hidden='true'
                  className='absolute -right-1.5 -top-1.5 h-5 min-w-5 bg-[var(--studio-action)] px-1 py-0 font-mono font-bold tabular-nums text-[color:var(--studio-accent-ink)]'
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </CountChip>
              )}
            </>
          }
        />
      )}
    >
      {({ close }) => (
        <>
          <div className='flex items-center gap-1.5 border-b border-studio-line-soft bg-studio-paper-warm px-3 py-2.5'>
            <div
              className='flex items-center gap-1.5'
              role='tablist'
              aria-label={t('notificationBell.typeAria')}
            >
              <button
                className={tabClass}
                type='button'
                role='tab'
                aria-selected={activeTab === 'all'}
                onClick={() => setActiveTab('all')}
              >
                {t('notifications.tabAll')}
              </button>
              <button
                className={tabClass}
                type='button'
                role='tab'
                aria-selected={activeTab === 'unread'}
                onClick={() => setActiveTab('unread')}
              >
                {t('notifications.tabUnread', { count: unreadCount })}
              </button>
            </div>
            <button
              className='ml-auto cursor-pointer rounded-md px-1.5 py-1 text-right text-xs font-bold text-studio-accent-text transition-colors hover:bg-studio-accent-soft focus-ring disabled:cursor-default disabled:text-studio-ink-faint disabled:hover:bg-transparent'
              type='button'
              disabled={unreadCount - invitations.length <= 0}
              onClick={() => void handleReadAll()}
            >
              {t('notifications.markAllRead')}
            </button>
          </div>

          <ul
            className='m-0 max-h-[380px] flex-1 list-none overflow-y-auto px-1.5 pb-2 pt-1'
            aria-live='polite'
          >
            {invitations.map((inv) => (
              <li key={`inv-${inv.workspaceId}`}>
                <button
                  type='button'
                  onClick={() => {
                    close();
                    navigate('/workspaces');
                  }}
                  data-testid={`notification-invitation-${inv.workspaceId}`}
                  className={rowClass}
                >
                  <span
                    className={cn(
                      iconClass,
                      'border-studio-accent-border bg-studio-accent-soft text-studio-accent-text',
                    )}
                    aria-hidden='true'
                  >
                    <Mail className='size-4' />
                  </span>
                  <span className='grid min-w-0 flex-1 gap-0.5 text-xs leading-snug text-studio-ink-muted'>
                    <b className='text-sm font-semibold leading-snug text-pretty text-studio-ink'>
                      {t('notifications.invitationTitle', {
                        workspace: inv.workspaceName,
                        role: inv.role,
                      })}
                    </b>
                    <span>
                      {t('notifications.invitationDesc', {
                        owner: inv.ownerName || inv.ownerEmail,
                      })}
                    </span>
                    <small className='mt-0.5 text-xs tabular-nums text-studio-ink-subtle'>
                      <span>{t('notifications.types.WorkspaceInvitation')}</span>
                      {' · '}
                      {formatRelativeTime(inv.invitedAt)}
                    </small>
                  </span>
                  <UnreadDot />
                </button>
              </li>
            ))}
            {filteredItems.length === 0 && invitations.length === 0 ? (
              <li className='p-6 text-center text-xs font-medium text-studio-ink-subtle'>
                {t(
                  activeTab === 'unread' && items.length > 0
                    ? 'notifications.emptyUnread'
                    : 'notifications.empty',
                )}
              </li>
            ) : (
              filteredItems.map((n) => {
                const copy = workNotificationCopy(n, lang);
                const badge = getNotificationBadge(n.type);
                const BadgeIcon = badge.icon;
                const read = Boolean(n.readAt);
                const isOverdue =
                  n.type === 'AssignmentOverdue' || n.type === 'ChangeRequestOverdue';
                const isDueSoon =
                  n.type === 'AssignmentDueSoon' || n.type === 'ChangeRequestDueSoon';

                return (
                  <li key={n.id}>
                    <button
                      type='button'
                      onClick={() => void handleItemClick(n, close)}
                      data-testid={`notification-${n.id}`}
                      className={rowClass}
                    >
                      <span className={cn(iconClass, badge.containerClass)} aria-hidden='true'>
                        <BadgeIcon className='size-4' />
                      </span>
                      <span
                        className={cn(
                          'grid min-w-0 flex-1 gap-0.5 text-xs leading-snug',
                          read ? 'text-studio-ink-subtle' : 'text-studio-ink-muted',
                        )}
                      >
                        <b
                          className={cn(
                            'text-sm leading-snug text-pretty',
                            read
                              ? 'font-medium text-studio-ink-muted'
                              : 'font-semibold text-studio-ink',
                          )}
                        >
                          {copy.title}
                        </b>
                        <span>{copy.message}</span>
                        <small className='mt-0.5 text-xs tabular-nums text-studio-ink-subtle'>
                          {/* Loại chưa có nhãn riêng thì bỏ nhãn: tiêu đề đã nói việc gì. */}
                          {KNOWN_NOTIFICATION_TYPES.has(String(n.type)) && (
                            <>
                              <span
                                className={
                                  isOverdue
                                    ? 'text-studio-danger'
                                    : isDueSoon
                                      ? 'text-studio-warning'
                                      : undefined
                                }
                              >
                                {t(`notifications.types.${String(n.type)}`)}
                              </span>
                              {' · '}
                            </>
                          )}
                          {formatRelativeTime(n.createdAt)}
                        </small>
                      </span>
                      {!read && <UnreadDot />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>

          <div className='border-t border-studio-line-soft p-2'>
            <button
              type='button'
              data-testid='notification-view-all'
              onClick={() => {
                close();
                navigate('/notifications');
              }}
              className='focus-ring flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-studio-accent-hover transition-colors hover:bg-studio-hover'
            >
              {t('notifications.viewAll')}
              <ArrowRight className='size-3.5' aria-hidden='true' />
            </button>
          </div>
        </>
      )}
    </Popover>
  );
};
