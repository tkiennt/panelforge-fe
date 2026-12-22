import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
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
  const dayMonth = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' });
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
      {deadlines.length === 0 ? (
        <p className='text-studio-ink-muted'>{t('producerStudioOverview.deadlines.empty')}</p>
      ) : (
        <ul className='space-y-2'>
          {deadlines.slice(0, ROWS).map((d) => (
            <li key={d.chapterId}>
              <Link
                to={buildChapterProductionUrl(workspaceId, d.seriesId, { chapterId: d.chapterId })}
                className='focus-ring flex items-center justify-between gap-3 rounded-lg border border-studio-line bg-studio-zone px-3 py-2 hover:bg-studio-hover'
              >
                <span className='min-w-0'>
                  <span className='block truncate text-sm font-semibold text-studio-ink'>
                    {d.seriesTitle} ·{' '}
                    {t('producerStudioOverview.series.chapterShort', { number: d.chapterNumber })}
                  </span>
                  <span className='block text-xs text-studio-ink-muted'>
                    {d.overdue
                      ? `${d.phaseLabel} · ${t('producerStudioOverview.deadlines.overdue')}`
                      : d.phaseLabel}
                  </span>
                </span>
                <time
                  dateTime={d.due.toISOString()}
                  className={cn(
                    'shrink-0 font-mono text-xs',
                    d.overdue ? 'text-studio-danger' : 'text-studio-ink-muted',
                  )}
                >
                  {dayMonth.format(d.due)}
                </time>
              </Link>
            </li>
          ))}
          {hidden > 0 && (
            <li className='text-xs text-studio-ink-muted'>
              {t('producerStudioOverview.deadlines.more', { count: hidden })}
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
};
