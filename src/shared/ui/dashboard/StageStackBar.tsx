import React, { forwardRef, useRef } from 'react';
import { useInView } from 'motion/react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { taskStatusTokens, type TaskStatus } from './statusTokens';
import '@/styles/modules/lucian/lucian-472.css';

export interface StageCounts {
  done?: number;
  review?: number;
  doing?: number;
  fix?: number;
  todo?: number;
}

export interface StageStackBarProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode;
  tooltipTitle?: string;
  stages: StageCounts;
  onSegmentClick?: (status: TaskStatus) => void;
}

const statusOrder: TaskStatus[] = ['done', 'review', 'doing', 'fix', 'todo'];

export const StageStackBar = forwardRef<HTMLDivElement, StageStackBarProps>(function StageStackBar(
  { label, tooltipTitle, stages, onSegmentClick, className, ...props },
  ref,
) {
  const { t } = useTranslation('shared');
  const trackRef = useRef<HTMLDivElement>(null);
  const inView = useInView(trackRef, { once: true, amount: 0.4 });

  const doneCount = stages.done ?? 0;
  const reviewCount = stages.review ?? 0;
  const doingCount = stages.doing ?? 0;
  const fixCount = stages.fix ?? 0;
  const todoCount = stages.todo ?? 0;

  const total = doneCount + reviewCount + doingCount + fixCount + todoCount;
  const donePercent = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div
      ref={ref}
      className={cn(
        'grid grid-cols-[110px_1fr_56px] max-md:grid-cols-[80px_1fr_48px] items-center gap-2.5 text-xs',
        className,
      )}
      {...props}
    >
      <div
        className='truncate text-studio-ink-muted dark:text-stone-300 font-medium'
        title={typeof label === 'string' ? label : tooltipTitle}
      >
        {label}
      </div>

      <div ref={trackRef} className='min-w-0'>
        {total === 0 ? (
          <div
            className='h-3.5 rounded bg-studio-hover/70 dark:bg-stone-800/50 border border-dashed border-studio-line-soft dark:border-stone-700 flex items-center justify-center text-xs text-studio-ink-subtle dark:text-stone-400 px-2'
            data-testid='stage-stack-empty'
          >
            {t('dashboard.stageStack.noTasks', 'Chưa có việc')}
          </div>
        ) : (
          <div
            data-in={inView}
            className='u472-bar h-3.5 rounded bg-studio-hover dark:bg-stone-800 flex gap-[2px] p-0.5 overflow-hidden'
            data-testid='stage-stack-track'
          >
            {statusOrder
              .filter((status) => (stages[status] ?? 0) > 0)
              .map((status, order) => {
                const count = stages[status] ?? 0;
                const token = taskStatusTokens[status];
                const pct = (count / total) * 100;
                const statusLabel = t(token.labelKey, token.defaultLabel);
                const tooltip = `${statusLabel}: ${count} / ${total}`;

                return (
                  <div
                    key={status}
                    role='progressbar'
                    aria-label={tooltip}
                    aria-valuenow={count}
                    aria-valuemin={0}
                    aria-valuemax={total}
                    title={tooltip}
                    onClick={() => onSegmentClick?.(status)}
                    data-status={status}
                    className={cn(
                      'u472-s h-full min-w-[3px] rounded-[2px] transition-all',
                      token.dot,
                      onSegmentClick && 'cursor-pointer hover:opacity-80',
                    )}
                    style={{ width: `${pct}%`, '--u472-i': order } as React.CSSProperties}
                  />
                );
              })}
          </div>
        )}
      </div>

      {/* Số ô xong / tổng: "0%" cạnh thanh đã tô màu đọc như lỗi, phân số thì không. */}
      <div
        className='text-right text-studio-ink-muted dark:text-stone-300 font-medium tabular-nums'
        title={total > 0 ? `${donePercent}%` : undefined}
      >
        {total > 0 ? `${doneCount}/${total}` : ''}
      </div>
    </div>
  );
});
