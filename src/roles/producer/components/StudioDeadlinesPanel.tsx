import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatWorkDayMonth } from '@/shared/lib/workDisplay';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { buildChapterProductionUrl, buildStudioScheduleUrl } from '@/app/routePaths';

const ROWS = 5;

export interface StudioDeadline {
  seriesId: string;
  seriesTitle: string;
  chapterId: string;
  chapterNumber: number;
  phaseLabel: string;
  due: Date;
  overdue: boolean;
}

interface StudioDeadlinesPanelProps {
  workspaceId: string;
  deadlines: readonly StudioDeadline[];
  loading: boolean;
}

/** Chương đã quá hạn hoặc tới hạn trong bảy ngày. */
export const StudioDeadlinesPanel: React.FC<StudioDeadlinesPanelProps> = ({
  workspaceId,
  deadlines,
  loading,
}) => {
  const { t, lang } = useTranslation('workspace');
  if (!loading && deadlines.length === 0) return null;
  const hidden = deadlines.length - ROWS;
  return (
    <Panel
      title={t('producerStudioOverview.deadlines.title')}
      loading={loading}
      data-testid='studio-deadlines'
      actions={
        <Link
          to={buildStudioScheduleUrl(workspaceId)}
          className='focus-ring rounded-sm text-xs font-semibold text-studio-accent-text hover:underline'
        >
          {t('producerStudioOverview.deadlines.schedule')}
        </Link>
      }
    >
      <ul className='-mt-3 divide-y divide-studio-line-soft'>
        {deadlines.slice(0, ROWS).map((d) => (
          <li key={d.chapterId}>
            <Link
              to={buildChapterProductionUrl(workspaceId, d.seriesId, { chapterId: d.chapterId })}
              className='focus-ring flex items-center justify-between gap-3 px-1 py-2.5 transition-colors hover:bg-studio-hover motion-reduce:transition-none'
            >
              <span className='min-w-0'>
                <span className='block truncate text-sm font-semibold text-studio-ink'>
                  {d.seriesTitle} ·{' '}
                  {t('producerStudioOverview.series.chapterShort', { number: d.chapterNumber })}
                </span>
                <span className='block truncate text-xs text-studio-ink-muted'>
                  {d.phaseLabel}
                  {d.overdue && (
                    <>
                      {' · '}
                      <span className='font-medium text-studio-danger'>
                        {t('producerStudioOverview.deadlines.overdue')}
                      </span>
                    </>
                  )}
                </span>
              </span>
              <time
                dateTime={d.due.toISOString()}
                className={cn(
                  'shrink-0 font-mono text-xs tabular-nums',
                  d.overdue ? 'font-semibold text-studio-danger' : 'text-studio-ink-muted',
                )}
              >
                {formatWorkDayMonth(d.due, lang)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className='mt-2 px-1 text-xs text-studio-ink-muted'>
          {t('producerStudioOverview.deadlines.more', { count: hidden })}
        </p>
      )}
    </Panel>
  );
};
