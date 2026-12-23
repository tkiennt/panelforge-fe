import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { buildEditorReviewQueueUrl, buildSeriesPath } from '@/app/routePaths';
import { Panel } from '@/shared/ui/dashboard';
import { Skeleton } from '@/shared/ui/Skeleton';
import type { SeriesWorkRow } from '@/roles/editor/utils/seriesWork';

const LINK_CLASS =
  'focus-ring rounded font-semibold text-studio-accent-text underline-offset-2 hover:underline';

export const EditorSeriesWorkTable: React.FC<{
  workspaceId: string;
  rows: SeriesWorkRow[];
  loading?: boolean;
  queueReady: boolean;
}> = ({ workspaceId, rows, loading, queueReady }) => {
  const { t } = useTranslation('workspace');
  const none = (
    <span className='text-studio-ink-subtle dark:text-stone-500'>
      <span aria-hidden='true'>—</span>
      <span className='sr-only'>{t('editorOverview.seriesWork.none')}</span>
    </span>
  );

  return (
    <Panel title={t('editorOverview.seriesWork.title')} flush data-testid='panel-series-work'>
      {loading ? (
        <div className='space-y-2 p-4'>
          <Skeleton className='h-8 w-full rounded' />
          <Skeleton className='h-8 w-full rounded' />
        </div>
      ) : (
        <table className='w-full table-fixed text-sm'>
          <thead>
            <tr className='border-b border-studio-line-soft text-left text-xs text-studio-ink-muted dark:border-stone-800 dark:text-stone-400'>
              <th scope='col' className='px-4 py-2 font-medium'>
                {t('editorOverview.seriesWork.colSeries')}
              </th>
              <th scope='col' className='w-[30%] px-3 py-2 font-medium'>
                {t('editorOverview.seriesWork.colAssign')}
              </th>
              <th scope='col' className='w-[34%] px-4 py-2 font-medium'>
                {t('editorOverview.seriesWork.colReview')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const reviewParts = [
                row.chapterNumbers.length > 0 &&
                  row.chapterNumbers
                    .map((n) => t('editorOverview.seriesWork.chapter', { n }))
                    .join(', '),
                row.bibleReview > 0 &&
                  t('editorOverview.seriesWork.bible', { count: row.bibleReview }),
              ].filter(Boolean);
              return (
                <tr
                  key={row.id}
                  className='border-b border-studio-line-soft last:border-0 dark:border-stone-800'
                  data-testid={`series-work-${row.id}`}
                >
                  <th scope='row' className='px-4 py-2.5 text-left font-medium'>
                    <Link
                      to={buildSeriesPath(workspaceId, row.id, 'overview')}
                      className='focus-ring block truncate rounded text-studio-ink hover:underline dark:text-stone-100'
                    >
                      {row.title}
                    </Link>
                  </th>
                  <td className='px-3 py-2.5' data-testid={`series-work-assign-${row.id}`}>
                    {row.unassigned === undefined ? (
                      <Skeleton className='h-4 w-16 rounded' />
                    ) : row.unassigned === null ? (
                      <span className='text-xs text-rose-700 dark:text-rose-300'>
                        {t('editorOverview.seriesWork.loadError')}
                      </span>
                    ) : row.unassigned > 0 ? (
                      <Link
                        to={`${buildSeriesPath(workspaceId, row.id, 'bible')}?view=production`}
                        className={LINK_CLASS}
                      >
                        {t('editorOverview.seriesWork.unassigned', { count: row.unassigned })}
                      </Link>
                    ) : (
                      none
                    )}
                  </td>
                  <td className='px-4 py-2.5' data-testid={`series-work-review-${row.id}`}>
                    {!queueReady ? (
                      <Skeleton className='h-4 w-20 rounded' />
                    ) : reviewParts.length > 0 ? (
                      <Link
                        to={buildEditorReviewQueueUrl(workspaceId, row.id)}
                        className={LINK_CLASS}
                      >
                        {reviewParts.join(' · ')}
                      </Link>
                    ) : (
                      none
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
};
