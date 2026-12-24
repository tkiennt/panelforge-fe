import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MailWarning } from 'lucide-react';
import { adminService } from '@/services/admin.service';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button } from '@/shared/ui';

interface EmailHealthAlertProps {
  onOpenSettings?: () => void;
  onOpenLogs?: () => void;
}

/**
 * Cảnh báo trên Tổng quan Admin khi email hệ thống không gửi được (chưa cấu hình SMTP dùng được,
 * hoặc lần gửi gần nhất lỗi), để người dùng không âm thầm mất OTP xác thực / đặt lại mật khẩu.
 * Không hiện gì khi bình thường, đang tải, hoặc khi không lấy được trạng thái.
 */
export const EmailHealthAlert: React.FC<EmailHealthAlertProps> = ({
  onOpenSettings,
  onOpenLogs,
}) => {
  const { t, lang } = useTranslation();
  const dateTime = useMemo(
    () => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  );
  const { data } = useQuery({
    queryKey: ['adminEmailHealth'],
    queryFn: adminService.getEmailHealth,
    refetchInterval: 60_000,
  });

  if (!data || data.status === 'OK') return null;

  const notConfigured = data.status === 'NOT_CONFIGURED';
  return (
    <Alert
      tone='warning'
      icon={<MailWarning className='size-4' />}
      title={
        notConfigured
          ? t('admin.emailHealth.notConfiguredTitle')
          : t('admin.emailHealth.lastFailedTitle')
      }
      action={
        (onOpenSettings || (!notConfigured && onOpenLogs)) && (
          <div className='flex flex-wrap gap-2'>
            {!notConfigured && onOpenLogs && (
              <Button
                radius='xl'
                density='comfortable'
                size='sm'
                variant='secondary'
                onClick={onOpenLogs}
              >
                {t('admin.emailHealth.openLogs')}
              </Button>
            )}
            {onOpenSettings && (
              <Button
                radius='xl'
                density='comfortable'
                size='sm'
                variant='primary'
                onClick={onOpenSettings}
              >
                {t('admin.emailHealth.openSettings')}
              </Button>
            )}
          </div>
        )
      }
    >
      <p>
        {notConfigured
          ? t('admin.emailHealth.notConfiguredBody')
          : t('admin.emailHealth.lastFailedBody', {
              date: data.lastSentAt ? dateTime.format(new Date(data.lastSentAt)) : '—',
              failed: data.recentFailed,
              total: data.recentTotal,
              hours: data.windowHours,
            })}
      </p>
      {!notConfigured && data.lastFailureReason && (
        <p className='text-xs'>{t(`admin.emailSettings.reason.${data.lastFailureReason}`)}</p>
      )}
    </Alert>
  );
};
