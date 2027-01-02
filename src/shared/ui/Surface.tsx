import React, { forwardRef, useContext } from 'react';
import { cn } from '@/lib/utils';
import { CountChip } from './CountChip';

export type SurfaceTone = 'brand' | 'ai' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type HeadingLevel = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

const CardContext = React.createContext<{ tone: SurfaceTone }>({ tone: 'brand' });

const featuredBorderClasses: Record<SurfaceTone, string> = {
  brand: 'border-t-[3px] border-t-accent',
  ai: 'border-t-[3px] border-t-studio-ai',
  success: 'border-t-[3px] border-t-studio-success',
  warning: 'border-t-[3px] border-t-studio-warning',
  danger: 'border-t-[3px] border-t-studio-danger',
  info: 'border-t-[3px] border-t-studio-info',
  neutral: 'border-t-[3px] border-t-studio-line-strong',
};

export const toneTileClasses: Record<SurfaceTone, string> = {
  brand: 'bg-accent-soft text-accent-dark',
  ai: 'bg-studio-ai-soft text-studio-ai',
  success: 'bg-studio-mint-soft text-studio-success',
  warning: 'bg-studio-warning-soft text-studio-warning',
  danger: 'bg-studio-danger-soft text-studio-danger',
  info: 'bg-studio-info-soft text-studio-info',
  neutral: 'bg-studio-hover text-studio-ink-muted',
};

/* -------------------------------------------------------------------------- */
/* PageHeader                                                                 */
/* -------------------------------------------------------------------------- */

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: React.ReactNode;
  /** Hình nhận diện đặt thay ô icon (vd bìa series), không bọc khung icon. Chỉ dùng ở variant page/card. */
  media?: React.ReactNode;
  eyebrow?: React.ReactNode;
  title?: React.ReactNode;
  titleAriaLabel?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  variant?: 'page' | 'toolbar' | 'card';
  as?: HeadingLevel;
  headingLevel?: HeadingLevel;
  /** Vạch nhấn cam nhỏ dưới header (mặc định bật với variant="page", tắt với variant="card"). */
  accentRule?: boolean;
  /** Header chung đã hiện tên này: từ lg trở lên chỉ giữ tiêu đề cho trình đọc màn hình. */
  titleInTopbar?: boolean;
}

export const PageHeader = forwardRef<HTMLDivElement, PageHeaderProps>(function PageHeader(
  {
    icon,
    media,
    eyebrow,
    title,
    titleAriaLabel,
    description,
    actions,
    variant = 'page',
    as,
    headingLevel,
    accentRule,
    titleInTopbar = false,
    className,
    children,
    ...props
  },
  ref,
) {
  const HeadingTag = as ?? headingLevel ?? 'h1';
  const showAccentRule = accentRule ?? variant === 'page';
  const isPage = variant === 'page';

  if (variant === 'toolbar') {
    return (
      <div
        ref={ref}
        className={cn(
          'relative flex items-center justify-between border-b border-studio-line-soft bg-studio-paper-pure/95 px-4 py-2.5 shadow-[inset_0_2px_0_var(--studio-accent)]',
          className,
        )}
        {...props}
      >
        {children ?? (
          <>
            <div className='flex min-w-0 items-center gap-3'>
              {icon && (
                <div className='grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-dark [&_svg]:size-4'>
                  {icon}
                </div>
              )}
              <div className='min-w-0'>
                {eyebrow && (
                  <div className='text-xs font-semibold uppercase tracking-wider text-sienna'>
                    {eyebrow}
                  </div>
                )}
                {title && (
                  <HeadingTag
                    aria-label={titleAriaLabel}
                    className='truncate text-base font-bold text-studio-ink'
                  >
                    {title}
                  </HeadingTag>
                )}
                {description && (
                  <div className='truncate text-xs text-studio-ink-muted'>{description}</div>
                )}
              </div>
            </div>
            {actions && <div className='flex shrink-0 items-center gap-2'>{actions}</div>}
          </>
        )}
      </div>
    );
  }

  const isCard = variant === 'card';

  return (
    <div
      ref={ref}
      className={cn(
        'relative border-b border-head-line',
        isCard ? 'bg-head-wash px-5 py-3.5' : 'pb-4 pt-1',
        isPage && 'v3:border-studio-ink',
        className,
      )}
      {...props}
    >
      {children ?? (
        <div
          className={cn(
            'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
            isPage && 'v3:sm:items-end',
          )}
        >
          <div className={cn('flex gap-3.5', isCard || media ? 'items-center' : 'items-start')}>
            {media}
            {!media && icon && (
              <div
                className={cn(
                  'grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-dark [&_svg]:size-5',
                  isPage && 'v3:hidden',
                )}
              >
                {icon}
              </div>
            )}
            <div className='min-w-0'>
              {eyebrow && (
                <div
                  className={cn(
                    'text-xs font-semibold uppercase tracking-wider text-sienna',
                    titleInTopbar && 'lg:hidden',
                  )}
                >
                  {eyebrow}
                </div>
              )}
              {title && (
                <HeadingTag
                  aria-label={titleAriaLabel}
                  className={cn(
                    'font-serif font-bold text-studio-ink',
                    isCard ? 'text-xl sm:text-2xl leading-tight' : 'pf-page-title text-2xl',
                    titleInTopbar && 'lg:sr-only',
                  )}
                >
                  {title}
                </HeadingTag>
              )}
              {description && (
                <div
                  className={cn(
                    isCard
                      ? 'mt-0.5 text-xs text-studio-ink-muted'
                      : 'mt-1 text-sm text-studio-ink-muted',
                  )}
                >
                  {description}
                </div>
              )}
            </div>
          </div>
          {actions && <div className='flex shrink-0 items-center gap-2'>{actions}</div>}
        </div>
      )}
      {showAccentRule && (
        <span
          className='absolute -bottom-px left-0 h-[3px] w-12 bg-accent v3:hidden'
          aria-hidden='true'
        />
      )}
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* SectionHeader                                                              */
/* -------------------------------------------------------------------------- */

export interface SectionHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  count?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  level?: HeadingLevel;
  as?: HeadingLevel;
}

export const SectionHeader = forwardRef<HTMLDivElement, SectionHeaderProps>(function SectionHeader(
  { eyebrow, title, count, note, actions, level, as, className, ...props },
  ref,
) {
  const HeadingTag = as ?? level ?? 'h2';

  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
      {...props}
    >
      <div>
        {eyebrow && (
          <span className='text-xs font-semibold uppercase tracking-wider text-sienna'>
            {eyebrow}
          </span>
        )}
        <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
          <HeadingTag className='text-lg font-bold text-studio-ink'>{title}</HeadingTag>
          {count !== undefined && count !== null && <CountChip>{count}</CountChip>}
          {note && <span className='text-xs font-normal text-studio-ink-subtle'>{note}</span>}
        </div>
      </div>
      {actions && <div className='flex shrink-0 items-center gap-2'>{actions}</div>}
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Card                                                                       */
/* -------------------------------------------------------------------------- */

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';
export type CardRadius = 'lg' | 'xl' | '2xl';

const cardPaddingClasses: Record<CardPadding, string> = {
  none: 'p-0',
  sm: 'py-2',
  md: 'py-3',
  lg: 'py-4',
};

export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: SurfaceTone;
  featured?: boolean;
  interactive?: boolean;
  as?: 'section' | 'article' | 'div';
  /** Đệm trong thẻ. Bỏ trống = không đệm (dùng CardHeader/CardBody hoặc tự đệm). */
  padding?: CardPadding;
  /** Không còn tác dụng từ khi bỏ khung thẻ (2026-12-23); giữ để nơi gọi cũ không vỡ. */
  radius?: CardRadius;
  /** Tiêu đề phần đầu thẻ (tuỳ chọn, thay thế cho việc tự bọc CardHeader). */
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  bodyClassName?: string;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  {
    tone = 'brand',
    featured = false,
    interactive = false,
    as = 'div',
    padding,
    radius: _radius,
    title,
    description,
    actions,
    bodyClassName,
    className,
    children,
    ...props
  },
  ref,
) {
  const Component = as;
  const hasHeader = Boolean(title || actions);
  const wrapBody = hasHeader || Boolean(bodyClassName);

  return (
    <CardContext.Provider value={{ tone }}>
      <Component
        ref={ref}
        className={cn(
          'text-studio-ink',
          padding && cardPaddingClasses[padding],
          interactive &&
            'cursor-pointer border-b border-studio-line transition-studio hover:bg-studio-hover',
          featured && featuredBorderClasses[tone],
          className,
        )}
        {...props}
      >
        {hasHeader && (
          <header className='flex flex-wrap items-center justify-between gap-3 border-b border-studio-line pb-2'>
            <div className='min-w-0'>
              {title && <h2 className='text-lg font-bold text-studio-ink'>{title}</h2>}
              {description && (
                <p className='mt-0.5 text-sm text-studio-ink-subtle'>{description}</p>
              )}
            </div>
            {actions && (
              <div className='flex flex-wrap items-center gap-2 min-w-0 max-w-full'>{actions}</div>
            )}
          </header>
        )}
        {wrapBody ? (
          <div className={cn('min-w-0', hasHeader && 'pt-3', bodyClassName)}>{children}</div>
        ) : (
          children
        )}
      </Component>
    </CardContext.Provider>
  );
});

/* -------------------------------------------------------------------------- */
/* CardHeader                                                                 */
/* -------------------------------------------------------------------------- */

export interface CardHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: SurfaceTone;
  titleAs?: HeadingLevel | 'span' | 'div';
}

export const CardHeader = forwardRef<HTMLDivElement, CardHeaderProps>(function CardHeader(
  { icon, title, subtitle, actions, tone, titleAs: TitleTag = 'div', className, ...props },
  ref,
) {
  const context = useContext(CardContext);
  const resolvedTone = tone ?? context.tone;

  return (
    <div
      ref={ref}
      className={cn(
        'flex items-center justify-between gap-3 border-b border-studio-line pb-2.5',
        className,
      )}
      {...props}
    >
      <div className='flex min-w-0 items-center gap-2.5'>
        {icon && (
          <div
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4',
              toneTileClasses[resolvedTone],
            )}
          >
            {icon}
          </div>
        )}
        <div className='min-w-0'>
          <TitleTag className='truncate text-sm font-bold text-studio-ink'>{title}</TitleTag>
          {subtitle && <p className='truncate text-xs text-studio-ink-muted'>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className='flex shrink-0 items-center gap-2'>{actions}</div>}
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* CardBody                                                                   */
/* -------------------------------------------------------------------------- */

export type CardBodyProps = React.HTMLAttributes<HTMLDivElement>;

export const CardBody = forwardRef<HTMLDivElement, CardBodyProps>(function CardBody(
  { className, children, ...props },
  ref,
) {
  return (
    <div ref={ref} className={cn('py-3', className)} {...props}>
      {children}
    </div>
  );
});
