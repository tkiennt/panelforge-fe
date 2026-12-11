import React, { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Skeleton } from '@/shared/ui';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { seriesService } from '@/services/series.service';
import { buildChapterRows } from '@/roles/producer/lib/studioDashboard';

const VISIBLE = 3;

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

  return (
    <div
      className='rounded-lg border border-studio-line-soft/80 bg-studio-paper-warm/60 px-2.5 py-2'
      data-testid={`ws-card-chapter-progress-${workspaceId}`}
    >
      <p className='mb-1.5 text-xs font-semibold text-studio-ink-muted'>
        {t('shelf.chapterProgress.title')}
      </p>
      {pending ? (
        <div className='space-y-1.5' aria-busy='true'>
          <Skeleton className='h-3 rounded' />
          <Skeleton className='h-3 w-3/4 rounded' />
        </div>
      ) : failed && active.length === 0 ? (
        <p className='text-xs text-rose-700'>{t('shelf.chapterProgress.loadError')}</p>
      ) : active.length === 0 ? (
        <p className='text-xs text-studio-ink-subtle'>{t('shelf.chapterProgress.empty')}</p>
      ) : (
        <ul className='space-y-1'>
          {active.slice(0, VISIBLE).map((r) => {
            const pct = Math.round(r.percentComplete);
            const name = `${r.seriesTitle} · ${t('producerStudioOverview.dashboard.chapters.chapterNo', { number: r.chapterNumber })}`;
            return (
              <li
                key={r.chapterId}
                className='grid grid-cols-[minmax(0,1fr)_4rem_2.25rem] items-center gap-2 text-xs'
              >
                <span className='truncate text-studio-ink' title={name}>
                  {name}
                </span>
                <ProgressBar
                  className='h-1.5'
                  value={pct}
                  max={100}
                  tone={pct >= 100 ? 'success' : r.overdueAssignments > 0 ? 'danger' : 'brand'}
                  label={t('producerStudioOverview.dashboard.chapters.progressLabel', {
                    number: r.chapterNumber,
                    percent: pct,
                  })}
                />
                <span className='text-right font-mono tabular-nums text-studio-ink-muted'>
                  {pct}%
                </span>
              </li>
            );
          })}
          {active.length > VISIBLE && (
            <li className='text-xs text-studio-ink-subtle'>
              {t('shelf.chapterProgress.more', { count: active.length - VISIBLE })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
