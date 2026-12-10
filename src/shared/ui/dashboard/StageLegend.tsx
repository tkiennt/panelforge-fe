import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { taskStatusTokens, type TaskStatus } from './statusTokens';

export interface StageLegendProps extends React.HTMLAttributes<HTMLDivElement> {
  showDoneHint?: boolean;
}

const legendStatuses: TaskStatus[] = ['done', 'review', 'doing', 'fix', 'todo'];

export const StageLegend = forwardRef<HTMLDivElement, StageLegendProps>(function StageLegend(
  { showDoneHint = true, className, ...props },
  ref,
) {
  const { t } = useTranslation('shared');

  return (
    <div
      ref={ref}
      className={cn(
        'flex items-center justify-between gap-4 text-xs text-studio-ink-subtle dark:text-stone-400 mt-3 pt-2.5 border-t border-studio-line-soft dark:border-stone-800',
        className,
      )}
      {...props}
    >
      <div className='flex items-center gap-3 flex-wrap'>
        {legendStatuses.map((status) => {
          const token = taskStatusTokens[status];
          return (
            <div key={status} className='flex items-center gap-1.5'>
              <span
                className={cn('size-2.5 rounded-[3px] shrink-0', token.dot)}
                aria-hidden='true'
              />
              <span>{t(token.labelKey, token.defaultLabel)}</span>
            </div>
          );
        })}
      </div>

      {showDoneHint && (
        <span className='text-studio-ink-subtle text-xs shrink-0'>
          {t('dashboard.stageStack.legendSuffix', 'x/y = ô đã xong')}
        </span>
      )}
    </div>
  );
});
