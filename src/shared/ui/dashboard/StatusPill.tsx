import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge } from '../Badge';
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
    <Badge
      ref={ref}
      size='sm'
      dot={dot ? token.dot : false}
      className={cn(token.chip, className)}
      {...props}
    >
      <span>{displayLabel}</span>
    </Badge>
  );
});
