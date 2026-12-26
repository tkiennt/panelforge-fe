import React, { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { getStoredCurrentUserId } from '@/types/workspace';
import {
  isForbiddenError,
  retryUnlessForbidden,
  seriesService,
  type SeriesProgressDto,
} from '@/services/series.service';
import { pickCurrentChapter, stageCountsOf } from '@/roles/editor/utils/chapterProgress';
import { useEditorQueue, filterEditorSeries } from '@/roles/editor/hooks';
import { queueToNeedsYouItems } from '@/roles/editor/utils/queueNeedsYou';
import { buildChapterProductionUrl, buildEditorReviewQueueUrl } from '@/app/routePaths';
import { reviewReasons } from '@/shared/lib/reviewReasons';
import {
  Panel,
  StageStackBar,
  StageLegend,
  StackedBarChart,
  HBarList,
  type StackedBarDatum,
  type StackedBarSeries,
  type HBarItem,
  type StageCounts,
} from '@/shared/ui/dashboard';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { NeedsYouPanel } from '@/shared/features/needs-you/NeedsYouPanel';
import { bibleService } from '@/services/bible.service';
import { EditorSeriesWorkTable } from './EditorSeriesWorkTable';
import { buildSeriesWorkRows } from '@/roles/editor/utils/seriesWork';
import { SeriesFilterBar } from '@/shared/views/studio-overview/SeriesFilterBar';

const SERIES_FILTER_THRESHOLD = 6;
type EditorSeriesSort = 'waiting' | 'az';

export interface EditorStudioOverviewProps {
  currentUserId?: string | null;
  workspaceRole?: string | null;
  currentUserName?: string | null;
  activeProjectRoles?: string[];
  seriesRoles?: Record<string, string[] | string>;
}

export const EditorStudioOverview: React.FC<EditorStudioOverviewProps> = ({
  currentUserId: propUserId,
  workspaceRole = 'EDITOR',
  currentUserName: propUserName,
  activeProjectRoles,
  seriesRoles,
}) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const { t, lang } = useTranslation('workspace');
  // Mốc thời gian cố định của lần mở trang (render phải thuần, không gọi Date.now mỗi lần)
  const [mountedAt] = useState(() => Date.now());
  const [seriesSearch, setSeriesSearch] = useState('');
  const [seriesSort, setSeriesSort] = useState<EditorSeriesSort>('waiting');

  const resolvedUserId = useMemo(() => {
    if (propUserId !== undefined) return propUserId;
    return getStoredCurrentUserId();
  }, [propUserId]);

  // Nguồn hàng đợi duyệt của Editor (C1 editor-dashboard)
  const editorQueue = useEditorQueue(workspaceId, {
    currentUserId: resolvedUserId,
    workspaceRole,
    activeProjectRoles,
    seriesRoles,
  });

  // Nguồn danh sách Series trong studio
  const {
    data: allSeries = [],
    isLoading: isLoadingSeries,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['editor-studio-overview-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  // Chỉ lọc các series mà user là Editor
  const assignedSeries = useMemo(() => {
    return filterEditorSeries(allSeries, resolvedUserId, workspaceRole || 'EDITOR', {
      currentUserId: resolvedUserId,
      workspaceRole,
      activeProjectRoles,
      seriesRoles,
    });
  }, [allSeries, resolvedUserId, workspaceRole, activeProjectRoles, seriesRoles]);

  // Nguồn tiến độ công đoạn của từng series
  const progressQueries = useQueries({
    queries: assignedSeries.map((s) => ({
      queryKey: ['editor-overview-series-progress', s.id],
      queryFn: () => seriesService.getSeriesProgress(s.id),
      staleTime: 60 * 1000,
      retry: retryUnlessForbidden,
    })),
  });
  // Hàng chờ vẽ Bible từng series: đếm mục chưa giao người vẽ.
  const designQueries = useQueries({
    queries: assignedSeries.map((s) => ({
      queryKey: ['editor-overview-design-queue', s.id],
      queryFn: () => bibleService.getBibleDesignQueue(s.id),
      staleTime: 60 * 1000,
      retry: retryUnlessForbidden,
    })),
  });
  const progressRows = assignedSeries.flatMap((s, idx) => {
    const q = progressQueries[idx];
    return q && isForbiddenError(q.error) ? [] : [{ series: s, query: q }];
  });
  const progressForbidden = assignedSeries.length > 0 && progressRows.length === 0;

  // Nguồn lý do yêu cầu sửa (C2a)
  const changeRequestReasons = useMemo(
    () => reviewReasons(editorQueue.reasons, lang),
    [editorQueue.reasons, lang],
  );
  const isReasonsError = Boolean(editorQueue.reviewStatsError);
  const refetchReasons = () => editorQueue.refetchReviewStats?.();

  const showSeriesFilter = assignedSeries.length > SERIES_FILTER_THRESHOLD;
  const visibleSeries = useMemo(() => {
    if (!showSeriesFilter) return assignedSeries;
    const needle = seriesSearch.trim().toLocaleLowerCase(lang);
    const collator = new Intl.Collator(lang);
    return assignedSeries
      .filter((s) => !needle || s.title.toLocaleLowerCase(lang).includes(needle))
      .sort((a, b) =>
        seriesSort === 'az'
          ? collator.compare(a.title, b.title)
          : (editorQueue.countsBySeries[b.id] ?? 0) - (editorQueue.countsBySeries[a.id] ?? 0) ||
            collator.compare(a.title, b.title),
      );
  }, [
    showSeriesFilter,
    assignedSeries,
    seriesSearch,
    seriesSort,
    editorQueue.countsBySeries,
    lang,
  ]);

  // Map progress theo seriesId
  const progressBySeriesId = useMemo(() => {
    const map = new Map<string, SeriesProgressDto>();
    assignedSeries.forEach((s, idx) => {
      const q = progressQueries[idx];
      if (q?.data) {
        map.set(s.id, q.data);
      }
    });
    return map;
  }, [assignedSeries, progressQueries]);

  // Format dữ liệu biểu đồ xử lý theo ngày (7 ngày)
  const chartData: StackedBarDatum[] = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(lang, { weekday: 'short' });
    return (editorQueue.processedByDay ?? []).map((d) => {
      const date = new Date(`${d.date}T00:00:00`);
      return {
        label: Number.isNaN(date.getTime()) ? d.date : weekday.format(date),
        values: {
          approved: d.approved,
          changesRequested: d.changesRequested,
        },
        total: d.approved + d.changesRequested,
      };
    });
  }, [editorQueue.processedByDay, lang]);

  const totalProcessed7Days = useMemo(() => {
    return (editorQueue.processedByDay ?? []).reduce(
      (acc, d) => acc + (d.approved || 0) + (d.changesRequested || 0),
      0,
    );
  }, [editorQueue.processedByDay]);

  const chartSeries: StackedBarSeries[] = useMemo(
    () => [
      {
        key: 'approved',
        label: t('editorOverview.approved', 'Đã duyệt'),
        className: 'fill-studio-ink',
      },
      {
        key: 'changesRequested',
        label: t('editorOverview.changesRequested', 'Yêu cầu sửa'),
        className: 'fill-studio-line-control',
      },
    ],
    [t],
  );

  // Lý do yêu cầu sửa (HBarList)
  const reasonItems: HBarItem[] = useMemo(() => {
    return changeRequestReasons.map((r) => ({
      label: r.label,
      value: r.value,
      countText: `${r.value}`,
      className: 'bg-studio-ink',
    }));
  }, [changeRequestReasons]);

  const totalReasonCount = useMemo(() => {
    return changeRequestReasons.reduce((acc, r) => acc + (r.value || 0), 0);
  }, [changeRequestReasons]);

  const disputed = editorQueue.disputedCount;
  const avgHours = editorQueue.avgReviewHours;
  const prevHours = editorQueue.avgReviewHoursPrevWeek;
  const hasStatsError = Boolean(editorQueue.reviewStatsError);
  const statsLoading = !hasStatsError && Boolean(editorQueue.isReviewStatsLoading);

  const now = mountedAt;
  const doNowItems = queueToNeedsYouItems(editorQueue.queue, {
    t,
    lang,
    workspaceId,
    now,
    actionLabel: t('editorOverview.openItem', 'Mở'),
  });

  const queueReady = !editorQueue.isLoading && !editorQueue.isError;
  const seriesWorkRows = buildSeriesWorkRows(
    visibleSeries.map((s) => {
      const q = designQueries[assignedSeries.indexOf(s)];
      return {
        id: s.id,
        title: s.title,
        designQueue: q?.data ?? (q?.isError ? null : undefined),
      };
    }),
    queueReady ? editorQueue.queue : [],
  );

  const showReasons = isReasonsError || totalReasonCount > 0;

  const reviewQueueHref = buildEditorReviewQueueUrl(workspaceId);
  const queueIncomplete = t('editorOverview.queueIncomplete');

  return (
    <div
      className='max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 w-full space-y-4 max-w-7xl mx-auto px-4 py-5 text-studio-ink'
      data-testid='editor-studio-overview'
    >
      {/* 1. Header chào mừng & hành động */}
      <PageHeader
        title={
          propUserName
            ? t('editorOverview.greeting', { name: propUserName }, 'Chào {name}')
            : t('editorOverview.greetingNoName', 'Chào bạn')
        }

        actions={
          <Link
            to={reviewQueueHref}
            className='focus-ring btn-cta-primary inline-flex min-h-10 items-center px-3 py-1.5 text-sm'
            data-testid='open-review-queue-btn'
          >
            {t('editorOverview.openQueue', 'Mở hàng chờ duyệt')}
          </Link>
        }
      />

      <NeedsYouPanel
        className='border border-studio-ink bg-studio-paper-pure px-4 py-3 [&_[data-testid=panel-count]]:rounded-none [&_[data-testid=panel-count]]:bg-transparent [&_li[data-severity=warn]>span:first-child]:text-studio-ink-muted'
        items={doNowItems}
        isLoading={editorQueue.isLoading}
        error={editorQueue.isError ? { onRetry: () => void editorQueue.refetch() } : null}
        labels={{
          title: t('editorOverview.kpi.waitingReview', 'Chờ bạn duyệt'),
          note: t('editorOverview.doNowSubtitle', 'chờ lâu nhất trước'),
          empty: t('editorOverview.emptyQueue', 'Không còn mục nào cần duyệt.'),
          showAll: t('editorOverview.viewAll', { count: editorQueue.queue.length }),
          showLess: t('editorOverview.showLess', 'Thu gọn'),
          loadError: t('editorOverview.loadQueueErrorTitle', 'Lỗi tải hàng đợi'),
          partialError: queueIncomplete,
          retry: t('common.retry', 'Thử lại'),
        }}
        emphasis
        primaryRowAction
        testIds={{
          panel: 'panel-do-now',
          item: (id) => `do-now-item-${id}`,
          toggle: 'do-now-toggle-all',
        }}
      />
      {statsLoading ? (
        <Skeleton className='h-10 w-full' />
      ) : (
        ((editorQueue.openChangeRequests ?? 0) > 0 ||
          (avgHours ?? 0) > 0 ||
          (disputed ?? 0) > 0 ||
          editorQueue.resubmittedCount > 0) && (
          <section aria-label={t('overviewScope.editorStudio')} data-testid='overview-kpi-scope'>
            <div
              data-testid='overview-kpi-row'
              className='flex flex-wrap gap-x-6 gap-y-1 text-sm text-studio-ink-muted tabular-nums'
            >
              {((editorQueue.openChangeRequests ?? 0) > 0 || editorQueue.resubmittedCount > 0) && (
                <Link
                  to={`${reviewQueueHref}?kind=Resubmitted`}
                  className='focus-ring inline-flex min-h-10 items-center gap-2 hover:underline'
                  data-testid='kpi-link-open-cr'
                >
                  {!!editorQueue.openChangeRequests && (
                    <span data-testid='kpi-open-cr'>
                      {t('editorOverview.kpi.openChangeRequests')}{' '}
                      <strong>{editorQueue.openChangeRequests}</strong>
                    </span>
                  )}
                  {editorQueue.resubmittedCount > 0 && (
                    <span>
                      {t('editorOverview.kpi.resubmittedNote', {
                        count: editorQueue.resubmittedCount,
                      })}
                    </span>
                  )}
                </Link>
              )}
              {!!disputed && (
                <span className='inline-flex items-center gap-2' data-testid='kpi-disputed'>
                  {t('editorOverview.kpi.disputed')} <strong>{disputed}</strong>
                </span>
              )}
              {!!avgHours && (
                <span
                  className='inline-flex flex-wrap items-center gap-2'
                  data-testid='kpi-avg-hours'
                >
                  {t('editorOverview.kpi.avgReviewHours')}{' '}
                  <strong>
                    {t('editorOverview.kpi.hours', {
                      value: new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
                        avgHours,
                      ),
                    })}
                  </strong>
                  {prevHours != null && (
                    <span className='text-xs'>
                      {avgHours < prevHours
                        ? t('editorOverview.kpi.fasterThanLastWeek')
                        : avgHours > prevHours
                          ? t('editorOverview.kpi.slowerThanLastWeek')
                          : t('editorOverview.kpi.sameAsLastWeek')}
                    </span>
                  )}
                </span>
              )}
            </div>
          </section>
        )
      )}
      {assignedSeries.length > 0 && (
        <section className='space-y-2'>
          {showSeriesFilter && (
            <SeriesFilterBar<EditorSeriesSort>
              searchQuery={seriesSearch}
              onSearchChange={setSeriesSearch}
              onClearSearch={() => setSeriesSearch('')}
              sortBy={seriesSort}
              onSortByChange={setSeriesSort}
              sortOptions={[
                {
                  value: 'waiting',
                  label: t('editorOverview.sortWaiting', 'Chờ bạn nhiều nhất'),
                },
                { value: 'az', label: t('editorOverview.sortAz', 'A-Z') },
              ]}
              showFilters={false}
              sticky={false}
            />
          )}
          <EditorSeriesWorkTable
            workspaceId={workspaceId}
            rows={seriesWorkRows}
            queueReady={queueReady}
          />
        </section>
      )}
      {hasStatsError && (
        <Alert
          tone='warning'
          title={t('editorOverview.loadStatsErrorTitle', 'Không tải được số liệu duyệt')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => void editorQueue.refetchReviewStats?.()}
            >
              {t('common.retry', 'Thử lại')}
            </Button>
          }
          data-testid='review-stats-error'
        >
          {t(
            'editorOverview.loadStatsErrorDesc',
            'Yêu cầu sửa, thời gian duyệt và biểu đồ 7 ngày tạm ẩn.',
          )}
        </Alert>
      )}

      {/* Tình trạng việc theo series */}
      <div>
        {!progressForbidden && (
          <Panel
            emphasis='frame'
            title={t('editorOverview.seriesStatus', 'Tình trạng việc theo Series')}
            data-testid='panel-series-status'
          >
            {isLoadingSeries ? (
              <div className='space-y-3 py-2'>
                <Skeleton className='h-8 w-full rounded-none' />
                <Skeleton className='h-8 w-full rounded-none' />
              </div>
            ) : isSeriesError ? (
              <Alert
                tone='warning'
                title={t('editorOverview.loadSeriesErrorTitle', 'Lỗi tải danh sách series')}
                action={
                  <Button size='sm' variant='secondary' onClick={() => refetchSeries()}>
                    {t('common.retry', 'Thử lại')}
                  </Button>
                }
              >
                {t('editorOverview.loadSeriesErrorDesc', 'Không thể nạp tiến độ Series.')}
              </Alert>
            ) : assignedSeries.length === 0 ? (
              <div className='py-8 text-center text-xs text-studio-ink-subtle'>
                {t(
                  'editorOverview.noAssignedSeries',
                  'Bạn chưa được phân công làm Editor cho Series nào.',
                )}
              </div>
            ) : (
              <div className='space-y-2.5'>
                {progressRows.map(({ series: s, query }) => {
                  if (query?.isLoading) {
                    return <Skeleton key={s.id} className='h-8 w-full rounded-none' />;
                  }
                  if (query?.isError) {
                    return (
                      <div
                        key={s.id}
                        className='flex items-center justify-between gap-2 py-1 text-xs'
                      >
                        <span className='truncate font-medium text-studio-ink-muted'>
                          {s.title}
                        </span>
                        <span className='flex shrink-0 items-center gap-2 text-studio-danger'>
                          {t('editorOverview.progressError', 'Không tải được tiến độ')}
                          <Button
                            size='sm'
                            variant='secondary'
                            onClick={() => void query.refetch()}
                          >
                            {t('common.retry', 'Thử lại')}
                          </Button>
                        </span>
                      </div>
                    );
                  }
                  const stageCounts = stageCountsOf(
                    pickCurrentChapter(progressBySeriesId.get(s.id)?.chapters),
                  );
                  const totalStages = Object.values(stageCounts).reduce(
                    (sum, n) => sum + (n ?? 0),
                    0,
                  );

                  if (totalStages === 0) {
                    return (
                      <div
                        key={s.id}
                        className='flex items-center justify-between py-1 text-xs text-studio-ink-subtle'
                      >
                        <span className='font-medium text-studio-ink-muted truncate'>
                          {s.title}
                        </span>
                        <span className='text-studio-ink-subtle'>
                          {t('editorOverview.noActiveTasks', 'Chưa có việc')}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={s.id}
                      to={buildChapterProductionUrl(workspaceId, s.id)}
                      className='focus-ring block min-h-10 py-2 px-1 -mx-1 hover:bg-studio-hover'
                      data-testid={`series-progress-link-${s.id}`}
                    >
                      <StageStackBar
                        className='[&_[data-status]]:rounded-none [&_[data-status=done]]:bg-studio-ink [&_[data-status=review]]:bg-studio-ink/70 [&_[data-status=doing]]:bg-studio-ink/40 [&_[data-status=todo]]:bg-studio-ink/15 max-sm:[&_[data-testid=stage-stack-track]]:h-10'
                        label={s.title}
                        stages={stageCounts}
                        data-testid={`series-progress-${s.id}`}
                      />
                    </Link>
                  );
                })}

                <StageLegend className='flex-wrap [&_span]:rounded-none [&>div>div:nth-child(1)>span:first-child]:bg-studio-ink [&>div>div:nth-child(2)>span:first-child]:bg-studio-ink/70 [&>div>div:nth-child(3)>span:first-child]:bg-studio-ink/40 [&>div>div:nth-child(5)>span:first-child]:bg-studio-ink/15' />
              </div>
            )}
          </Panel>
        )}
      </div>

      {/* 5. Lưới 2 cột: Bạn đã xử lý theo ngày (7 ngày) & Lý do yêu cầu sửa (tháng này) */}
      <div
        className={cn(
          'grid gap-3.5 mt-3.5',
          showReasons && totalProcessed7Days > 0 ? 'grid-cols-2 max-lg:grid-cols-1' : 'grid-cols-1',
        )}
      >
        {editorQueue.processedByDay != null && totalProcessed7Days > 0 && (
          <Panel
            emphasis='frame'
            title={t('editorOverview.decisionsByDay', 'Lượt duyệt theo ngày')}
            note={t('editorOverview.decisionsByDayNote', '7 ngày · trong các series bạn duyệt')}
            data-testid='panel-processed-by-day'
          >
            <StackedBarChart
              data={chartData}
              series={chartSeries}
              height={160}
              data-testid='processed-by-day-chart'
            />
          </Panel>
        )}

        {showReasons && (
          <Panel
            emphasis='frame'
            title={t('editorOverview.reasons', 'Lý do yêu cầu sửa')}
            note={t('editorOverview.reasonsSubtitle', 'tháng này')}
            data-testid='panel-reasons'
          >
            {isReasonsError ? (
              <Alert
                tone='warning'
                title={t('editorOverview.loadReasonsErrorTitle', 'Lỗi tải lý do')}
                action={
                  <Button size='sm' variant='secondary' onClick={() => refetchReasons()}>
                    {t('common.retry', 'Thử lại')}
                  </Button>
                }
              >
                {t('editorOverview.loadReasonsErrorDesc', 'Không thể nạp thống kê lý do.')}
              </Alert>
            ) : (
              <HBarList items={reasonItems} data-testid='reasons-bar-list' />
            )}
          </Panel>
        )}
      </div>
    </div>
  );
};

export default EditorStudioOverview;
