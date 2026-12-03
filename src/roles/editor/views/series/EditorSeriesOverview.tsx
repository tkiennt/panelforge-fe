import React, { useMemo } from 'react';
import { chapterReadinessQueryKey } from '@/shared/lib/chapterQueryKeys';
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
import { getChangeRequestReasons } from '@/services/pending/editorDashboard.adapter';
import { assignmentService } from '@/services/assignment.service';
import { buildChapterProductionUrl, buildEditorReviewQueueUrl } from '@/app/routePaths';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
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
import { getSeriesReviewStatsQueryKey, useEditorQueue } from '@/roles/editor/hooks';
import { phasePercents } from '@/roles/editor/utils/chapterProgress';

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
  const reasonsQuery = useQuery({
    queryKey: ['pending-cr-reasons', workspaceId, seriesId],
    queryFn: () => getChangeRequestReasons(workspaceId, null, undefined, seriesId),
    enabled: Boolean(workspaceId && seriesId),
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
  const stageChapter = productionChapter?.progress ?? null;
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

  const seriesQueue = editorQueue.queue.filter((q) => q.seriesId === seriesId);
  const kindsPresent = Array.from(new Set(seriesQueue.map((q) => q.kind)));
  const series = seriesQuery.data;
  const dashboard = dashboardQuery.data;

  const reasons = reasonsQuery.data ?? [];
  const openChangeRequests = (reviewStatsQuery.data?.chapters ?? []).reduce(
    (sum, ch) => sum + ch.openChangeRequests,
    0,
  );
  const disputedCount = seriesQueue.filter((q) => q.kind === 'Dispute').length;
  const reviewQueueHref = buildEditorReviewQueueUrl(workspaceId, seriesId);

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
      <PageHeader title={series?.title ?? ''} description={subtitle} />

      <KpiRow>
        <Link to={reviewQueueHref} className={KPI_LINK_CLASS} data-testid='kpi-link-waiting'>
          <KpiCard
            className={KPI_CARD_LINK_CLASS}
            label={t('production.seriesOverview.kpi.waiting', 'Chờ bạn duyệt')}
            value={editorQueue.isLoading ? '—' : seriesQueue.length}
            subLine={
              seriesQueue.length === 0
                ? t('production.seriesOverview.allHandled', 'Đã xử lý hết')
                : kindsPresent.map((k) => t(`production.seriesOverview.kind.${k}`, k)).join(' · ')
            }
            subLineTone={seriesQueue.length === 0 ? 'ok' : 'muted'}
          />
        </Link>
        <Link to={reviewQueueHref} className={KPI_LINK_CLASS} data-testid='kpi-link-open-cr'>
          <KpiCard
            className={KPI_CARD_LINK_CLASS}
            label={t('production.seriesOverview.kpi.openCr', 'Yêu cầu sửa đang mở')}
            value={
              reviewStatsQuery.isError ? '—' : reviewStatsQuery.isPending ? '…' : openChangeRequests
            }
            subLine={
              reviewStatsQuery.isError
                ? t('production.seriesOverview.kpi.statsError', 'Không tải được số liệu duyệt')
                : t('production.seriesOverview.kpi.wholeSeriesNote', 'tính cho cả series')
            }
            subLineTone={reviewStatsQuery.isError ? 'bad' : 'muted'}
            data-testid='kpi-open-cr'
          />
        </Link>
        {editorQueue.disputedCount != null && (
          <KpiCard
            label={t('production.seriesOverview.kpi.disputed', 'Đang tranh luận')}
            value={disputedCount}
            subLineTone={disputedCount > 0 ? 'bad' : 'muted'}
            data-testid='kpi-disputed'
          />
        )}
        <KpiCard
          label={t('production.seriesOverview.kpi.avgRound', 'Vòng sửa trung bình')}
          value={
            dashboard?.avgRevisionRound != null ? numberFmt.format(dashboard.avgRevisionRound) : '—'
          }
          subLine={t('production.seriesOverview.kpi.avgRoundNote', 'trên yêu cầu đang mở')}
        />
      </KpiRow>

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

      <div className='grid grid-cols-1 gap-3.5 lg:grid-cols-2'>
        {!(progressForbidden && productionChapter) && (
          <Panel
            title={
              stageChapter
                ? t('production.seriesOverview.stageProgress', {
                    n: stageChapter.chapterNumber,
                    pages: stageChapter.pageCount,
                  })
                : t(
                    'production.seriesOverview.preProduction',
                    'Tiền sản xuất · điều kiện để Producer bắt đầu',
                  )
            }
          >
            {chaptersSource.isLoading ? (
              <Skeleton className='h-32 w-full' />
            ) : chaptersSource.isError ? (
              <Alert
                tone='danger'
                title={t('production.seriesOverview.progressError', 'Không tải được tiến độ')}
                action={
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={() => void chaptersSource.refetch()}
                  >
                    {t('production.retry', 'Thử lại')}
                  </Button>
                }
              />
            ) : stageChapter ? (
              <div className='space-y-2'>
                {[...stageChapter.stages]
                  .sort((a, b) => a.stageOrder - b.stageOrder)
                  .map((st) => (
                    <StageStackBar
                      key={st.stageId}
                      label={st.name}
                      stages={{
                        done: st.approved,
                        review: st.submitted + st.inReview,
                        doing: st.inProgress,
                        fix: st.changesRequested,
                        todo: st.notStarted,
                      }}
                    />
                  ))}
                <StageLegend />
              </div>
            ) : preProductionChapters.length === 0 ? (
              <p className='py-6 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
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
                        to={buildChapterProductionUrl(workspaceId, seriesId, {
                          chapterId: c.chapterId,
                          tab: 'script',
                        })}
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
        )}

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
            <p className='py-6 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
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
          <p className='py-6 text-center text-xs text-studio-ink-faint dark:text-stone-500'>
            {t('production.seriesOverview.noActive', 'Chưa có chương đang làm')}
          </p>
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full min-w-[640px] text-left text-sm'>
              <thead>
                <tr className='border-b border-studio-line-soft dark:border-stone-800 text-xs text-studio-ink-subtle dark:text-stone-400'>
                  <th className='p-2 font-medium'>
                    {t('production.seriesOverview.col.chapter', 'Chương')}
                  </th>
                  <th className='p-2 font-medium'>
                    {t('production.seriesOverview.col.phase', 'Giai đoạn')}
                  </th>
                  <th className='w-[26%] p-2 font-medium'>
                    {t('production.seriesOverview.col.progress', 'Tiến độ')}
                  </th>
                  <th className='p-2 font-medium'>
                    {t('production.seriesOverview.col.status', 'Tình trạng')}
                  </th>
                  <th className='p-2 font-medium'>
                    {t('production.seriesOverview.col.waiting', 'Chờ bạn')}
                  </th>
                  <th className='p-2 font-medium'>
                    {t('production.seriesOverview.col.due', 'Hạn')}
                  </th>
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
                          <span className='text-studio-ink-faint dark:text-stone-500'>—</span>
                        )}
                      </td>
                      <td className='p-2 text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {statusText(c)}
                      </td>
                      <td className='p-2'>
                        {waiting > 0 ? (
                          <span className='rounded-full border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-2 py-px text-xs font-semibold text-amber-800 dark:text-amber-300'>
                            {waiting}
                          </span>
                        ) : (
                          <span className='text-studio-ink-faint dark:text-stone-500'>—</span>
                        )}
                      </td>
                      <td className='p-2 text-xs text-studio-ink-muted dark:text-stone-400'>
                        {c.targetReleaseDate ? formatDate(c.targetReleaseDate) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
};

export default EditorSeriesOverview;
