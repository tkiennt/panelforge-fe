import React, { forwardRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CountChip } from '@/shared/ui/CountChip';
import { Card, type CardProps } from '@/shared/ui/Surface';
import { SkeletonBone } from './Skeleton';

export interface PanelProps extends Omit<CardProps, 'title'> {
  title?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  headerClassName?: string;
  /** Lucide icon shown before the title. */
  icon?: LucideIcon;
  /** Count chip shown right after the title (e.g. number of open items). */
  count?: React.ReactNode;
  /**
   * `attention`: warm orange-tinted surface with a left accent, for the block of
   * decisions the user must take. Defaults to the plain white card.
   */
  emphasis?: 'default' | 'attention';
  /** Lucian #439: thân panel thành các hàng khung xương; khi hết loading, nội dung hiện dần. */
  loading?: boolean;
  /** Số hàng khung xương khi `loading`. */
  skeletonRows?: number;
}

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel(
  {
    title,
    note,
    actions,
    headerClassName,
    icon: Icon,
    count,
    emphasis = 'default',
    loading = false,
    skeletonRows = 3,
    className,
    children,
    ...props
  },
  ref,
) {
  const hasHeader = Boolean(title || note || actions || count != null);
  const attention = emphasis === 'attention';
  const [hadSkeleton, setHadSkeleton] = useState(loading);
  if (loading && !hadSkeleton) setHadSkeleton(true);

  let body = children;
  if (loading) {
    body = (
      <div aria-hidden='true' className='flex flex-col gap-2.5' data-testid='panel-skeleton'>
        {Array.from({ length: skeletonRows }, (_, i) => (
          <SkeletonBone key={i} className={cn('h-4', i % 3 === 2 ? 'w-3/5' : 'w-full')} />
        ))}
      </div>
    );
  } else if (hadSkeleton) {
    body = <div className='u439-in min-w-0'>{children}</div>;
  }

  return (
    <Card
      ref={ref}
      className={cn(
        'p-4 min-w-0',
        attention &&
          'border-orange-200 border-l-4 border-l-[#EA580C] bg-studio-accent-soft/60 dark:border-orange-900/60 dark:border-l-orange-500 dark:bg-orange-950/20',
        className,
      )}
      data-tone={attention ? 'attention' : undefined}
      aria-busy={loading || undefined}
      {...props}
    >
      {hasHeader && (
        <div className={cn('flex items-center justify-between gap-2 mb-3', headerClassName)}>
          {/* Wraps instead of truncating, so a narrow panel moves its note below a full title. */}
          <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0'>
            {title && (
              <h3 className='flex items-center gap-2 text-base font-bold leading-6 tracking-tight text-studio-ink dark:text-stone-50'>
                {Icon && (
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      attention
                        ? 'text-studio-accent-hover'
                        : 'text-studio-ink-subtle dark:text-stone-400',
                    )}
                    aria-hidden='true'
                  />
                )}
                {title}
              </h3>
            )}
            {count != null && (
              <CountChip
                data-testid='panel-count'
                className={cn(
                  'tabular-nums',
                  attention && 'bg-studio-accent-dark text-studio-accent-ink',
                )}
              >
                {count}
              </CountChip>
            )}
            {note && (
              <span className='text-xs font-normal text-studio-ink-subtle dark:text-stone-400 truncate'>
                {note}
              </span>
            )}
          </div>
          {actions && <div className='flex items-center gap-2 shrink-0'>{actions}</div>}
        </div>
      )}
      {body}
    </Card>
  );
});
