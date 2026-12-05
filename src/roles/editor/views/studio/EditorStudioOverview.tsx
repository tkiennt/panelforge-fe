import React, { useMemo, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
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
  MiniBars,
  type StackedBarDatum,
  type StackedBarSeries,
  type HBarItem,
  type StageCounts,
} from '@/shared/ui/dashboard';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { getAvatarColor } from '@/shared/ui/dashboard/AvatarInitials';
import { parseScheduleDate } from '@/shared/lib/schedule';
import { NeedsYouPanel, type NeedsYouItem } from '@/shared/features/needs-you/NeedsYouPanel';
import {
  SeriesCompactList,
  SeriesCompactListSkeleton,
  type SeriesCompactRow,
} from '@/shared/features/series-list/SeriesCompactList';
import { QueueKindRing } from './QueueKindRing';
import { SeriesFilterBar } from '@/shared/views/studio-overview/SeriesFilterBar';

const SERIES_FILTER_THRESHOLD = 6;
type EditorSeriesSort = 'waiting' | 'az';

/** Chờ lâu hơn mức này thì việc lên mức gấp trong "Làm ngay". */
const LONG_WAIT_MS = 48 * 60 * 60 * 1000;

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
  const navigate = useNavigate();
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
  const statsLoading = !hasStatsError && Boolean(editorQueue.isReviewStatsLoading);
  const processedSpark = (editorQueue.processedByDay ?? []).map((d, i) => ({
    value: (d.approved || 0) + (d.changesRequested || 0),
    title: `${chartData[i]?.label ?? d.date}: ${(d.approved || 0) + (d.changesRequested || 0)}`,
  }));

  const now = mountedAt;
  const doNowItems: NeedsYouItem[] = editorQueue.queue.map((item, idx) => {
    const desc = describeQueueItem(item, t, lang);
    const waitedMs = item.waitingSince ? now - new Date(item.waitingSince).getTime() : 0;
    const waitText = item.waitingSince
      ? formatRelativeWait(item.waitingSince, undefined, lang)
      : '';
    return {
      id: item.id ?? `do-now-${idx}`,
      severity: item.kind === 'Dispute' || waitedMs > LONG_WAIT_MS ? 'bad' : 'warn',
      title: desc.title,
      description: [item.seriesTitle, desc.subtitle, waitText].filter(Boolean).join(' · '),
      actionLabel: t('editorOverview.openItem', 'Mở'),
      href: targetToHref(item.target, workspaceId, item.seriesId),
    };
  });

  const today = new Date(mountedAt).setHours(0, 0, 0, 0);
  const seriesRows: SeriesCompactRow[] = visibleSeries.map((s, idx) => {
    const query = progressQueries[assignedSeries.indexOf(s)];
    const chapters = progressBySeriesId.get(s.id)?.chapters ?? [];
    const active = chapters.filter(isUnpublished);
    const current = pickCurrentChapter(chapters);
    const dueTimes = active
      .map((c) => parseScheduleDate(c.targetReleaseDate)?.getTime())
      .filter((v): v is number => v !== undefined);
    const nearestDue = dueTimes.length > 0 ? Math.min(...dueTimes) : null;
    const isCompleted = Boolean(s.isCompleted);
    const isPreProd = !isCompleted && (s.chaptersCount ?? 0) === 0;
    const waiting = editorQueue.countsBySeries[s.id] ?? 0;
    return {
      id: s.id,
      title: s.title,
      coverUrl: s.coverUrl || null,
      colorClass: getAvatarColor(s.id),
      status: isCompleted ? 'completed' : isPreProd ? 'pre-prod' : 'in-prod',
      statusLabel: isCompleted
        ? t('studioHub.series.statusCompleted')
        : isPreProd
          ? t('studioHub.series.statusPreProd')
          : t('studioHub.series.statusInProd'),
      isPending: Boolean(query?.isLoading),
      isError: Boolean(query?.isError),
      currentChapter: current
        ? { chapterNumber: current.chapterNumber, prog: phasePercents(current) }
        : null,
      activeCount: active.length,
      chapterCount: s.chaptersCount,
      nearestDue,
      isDueOverdue: nearestDue !== null && nearestDue < today,
      openCr: null,
      attention:
        waiting > 0 ? (
          <span
            className='inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300'
            data-testid={`series-waiting-${idx}`}
          >
            {t('editorOverview.waitingYou', { count: waiting }, 'Chờ bạn {count}')}
          </span>
        ) : (
          <span className='text-emerald-700 dark:text-emerald-300'>
            {t('editorOverview.allHandled', 'Đã xử lý hết')}
          </span>
        ),
    };
  });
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

      {/* 3. KPI có hình; ô thiếu số liệu (chưa có nguồn hoặc lỗi) thì ẩn, không hiện "—" */}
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
              visual={<QueueKindRing counts={editorQueue.countsByKind} />}
              data-testid='kpi-waiting-review'
            />
          </Link>

          {(statsLoading || editorQueue.openChangeRequests != null) && (
            <Link
              to={`${reviewQueueHref}?kind=Resubmitted`}
              className={KPI_LINK_CLASS}
              data-testid='kpi-link-open-cr'
            >
              <KpiCard
                className={KPI_CARD_LINK_CLASS}
                label={t('editorOverview.kpi.openChangeRequests', 'Yêu cầu sửa đang mở')}
                value={editorQueue.openChangeRequests ?? '…'}
                subLine={
                  editorQueue.resubmittedCount
                    ? t(
                        'editorOverview.kpi.resubmittedNote',
                        { count: editorQueue.resubmittedCount },
                        '{count} đã nộp lại',
                      )
                    : t('editorOverview.kpi.inYourSeries', 'trong các series bạn duyệt')
                }
                subLineTone={editorQueue.resubmittedCount ? 'warn' : 'muted'}
                data-testid='kpi-open-cr'
              />
            </Link>
          )}

          {disputed != null && (
            <KpiCard
              label={t('editorOverview.kpi.disputed', 'Đang tranh luận')}
              value={
                <span className={cn(disputed > 0 && 'text-rose-700 dark:text-rose-300')}>
                  {disputed}
                </span>
              }
              subLine={
                disputed > 0
                  ? t('editorOverview.kpi.needDecision', 'Cần bạn quyết định')
                  : t('editorOverview.kpi.none', 'Không có')
              }
              subLineTone={disputed > 0 ? 'bad' : 'muted'}
              data-testid='kpi-disputed'
            />
          )}

          {(statsLoading || avgHours != null) && (
            <KpiCard
              label={t('editorOverview.kpi.avgReviewHours', 'Thời gian duyệt TB')}
              value={
                avgHours == null
                  ? '…'
                  : t('editorOverview.kpi.hours', {
                      value: new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(
                        avgHours,
                      ),
                    })
              }
              visual={
                processedSpark.some((d) => d.value > 0) ? (
                  <MiniBars
                    label={t(
                      'editorOverview.decisionsByDayNote',
                      '7 ngày · trong các series bạn duyệt',
                    )}
                    data={processedSpark}
                    tone='ok'
                    highlightLast
                  />
                ) : undefined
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
          )}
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
            'Yêu cầu sửa, thời gian duyệt và biểu đồ 7 ngày tạm ẩn.',
          )}
        </Alert>
      )}

      {/* 4. Làm ngay (8/12) & Tình trạng việc theo series (4/12) */}
      <div className='grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'>
        <NeedsYouPanel
          className={progressForbidden ? 'lg:col-span-12' : 'lg:col-span-8'}
          items={doNowItems}
          isLoading={editorQueue.isLoading}
          error={editorQueue.isError ? { onRetry: () => void editorQueue.refetch() } : null}
          labels={{
            title: t('editorOverview.doNow', 'Làm ngay'),
            note: t('editorOverview.doNowSubtitle', 'chờ lâu nhất trước'),
            empty: t('editorOverview.emptyQueue', 'Không còn mục nào cần duyệt.'),
            showAll: t('editorOverview.viewAll', { count: editorQueue.queue.length }),
            showLess: t('editorOverview.showLess', 'Thu gọn'),
            loadError: t('editorOverview.loadQueueErrorTitle', 'Lỗi tải hàng đợi'),
            retry: t('common.retry', 'Thử lại'),
          }}
          emphasis
          testIds={{
            panel: 'panel-do-now',
            item: (id) => `do-now-item-${id}`,
            toggle: 'do-now-toggle-all',
          }}
        />

        {!progressForbidden && (
          <Panel
            className='lg:col-span-4'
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
        {editorQueue.processedByDay != null && (
          <Panel
            title={t('editorOverview.decisionsByDay', 'Lượt duyệt theo ngày')}
            note={t('editorOverview.decisionsByDayNote', '7 ngày · trong các series bạn duyệt')}
            data-testid='panel-processed-by-day'
          >
            {totalProcessed7Days > 0 ? (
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
        )}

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

      {/* 6. Series phụ trách duyệt: danh sách gọn dùng chung với Producer */}
      <section className='space-y-3' aria-labelledby='editor-series-heading'>
        <h2
          id='editor-series-heading'
          className='text-base font-bold text-studio-ink dark:text-stone-100'
        >
          {t('editorOverview.seriesSectionTitle', 'Series bạn phụ trách duyệt')}{' '}
          <span className='font-normal text-studio-ink-subtle dark:text-stone-400 text-xs'>
            ·{' '}
            {t('editorOverview.seriesSectionSubtitle', 'chọn để mở tài nguyên và sản xuất chương')}
          </span>
        </h2>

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

        {isLoadingSeries ? (
          <SeriesCompactListSkeleton />
        ) : assignedSeries.length === 0 ? (
          <p className='rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-6 text-center text-xs text-studio-ink-faint dark:border-stone-800 dark:bg-stone-900 dark:text-stone-500'>
            {t(
              'editorOverview.noAssignedSeries',
              'Bạn chưa được phân công làm Editor cho series nào.',
            )}
          </p>
        ) : visibleSeries.length === 0 ? (
          <p className='py-6 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
            {t('editorOverview.noSeriesMatch', 'Không có series khớp')}
          </p>
        ) : (
          <div data-testid='editor-series-grid'>
            <SeriesCompactList
              rows={seriesRows}
              onOpen={(id) =>
                navigate(
                  `/workspaces/${encodeURIComponent(workspaceId)}/series/${encodeURIComponent(id)}/overview`,
                )
              }
            />
          </div>
        )}
      </section>
    </div>
  );
};

export default EditorStudioOverview;
