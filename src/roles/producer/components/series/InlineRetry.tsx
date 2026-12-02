import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface InlineRetryProps {
  message?: string;
  onRetry: () => void;
  className?: string;
  'data-testid'?: string;
}

export const InlineRetry: React.FC<InlineRetryProps> = ({
  message,
  onRetry,
  className,
  'data-testid': testId,
}) => {
  const { t } = useTranslation('production');
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-normal text-rose-600 dark:text-rose-400',
        className,
      )}
    >
      <AlertCircle className='size-3.5 shrink-0' aria-hidden='true' />
      {message && <span>{message}</span>}
      <button
        type='button'
        onClick={(e) => {
          e.stopPropagation();
          onRetry();
        }}
        className='underline cursor-pointer hover:text-rose-800 dark:hover:text-rose-300 focus-ring rounded'
      >
        {t('producerOverview.errors.retry')}
      </button>
    </span>
  );
};
