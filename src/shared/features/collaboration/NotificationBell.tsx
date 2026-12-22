import { workNotificationCopy } from '@/shared/lib/workDisplay';
// Lucian UX/UI Prompt #074 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#074
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { notificationService } from '@/services/notification.service';
import {
  CONNECTED_POLL_INTERVAL_MS,
  DISCONNECTED_POLL_INTERVAL_MS,
  notificationHubService,
} from '@/services/notificationHub.service';
import { workspaceService } from '@/services/workspace.service';
import { useTranslation } from '@/lib/i18n';
import type { NotificationDto } from '@/types';
import { formatRelativeTime } from './collaborationRules';
import { getNotificationBadge, resolveNotificationTargetPath } from './notificationBadge';
import '@/styles/modules/lucian/lucian-074.css';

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

/**
 * Chuông thông báo chuẩn Lucian UX/UI Element #074 kết hợp logic Backend thực tế (UC-14).
 * Nghe SignalR `/api/hubs/notifications` (sự kiện NotificationsChanged) và giữ polling dự phòng thích ứng.
 */
export const NotificationBell: React.FC<NotificationBellProps> = ({
  pollIntervalMs = DISCONNECTED_POLL_INTERVAL_MS,
  connectedPollIntervalMs = CONNECTED_POLL_INTERVAL_MS,
}) => {
  const { t, lang } = useTranslation('collaboration');
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  // Lời mời vào Studio đang chờ: BE chưa sinh Notification cho lời mời nên lấy từ pending-invitations
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeTab, setActiveTab] = useState<'all' | 'unread'>('all');
  const [isRinging, setIsRinging] = useState(false);
  const [hubConnected, setHubConnected] = useState<boolean>(() =>
    notificationHubService.isConnected(),
  );

  const prevCountRef = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const [res, pending] = await Promise.all([
        notificationService.getNotifications(false, 1, 20),
        workspaceService.getPendingInvitations().catch(() => [] as PendingInvitation[]),
      ]);
      setItems(res?.items ?? []);
      setInvitations(pending ?? []);
      const newUnread = (res?.unreadCount ?? 0) + (pending?.length ?? 0);
      if (newUnread > prevCountRef.current) {
        setIsRinging(true);
        window.setTimeout(() => setIsRinging(false), 1000);
      }
      prevCountRef.current = newUnread;
      setUnreadCount(newUnread);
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

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void refresh();
  };

  const handleItemClick = async (n: NotificationDto) => {
    if (!n.readAt) {
      const marked = await notificationService.markAsRead(n.id);
      if (marked > 0) {
        setItems((prev) =>
          prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    }
    setOpen(false);
    navigate(await resolveNotificationTargetPath(n));
  };

  const handleReadAll = async () => {
    await notificationService.markAllAsRead();
    const now = new Date().toISOString();
    setItems((prev) => prev.map((x) => (x.readAt ? x : { ...x, readAt: now })));
    // Lời mời chỉ hết "chưa đọc" khi người dùng chấp nhận hoặc từ chối
    setUnreadCount(invitations.length);
  };

  const handleInvitationClick = () => {
    setOpen(false);
    navigate('/workspaces');
  };

  // Phím Escape để đóng popover
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        setOpen(false);
        bellRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  // Click outside để đóng popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const filteredItems = items.filter((n) => {
    if (activeTab === 'unread') return !n.readAt;
    return true;
  });

  return (
    <div
      ref={rootRef}
      className={`ux u074 ${open ? '' : 'is-closed'} relative inline-block`}
      style={{ width: 'auto', height: 'auto' }}
    >
      <button
        ref={bellRef}
        type='button'
        onClick={handleToggle}
        aria-label={
          unreadCount > 0
            ? t('notifications.bellAriaUnread', { count: unreadCount })
            : t('notifications.bellAria')
        }
        aria-expanded={open}
        data-testid='notification-bell'
        className={`u074-bell ${isRinging ? 'ring' : ''}`}
        style={{ width: '36px', height: '36px' }}
      >
        <Bell aria-hidden='true' />
        {unreadCount > 0 && (
          <span
            data-testid='notification-badge'
            className='u074-badge'
            aria-hidden='true'
            style={{ right: '-2px', top: '-2px' }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Popover Panel Lucian UX/UI #074 */}
      <div
        className='u074-pan'
        role='region'
        aria-label={t('notificationBell.listAria')}
        aria-hidden={!open}
        style={{
          width: '360px',
          top: '46px',
          right: '0',
          left: 'auto',
          boxShadow: '0 12px 36px -10px rgba(0,0,0,0.2), 0 0 0 1px var(--ux-line)',
        }}
      >
        {/* Panel Header & Tabs */}
        <div className='u074-ph' role='tablist' aria-label={t('notificationBell.typeAria')}>
          <button
            className='u074-tab'
            type='button'
            role='tab'
            aria-selected={activeTab === 'all'}
            onClick={() => setActiveTab('all')}
          >
            {t('notifications.tabAll')}
          </button>
          <button
            className='u074-tab'
            type='button'
            role='tab'
            aria-selected={activeTab === 'unread'}
            onClick={() => setActiveTab('unread')}
          >
            {t('notifications.tabUnread', { count: unreadCount })}
          </button>
          <button
            className='u074-all'
            type='button'
            disabled={unreadCount - invitations.length <= 0}
            onClick={() => void handleReadAll()}
          >
            {t('notifications.markAllRead')}
          </button>
        </div>

        {/* Notification List */}
        <ul className='u074-list' aria-live='polite' style={{ maxHeight: '380px' }}>
          {invitations.map((inv) => (
            <li key={`inv-${inv.workspaceId}`} className='u074-it'>
              <div>
                <button
                  type='button'
                  onClick={handleInvitationClick}
                  data-testid={`notification-invitation-${inv.workspaceId}`}
                  className='u074-row flex items-start'
                  style={{ padding: '10px 14px', background: 'rgba(249, 115, 22, 0.05)' }}
                >
                  <span
                    className='w-9 h-9 rounded-full flex items-center justify-center shrink-0 border bg-studio-accent-soft border-studio-accent-border text-studio-accent-text shadow-xs mt-0.5 text-sm font-bold'
                    aria-hidden='true'
                  >
                    <Mail className='w-4 h-4' />
                  </span>
                  <div className='u074-tx' style={{ flex: 1 }}>
                    <div className='flex items-center justify-between text-xs mb-0.5'>
                      <span className='text-studio-accent-text font-bold'>
                        {t('notifications.types.WorkspaceInvitation')}
                      </span>
                      <small className='font-mono text-xs text-studio-ink-subtle'>
                        {formatRelativeTime(inv.invitedAt)}
                      </small>
                    </div>
                    <b
                      style={{
                        display: 'block',
                        fontSize: '12.5px',
                        lineHeight: '1.35',
                        marginBottom: '2px',
                        color: 'var(--studio-ink)',
                      }}
                    >
                      {t('notifications.invitationTitle', {
                        workspace: inv.workspaceName,
                        role: inv.role,
                      })}
                    </b>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '11.5px',
                        color: 'var(--studio-ink-muted)',
                        lineHeight: '1.4',
                      }}
                    >
                      {t('notifications.invitationDesc', {
                        owner: inv.ownerName || inv.ownerEmail,
                      })}
                    </p>
                  </div>
                  <span className='u074-dot' aria-hidden='true' />
                </button>
              </div>
            </li>
          ))}
          {filteredItems.length === 0 && invitations.length === 0 ? (
            <li className='p-6 text-center text-xs text-studio-ink-subtle font-medium'>
              {t('notifications.empty')}
            </li>
          ) : (
            filteredItems.map((n) => {
              const copy = workNotificationCopy(n, lang);
              const badge = getNotificationBadge(n.type);
              const BadgeIcon = badge.icon;
              const isOverdue = n.type === 'AssignmentOverdue' || n.type === 'ChangeRequestOverdue';
              const isDueSoon = n.type === 'AssignmentDueSoon' || n.type === 'ChangeRequestDueSoon';

              return (
                <li key={n.id} className='u074-it'>
                  <div>
                    <button
                      type='button'
                      onClick={() => void handleItemClick(n)}
                      data-testid={`notification-${n.id}`}
                      className={`u074-row ${n.readAt ? 'read' : ''} flex items-start`}
                      style={{
                        padding: '10px 14px',
                        background: n.readAt ? 'transparent' : 'rgba(249, 115, 22, 0.05)',
                      }}
                    >
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border ${badge.containerClass} shadow-xs mt-0.5 transition-colors`}
                        aria-hidden='true'
                      >
                        <BadgeIcon className='w-4.5 h-4.5' />
                      </span>

                      <div className='u074-tx' style={{ flex: 1 }}>
                        <div className='flex items-center justify-between text-xs mb-0.5'>
                          <span
                            className={
                              isOverdue
                                ? 'text-studio-danger font-bold flex items-center gap-1'
                                : isDueSoon
                                  ? 'text-studio-warning font-bold flex items-center gap-1'
                                  : n.readAt
                                    ? 'text-studio-ink-subtle'
                                    : `${badge.text} font-bold flex items-center gap-1`
                            }
                          >
                            {isOverdue && (
                              <span className='w-1.5 h-1.5 rounded-full bg-studio-danger shrink-0' />
                            )}
                            {isDueSoon && (
                              <span className='w-1.5 h-1.5 rounded-full bg-studio-warning shrink-0' />
                            )}
                            {KNOWN_NOTIFICATION_TYPES.has(String(n.type))
                              ? t(`notifications.types.${String(n.type)}`)
                              : t('notifications.defaultLabel')}
                          </span>
                          <small className='font-mono text-xs text-studio-ink-subtle'>
                            {formatRelativeTime(n.createdAt)}
                          </small>
                        </div>

                        <b
                          style={{
                            display: 'block',
                            fontSize: '12.5px',
                            lineHeight: '1.35',
                            marginBottom: '2px',
                            color: n.readAt ? 'var(--studio-ink-muted)' : 'var(--studio-ink)',
                          }}
                        >
                          {copy.title}
                        </b>
                        <p
                          style={{
                            margin: 0,
                            fontSize: '11.5px',
                            color: 'var(--studio-ink-muted)',
                            lineHeight: '1.4',
                          }}
                        >
                          {copy.message}
                        </p>
                      </div>

                      {!n.readAt && <span className='u074-dot' aria-hidden='true' />}
                    </button>
                  </div>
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
              setOpen(false);
              navigate('/notifications');
            }}
            className='focus-ring flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-studio-accent-hover transition-colors hover:bg-studio-hover'
          >
            {t('notifications.viewAll')}
            <span aria-hidden='true'>→</span>
          </button>
        </div>
      </div>
    </div>
  );
};
