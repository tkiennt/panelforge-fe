import React, { useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { FilterChips, Panel, phaseTokens } from '@/shared/ui/dashboard';
import { GanttTimeline, type SeriesScheduleData } from '@/shared/ui/dashboard/GanttTimeline';
import { formatDate } from '@/shared/ui/dashboard/format';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { isChapterDueSoon, isChapterOverdue, parseScheduleDate } from '@/shared/lib/schedule';
import { filterEditorSeries, useEditorQueue } from '@/roles/editor/hooks';

export interface EditorScheduleViewProps {
  currentUserId?: string | null;
  workspaceRole?: string | null;
}

interface AttentionRow {
  chapter: ChapterDto;
  seriesId: string;
  seriesTitle: string;
  due: Date;
  overdue: boolean;
}

/** E03 · Lịch hạn chỉ xem của Editor: Gantt dùng chung với Producer, chỉ series mình là Editor. */
export const EditorScheduleView: React.FC<EditorScheduleViewProps> = ({
  currentUserId,
  workspaceRole,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedSeriesId = searchParams.get('series') || 'all';
  const editorQueue = useEditorQueue(workspaceId, { currentUserId, workspaceRole });
  const [now] = React.useState(() => new Date());

  const seriesQuery = useQuery({
    queryKey: ['editor-studio-overview-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });
  const editorSeries = useMemo(
    () =>
      filterEditorSeries(
        seriesQuery.data ?? [],
        currentUserId ?? null,
        String(workspaceRole ?? ''),
        {
          currentUserId,
          workspaceRole,
        },
      ),
    [seriesQuery.data, currentUserId, workspaceRole],
  );
  const chapterQueries = useQueries({
    queries: editorSeries.map((s) => ({
      queryKey: ['series-chapters', s.id, 100],
      queryFn: () => chapterService.getChaptersBySeries(s.id, 1, 100),
      staleTime: 60 * 1000,
    })),
  });

  const visibleIndexes = useMemo(
    () =>
      editorSeries
        .map((s, idx) => ({ s, idx }))
        .filter(({ s }) => selectedSeriesId === 'all' || s.id === selectedSeriesId)
        .map(({ idx }) => idx),
    [editorSeries, selectedSeriesId],
  );

  const timelineData: SeriesScheduleData[] = visibleIndexes.map((idx) => {
    const q = chapterQueries[idx];
    return {
      series: editorSeries[idx],
      chapters: q?.data?.items ?? [],
      isLoading: q?.isLoading,
      isError: q?.isError,
      onRetry: () => void q?.refetch(),
    };
  });

  const attention: AttentionRow[] = visibleIndexes
    .flatMap((idx) =>
      (chapterQueries[idx]?.data?.items ?? []).flatMap((chapter) => {
        if (chapterStatusToPhase(chapter.status) === 'published') return [];
        const due = parseScheduleDate(chapter.targetReleaseDate);
        if (!due) return [];
        const overdue = isChapterOverdue(due, now);
        if (!overdue && !isChapterDueSoon(due, now)) return [];
        return [
          {
            chapter,
            seriesId: editorSeries[idx].id,
            seriesTitle: editorSeries[idx].title,
            due,
            overdue,
          },
        ];
      }),
    )
    .sort((a, b) => a.due.getTime() - b.due.getTime());

  const editorStatus = (chapterId: string) => {
    const items = editorQueue.queue.filter((q) => q.chapterId === chapterId);
    if (items.length === 0) return t('production.schedule.nothingForYou', 'Không có mục chờ bạn');
    return t(
      'production.schedule.waitingForYou',
      { n: items.length },
      `${items.length} mục chờ bạn`,
    );
  };

  const visibleQueries = visibleIndexes.map((idx) => ({
    series: editorSeries[idx],
    query: chapterQueries[idx],
  }));
  const attentionLoading = visibleQueries.some(({ query }) => query?.isLoading);
  const failedQueries = visibleQueries.filter(({ query }) => query?.isError);
  const unknownSeries =
    selectedSeriesId !== 'all' && !editorSeries.some((s) => s.id === selectedSeriesId);
  const hasNoChapters =
    !attentionLoading &&
    failedQueries.length === 0 &&
    visibleQueries.every(({ query }) =>
      (query?.data?.items ?? []).every((c) => chapterStatusToPhase(c.status) === 'published'),
    );

  const seriesOptions = [
    { id: 'all', label: t('production.schedule.allSeries', 'Tất cả series') },
    ...editorSeries.map((s) => ({ id: s.id, label: s.title })),
  ];

  const handleSeriesChange = (id: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === 'all') next.delete('series');
        else next.set('series', id);
        return next;
      },
      { replace: true },
    );
  };

  return (
    <div className='space-y-3.5 px-7 pb-10 pt-5 max-md:p-4' data-testid='editor-schedule'>
      <PageHeader
        title={t('production.schedule.title', 'Lịch hạn')}
        description={t('production.schedule.subtitle', 'Các chương đang làm · 6 tuần · chỉ xem')}
      />

      {seriesQuery.isError ? (
        <Alert
          tone='danger'
          title={t('production.schedule.loadError', 'Không tải được lịch hạn')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void seriesQuery.refetch()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        />
      ) : seriesQuery.isLoading ? (
        <Skeleton className='h-64 w-full rounded-xl' />
      ) : (
        <>
          {editorSeries.length > 1 && (
            <FilterChips
              options={seriesOptions}
              value={selectedSeriesId}
              onChange={handleSeriesChange}
              aria-label={t('production.schedule.filterSeriesAria', 'Lọc lịch hạn theo series')}
            />
          )}

          {unknownSeries ? (
            <EmptyState
              title={t(
                'production.schedule.unknownSeries',
                'Không có series này trong phần bạn duyệt',
              )}
              action={
                <Button size='sm' variant='secondary' onClick={() => handleSeriesChange('all')}>
                  {t('production.schedule.allSeries', 'Tất cả series')}
                </Button>
              }
            />
          ) : hasNoChapters ? (
            <EmptyState title={t('production.schedule.noChapters', 'Chưa có chương đang làm')} />
          ) : (
            <>
              <Panel>
                <GanttTimeline
                  seriesData={timelineData}
                  now={now}
                  collapseUndated
                  highlightOverdue
                  onSelectChapter={(seriesId, chapter) =>
                    navigate(
                      buildChapterProductionUrl(workspaceId, seriesId, { chapterId: chapter.id }),
                    )
                  }
                />
              </Panel>

              <Panel
                title={t('production.schedule.attention', 'Cần chú ý · trễ hoặc còn ≤ 7 ngày')}
              >
                {failedQueries.map(({ series, query }) => (
                  <Alert
                    key={series.id}
                    tone='danger'
                    className='mb-2'
                    title={t(
                      'production.schedule.seriesChaptersError',
                      { series: series.title },
                      `Không tải được chương của ${series.title}`,
                    )}
                    action={
                      <Button size='sm' variant='secondary' onClick={() => void query?.refetch()}>
                        {t('production.retry', 'Thử lại')}
                      </Button>
                    }
                  />
                ))}
                {attentionLoading ? (
                  <Skeleton className='h-16 w-full rounded-lg' />
                ) : attention.length === 0 ? (
                  failedQueries.length === 0 && (
                    <p className='py-4 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
                      {t('production.schedule.noAttention', 'Không có chương nào sắp tới hạn')}
                    </p>
                  )
                ) : (
                  <ul className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                    {attention.map((r) => {
                      const phase = chapterStatusToPhase(r.chapter.status);
                      return (
                        <li key={r.chapter.id} className='flex items-center gap-3 py-2 text-xs'>
                          <span
                            className={cn(
                              'h-2 w-2 rounded-full',
                              r.overdue ? 'bg-rose-500' : 'bg-amber-500',
                            )}
                          />
                          <span className='min-w-0 flex-1'>
                            <span className='block font-semibold text-studio-ink dark:text-stone-100'>
                              {`${r.seriesTitle} · ${t('production.schedule.chapterShort', { number: r.chapter.chapterNumber })}`}
                            </span>
                            <span className='block text-studio-ink-subtle dark:text-stone-400'>
                              {`${t(phaseTokens[phase].fullLabelKey, phaseTokens[phase].defaultFullLabel)} · ${editorStatus(r.chapter.id)}`}
                            </span>
                          </span>
                          <Link
                            to={buildChapterProductionUrl(workspaceId, r.seriesId, {
                              chapterId: r.chapter.id,
                            })}
                            className='rounded-lg border border-studio-line-soft px-2.5 py-1 font-medium text-studio-ink-muted hover:bg-studio-paper-warm dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                          >
                            {r.overdue
                              ? t('production.schedule.overdue', 'Trễ')
                              : t(
                                  'production.schedule.due',
                                  { date: formatDate(r.due) },
                                  `Hạn ${formatDate(r.due)}`,
                                )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
};

export default EditorScheduleView;
