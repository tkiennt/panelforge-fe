import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui';

/** Lỗi tải của một khối trên Bàn việc / Tổng quan studio, kèm nút thử lại. */
export const BlockError: React.FC<{ message: string; onRetry: () => void; testId?: string }> = ({
  message,
  onRetry,
  testId,
}) => {
  const { t } = useTranslation();
  return (
    <div
      role='alert'
      className='flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800'
      data-testid={testId}
    >
      <span>{message}</span>
      <Button variant='secondary' size='sm' onClick={onRetry}>
        {t('workspace.myWorkHub.retry')}
      </Button>
    </div>
  );
};
