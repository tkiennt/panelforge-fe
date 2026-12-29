import React, { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Popover, Skeleton, Pressable } from '@/shared/ui';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { seriesService } from '@/services/series.service';
import { buildChapterRows } from '@/roles/producer/lib/studioDashboard';

/**
 * Khung nhỏ dưới thẻ studio (Producer): tiến độ các chương đang làm.
 * shortcut: 1 + số series request cho mỗi thẻ (cùng cache với Tổng quan studio);
 * nếu Producer có nhiều studio/series, chuyển sang một endpoint tóm tắt ở BE.
 */
export const StudioChapterProgress: React.FC<{ workspaceId: string }> = ({ workspaceId }) => {
  const { t } = useTranslation('workspace');

  const seriesQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'seriesList'],
    queryFn: () => seriesService.fetchSeriesList(workspaceId),
  });
  const seriesList = useMemo(() => seriesQuery.data ?? [], [seriesQuery.data]);

  const progressQueries = useQueries({
    queries: seriesList.map((s) => ({
      queryKey: ['series', s.id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(s.id),
    })),
  });
  const progress = progressQueries.map((q) => q.data);
  const active = useMemo(
    () =>
      buildChapterRows(seriesList, progress).filter(
        (r) =>
          r.status === 'PreProduction' ||
          r.status === 'InProduction' ||
          r.status === 'ChapterApproved',
      ),
    [seriesList, progress],
  );

  const pending = seriesQuery.isPending || progressQueries.some((q) => q.isPending);
  const failed = seriesQuery.isError || progressQueries.some((q) => q.isError);

  const percent = active.length
    ? Math.round(active.reduce((sum, row) => sum + row.percentComplete, 0) / active.length)
    : 0;
  const overdue = active.some((row) => row.overdueAssignments > 0);
  return (
    <div data-testid={'ws-card-chapter-progress-' + workspaceId}>
      {pending ? (
        <Skeleton className='h-3 w-3/4' />
      ) : active.length === 0 ? (
        <span>{t(failed ? 'shelf.chapterProgress.loadError' : 'shelf.chapterProgress.empty')}</span>
      ) : (
        <Popover
          placement='bottom-start'
          className='wd-popover wd-chapter-list'
          aria-label={t('shelf.chapterProgress.title')}
          trigger={(props) => (
            <Pressable
              {...props}
              type='button'
              className='wd-chapters'
              title={t('shelf.chapterProgress.title')}
            >
              <span>{t('shelf.directory.active', { count: active.length })}</span>
              {!failed && (
                <>
                  <span>{percent}%</span>
                  <progress
                    className={overdue ? 'wd-overdue' : ''}
                    value={percent}
                    max={100}
                    aria-label={t('shelf.directory.average')}
                  />
                </>
              )}
            </Pressable>
          )}
        >
          {failed && <small role='alert'>{t('shelf.chapterProgress.loadError')}</small>}
          <ul>
            {active.map((r) => {
              const pct = Math.round(r.percentComplete);
              const name =
                r.seriesTitle +
                ' · ' +
                t('producerStudioOverview.dashboard.chapters.chapterNo', {
                  number: r.chapterNumber,
                });
              return (
                <li key={r.chapterId}>
                  <span title={name}>{name}</span>
                  <ProgressBar
                    value={pct}
                    max={100}
                    tone={pct >= 100 ? 'success' : r.overdueAssignments > 0 ? 'danger' : 'brand'}
                    label={name}
                  />
                  <span>{pct}%</span>
                </li>
              );
            })}
          </ul>
        </Popover>
      )}
    </div>
  );
};
