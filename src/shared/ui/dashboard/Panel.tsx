import React, { forwardRef } from 'react';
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
   * Không khối nào có khung: mục tách nhau bằng tiêu đề, đường kẻ và khoảng trắng.
   * `default`: thin rule under the title.
   * `attention`: thick orange rule and orange title, for the one block the user must act on.
   * `quiet`: smaller muted title, for reference blocks (others' work, progress).
   * `frame`: khung mực vuông của Studio, tiêu đề nhỏ trên một đường kẻ, không icon.
   */
  emphasis?: 'default' | 'attention' | 'quiet' | 'frame';
  /** Thân panel thành các hàng khung xương trong lúc tải. */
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
  const frame = emphasis === 'frame';

  let body = children;
  if (loading) {
    body = (
      <div
        aria-hidden='true'
        className={cn('flex flex-col gap-2.5', flush && 'py-3')}
        data-testid='panel-skeleton'
      >
        {Array.from({ length: skeletonRows }, (_, i) => (
          <SkeletonBone key={i} className={cn('h-4', i % 3 === 2 ? 'w-3/5' : 'w-full')} />
        ))}
      </div>
    );
  }

  if (frame && !flush) body = <div className='px-5 py-4'>{body}</div>;

  return (
    <Card
      ref={ref}
      tone={tone}
      className={cn('min-w-0', frame && 'border border-studio-ink bg-studio-paper-pure', className)}
      data-tone={attention ? 'attention' : undefined}
      data-emphasis={emphasis}
      aria-busy={loading || undefined}
      {...props}
    >
      {hasHeader && (
        <div
          className={cn(
            'flex min-h-10 items-center justify-between gap-2 border-b pb-2',
            attention ? 'border-b-2 border-studio-accent-dark' : 'border-studio-line',
            frame && 'min-h-12 border-studio-line-soft px-5 py-2',
            !flush && !frame && 'mb-3',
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
                  frame
                    ? 'text-sm font-bold text-studio-ink'
                    : quiet
                      ? 'text-sm font-semibold text-studio-ink-muted'
                      : attention
                        ? 'text-lg font-bold text-studio-accent-text'
                        : 'text-lg font-bold text-studio-ink dark:text-stone-50',
                )}
              >
                {Icon &&
                  !frame &&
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
                  frame && 'border-0 bg-transparent p-0 text-xs text-studio-ink-muted',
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
        <div className={cn('mb-3', flush && 'pt-3')} data-testid='panel-headline'>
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
