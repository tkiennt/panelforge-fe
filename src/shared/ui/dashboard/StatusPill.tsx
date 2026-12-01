import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { taskStatusTokens, type TaskStatus } from './statusTokens';

export interface StatusPillProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: TaskStatus;
  label?: React.ReactNode;
  dot?: boolean;
}

export const StatusPill = forwardRef<HTMLSpanElement, StatusPillProps>(function StatusPill(
  { status, label, dot = true, className, ...props },
  ref,
) {
  const { t } = useTranslation('shared');
  const token = taskStatusTokens[status] ?? taskStatusTokens.todo;
  const displayLabel = label ?? t(token.labelKey, token.defaultLabel);

  return (
    <span
      ref={ref}
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap border',
        token.chip,
        className,
      )}
      {...props}
    >
      {dot && (
        <span className={cn('size-1.5 rounded-full shrink-0', token.dot)} aria-hidden='true' />
      )}
      <span>{displayLabel}</span>
    </span>
  );
});
