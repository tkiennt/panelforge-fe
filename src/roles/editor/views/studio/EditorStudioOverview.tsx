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
import {
  pickCurrentChapter,
  stageCountsOf,
  phasePercents,
  isUnpublished,
} from '@/roles/editor/utils/chapterProgress';
import { formatDate, formatRelativeWait } from '@/shared/ui/dashboard/format';
import { useEditorQueue, filterEditorSeries, describeQueueItem } from '@/roles/editor/hooks';
import { targetToHref } from '@/roles/editor/utils/targetToHref';
import { buildChapterProductionUrl, buildEditorReviewQueueUrl } from '@/app/routePaths';
import { getChangeRequestReasons } from '@/services/pending/editorDashboard.adapter';
import {
  KpiCard,
  KpiRow,
  Panel,
  StageStackBar,
  StageLegend,
  StackedBarChart,
  HBarList,
  PhaseBar,
  PhasePill,
  editorQueueKindTokens,
  type StackedBarDatum,
  type StackedBarSeries,
  type HBarItem,
  type StageCounts,
} from '@/shared/ui/dashboard';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { SeriesFilterBar } from '@/shared/views/studio-overview/SeriesFilterBar';

const SERIES_FILTER_THRESHOLD = 6;
type EditorSeriesSort = 'waiting' | 'az';

const KPI_LINK_CLASS = 'focus-ring block rounded-xl';
const KPI_CARD_LINK_CLASS = 'h-full hover:border-stone-400 dark:hover:border-stone-600';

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
  const progressRows = assignedSeries.flatMap((s, idx) => {
    const q = progressQueries[idx];
    return q && isForbiddenError(q.error) ? [] : [{ series: s, query: q }];
  });
  const progressForbidden = assignedSeries.length > 0 && progressRows.length === 0;

  // Nguồn lý do yêu cầu sửa (C2a)
  const {
    data: changeRequestReasons = [],
    isError: isReasonsError,
    refetch: refetchReasons,
  } = useQuery({
    queryKey: ['editor-overview-cr-reasons', workspaceId, resolvedUserId],
    queryFn: () => getChangeRequestReasons(workspaceId, resolvedUserId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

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

  // Breakdown các loại mục chờ duyệt cho dòng phụ KPI 1
  const kindSummary = useMemo(() => {
    const cb = editorQueue.countsByKind;
    const parts = (Object.keys(cb) as Array<keyof typeof cb>)
      .filter((kind) => cb[kind] > 0)
      .map((kind) => t(`editorOverview.kindCount.${kind}`, { count: cb[kind] }));

    if (parts.length === 0) {
      return t('editorOverview.allHandled', 'Đã xử lý hết');
    }
    return parts.join(' · ');
  }, [editorQueue.countsByKind, t]);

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
      { key: 'approved', label: t('editorOverview.approved', 'Đã duyệt'), tone: 'ok' },
      {
        key: 'changesRequested',
        label: t('editorOverview.changesRequested', 'Yêu cầu sửa'),
        tone: 'bad',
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
      tone: 'bad',
    }));
  }, [changeRequestReasons]);

  const totalReasonCount = useMemo(() => {
    return changeRequestReasons.reduce((acc, r) => acc + (r.value || 0), 0);
  }, [changeRequestReasons]);

  const disputed = editorQueue.disputedCount;
  const avgHours = editorQueue.avgReviewHours;
  const prevHours = editorQueue.avgReviewHoursPrevWeek;
  const hasStatsError = Boolean(editorQueue.reviewStatsError);
  const statsValue = (value: number | null) =>
    value != null ? value : !hasStatsError && editorQueue.isReviewStatsLoading ? '…' : '—';
  const showReasons = isReasonsError || totalReasonCount > 0;

  const reviewQueueHref = buildEditorReviewQueueUrl(workspaceId);

  return (
    <div
      className='space-y-4 max-w-7xl mx-auto px-4 py-5 text-studio-ink dark:text-stone-100'
      data-testid='editor-studio-overview'
    >
      {/* 1. Header chào mừng & hành động */}
      <PageHeader
        title={
          propUserName
            ? t('editorOverview.greeting', { name: propUserName }, 'Chào {name}')
            : t('editorOverview.greetingNoName', 'Chào bạn')
        }
        description={
          <span>
            {t(
              'editorOverview.pendingSubtitle',
              { count: editorQueue.queue.length },
              'Hôm nay có {count} mục cần bạn xem',
            )}
          </span>
        }
        actions={
          <Link
            to={reviewQueueHref}
            className='focus-ring btn-cta-primary rounded-lg px-3 py-1.5 text-sm'
            data-testid='open-review-queue-btn'
          >
            {t('editorOverview.openQueue', 'Mở hàng chờ duyệt')}
          </Link>
        }
      />

      {/* 2. Lỗi nguồn hàng đợi nếu có */}
      {editorQueue.isError && (
        <Alert
          tone='danger'
          title={t('editorOverview.loadQueueErrorTitle', 'Lỗi tải hàng đợi')}
          action={
            <Button size='sm' variant='secondary' onClick={() => editorQueue.refetch()}>
              {t('common.retry', 'Thử lại')}
            </Button>
          }
        >
          {t(
            'editorOverview.loadQueueErrorDesc',
            'Không thể nạp dữ liệu duyệt bài. Vui lòng thử lại.',
          )}
        </Alert>
      )}

      {/* 3. KPI Row 4 cột (tự dồn khi ẩn tranh luận hoặc avgReviewHours null) */}
      {editorQueue.isLoading ? (
        <div className='grid grid-cols-4 max-md:grid-cols-2 gap-3.5'>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className='h-24 rounded-xl' />
          ))}
        </div>
      ) : (
        <KpiRow data-testid='overview-kpi-row'>
          <Link to={reviewQueueHref} className={KPI_LINK_CLASS} data-testid='kpi-link-waiting'>
            <KpiCard
              className={KPI_CARD_LINK_CLASS}
              label={t('editorOverview.kpi.waitingReview', 'Chờ bạn duyệt')}
              value={editorQueue.queue.length}
              subLine={kindSummary}
              data-testid='kpi-waiting-review'
            />
          </Link>

          <Link
            to={`${reviewQueueHref}?kind=Resubmitted`}
            className={KPI_LINK_CLASS}
            data-testid='kpi-link-open-cr'
          >
            <KpiCard
              className={KPI_CARD_LINK_CLASS}
              label={t('editorOverview.kpi.openChangeRequests', 'Yêu cầu sửa đang mở')}
              value={statsValue(editorQueue.openChangeRequests)}
              subLine={
                <>
                  {editorQueue.resubmittedCount != null &&
                    t(
                      'editorOverview.kpi.resubmittedNote',
                      { count: editorQueue.resubmittedCount },
                      '{count} đã nộp lại',
                    )}
                  <span className='block truncate text-studio-ink-faint dark:text-stone-500'>
                    {t('editorOverview.kpi.inYourSeries', 'trong các series bạn duyệt')}
                  </span>
                </>
              }
              data-testid='kpi-open-cr'
            />
          </Link>

          {disputed != null && (
            <KpiCard
              label={t('editorOverview.kpi.disputed', 'Đang tranh luận')}
              value={disputed}
              subLine={
                disputed > 0
                  ? t('editorOverview.kpi.needDecision', 'Cần bạn quyết định')
                  : t('editorOverview.kpi.none', 'Không có')
              }
              subLineTone={disputed > 0 ? 'bad' : 'muted'}
              data-testid='kpi-disputed'
            />
          )}

          <KpiCard
            label={t('editorOverview.kpi.avgReviewHours', 'Thời gian duyệt TB')}
            value={
              avgHours == null
                ? statsValue(null)
                : t('editorOverview.kpi.hours', {
                    value: new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
                      avgHours,
                    ),
                  })
            }
            subLine={
              avgHours == null || prevHours == null
                ? t('editorOverview.kpi.inYourSeries', 'trong các series bạn duyệt')
                : avgHours < prevHours
                  ? t('editorOverview.kpi.fasterThanLastWeek', 'Nhanh hơn tuần trước')
                  : avgHours > prevHours
                    ? t('editorOverview.kpi.slowerThanLastWeek', 'Chậm hơn tuần trước')
                    : t('editorOverview.kpi.sameAsLastWeek', 'Bằng tuần trước')
            }
            subLineTone={
              avgHours == null || prevHours == null || avgHours === prevHours
                ? 'muted'
                : avgHours < prevHours
                  ? 'ok'
                  : 'bad'
            }
            data-testid='kpi-avg-hours'
          />
        </KpiRow>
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
            'Yêu cầu sửa, thời gian duyệt và biểu đồ 7 ngày tạm hiện "—".',
          )}
        </Alert>
      )}

      {/* 4. Lưới 2 cột: Làm ngay & Tình trạng việc theo series */}
      <div
        className={cn(
          'grid gap-3.5 mt-3.5',
          progressForbidden ? 'grid-cols-1' : 'grid-cols-2 max-lg:grid-cols-1',
        )}
      >
        {/* Panel 1: Làm ngay */}
        <Panel
          title={t('editorOverview.doNow', 'Làm ngay')}
          note={t('editorOverview.doNowSubtitle', 'chờ lâu nhất trước')}
          data-testid='panel-do-now'
        >
          {editorQueue.isLoading ? (
            <div className='space-y-3 py-2'>
              <Skeleton className='h-12 w-full rounded-lg' />
              <Skeleton className='h-12 w-full rounded-lg' />
              <Skeleton className='h-12 w-full rounded-lg' />
            </div>
          ) : editorQueue.queue.length === 0 ? (
            <div className='py-8 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
              {t('editorOverview.emptyQueue', 'Không còn mục nào cần duyệt.')}
            </div>
          ) : (
            <div className='space-y-2' data-testid='do-now-list'>
              {editorQueue.queue.slice(0, 6).map((item, idx) => {
                const kindToken = editorQueueKindTokens[item.kind] ?? editorQueueKindTokens.Page;
                const desc = describeQueueItem(item, t, lang);
                const targetHref = targetToHref(item.target, workspaceId, item.seriesId);

                const waitText = item.waitingSince
                  ? formatRelativeWait(item.waitingSince, undefined, lang)
                  : '';

                return (
                  <Link
                    key={item.id ?? `do-now-${idx}`}
                    to={targetHref}
                    className='focus-ring flex items-center justify-between gap-3 p-2.5 rounded-lg border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 hover:border-studio-line dark:hover:border-stone-600 transition-colors'
                    data-testid={`do-now-item-${idx}`}
                  >
                    <div className='flex items-center gap-2.5 min-w-0'>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded text-xs font-semibold border shrink-0',
                          kindToken.chip,
                        )}
                      >
                        {t(kindToken.labelKey, kindToken.defaultLabel)}
                      </span>
                      {item.isResubmission && (
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-xs font-semibold border shrink-0',
                            editorQueueKindTokens.Resubmitted.chip,
                          )}
                          data-testid={`resubmitted-badge-${idx}`}
                        >
                          {t(
                            editorQueueKindTokens.Resubmitted.labelKey,
                            editorQueueKindTokens.Resubmitted.defaultLabel,
                          )}
                        </span>
                      )}
                      <div className='min-w-0'>
                        <div className='text-xs font-bold text-studio-ink dark:text-stone-100 truncate'>
                          {desc.title}
                        </div>
                        <div className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate'>
                          {item.seriesTitle ? `${item.seriesTitle} · ` : ''}
                          {desc.subtitle}
                        </div>
                      </div>
                    </div>
                    <span
                      className='shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded border border-studio-line-soft dark:border-stone-700 bg-studio-paper-warm dark:bg-stone-800 px-2 py-0.5 text-xs font-medium text-studio-ink-muted dark:text-stone-300'
                      data-testid={`wait-chip-${idx}`}
                    >
                      {waitText ? `${waitText} ›` : '›'}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </Panel>

        {!progressForbidden && (
          <Panel
            title={t('editorOverview.seriesStatus', 'Tình trạng việc theo series')}
            note={t('editorOverview.seriesStatusSubtitle', 'trang × công đoạn đang mở')}
            data-testid='panel-series-status'
          >
            {isLoadingSeries ? (
              <div className='space-y-3 py-2'>
                <Skeleton className='h-8 w-full rounded' />
                <Skeleton className='h-8 w-full rounded' />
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
                {t('editorOverview.loadSeriesErrorDesc', 'Không thể nạp tiến độ series.')}
              </Alert>
            ) : assignedSeries.length === 0 ? (
              <div className='py-8 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
                {t(
                  'editorOverview.noAssignedSeries',
                  'Bạn chưa được phân công làm Editor cho series nào.',
                )}
              </div>
            ) : (
              <div className='space-y-2.5'>
                {progressRows.map(({ series: s, query }) => {
                  if (query?.isLoading) {
                    return <Skeleton key={s.id} className='h-8 w-full rounded' />;
                  }
                  if (query?.isError) {
                    return (
                      <div
                        key={s.id}
                        className='flex items-center justify-between gap-2 py-1 text-xs'
                      >
                        <span className='truncate font-medium text-studio-ink-muted dark:text-stone-300'>
                          {s.title}
                        </span>
                        <span className='flex shrink-0 items-center gap-2 text-rose-600 dark:text-rose-400'>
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
                        className='flex items-center justify-between py-1 text-xs text-studio-ink-subtle dark:text-stone-400'
                      >
                        <span className='font-medium text-studio-ink-muted dark:text-stone-300 truncate'>
                          {s.title}
                        </span>
                        <span className='text-studio-ink-faint dark:text-stone-500'>
                          {t('editorOverview.noActiveTasks', 'Chưa có việc')}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={s.id}
                      to={buildChapterProductionUrl(workspaceId, s.id)}
                      className='focus-ring block rounded-md px-1 -mx-1 hover:bg-studio-paper-warm dark:hover:bg-stone-800/60'
                      data-testid={`series-progress-link-${s.id}`}
                    >
                      <StageStackBar
                        label={s.title}
                        stages={stageCounts}
                        data-testid={`series-progress-${s.id}`}
                      />
                    </Link>
                  );
                })}

                <StageLegend showDoneHint={true} />
              </div>
            )}
          </Panel>
        )}
      </div>

      {/* 5. Lưới 2 cột: Bạn đã xử lý theo ngày (7 ngày) & Lý do yêu cầu sửa (tháng này) */}
      <div
        className={cn(
          'grid gap-3.5 mt-3.5',
          showReasons ? 'grid-cols-2 max-lg:grid-cols-1' : 'grid-cols-1',
        )}
      >
        <Panel
          title={t('editorOverview.decisionsByDay', 'Lượt duyệt theo ngày')}
          note={t('editorOverview.decisionsByDayNote', '7 ngày · trong các series bạn duyệt')}
          data-testid='panel-processed-by-day'
        >
          {editorQueue.processedByDay == null ? (
            <div className='py-8 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
              {statsValue(null)}
            </div>
          ) : totalProcessed7Days > 0 ? (
            <StackedBarChart
              data={chartData}
              series={chartSeries}
              height={160}
              data-testid='processed-by-day-chart'
            />
          ) : (
            <div className='py-8 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
              {t('editorOverview.noData', 'Chưa có dữ liệu')}
            </div>
          )}
        </Panel>

        {showReasons && (
          <Panel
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

      {/* 6. Danh sách Series phụ trách duyệt */}
      <div className='mt-6 pt-2'>
        <h2 className='text-base font-bold text-studio-ink dark:text-stone-100 mb-3'>
          {t('editorOverview.seriesSectionTitle', 'Series bạn phụ trách duyệt')}{' '}
          <span className='font-normal text-studio-ink-subtle dark:text-stone-400 text-xs'>
            ·{' '}
            {t('editorOverview.seriesSectionSubtitle', 'chọn để mở tài nguyên và sản xuất chương')}
          </span>
        </h2>

        {showSeriesFilter && (
          <div className='mb-3'>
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
          </div>
        )}

        {isLoadingSeries ? (
          <div className='grid grid-cols-3 max-lg:grid-cols-1 gap-3.5'>
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className='h-48 rounded-xl' />
            ))}
          </div>
        ) : assignedSeries.length === 0 ? (
          <div className='py-8 text-center text-xs text-studio-ink-faint dark:text-stone-500 bg-studio-paper-pure dark:bg-stone-900 rounded-xl border border-studio-line-soft/80 dark:border-stone-800 p-6'>
            {t(
              'editorOverview.noAssignedSeries',
              'Bạn chưa được phân công làm Editor cho series nào.',
            )}
          </div>
        ) : (
          <div
            className='grid grid-cols-3 max-lg:grid-cols-1 gap-3.5'
            data-testid='editor-series-grid'
          >
            {visibleSeries.length === 0 && (
              <div className='col-span-full py-6 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
                {t('editorOverview.noSeriesMatch', 'Không có series khớp')}
              </div>
            )}
            {visibleSeries.map((s) => {
              const waitingCount = editorQueue.countsBySeries[s.id] ?? 0;
              const chapters = progressBySeriesId.get(s.id)?.chapters ?? [];
              const activeChapters = chapters
                .filter(isUnpublished)
                .sort((x, y) => x.chapterNumber - y.chapterNumber);
              const currentChap = pickCurrentChapter(chapters);
              const seriesOverviewUrl = `/workspaces/${encodeURIComponent(workspaceId)}/series/${encodeURIComponent(s.id)}/overview`;
              const coverUrl = s.coverUrl;

              return (
                <Link
                  key={s.id}
                  to={seriesOverviewUrl}
                  className='block p-4 rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 hover:border-stone-400 dark:hover:border-stone-600 hover:shadow-xs transition-all cursor-pointer group text-studio-ink dark:text-stone-100 focus-visible:outline-2 focus-visible:outline-orange-500'
                  data-testid={`editor-series-card-${s.id}`}
                >
                  {/* Bìa series */}
                  {coverUrl ? (
                    <div className='h-20 w-full rounded-lg overflow-hidden mb-3 bg-studio-hover dark:bg-stone-800'>
                      <AuthenticatedImage
                        src={coverUrl}
                        alt={s.title}
                        className='w-full h-full object-cover group-hover:scale-102 transition-transform'
                      />
                    </div>
                  ) : (
                    <div className='h-20 w-full rounded-lg mb-3 flex items-center justify-center bg-studio-hover dark:bg-stone-800 px-3 text-center font-bold text-sm text-studio-ink-muted dark:text-stone-300'>
                      {s.title}
                    </div>
                  )}

                  {/* Tên series & Badge Chờ bạn */}
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-bold text-sm text-studio-ink dark:text-stone-100 truncate'>
                      {s.title}
                    </span>
                    {waitingCount > 0 ? (
                      <span className='px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0'>
                        {t('editorOverview.waitingYou', { count: waitingCount }, 'Chờ bạn {count}')}
                      </span>
                    ) : (
                      <span className='px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0'>
                        {t('editorOverview.allHandled', 'Đã xử lý hết')}
                      </span>
                    )}
                  </div>

                  {/* Các chương đang làm */}
                  {activeChapters.length > 0 && (
                    <div className='flex flex-wrap gap-1.5 mt-2.5'>
                      {activeChapters.slice(0, 3).map((c) => (
                        <span
                          key={c.chapterId}
                          className='inline-flex items-center gap-1 text-xs text-studio-ink-muted dark:text-stone-400'
                        >
                          {t('editorOverview.chapterShort', { number: c.chapterNumber })}
                          <PhasePill chapterStatus={c.status} variant='short' />
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Thanh 3 giai đoạn của chương đang SX */}
                  {currentChap && (
                    <div className='mt-3 pt-2.5 border-t border-studio-line-soft dark:border-stone-800/60'>
                      <PhaseBar phases={phasePercents(currentChap)} />
                      <div className='flex items-center justify-between text-xs text-studio-ink-subtle dark:text-stone-400 mt-1.5'>
                        <span className='truncate'>
                          {t('editorOverview.chapterShort', { number: currentChap.chapterNumber })}
                          {currentChap.title ? ` · ${currentChap.title}` : ''}
                        </span>
                        {currentChap.targetReleaseDate && (
                          <span className='shrink-0'>
                            {t('editorOverview.due', {
                              date: formatDate(currentChap.targetReleaseDate),
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default EditorStudioOverview;
