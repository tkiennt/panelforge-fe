import React from 'react';
import { useTranslation } from '@/lib/i18n';

import { EmailDeliveryLogCard } from './EmailDeliveryLogCard';

/** Mục menu riêng "Lịch sử email" (tab email-logs): cùng nhật ký gửi email đang có trong Cấu hình email. */
export const EmailLogsView: React.FC<{ failed?: boolean }> = ({ failed }) => {
  const { t } = useTranslation();
  return (
    <div className='space-y-4'>
      <h1 className='sr-only'>{t('admin.emailLogs.pageTitle')}</h1>
      <EmailDeliveryLogCard failed={failed} />
    </div>
  );
};
