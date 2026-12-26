import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { buildEditorReviewQueueUrl, buildSeriesPath } from '@/app/routePaths';
import { Panel } from '@/shared/ui/dashboard';
import { Skeleton } from '@/shared/ui/Skeleton';
import type { SeriesWorkRow } from '@/roles/editor/utils/seriesWork';

const LINK_CLASS =
  'focus-ring inline-flex min-w-10 min-h-10 items-center font-semibold text-studio-ink underline-offset-2 hover:underline';

export const EditorSeriesWorkTable: React.FC<{
  workspaceId: string;
  rows: SeriesWorkRow[];
  loading?: boolean;
  queueReady: boolean;
}> = ({ workspaceId, rows, loading, queueReady }) => {
  const { t } = useTranslation('workspace');
  const none = (
    <span className='text-studio-ink-subtle'>
      <span aria-hidden='true'>—</span>
      <span className='sr-only'>{t('editorOverview.seriesWork.none')}</span>
    </span>
  );

  return (
    <Panel
      emphasis='frame'
      title={t('editorOverview.seriesWork.title')}
      flush
      data-testid='panel-series-work'
    >
      {loading ? (
        <div className='space-y-2 p-4'>
          <Skeleton className='h-8 w-full rounded-none' />
          <Skeleton className='h-8 w-full rounded-none' />
        </div>
      ) : (
        <table className='w-full table-fixed text-sm max-sm:text-xs'>
          <thead>
            <tr className='border-b border-studio-line-soft text-left text-xs text-studio-ink-muted'>
              <th scope='col' className='px-2 py-2 font-medium'>
                {t('editorOverview.seriesWork.colSeries')}
              </th>
              <th scope='col' className='w-[36%] px-2 py-2 font-medium'>
                {t('editorOverview.seriesWork.colAssign')}
              </th>
              <th scope='col' className='w-[26%] px-2 py-2 font-medium'>
                {t('editorOverview.openQueue')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const hasReview = row.chapterNumbers.length > 0 || row.bibleReview > 0;
              return (
                <tr
                  key={row.id}
                  className='border-b border-studio-line-soft last:border-0'
                  data-testid={`series-work-${row.id}`}
                >
                  <th scope='row' className='px-2 py-1 text-left font-medium'>
                    <Link
                      to={buildSeriesPath(workspaceId, row.id, 'overview')}
                      className='focus-ring flex min-h-10 items-center break-words text-studio-ink hover:underline'
                    >
                      {row.title}
                    </Link>
                  </th>
                  <td className='px-2 py-1' data-testid={`series-work-assign-${row.id}`}>
                    {row.unassigned === undefined ? (
                      <Skeleton className='h-4 w-16 rounded-none' />
                    ) : row.unassigned === null ? (
                      <span className='text-xs text-studio-danger'>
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
                  <td className='px-2 py-1' data-testid={`series-work-review-${row.id}`}>
                    {!queueReady ? (
                      <Skeleton className='h-4 w-20 rounded-none' />
                    ) : hasReview ? (
                      <Link
                        to={buildEditorReviewQueueUrl(workspaceId, row.id)}
                        className={LINK_CLASS}
                      >
                        {t('editorOverview.openItem')}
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
