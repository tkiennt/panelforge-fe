import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Info,
  ListChecks,
  OctagonAlert,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { InlineRetry } from './InlineRetry';
import '@/styles/modules/lucian/lucian-093.css';

export type NeedsYouSeverity = 'bad' | 'warn' | 'info';

export interface NeedsYouItem {
  id: string;
  severity: NeedsYouSeverity;
  title: string;
  description?: string;
  actionLabel?: string;
  href?: string;
  /** Takes precedence over `href` for the action button. */
  onClick?: () => void;
  actionDisabled?: boolean;
  /** Retry link shown after the description when part of this row failed to load. */
  onRetryDescription?: () => void;
}

export interface NeedsYouSourceError {
  key: string;
  message: string;
  onRetry: () => void;
}

export interface NeedsYouLabels {
  title: string;
  note?: string;
  empty: string;
  showAll: string;
  showLess: string;
  /** Shown instead of the list when `error` is set and there are no items. */
  loadError?: string;
  /** Shown above the list when `error` is set and some items loaded. */
  partialError?: string;
  retry?: string;
}

export interface NeedsYouTestIds {
  panel?: string;
  item?: (id: string) => string;
  empty?: string;
  toggle?: string;
}

export interface NeedsYouPanelProps {
  items: NeedsYouItem[];
  isLoading: boolean;
  labels: NeedsYouLabels;
  /** Aggregate failure with one retry for every source (studio level). */
  error?: { onRetry: () => void } | null;
  /** One retry row per failed source, listed above the items (series level). */
  sourceErrors?: NeedsYouSourceError[];
  /**
   * `default`: buttons, loading only while nothing is shown, empty state inside the panel.
   * `compact`: pill links, empty state as a single line without the panel.
   */
  variant?: 'default' | 'compact';
  limit?: number;
  /**
   * Decision block the eye should land on first: tinted attention surface, count chip,
   * one card per item with severity icon + label, first action as the primary button.
   * Only applies to the `default` variant.
   */
  emphasis?: boolean;
  /**
   * With `emphasis`: each card is one click target for its action, and the action is the
   * primary button instead of lighting up on hover. For short queues where every item is
   * the user's next step.
   */
  primaryRowAction?: boolean;
  actions?: React.ReactNode;
  /** Passed to the Panel header, e.g. `flex-wrap` so actions drop below a long title on phones. */
  headerClassName?: string;
  className?: string;
  testIds?: NeedsYouTestIds;
}

const severityDot: Record<NeedsYouSeverity, string> = {
  bad: toneTokens.bad.dot,
  warn: toneTokens.warn.dot,
  info: toneTokens.doing.dot,
};

const severityCard: Record<
  NeedsYouSeverity,
  { icon: LucideIcon; border: string; text: string; labelKey: string; defaultLabel: string }
> = {
  bad: {
    icon: OctagonAlert,
    border: 'border-l-rose-500 dark:border-l-rose-400',
    text: 'text-rose-700 dark:text-rose-300',
    labelKey: 'needsYou.severity.bad',
    defaultLabel: 'Gấp',
  },
  warn: {
    icon: CircleAlert,
    border: 'border-l-amber-500 dark:border-l-amber-400',
    text: 'text-amber-700 dark:text-amber-300',
    labelKey: 'needsYou.severity.warn',
    defaultLabel: 'Cần xử lý',
  },
  info: {
    icon: Info,
    border: 'border-l-blue-500 dark:border-l-blue-400',
    text: 'text-blue-700 dark:text-blue-300',
    labelKey: 'needsYou.severity.info',
    defaultLabel: 'Lưu ý',
  },
};

const compactActionClass = (severity: NeedsYouSeverity) =>
  cn(
    'focus-ring shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
    severity === 'bad'
      ? 'border-transparent bg-[var(--studio-accent)] text-white hover:opacity-90'
      : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-paper-warm dark:border-stone-700 dark:bg-studio-paper-pure dark:text-stone-200 dark:hover:bg-stone-800',
  );

export const NeedsYouPanel: React.FC<NeedsYouPanelProps> = ({
  items,
  isLoading,
  labels,
  error,
  sourceErrors = [],
  variant = 'default',
  limit = 8,
  emphasis: emphasisProp = false,
  primaryRowAction: primaryRowActionProp = false,
  actions,
  headerClassName,
  className,
  testIds = {},
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation('shared');
  const [expanded, setExpanded] = useState(false);
  // Lucian #093: celebrate only when a list that had items is cleared, not when it loads empty.
  const [hadItems, setHadItems] = useState(false);
  if (items.length > 0 && !hadItems) setHadItems(true);
  const celebrate = hadItems && items.length === 0 && !isLoading;
  const doneLine = (iconClass: string) => (
    <>
      <span className='u093' data-play={celebrate || undefined}>
        <CircleCheck className={cn('u093-ck shrink-0', iconClass)} aria-hidden='true' />
      </span>
      <span className='u093-text' data-play={celebrate || undefined}>
        {labels.empty}
      </span>
    </>
  );
  const compact = variant === 'compact';
  const emphasis = emphasisProp && !compact;
  const rowAction = primaryRowActionProp && emphasis;
  const visible = expanded ? items : items.slice(0, limit);
  const hasMore = items.length > limit;

  if (compact && !isLoading && !error && sourceErrors.length === 0 && items.length === 0) {
    return (
      <p
        data-testid={testIds.empty}
        className='flex items-center gap-2 px-1 text-xs font-medium text-emerald-700 dark:text-emerald-300'
      >
        {doneLine('size-4')}
      </p>
    );
  }

  const runAction = (item: NeedsYouItem) => {
    if (item.actionDisabled) return;
    if (item.onClick) item.onClick();
    else if (item.href) navigate(item.href);
  };

  // Mouse shortcut only: keyboard and screen readers still reach the action through its button.
  const handleRowClick = (item: NeedsYouItem) => (e: React.MouseEvent<HTMLLIElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    runAction(item);
  };

  const renderAction = (item: NeedsYouItem) => {
    if (!item.actionLabel) return null;
    if (compact) {
      if (item.href && !item.onClick) {
        return (
          <Link to={item.href} className={compactActionClass(item.severity)}>
            {item.actionLabel}
          </Link>
        );
      }
      return (
        <button
          type='button'
          disabled={item.actionDisabled}
          onClick={item.onClick}
          className={compactActionClass(item.severity)}
        >
          {item.actionLabel}
        </button>
      );
    }
    return (
      <Button
        size='sm'
        variant={rowAction || (!emphasis && item.severity === 'bad') ? 'primary' : 'secondary'}
        disabled={item.actionDisabled}
        onClick={() => runAction(item)}
        className={cn(
          'shrink-0',
          // The card the pointer or keyboard is on lights its action orange, so the colour follows
          // attention instead of being pinned to one position.
          emphasis &&
            !rowAction &&
            'group-hover:border-transparent group-hover:bg-studio-accent-hover group-hover:text-white group-hover:hover:bg-studio-accent-dark group-focus-within:border-transparent group-focus-within:bg-studio-accent-hover group-focus-within:text-white',
        )}
      >
        {item.actionLabel}
      </Button>
    );
  };

  const list = (
    <ul className='divide-y divide-studio-line-soft dark:divide-stone-800'>
      {visible.map((item) => (
        <li
          key={item.id}
          data-testid={testIds.item?.(item.id)}
          data-severity={compact ? undefined : item.severity}
          className='flex items-center gap-3 py-2 first:pt-0 last:pb-0'
        >
          <span
            className={cn(
              'rounded-full shrink-0',
              compact ? 'size-2' : 'size-2.5',
              severityDot[item.severity],
            )}
            aria-hidden='true'
          />
          <div className='min-w-0 flex-1'>
            <div className='text-xs font-semibold text-studio-ink dark:text-stone-100 truncate'>
              {item.title}
            </div>
            {compact ? (
              item.description && (
                <div className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate'>
                  {item.description}
                </div>
              )
            ) : (
              <div className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate'>
                <span>{item.description}</span>
                {item.onRetryDescription && (
                  <button
                    type='button'
                    onClick={item.onRetryDescription}
                    className='focus-ring underline text-rose-700 hover:text-rose-800 cursor-pointer ml-1.5 font-medium'
                  >
                    {labels.retry}
                  </button>
                )}
              </div>
            )}
          </div>
          {renderAction(item)}
        </li>
      ))}
    </ul>
  );

  const emphasisList = (
    <ul
      className={
        rowAction
          ? 'flex flex-col gap-2'
          : 'grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]'
      }
    >
      {visible.map((item) => {
        const sev = severityCard[item.severity];
        const SevIcon = sev.icon;
        return (
          <li
            key={item.id}
            data-testid={testIds.item?.(item.id)}
            data-severity={item.severity}
            onClick={rowAction && item.actionLabel ? handleRowClick(item) : undefined}
            className={cn(
              'group flex min-w-0 flex-col gap-2 rounded-lg border border-studio-line-soft/80 border-l-4 bg-studio-paper-pure p-3 shadow-xs transition-[border-color,box-shadow] hover:border-orange-200 hover:shadow-sm focus-within:border-orange-200 dark:border-stone-800 dark:bg-studio-paper-pure',
              rowAction && 'sm:flex-row sm:items-center sm:gap-4',
              rowAction && item.actionLabel && !item.actionDisabled && 'cursor-pointer',
              sev.border,
            )}
          >
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-xs font-semibold',
                rowAction && 'shrink-0',
                sev.text,
              )}
            >
              <SevIcon className='size-3.5 shrink-0' aria-hidden='true' />
              {t(sev.labelKey, sev.defaultLabel)}
            </span>
            <div className='min-w-0 flex-1'>
              <div className='text-sm font-semibold text-studio-ink dark:text-stone-100'>
                {item.title}
              </div>
              {(item.description || item.onRetryDescription) && (
                <div className='mt-0.5 text-xs text-studio-ink-muted dark:text-stone-400'>
                  <span>{item.description}</span>
                  {item.onRetryDescription && (
                    <button
                      type='button'
                      onClick={item.onRetryDescription}
                      className='focus-ring underline text-rose-700 hover:text-rose-800 cursor-pointer ml-1.5 font-medium'
                    >
                      {labels.retry}
                    </button>
                  )}
                </div>
              )}
            </div>
            {item.actionLabel && <div className='flex'>{renderAction(item)}</div>}
          </li>
        );
      })}
    </ul>
  );

  const toggle = hasMore ? (
    <button
      type='button'
      onClick={() => setExpanded((v) => !v)}
      aria-expanded={expanded}
      data-testid={testIds.toggle}
      className={
        compact
          ? 'focus-ring mt-2 rounded text-xs font-medium text-studio-ink-muted underline hover:text-studio-ink dark:text-stone-300 dark:hover:text-stone-100'
          : 'focus-ring mt-2 inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-accent-dark hover:underline cursor-pointer'
      }
    >
      {expanded ? labels.showLess : labels.showAll}
      {!compact && (
        <ChevronDown
          className={cn('size-3.5 transition-transform', expanded && 'rotate-180')}
          aria-hidden='true'
        />
      )}
    </button>
  ) : null;

  const renderDefaultBody = () => {
    if (isLoading && items.length === 0) {
      return (
        <div className='space-y-2' aria-busy='true'>
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className='h-10 rounded-lg' />
          ))}
        </div>
      );
    }
    if (error && items.length === 0) {
      return (
        <InlineRetry
          message={labels.loadError}
          retryLabel={labels.retry}
          onRetry={error.onRetry}
          block
        />
      );
    }
    if (items.length === 0) {
      return (
        <p
          data-testid={testIds.empty}
          className='flex items-center gap-2 py-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium'
        >
          {doneLine('size-4')}
        </p>
      );
    }
    return (
      <div>
        {error && (
          <div className='mb-2 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2'>
            <span>{labels.partialError}</span>
            <button
              type='button'
              onClick={error.onRetry}
              className='focus-ring underline font-medium cursor-pointer'
            >
              {labels.retry}
            </button>
          </div>
        )}
        {emphasis ? emphasisList : list}
        {toggle}
      </div>
    );
  };

  return (
    <Panel
      data-testid={testIds.panel}
      className={className}
      title={labels.title}
      note={labels.note}
      actions={actions}
      headerClassName={headerClassName}
      emphasis={emphasis ? 'attention' : 'default'}
      icon={emphasis ? ListChecks : undefined}
      count={emphasis && !isLoading && items.length > 0 ? items.length : undefined}
    >
      {sourceErrors.length > 0 && (
        <div className='mb-2 flex flex-col gap-1.5'>
          {sourceErrors.map((err) => (
            <InlineRetry
              key={err.key}
              message={err.message}
              retryLabel={labels.retry}
              onRetry={err.onRetry}
            />
          ))}
        </div>
      )}
      {compact && !error ? (
        isLoading ? (
          <div className='space-y-2' aria-busy='true'>
            <Skeleton className='h-9 w-full' />
            <Skeleton className='h-9 w-2/3' />
          </div>
        ) : (
          <>
            {list}
            {toggle}
          </>
        )
      ) : (
        renderDefaultBody()
      )}
    </Panel>
  );
};
