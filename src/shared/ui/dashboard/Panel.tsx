import React, { forwardRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CountChip } from '@/shared/ui/CountChip';
import { Card, toneTileClasses, type CardProps, type HeadingLevel } from '@/shared/ui/Surface';
import { SkeletonBone } from './Skeleton';

export interface PanelProps extends Omit<CardProps, 'title'> {
  title?: React.ReactNode;
  /** Use `h2` when the panel sits directly under the page's `h1`. */
  headingLevel?: HeadingLevel;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  headerClassName?: string;
  /** Lucide icon shown before the title. */
  icon?: LucideIcon;
  /** Count chip shown right after the title (e.g. number of open items). */
  count?: React.ReactNode;
  /**
   * `default`: raised card with a washed header band.
   * `attention`: orange top rule and a "your turn" header band, for the block the user must act on.
   * `quiet`: sunken zone without shadow or band, for reference blocks (others' work, progress).
   */
  emphasis?: 'default' | 'attention' | 'quiet';
  /** Lucian #439: thân panel thành các hàng khung xương; khi hết loading, nội dung hiện dần. */
  loading?: boolean;
  /** Số hàng khung xương khi `loading`. */
  skeletonRows?: number;
  /** Bỏ đệm phần thân (dùng cho bảng tràn mép) nhưng vẫn giữ đệm chuẩn cho thanh tiêu đề. */
  flush?: boolean;
  /** Plan 27 §4: số chính cỡ lớn của khối chính, đặt ngay dưới thanh tiêu đề. */
  headline?: React.ReactNode;
  /** Dòng ngắn dưới số chính (kỳ, đơn vị, phân rã). */
  headlineNote?: React.ReactNode;
}

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel(
  {
    title,
    headingLevel: Heading = 'h3',
    note,
    actions,
    headerClassName,
    icon: Icon,
    count,
    emphasis = 'default',
    tone,
    loading = false,
    skeletonRows = 3,
    flush = false,
    headline,
    headlineNote,
    className,
    children,
    ...props
  },
  ref,
) {
  const hasHeader = Boolean(title || note || actions || count != null);
  const attention = emphasis === 'attention';
  const quiet = emphasis === 'quiet';
  const [hadSkeleton, setHadSkeleton] = useState(loading);
  if (loading && !hadSkeleton) setHadSkeleton(true);

  let body = children;
  if (loading) {
    body = (
      <div
        aria-hidden='true'
        className={cn('flex flex-col gap-2.5', flush && 'p-4')}
        data-testid='panel-skeleton'
      >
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
      tone={tone}
      className={cn(
        flush ? 'p-0 min-w-0' : 'p-4 min-w-0',
        attention && 'border-t-[3px] border-t-studio-accent-dark',
        quiet && 'border-studio-line-soft bg-studio-zone shadow-none',
        className,
      )}
      data-tone={attention ? 'attention' : undefined}
      data-emphasis={emphasis}
      aria-busy={loading || undefined}
      {...props}
    >
      {hasHeader && (
        <div
          className={cn(
            'flex items-center justify-between gap-2',
            quiet
              ? flush
                ? 'px-4 py-3'
                : 'mb-3'
              : flush
                ? 'pf-panel-head px-4 py-3'
                : 'pf-panel-head mb-4 pb-3',
            headerClassName,
          )}
          data-emphasis={attention ? 'attention' : undefined}
        >
          {/* Wraps instead of truncating, so a narrow panel moves its note below a full title. */}
          <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0'>
            {title && (
              <Heading
                className={cn(
                  'flex items-center gap-2 leading-6 tracking-tight',
                  quiet
                    ? 'text-sm font-semibold text-studio-ink-muted'
                    : 'text-base font-bold text-studio-ink dark:text-stone-50',
                )}
              >
                {Icon &&
                  (quiet ? (
                    <Icon
                      className='size-4 shrink-0 text-studio-ink-subtle dark:text-stone-400'
                      aria-hidden='true'
                    />
                  ) : (
                    <span
                      aria-hidden='true'
                      className={cn(
                        'grid size-7 shrink-0 place-items-center rounded-lg',
                        tone
                          ? toneTileClasses[tone]
                          : attention
                            ? toneTileClasses.brand
                            : toneTileClasses.neutral,
                      )}
                    >
                      <Icon className='size-4' />
                    </span>
                  ))}
                {title}
              </Heading>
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
      {headline != null && (
        <div className={cn('mb-3', flush && 'px-4')} data-testid='panel-headline'>
          <div className='text-3xl font-bold leading-tight tabular-nums tracking-tight text-studio-ink dark:text-stone-50'>
            {headline}
          </div>
          {headlineNote && (
            <div className='mt-0.5 text-xs tabular-nums text-studio-ink-subtle dark:text-stone-400'>
              {headlineNote}
            </div>
          )}
        </div>
      )}
      {body}
    </Card>
  );
});
