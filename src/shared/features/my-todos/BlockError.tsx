import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';

/** Lỗi tải của một khối trên Bàn việc / Tổng quan studio, kèm nút thử lại. */
export const BlockError: React.FC<{ message: string; onRetry: () => void; testId?: string }> = ({
  message,
  onRetry,
  testId,
}) => {
  const { t } = useTranslation();
  return (
    <InlineRetry
      block
      message={message}
      onRetry={onRetry}
      retryLabel={t('workspace.myWorkHub.retry')}
      data-testid={testId}
    />
  );
};
