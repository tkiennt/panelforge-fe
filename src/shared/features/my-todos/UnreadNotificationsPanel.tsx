import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Panel } from '@/shared/ui';
import { notificationService } from '@/services/notification.service';
import { resolveNotificationTargetPath } from '@/shared/features/collaboration/notificationBadge';
import { workNotificationCopy } from '@/shared/lib/workDisplay';
import type { NotificationDto } from '@/types';

const LIMIT = 5;

/** CTR-03 / Q8: 5 thông báo chưa đọc trên Bàn việc; trang `/notifications` vẫn giữ. Ẩn khi không có. */
export const UnreadNotificationsPanel: React.FC = () => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'unread', LIMIT],
    queryFn: () => notificationService.getNotifications(true, 1, LIMIT),
    staleTime: 30 * 1000,
  });
  const items = data?.items ?? [];
  if (!isLoading && items.length === 0) return null;

  const open = async (n: NotificationDto) => {
    await notificationService.markAsRead(n.id).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    const target = await resolveNotificationTargetPath(n);
    navigate(target ?? '/notifications');
  };

  return (
    <Panel
      title={t('workspace.myWorkHub.unreadTitle')}
      icon={Bell}
      count={isLoading ? undefined : (data?.unreadCount ?? items.length)}
      loading={isLoading}
      actions={
        <Link
          to='/notifications'
          className='focus-ring rounded text-xs font-semibold text-orange-700 hover:underline'
        >
          {t('workspace.myWorkHub.seeAll')}
        </Link>
      }
      data-testid='unread-notifications'
    >
      <ul className='space-y-1'>
        {items.slice(0, LIMIT).map((n) => {
          const copy = workNotificationCopy(n, lang);
          return (
            <li key={n.id}>
              <button
                type='button'
                onClick={() => void open(n)}
                className='focus-ring w-full rounded-md px-1.5 py-1.5 text-left hover:bg-studio-hover cursor-pointer'
                data-testid={`unread-notification-${n.id}`}
              >
                <p className='truncate text-xs font-semibold text-studio-ink'>{copy.title}</p>
                <p className='truncate text-xs text-studio-ink-subtle'>{copy.message}</p>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};
