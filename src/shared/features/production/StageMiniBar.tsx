import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { StageCounts } from '@/shared/ui/dashboard/StageStackBar';
import { taskStatusTokens, type TaskStatus } from '@/shared/ui/dashboard/statusTokens';

const statusOrder: TaskStatus[] = ['done', 'review', 'doing', 'fix', 'todo'];

export interface StageMiniBarProps {
  stages: StageCounts;
  className?: string;
}

/** Thin five-state bar for tight cells where StageStackBar's label/percent columns do not fit. */
export const StageMiniBar: React.FC<StageMiniBarProps> = ({ stages, className }) => {
  const { t } = useTranslation('shared');
  const total = statusOrder.reduce((sum, s) => sum + (stages[s] ?? 0), 0);

  return (
    <div
      className={cn(
        'h-2 w-full rounded-full overflow-hidden flex gap-px bg-studio-hover dark:bg-stone-800',
        className,
      )}
    >
      {total > 0 &&
        statusOrder.map((status) => {
          const count = stages[status] ?? 0;
          if (count <= 0) return null;
          const token = taskStatusTokens[status];
          const label = `${t(token.labelKey, token.defaultLabel)}: ${count}/${total}`;
          return (
            <div
              key={status}
              data-status={status}
              title={label}
              aria-label={label}
              role='img'
              className={cn('h-full', token.dot)}
              style={{ width: `${(count / total) * 100}%` }}
            />
          );
        })}
    </div>
  );
};
