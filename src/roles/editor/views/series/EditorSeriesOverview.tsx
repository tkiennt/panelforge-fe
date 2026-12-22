import { ReviewInsights } from '@/shared/features/production/ReviewInsights';
import React, { useMemo, useState } from 'react';
import { chapterReadinessQueryKey, taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { authService } from '@/services/auth.service';
import {
  isForbiddenError,
  retryUnlessForbidden,
  seriesService,
  type ChapterProgressDto,
} from '@/services/series.service';
import { chapterService, type ReadinessCheckDto } from '@/services/chapter.service';
import { getSeriesDashboard } from '@/services/pending/seriesDashboard.adapter';
import { reviewReasons } from '@/shared/lib/reviewReasons';
import { assignmentService } from '@/services/assignment.service';
import {
  buildChapterProductionUrl,
  buildScriptReviewUrl,
  buildSeriesReviewQueueUrl,
} from '@/app/routePaths';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { DataTable } from '@/shared/ui/DataTable';
import { CountChip } from '@/shared/ui/CountChip';
import {
  FilterChips,
  HBarList,
  KpiCard,
  KpiRow,
  Panel,
  PhaseBar,
  PhasePill,
  StackedBarChart,
  StageLegend,
  StageStackBar,
  type StackedBarDatum,
  type StackedBarSeries,
} from '@/shared/ui/dashboard';
import { formatDate } from '@/shared/ui/dashboard/format';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { pipelineService } from '@/services/pipeline.service';
import { getSeriesReviewStatsQueryKey, useEditorQueue } from '@/roles/editor/hooks';
import { phasePercents } from '@/roles/editor/utils/chapterProgress';
import { countQueueByKind, queueToNeedsYouItems } from '@/roles/editor/utils/queueNeedsYou';
import { AiImageUsagePanel } from '@/shared/features/ai-agents/AiImageUsagePanel';
import { isAiImageSeries } from '@/shared/features/ai-agents/aiImageFeature';
import { QueueKindRing } from '@/roles/editor/views/studio/QueueKindRing';
import { NeedsYouPanel } from '@/shared/features/needs-you/NeedsYouPanel';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { StageGateMarker } from '@/shared/features/production/StageGateMarker';
import {
  buildPipelineSummary,
  type PipelineStageSummary,
} from '@/shared/features/production/pipelineSummary';

const KPI_LINK_CLASS = 'focus-ring block rounded-xl';
const KPI_CARD_LINK_CLASS = 'h-full hover:border-stone-400 dark:hover:border-stone-600';

export interface EditorSeriesOverviewProps {
  workspaceRole?: string | null;
}

const READINESS_GROUPS = ['SCRIPT', 'BIBLE', 'SETUP'] as const;

const groupPassed = (checks: ReadinessCheckDto[], group: string) =>
  checks.filter((c) => c.group === group && c.mandatory).every((c) => c.passed);

interface ChapterRow {
  chapterId: string;
  chapterNumber: number;
  title: string | null;
  status: string;
  targetReleaseDate: string | null;
  pageCount: number;
  /** null khi không đọc được tiến độ series (Editor không có quyền /progress). */
  progress: ChapterProgressDto | null;
}

const SORT_KEYS = ['number', 'due', 'waiting', 'phase'] as const;
type SortKey = (typeof SORT_KEYS)[number];
const isSortKey = (v: string | null): v is SortKey =>
  Boolean(v && (SORT_KEYS as readonly string[]).includes(v));

const PHASE_ORDER: Record<string, number> = {
  postProduction: 0,
  production: 1,
  preProduction: 2,
  published: 3,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKS = 4;

const utcMonday = (date: Date) => {
  const d = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY_MS;
};

/** E04 · Tổng quan series (biến thể Editor): không có hành động của Producer, không có lượt đọc. */
export const EditorSeriesOverview: React.FC<EditorSeriesOverviewProps> = ({ workspaceRole }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawSort = searchParams.get('sort');
  const sortKey: SortKey = isSortKey(rawSort) ? rawSort : 'number';
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });
  const editorQueue = useEditorQueue(workspaceId, {
    currentUserId: meQuery.data?.id,
    workspaceRole,
  });
  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const progressQuery = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
    staleTime: 30 * 1000,
    retry: retryUnlessForbidden,
  });
  const progressForbidden = isForbiddenError(progressQuery.error);
  const chapterListQuery = useQuery({
    queryKey: ['series-chapters', seriesId, 100],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId) && progressForbidden,
  });
  const chaptersSource = progressForbidden ? chapterListQuery : progressQuery;
  const dashboardQuery = useQuery({
    queryKey: ['pending-series-dashboard', seriesId],
    queryFn: () => getSeriesDashboard(seriesId),
    enabled: Boolean(seriesId),
  });

  const reviewStatsQuery = useQuery({
    queryKey: getSeriesReviewStatsQueryKey(seriesId),
    queryFn: () => assignmentService.getSeriesReviewStats(seriesId),
    enabled: Boolean(seriesId),
  });

  const chapters: ChapterRow[] = useMemo(() => {
    const rows: ChapterRow[] = progressForbidden
      ? (chapterListQuery.data?.items ?? []).map((c) => ({
          chapterId: c.id,
          chapterNumber: c.chapterNumber,
          title: c.title ?? null,
          status: c.status ?? '',
          targetReleaseDate: c.targetReleaseDate ?? null,
          pageCount: c.pagesCount,
          progress: null,
        }))
      : (progressQuery.data?.chapters ?? []).map((c) => ({
          chapterId: c.chapterId,
          chapterNumber: c.chapterNumber,
          title: c.title,
          status: c.status,
          targetReleaseDate: c.targetReleaseDate,
          pageCount: c.pageCount,
          progress: c,
        }));
    return rows
      .filter((c) => chapterStatusToPhase(c.status) !== 'published')
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  }, [progressForbidden, chapterListQuery.data, progressQuery.data]);
  const productionChapter = chapters.find((c) => {
    const phase = chapterStatusToPhase(c.status);
    return phase === 'production' || phase === 'postProduction';
  });
  const preProductionChapters = chapters.filter(
    (c) => chapterStatusToPhase(c.status) === 'preProduction',
  );

  const readinessQueries = useQueries({
    queries: productionChapter
      ? []
      : preProductionChapters.map((c) => ({
          queryKey: chapterReadinessQueryKey(c.chapterId),
          queryFn: () => chapterService.getChapterReadiness(c.chapterId),
          staleTime: 30 * 1000,
        })),
  });

  const stageChapterId = productionChapter?.chapterId ?? '';
  const taskGridQuery = useQuery({
    queryKey: taskGridQueryKey(stageChapterId),
    queryFn: () => assignmentService.getTaskGrid(stageChapterId),
    enabled: Boolean(stageChapterId),
  });
  const pipelineStagesQuery = useQuery({
    queryKey: ['series', seriesId, 'pipelineStages', 'strict'],
    queryFn: () => pipelineService.fetchPipelineStages(seriesId),
    enabled: Boolean(seriesId && stageChapterId),
  });
  const gridStages = taskGridQuery.data?.stages ?? [];
  const pipelineSummary = productionChapter
    ? buildPipelineSummary(
        taskGridQuery.data,
        gridStages.length > 0 ? gridStages : (pipelineStagesQuery.data ?? []),
        chapterStatusToPhase(productionChapter.status),
      )
    : null;

  const [mountedAt] = useState(() => Date.now());
  const seriesQueue = editorQueue.queue.filter((q) => q.seriesId === seriesId);
  const kindsPresent = Array.from(new Set(seriesQueue.map((q) => q.kind)));
  const queueReady = !editorQueue.isLoading && !editorQueue.isError;
  const allHandled = queueReady && seriesQueue.length === 0;
  const queueIncomplete = t('workspace.editorOverview.queueIncomplete');
  const needsYouItems = queueToNeedsYouItems(seriesQueue, {
    t,
    lang,
    workspaceId,
    now: mountedAt,
    actionLabel: t('production.seriesOverview.needsYou.open', 'Mở'),
    withSeriesTitle: false,
  });
  const series = seriesQuery.data;
  const dashboard = dashboardQuery.data;

  const reasons = reviewReasons(reviewStatsQuery.data?.reasons, lang);
  const openChangeRequests = (reviewStatsQuery.data?.chapters ?? []).reduce(
    (sum, ch) => sum + ch.openChangeRequests,
    0,
  );
  // TASK-425.22: dấu AI (ảnh AI cho qua ở bước không cổng) còn chờ Editor xác nhận
  const aiMarksPending = (reviewStatsQuery.data?.chapters ?? []).reduce(
    (sum, ch) => sum + (ch.aiMarksPending ?? 0),
    0,
  );
  const disputedCount = seriesQueue.filter((q) => q.kind === 'Dispute').length;
  const reviewQueueHref = buildSeriesReviewQueueUrl(workspaceId, seriesId);

  const subtitle = [
    series?.format,
    series?.readingDirection != null
      ? t(
          `production.seriesOverview.direction.${String(series.readingDirection)}`,
          String(series.readingDirection),
        )
      : null,
    t(
      'production.seriesOverview.activeChapters',
      { count: chapters.length },
      `${chapters.length} chương đang làm`,
    ),
  ]
    .filter(Boolean)
    .join(' · ');

  const openChapter = (chapter: ChapterRow) =>
    navigate(buildChapterProductionUrl(workspaceId, seriesId, { chapterId: chapter.chapterId }));

  const statusText = (chapter: ChapterRow) => {
    const items = seriesQueue.filter((q) => q.chapterId === chapter.chapterId);
    if (items.length === 0) {
      return chapterStatusToPhase(chapter.status) === 'postProduction'
        ? t('production.seriesOverview.waitProducer', 'Chờ Producer chốt')
        : t('production.seriesOverview.nothingForYou', 'Không có mục chờ bạn');
    }
    const pencil = items.filter((q) => q.kind === 'Pencil').length;
    const page = items.filter((q) => q.kind === 'Page').length;
    const script = items.filter((q) => q.kind === 'Script').length;
    return [
      script > 0 ? t('production.seriesOverview.scriptWaiting', 'Kịch bản chờ bạn duyệt') : null,
      pencil > 0
        ? t('production.seriesOverview.pencilWaiting', { n: pencil }, `${pencil} trang Pencil`)
        : null,
      page > 0
        ? t('production.seriesOverview.pageWaiting', { n: page }, `${page} đợt trang`)
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const isOverdue = (c: ChapterRow) =>
    c.targetReleaseDate != null && new Date(c.targetReleaseDate).getTime() < mountedAt;

  const openStageGrid = (chapterId: string, stageId: string) =>
    navigate(
      buildChapterProductionUrl(workspaceId, seriesId, { chapterId, tab: 'grid', stage: stageId }),
    );

  const renderStageBar = (stg: PipelineStageSummary, chapterId: string) => (
    <StageStackBar
      key={stg.id}
      data-testid={`stage-bar-${stg.id}`}
      label={
        <button
          type='button'
          onClick={() => openStageGrid(chapterId, stg.id)}
          title={t('production.seriesOverview.openStageGrid', { stage: stg.name })}
          className='focus-ring max-w-full cursor-pointer truncate rounded text-left hover:text-studio-ink hover:underline dark:hover:text-stone-100'
        >
          {stg.name}
        </button>
      }
      tooltipTitle={stg.name}
      stages={{
        done: stg.done,
        review: stg.review,
        doing: stg.doing,
        fix: stg.fix,
        todo: stg.todo,
      }}
      onSegmentClick={() => openStageGrid(chapterId, stg.id)}
    />
  );

  const numberFmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });

  const weeklyDecisions: StackedBarDatum[] = useMemo(() => {
    const thisWeek = utcMonday(new Date());
    const weekStarts = Array.from(
      { length: WEEKS },
      (_, i) => thisWeek - (WEEKS - 1 - i) * 7 * DAY_MS,
    );
    const buckets = weekStarts.map(() => ({ approved: 0, rejected: 0 }));
    for (const d of reviewStatsQuery.data?.decisions ?? []) {
      const date = new Date(`${d.date.slice(0, 10)}T00:00:00Z`);
      if (Number.isNaN(date.getTime())) continue;
      const idx = weekStarts.indexOf(utcMonday(date));
      if (idx < 0) continue;
      buckets[idx].approved += d.approved;
      buckets[idx].rejected += d.rejected;
    }
    const dayMonth = new Intl.DateTimeFormat(lang, {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    });
    return weekStarts.map((start, i) => ({
      label: dayMonth.format(new Date(start)),
      values: buckets[i],
      total: buckets[i].approved + buckets[i].rejected,
    }));
  }, [reviewStatsQuery.data, lang]);
  const weeklyTotal = weeklyDecisions.reduce((sum, d) => sum + (d.total ?? 0), 0);
  const weeklySeries: StackedBarSeries[] = [
    { key: 'approved', label: t('production.seriesOverview.approved', 'Đạt'), tone: 'ok' },
    { key: 'rejected', label: t('production.seriesOverview.rejected', 'Trả'), tone: 'bad' },
  ];

  const sortedChapters = useMemo(() => {
    const waitingOf = (c: ChapterRow) => editorQueue.countsByChapter[c.chapterId] ?? 0;
    const dueOf = (c: ChapterRow) =>
      c.targetReleaseDate ? new Date(c.targetReleaseDate).getTime() : Number.POSITIVE_INFINITY;
    const compare: Record<SortKey, (a: ChapterRow, b: ChapterRow) => number> = {
      number: () => 0,
      due: (a, b) => dueOf(a) - dueOf(b),
      waiting: (a, b) => waitingOf(b) - waitingOf(a),
      phase: (a, b) =>
        (PHASE_ORDER[chapterStatusToPhase(a.status)] ?? 9) -
        (PHASE_ORDER[chapterStatusToPhase(b.status)] ?? 9),
    };
    return [...chapters].sort(
      (a, b) => compare[sortKey](a, b) || a.chapterNumber - b.chapterNumber,
    );
  }, [chapters, sortKey, editorQueue.countsByChapter]);

  const sortOptions = SORT_KEYS.map((key) => ({
    id: key,
    label: t(`production.seriesOverview.sort.${key}`, key),
  }));

  const handleSortChange = (id: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === 'number') next.delete('sort');
        else next.set('sort', id);
        return next;
      },
      { replace: true },
    );

  return (
    <div className='space-y-3.5 px-7 pb-10 pt-5 max-md:p-4' data-testid='editor-series-overview'>
      {/* Tên series nằm trên SeriesHeader (RDS-V01); ở đây chỉ giữ dòng phụ. */}
      <p className='text-xs text-studio-ink-muted'>{subtitle}</p>

      <NeedsYouPanel
        items={needsYouItems}
        isLoading={editorQueue.isLoading}
        error={editorQueue.isError ? { onRetry: () => void editorQueue.refetch() } : null}
        labels={{
          title: t('production.seriesOverview.needsYou.title', 'Việc chờ bạn ở series'),
          note: t('production.seriesOverview.needsYou.note', 'chờ lâu nhất trước'),
          empty: t('production.seriesOverview.needsYou.empty', 'Đã xử lý hết việc của series này.'),
          showAll: t('production.seriesOverview.needsYou.viewAll', { count: seriesQueue.length }),
          showLess: t('production.seriesOverview.needsYou.showLess', 'Thu gọn'),
          loadError: t(
            'production.seriesOverview.needsYou.loadError',
            'Không tải được hàng đợi duyệt',
          ),
          partialError: queueIncomplete,
          retry: t('production.retry', 'Thử lại'),
        }}
        // Việc chờ là việc chính của Editor ở trang này: có việc thì thành khối nổi bật, mỗi dòng
        // một nút mở; hết việc thì thu về một dòng nhẹ (compact) để không giành chú ý.
        emphasis
        primaryRowAction
        limit={5}
        variant={needsYouItems.length > 0 ? 'default' : 'compact'}
        testIds={{
          panel: 'panel-series-needs-you',
          empty: 'series-needs-you-empty',
          item: (id) => `series-needs-you-item-${id}`,
          toggle: 'series-needs-you-toggle-all',
        }}
      />

      <section
        className='space-y-2'
        aria-label={t('workspace.overviewScope.editorSeries')}
        data-testid='overview-kpi-scope'
      >
        <p className='text-sm font-medium text-studio-ink-muted'>
          {t('workspace.overviewScope.editorSeries')}
        </p>
        <KpiRow>
          <Link to={reviewQueueHref} className={KPI_LINK_CLASS} data-testid='kpi-link-waiting'>
            <KpiCard
              className={KPI_CARD_LINK_CLASS}
              label={t('production.seriesOverview.kpi.waiting', 'Chờ bạn duyệt')}
              value={queueReady ? seriesQueue.length : '—'}
              subLine={
                editorQueue.isError
                  ? queueIncomplete
                  : allHandled
                    ? t('production.seriesOverview.allHandled', 'Đã xử lý hết')
                    : kindsPresent
                        .map((k) => t(`production.seriesOverview.kind.${k}`, k))
                        .join(' · ')
              }
              subLineTone={allHandled ? 'ok' : 'muted'}
              visual={queueReady && <QueueKindRing counts={countQueueByKind(seriesQueue)} />}
            />
          </Link>
          {!reviewStatsQuery.isError && (
            <Link to={reviewQueueHref} className={KPI_LINK_CLASS} data-testid='kpi-link-open-cr'>
              <KpiCard
                className={KPI_CARD_LINK_CLASS}
                label={t('production.seriesOverview.kpi.openCr', 'Yêu cầu sửa đang mở')}
                value={reviewStatsQuery.isPending ? '…' : openChangeRequests}
                subLine={t('production.seriesOverview.kpi.wholeSeriesNote', 'tính cho cả series')}
                data-testid='kpi-open-cr'
              />
            </Link>
          )}
          {aiMarksPending > 0 && (
            <KpiCard
              label={t('production.seriesOverview.kpi.aiMarksPending')}
              value={<span className='text-violet-700 dark:text-violet-300'>{aiMarksPending}</span>}
              subLine={t('production.seriesOverview.kpi.aiMarksPendingNote')}
              data-testid='kpi-ai-marks-pending'
            />
          )}
          {editorQueue.disputedCount != null && (
            <KpiCard
              label={t('production.seriesOverview.kpi.disputed', 'Đang tranh luận')}
              value={
                <span className={cn(disputedCount > 0 && 'text-rose-700 dark:text-rose-300')}>
                  {disputedCount}
                </span>
              }
              subLineTone={disputedCount > 0 ? 'bad' : 'muted'}
              data-testid='kpi-disputed'
            />
          )}
          {dashboard?.avgRevisionRound != null && (
            <KpiCard
              label={t('production.seriesOverview.kpi.avgRound', 'Vòng sửa trung bình')}
              value={numberFmt.format(dashboard.avgRevisionRound)}
              subLine={t('production.seriesOverview.kpi.avgRoundNote', 'trên yêu cầu đang mở')}
            />
          )}
        </KpiRow>
      </section>

      {reviewStatsQuery.isError && (
        <Alert
          tone='warning'
          title={t('production.seriesOverview.kpi.statsError', 'Không tải được số liệu duyệt')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void reviewStatsQuery.refetch()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
          data-testid='review-stats-error'
        />
      )}

      {reviewStatsQuery.data && <ReviewInsights stats={reviewStatsQuery.data} />}
      <div className='grid grid-cols-1 gap-3.5 lg:grid-cols-2'>
        <Panel
          title={
            productionChapter
              ? t('production.seriesOverview.stageProgress', {
                  n: productionChapter.chapterNumber,
                  pages: productionChapter.pageCount,
                })
              : t(
                  'production.seriesOverview.preProduction',
                  'Tiền sản xuất · điều kiện để Producer bắt đầu',
                )
          }
          data-testid='panel-stage-progress'
        >
          {chaptersSource.isLoading ? (
            <Skeleton className='h-32 w-full' />
          ) : chaptersSource.isError ? (
            <Alert
              tone='danger'
              title={t('production.seriesOverview.progressError', 'Không tải được tiến độ')}
              action={
                <Button size='sm' variant='secondary' onClick={() => void chaptersSource.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            />
          ) : productionChapter ? (
            taskGridQuery.isError ? (
              <InlineRetry
                className='p-3'
                message={t(
                  'production.seriesOverview.gridError',
                  'Không tải được lưới việc của chương',
                )}
                onRetry={() => void taskGridQuery.refetch()}
              />
            ) : taskGridQuery.isPending ||
              (gridStages.length === 0 && pipelineStagesQuery.isPending) ? (
              <Skeleton className='h-32 w-full' />
            ) : pipelineSummary && pipelineSummary.allStages.length > 0 ? (
              <div className='space-y-2'>
                {pipelineSummary.stagesBeforeGate.map((stg) =>
                  renderStageBar(stg, productionChapter.chapterId),
                )}
                {pipelineSummary.layoutGate && (
                  <StageGateMarker
                    label={t('production.pipelineTab.layoutGate', 'Editor duyệt bố cục')}
                    approved={pipelineSummary.layoutGate.approvedCount}
                    waiting={pipelineSummary.layoutGate.waitingReviewCount}
                    total={pipelineSummary.layoutGate.total}
                  />
                )}
                {pipelineSummary.stagesAfterGate.map((stg) =>
                  renderStageBar(stg, productionChapter.chapterId),
                )}
                <StageLegend />
              </div>
            ) : (
              <p className='py-6 text-center text-xs text-studio-ink-subtle dark:text-stone-500'>
                {t('production.seriesOverview.noTasks', 'Chương chưa có việc')}
              </p>
            )
          ) : preProductionChapters.length === 0 ? (
            <p className='py-6 text-center text-xs text-studio-ink-subtle dark:text-stone-500'>
              {t('production.seriesOverview.noActive', 'Chưa có chương đang làm')}
            </p>
          ) : (
            <ul className='space-y-2'>
              {preProductionChapters.map((c, idx) => {
                const readiness = readinessQueries[idx];
                const checks = readiness?.data?.checks ?? [];
                const passed = READINESS_GROUPS.filter((g) => groupPassed(checks, g)).length;
                return (
                  <li key={c.chapterId}>
                    <Link
                      to={buildScriptReviewUrl(workspaceId, seriesId, c.chapterId)}
                      className='flex items-center gap-3 rounded-lg px-2 py-1.5 text-xs hover:bg-studio-paper-warm dark:hover:bg-stone-800'
                    >
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          passed === READINESS_GROUPS.length ? 'bg-emerald-500' : 'bg-amber-500',
                        )}
                        aria-hidden='true'
                      />
                      <span className='min-w-0 flex-1 truncate font-semibold text-studio-ink dark:text-stone-200'>
                        {`${t('production.chapterShort', 'Ch.')}${c.chapterNumber}${c.title ? ` · ${c.title}` : ''}`}
                      </span>
                      {readiness?.isLoading ? (
                        <Skeleton className='h-4 w-24' />
                      ) : readiness?.isError ? (
                        <span className='text-rose-600 dark:text-rose-400'>
                          {t('production.seriesOverview.readinessError', 'Lỗi tải điều kiện')}
                        </span>
                      ) : (
                        <>
                          {READINESS_GROUPS.map((g) => (
                            <span
                              key={g}
                              className={cn(
                                'inline-flex items-center gap-0.5 rounded-full border px-1.5',
                                groupPassed(checks, g)
                                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                  : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300',
                              )}
                            >
                              {groupPassed(checks, g) ? (
                                <Check className='h-3 w-3' aria-hidden='true' />
                              ) : (
                                '!'
                              )}
                              {t(`production.seriesOverview.readiness.${g}`, g)}
                            </span>
                          ))}
                          <span className='text-studio-ink-subtle dark:text-stone-400'>{`${passed}/${READINESS_GROUPS.length}`}</span>
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title={t('production.seriesOverview.weeklyDecisions', 'Lượt duyệt theo tuần · 4 tuần')}
          note={t('production.seriesOverview.kpi.wholeSeriesNote', 'tính cho cả series')}
          data-testid='panel-weekly-decisions'
        >
          {reviewStatsQuery.isPending ? (
            <Skeleton className='h-32 w-full' />
          ) : reviewStatsQuery.isError ? (
            <Alert
              tone='danger'
              title={t('production.seriesOverview.kpi.statsError', 'Không tải được số liệu duyệt')}
              action={
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => void reviewStatsQuery.refetch()}
                >
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            />
          ) : weeklyTotal === 0 ? (
            <p className='py-6 text-center text-xs text-studio-ink-subtle dark:text-stone-500'>
              {t('production.seriesOverview.noData', 'Chưa có dữ liệu')}
            </p>
          ) : (
            <StackedBarChart data={weeklyDecisions} series={weeklySeries} height={150} />
          )}
        </Panel>

        {reasons.length > 0 && (
          <Panel
            className='lg:col-span-2'
            title={t('production.seriesOverview.reasons', 'Lý do yêu cầu sửa · tháng này')}
          >
            <HBarList items={reasons.map((r) => ({ label: r.label, value: r.value }))} />
          </Panel>
        )}
      </div>

      <Panel
        title={t(
          'production.seriesOverview.chaptersTitle',
          'Các chương đang làm · bấm để mở chương',
        )}
        actions={
          chapters.length > 1 ? (
            <FilterChips
              options={sortOptions}
              value={sortKey}
              onChange={handleSortChange}
              aria-label={t('production.seriesOverview.sortAria', 'Sắp xếp chương')}
            />
          ) : undefined
        }
      >
        {chaptersSource.isLoading ? (
          <Skeleton className='h-32 w-full' />
        ) : chaptersSource.isError ? (
          <Alert
            tone='danger'
            title={t('production.seriesOverview.progressError', 'Không tải được tiến độ')}
            action={
              <Button size='sm' variant='secondary' onClick={() => void chaptersSource.refetch()}>
                {t('production.retry', 'Thử lại')}
              </Button>
            }
          />
        ) : chapters.length === 0 ? (
          <p className='py-6 text-center text-xs text-studio-ink-subtle dark:text-stone-500'>
            {t('production.seriesOverview.noActive', 'Chưa có chương đang làm')}
          </p>
        ) : (
          <DataTable minWidth={640} density='compact'>
            <thead>
              <tr>
                <th className='font-medium'>
                  {t('production.seriesOverview.col.chapter', 'Chương')}
                </th>
                <th className='font-medium'>
                  {t('production.seriesOverview.col.phase', 'Giai đoạn')}
                </th>
                <th className='w-[26%] font-medium'>
                  {t('production.seriesOverview.col.progress', 'Tiến độ')}
                </th>
                <th className='font-medium'>
                  {t('production.seriesOverview.col.status', 'Tình trạng')}
                </th>
                <th className='font-medium'>
                  {t('production.seriesOverview.col.waiting', 'Chờ bạn')}
                </th>
                <th className='font-medium'>{t('production.seriesOverview.col.due', 'Hạn')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedChapters.map((c) => {
                const waiting = editorQueue.countsByChapter[c.chapterId] ?? 0;
                return (
                  <tr
                    key={c.chapterId}
                    onClick={() => openChapter(c)}
                    className='cursor-pointer border-b border-studio-line-soft dark:border-stone-800/60 hover:bg-studio-paper-warm dark:hover:bg-stone-800/50'
                  >
                    <td className='p-2'>
                      <Link
                        to={buildChapterProductionUrl(workspaceId, seriesId, {
                          chapterId: c.chapterId,
                        })}
                        className='font-semibold text-studio-ink dark:text-stone-100 hover:underline'
                        onClick={(e) => e.stopPropagation()}
                      >
                        {`${t('production.chapterShort', 'Ch.')}${c.chapterNumber}${c.title ? ` · ${c.title}` : ''}`}
                      </Link>
                      <div className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {t(
                          'production.seriesOverview.pages',
                          { n: c.pageCount },
                          `${c.pageCount} trang`,
                        )}
                      </div>
                    </td>
                    <td className='p-2'>
                      <PhasePill chapterStatus={c.status} variant='short' />
                    </td>
                    <td className='p-2'>
                      {c.progress ? (
                        <PhaseBar phases={phasePercents(c.progress)} />
                      ) : (
                        <span className='text-studio-ink-subtle dark:text-stone-500'>—</span>
                      )}
                    </td>
                    <td className='p-2 text-xs text-studio-ink-subtle dark:text-stone-400'>
                      {statusText(c)}
                    </td>
                    <td className='p-2'>
                      {waiting > 0 ? (
                        <CountChip>{waiting}</CountChip>
                      ) : (
                        <span className='text-studio-ink-subtle dark:text-stone-500'>—</span>
                      )}
                    </td>
                    <td
                      className={cn(
                        'p-2 text-xs',
                        isOverdue(c)
                          ? 'font-semibold text-rose-700 dark:text-rose-300'
                          : 'text-studio-ink-muted dark:text-stone-400',
                      )}
                      data-overdue={isOverdue(c) || undefined}
                    >
                      {c.targetReleaseDate ? formatDate(c.targetReleaseDate) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </Panel>

      {seriesId && isAiImageSeries(seriesQuery.data?.aiImageLevel) && (
        <AiImageUsagePanel scope='series' seriesId={seriesId} />
      )}
    </div>
  );
};

export default EditorSeriesOverview;
