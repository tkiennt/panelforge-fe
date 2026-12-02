import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Skeleton } from '@/shared/ui/Skeleton';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import type { SeriesTodoItem, SeriesTodoSeverity } from '../../lib/seriesOverview';
import { InlineRetry } from './InlineRetry';

const VISIBLE_LIMIT = 8;

const severityDot: Record<SeriesTodoSeverity, string> = {
  bad: toneTokens.bad.dot,
  warn: toneTokens.warn.dot,
  info: toneTokens.doing.dot,
};

export interface SeriesTodoSourceError {
  key: string;
  message: string;
  onRetry: () => void;
}

export interface SeriesTodoPanelProps {
  items: SeriesTodoItem[];
  isLoading: boolean;
  errors: SeriesTodoSourceError[];
}

export const SeriesTodoPanel: React.FC<SeriesTodoPanelProps> = ({ items, isLoading, errors }) => {
  const { t } = useTranslation('production');
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, VISIBLE_LIMIT);
  const hiddenCount = items.length - VISIBLE_LIMIT;

  if (!isLoading && errors.length === 0 && items.length === 0) {
    return (
      <p
        data-testid='series-todo-empty'
        className='flex items-center gap-2 px-1 text-xs font-medium text-emerald-700 dark:text-emerald-300'
      >
        <CircleCheck className='size-4 shrink-0' aria-hidden='true' />
        {t('producerOverview.todos.empty')}
      </p>
    );
  }

  return (
    <Panel
      data-testid='panel-series-todos'
      title={t('producerOverview.todos.title')}
      note={isLoading ? undefined : t('producerOverview.todos.note', { count: items.length })}
    >
      {errors.length > 0 && (
        <div className='mb-2 flex flex-col gap-1.5'>
          {errors.map((err) => (
            <InlineRetry key={err.key} message={err.message} onRetry={err.onRetry} />
          ))}
        </div>
      )}

      {isLoading ? (
        <div className='space-y-2' aria-busy='true'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-2/3' />
        </div>
      ) : (
        <ul className='divide-y divide-stone-100 dark:divide-stone-800'>
          {visible.map((item) => (
            <li
              key={item.id}
              data-testid={`series-todo-${item.id}`}
              className='flex items-center gap-3 py-2 first:pt-0 last:pb-0'
            >
              <span
                className={cn('size-2 rounded-full shrink-0', severityDot[item.severity])}
                aria-hidden='true'
              />
              <div className='min-w-0 flex-1'>
                <div className='text-xs font-semibold text-stone-900 dark:text-stone-100 truncate'>
                  {item.title}
                </div>
                {item.description && (
                  <div className='text-xs text-stone-500 dark:text-stone-400 truncate'>
                    {item.description}
                  </div>
                )}
              </div>
              <Link
                to={item.targetUrl}
                className={cn(
                  'focus-ring shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                  item.severity === 'bad'
                    ? 'border-transparent bg-[var(--studio-accent)] text-white hover:opacity-90'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800',
                )}
              >
                {item.actionLabel}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {!isLoading && hiddenCount > 0 && (
        <button
          type='button'
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className='focus-ring mt-2 rounded text-xs font-medium text-stone-600 underline hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-100'
        >
          {expanded
            ? t('producerOverview.todos.showLess')
            : t('producerOverview.todos.showAll', { count: items.length })}
        </button>
      )}
    </Panel>
  );
};
