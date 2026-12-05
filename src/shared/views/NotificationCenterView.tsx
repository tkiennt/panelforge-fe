import { workNotificationCopy } from '@/shared/lib/workDisplay';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  X,
  CheckCheck,
  RefreshCw,
  Clock,
  Layers,
  Sparkles,
  Inbox,
  Filter,
} from 'lucide-react';
import { SystemRole, NotificationDto } from '@/types';
import { notificationService } from '@/services/notification.service';
import {
  CONNECTED_POLL_INTERVAL_MS,
  DISCONNECTED_POLL_INTERVAL_MS,
  notificationHubService,
} from '@/services/notificationHub.service';
import { formatRelativeTime } from '@/shared/features/collaboration/collaborationRules';
import { resolveNotificationTargetPath } from '@/shared/features/collaboration/notificationBadge';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';

interface NotificationCenterViewProps {
  workspaceRole?: string | null;
  onNavigateToWorkspace?: (workspaceId: string, targetView?: string, role?: SystemRole) => void;
  onClose?: () => void;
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
};

export const NotificationCenterView: React.FC<NotificationCenterViewProps> = ({
  workspaceRole,
  onNavigateToWorkspace,
  onClose,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, setMarkingAll] = useState<boolean>(false);
  const [hubConnected, setHubConnected] = useState<boolean>(() =>
    notificationHubService.isConnected(),
  );

  const fetchNotifications = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await notificationService.getNotifications(filter === 'unread', 1, 50);
        setNotifications(res?.items || []);
        setUnreadCount(res?.unreadCount || 0);
        setTotalCount(res?.totalCount || 0);
      } catch (err) {
        console.warn('Lỗi khi tải thông báo từ API:', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filter],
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

  const handleMarkAsRead = async (e: React.MouseEvent, n: NotificationDto) => {
    e.stopPropagation();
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

    const targetPath = await resolveNotificationTargetPath(n, { workspaceRole });
    if (targetPath) {
      navigate(targetPath);
      return;
    }

    if (onNavigateToWorkspace) {
      onNavigateToWorkspace('default');
    }
  };

  const displayedNotifications = useMemo(() => {
    if (filter === 'unread') {
      return notifications.filter((n) => !n.readAt);
    }
    return notifications;
  }, [notifications, filter]);

  return (
    <div className='max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 animate-in fade-in duration-150'>
      {/* Editorial Header */}
      <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-studio-line'>
        <div>
          <div className='flex items-center gap-3'>
            <div className='w-10 h-10 rounded-xl bg-studio-accent-soft border border-studio-accent/30 flex items-center justify-center text-studio-accent shrink-0'>
              <Bell className='w-5 h-5' />
            </div>
            <div>
              <div className='flex items-center gap-2.5'>
                <h1 className='text-2xl font-serif font-bold text-studio-ink tracking-tight'>
                  {t('notifications.title')}
                </h1>
                {unreadCount > 0 && (
                  <span className='px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-studio-accent/15 text-studio-accent-text border border-studio-accent/30'>
                    {t('notifications.unread', { count: unreadCount })}
                  </span>
                )}
              </div>
              <p className='text-xs sm:text-sm text-studio-ink-muted mt-0.5'>
                {t('notifications.subtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className='flex items-center gap-2 self-start sm:self-auto'>
          <button
            type='button'
            onClick={() => void fetchNotifications()}
            disabled={loading}
            title={t('notifications.refreshTooltip')}
            className='px-3 py-2 rounded-lg border border-studio-line bg-studio-paper-card hover:bg-studio-paper text-studio-ink-muted hover:text-studio-ink text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50'
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className='hidden sm:inline'>{t('notifications.refresh')}</span>
          </button>
          <button
            type='button'
            onClick={() => void handleMarkAllAsRead()}
            disabled={unreadCount === 0 || markingAll}
            className='px-3.5 py-2 rounded-lg bg-[#1C1917] hover:bg-black text-[#FCFBF8] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs'
          >
            <CheckCheck className='w-3.5 h-3.5' />
            <span>{t('notifications.markAllAsRead')}</span>
          </button>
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
      <div className='flex items-center gap-2 border-b border-[#E7E2D9] pb-1 text-xs'>
        <button
          type='button'
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
            filter === 'all'
              ? 'bg-[#1C1917] text-[#FCFBF8]'
              : 'text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
          }`}
        >
          {t('notifications.allCount', { count: totalCount })}
        </button>
        <button
          type='button'
          onClick={() => setFilter('unread')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            filter === 'unread'
              ? 'bg-[#1C1917] text-[#FCFBF8]'
              : 'text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
          }`}
        >
          <span>{t('notifications.unreadTab')}</span>
          {unreadCount > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-xs font-mono font-bold ${
                filter === 'unread'
                  ? 'bg-studio-accent text-studio-accent-ink'
                  : 'bg-studio-accent/20 text-studio-accent-text'
              }`}
            >
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Notification List Container */}
      <div className='bg-studio-paper-card border border-studio-line rounded-2xl shadow-soft-sm overflow-hidden'>
        {loading ? (
          <div className='py-20 text-center text-studio-ink-subtle flex flex-col items-center justify-center gap-3'>
            <Spinner size='lg' tone='brand' />
            <span className='text-sm font-medium text-studio-ink-muted'>
              {t('notifications.loading')}
            </span>
          </div>
        ) : displayedNotifications.length === 0 ? (
          <div className='py-20 text-center text-studio-ink-subtle flex flex-col items-center justify-center gap-3'>
            <div className='w-14 h-14 rounded-2xl bg-studio-paper flex items-center justify-center text-studio-ink-faint'>
              <Inbox className='w-7 h-7' />
            </div>
            <div className='space-y-1'>
              <h3 className='text-base font-semibold text-studio-ink'>
                {filter === 'unread' ? t('notifications.emptyUnread') : t('notifications.emptyAll')}
              </h3>
              <p className='text-xs text-studio-ink-subtle max-w-sm mx-auto'>
                {t('notifications.emptyDesc')}
              </p>
            </div>
          </div>
        ) : (
          <div className='divide-y divide-[#E7E2D9]'>
            {displayedNotifications.map((n) => {
              const copy = workNotificationCopy(n, lang);
              const isUnread = !n.readAt;
              const config = TYPE_CONFIG[String(n.type)] || {
                labelKey: 'notifications.types.default',
                icon: Bell,
                color: 'text-studio-ink-subtle',
                bg: 'bg-[#F1EEE8] border-studio-line',
              };
              const Icon = config.icon;

              return (
                <div
                  key={n.id}
                  onClick={() => void handleItemClick(n)}
                  className={`p-4 sm:p-5 flex gap-4 transition-colors cursor-pointer group relative ${
                    isUnread
                      ? 'bg-studio-accent-soft/40 hover:bg-studio-accent-soft/70 border-l-4 border-l-[#F97316]'
                      : 'hover:bg-studio-paper/50'
                  }`}
                >
                  {/* Icon Indicator */}
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${config.bg} ${config.color}`}
                  >
                    <Icon className='w-4 h-4' />
                  </div>

                  {/* Body Content */}
                  <div className='flex-1 min-w-0'>
                    <div className='flex items-start justify-between gap-3 mb-1'>
                      <div className='flex items-center gap-2 min-w-0'>
                        <span
                          className={`text-xs font-mono px-2 py-0.5 rounded font-semibold border ${config.bg} ${config.color}`}
                        >
                          {t(config.labelKey)}
                        </span>
                        <h2
                          className={`text-sm font-semibold truncate ${
                            isUnread ? 'text-studio-ink' : 'text-studio-ink-muted'
                          }`}
                        >
                          {copy.title}
                        </h2>
                      </div>
                      <span className='text-xs text-studio-ink-subtle font-mono whitespace-nowrap shrink-0 flex items-center gap-1'>
                        <Clock className='w-3 h-3' />
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </div>

                    <p className='text-xs sm:text-sm text-studio-ink-muted leading-relaxed mb-2.5 line-clamp-2'>
                      {copy.message}
                    </p>

                    <div className='flex items-center justify-between text-xs'>
                      <div className='flex items-center text-studio-accent group-hover:text-studio-accent-hover font-semibold text-xs'>
                        <span>{t('notifications.viewTaskDetail')}</span>
                        <ArrowRight className='w-3.5 h-3.5 ml-1 transform group-hover:translate-x-1 transition-transform' />
                      </div>

                      {isUnread && (
                        <button
                          type='button'
                          onClick={(e) => void handleMarkAsRead(e, n)}
                          title={t('notifications.markReadTooltip')}
                          className='text-xs font-mono text-studio-ink-subtle hover:text-studio-ink hover:underline flex items-center gap-1 p-1'
                        >
                          <CheckCheck className='w-3 h-3' />
                          <span>{t('notifications.markRead')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
