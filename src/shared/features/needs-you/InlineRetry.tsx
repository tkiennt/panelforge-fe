import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface InlineRetryProps {
  message?: string;
  onRetry: () => void;
  /** Defaults to `production.producerOverview.errors.retry`. */
  retryLabel?: string;
  /** Full-width row with the retry button pushed to the end. */
  block?: boolean;
  className?: string;
  'data-testid'?: string;
}

export const InlineRetry: React.FC<InlineRetryProps> = ({
  message,
  onRetry,
  retryLabel,
  block = false,
  className,
  'data-testid': testId,
}) => {
  const { t } = useTranslation('production');
  return (
    <span
      role='alert'
      data-testid={testId}
      className={cn(
        'items-center gap-1.5 text-xs font-normal text-rose-700 dark:text-rose-300',
        block ? 'flex justify-between py-2' : 'inline-flex',
        className,
      )}
    >
      <span className='inline-flex items-center gap-1 min-w-0'>
        <AlertCircle className='size-3.5 shrink-0' aria-hidden='true' />
        {message && <span className={block ? 'break-words min-w-0' : 'truncate'}>{message}</span>}
      </span>
      <button
        type='button'
        onClick={(e) => {
          e.stopPropagation();
          onRetry();
        }}
        className='focus-ring rounded underline hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer font-medium shrink-0'
      >
        {retryLabel ?? t('producerOverview.errors.retry')}
      </button>
    </span>
  );
};
