import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Layers,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import type {
  SeriesReviewStatsDto,
  TaskGridDto,
  TaskGridReviewItemDto,
  WorkspaceRole,
} from '@/types';
import {
  buildChapterScrollReviewUrl,
  buildScriptReviewUrl,
  buildSeriesPath,
} from '@/app/routePaths';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  CountChip,
  EmptyState,
  Metric,
  PageHeader,
  ProgressBar,
  Skeleton,
  StatusBadge,
} from '@/shared/ui';
import { StatLineChart, type StatLinePoint } from '@/shared/ui/charts/StatLineChart';
import { ReviewKpiStrip, type ReviewKpiKey } from './dashboard/ReviewKpiStrip';
import { sumReviewStats, type ReviewTotals } from './dashboard/reviewStats';
import {
  buildUnifiedChapterCards,
  formatWaitDuration,
  resolveApprovalGateStages,
  type ScrollStageInfo,
} from './scroll-review/scrollReviewUtils';

export interface EditorDeskViewProps {
  currentUserId?: string | null;
  workspaceRole?: WorkspaceRole | null;
  onShowToast?: (title: string, desc: string) => void;
}

type ChapterKpiFilter = 'queue' | 'verify' | 'findings';

/**
 * Bàn duyệt Editor hợp nhất (TASK-390):
 * 1. Dải 5 số KPI (từ GET /api/series/{seriesId}/editor/review-stats) — bấm lọc/nhảy ngay trên màn.
 * 2. 'Trước sản xuất': kịch bản chờ duyệt (Gate 1) + concept Bible chờ xác nhận.
 * 3. Danh sách chương hợp nhất (bỏ tab Pencil/Letter): ghi số chờ từng cổng duyệt động + đã xong x/y trang + chờ lâu nhất;
 *    bấm thẻ mở màn cuộn dọc tại cổng duyệt sớm nhất có bài chờ (không có thì cổng cuối).
 * 4. Khối 'Thống kê' thu gọn mặc định ở cuối (% sản xuất, duyệt lần đầu, TB giờ/lượt, biểu đồ 30 ngày).
 */
export const EditorDeskView: React.FC<EditorDeskViewProps> = () => {
  const { t, lang } = useTranslation('review');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    workspaceId = '',
    seriesId = '',
    chapterId: routeChapterId,
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId?: string;
  }>();

  const paramChapterId = searchParams.get('chapterId') || routeChapterId || undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seriesInfo, setSeriesInfo] = useState<SeriesDetailDto | null>(null);
  const [chaptersList, setChaptersList] = useState<ChapterDto[]>([]);
  const [pipelineStages, setPipelineStages] = useState<PipelineStageDto[]>([]);
  const [queueItems, setQueueItems] = useState<TaskGridReviewItemDto[]>([]);
  const [gridsByChapter, setGridsByChapter] = useState<Map<string, TaskGridDto>>(() => new Map());
  const [reviewStats, setReviewStats] = useState<SeriesReviewStatsDto | null>(null);
  const [pendingBibleConcepts, setPendingBibleConcepts] = useState(0);
  const [scriptsInReview, setScriptsInReview] = useState<ChapterDto[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [kpiFilter, setKpiFilter] = useState<ChapterKpiFilter | null>(null);
  const [statsExpanded, setStatsExpanded] = useState(false);

  const preProductionRef = useRef<HTMLElement | null>(null);
  const chaptersRef = useRef<HTMLElement | null>(null);

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      let queueFailed = false;
      let chaptersFailed = false;

      const [queueRes, chapterPage, pipelineRes, series, bible, statsRes] = await Promise.all([
        workspaceId && typeof assignmentService.getTaskGridReviewQueue === 'function'
          ? assignmentService.getTaskGridReviewQueue(workspaceId, { seriesId }).catch((err) => {
              console.error('Task grid review queue failed:', err);
              queueFailed = true;
              return [] as TaskGridReviewItemDto[];
            })
          : Promise.resolve([] as TaskGridReviewItemDto[]),
        chapterService.getChaptersBySeries(seriesId, 1, 100).catch((err) => {
          console.error('Chapters load failed:', err);
          chaptersFailed = true;
          return null;
        }),
        typeof pipelineService.getSeriesPipeline === 'function'
          ? pipelineService.getSeriesPipeline(seriesId).catch(() => null)
          : Promise.resolve(null),
        seriesService.getSeriesById(seriesId).catch(() => null),
        bibleService.getSeriesBible(seriesId).catch(() => null),
        typeof assignmentService.getSeriesReviewStats === 'function'
          ? assignmentService.getSeriesReviewStats(seriesId).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (queueFailed && chaptersFailed) {
        setError(t('desk.errors.loadQueue'));
        return;
      }

      const chapters = chapterPage?.items ?? [];
      setChaptersList(chapters);
      setQueueItems(queueRes ?? []);
      setPipelineStages(pipelineRes?.stages ?? []);
      setReviewStats(statsRes);
      if (series) setSeriesInfo(series);

      setScriptsInReview(
        chapters
          .filter((c) => c.scriptStatus === 'InReview')
          .sort((a, b) => a.chapterNumber - b.chapterNumber),
      );
      setPendingBibleConcepts(
        (bible?.entries ?? []).filter((e) => {
          const r = e.pendingReviewRevision ?? e.effectiveRevision;
          return (
            !!r && !r.isLocked && (r.reviewStatus === 'ConceptSubmitted' || r.reviewStatus === 2)
          );
        }).length,
      );

      // Nạp lưới V3 cho các chương đang sản xuất / có bài chờ để tính chính xác từng cổng
      const queueChapterIds = new Set((queueRes ?? []).map((q) => q.chapterId));
      const chaptersToFetchGrid = chapters
        .filter(
          (c) =>
            queueChapterIds.has(c.id) ||
            String(c.status) === 'InProduction' ||
            String(c.status) === 'ChapterApproved' ||
            String(c.status) === 'HandedOffAndPublished',
        )
        .slice(0, 30);

      const missingQueueIds = [...queueChapterIds].filter(
        (id) => !chaptersToFetchGrid.some((c) => c.id === id),
      );
      const gridTargetIds = [...chaptersToFetchGrid.map((c) => c.id), ...missingQueueIds];

      if (gridTargetIds.length > 0 && typeof assignmentService.getTaskGrid === 'function') {
        const gridEntries = await Promise.all(
          gridTargetIds.map(async (cid) => {
            const grid = await assignmentService.getTaskGrid(cid).catch(() => null);
            return [cid, grid] as const;
          }),
        );
        const nextMap = new Map<string, TaskGridDto>();
        for (const [cid, grid] of gridEntries) {
          if (grid) nextMap.set(cid, grid);
        }
        setGridsByChapter(nextMap);
      } else {
        setGridsByChapter(new Map());
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('desk.errors.loadQueue');
      setError(msg || t('desk.errors.loadQueue'));
    } finally {
      setLoading(false);
    }
  }, [seriesId, workspaceId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Danh sách cổng duyệt động (isApprovalGate=true & isEnabled)
  const gateStages: ScrollStageInfo[] = useMemo(
    () => resolveApprovalGateStages(pipelineStages, [...gridsByChapter.values()]),
    [pipelineStages, gridsByChapter],
  );

  // Danh sách thẻ chương hợp nhất (không tách tab Pencil/Letter)
  const allChapterCards = useMemo(
    () =>
      buildUnifiedChapterCards(
        chaptersList,
        gridsByChapter,
        queueItems,
        gateStages,
        reviewStats?.chapters ?? [],
      ),
    [chaptersList, gridsByChapter, queueItems, gateStages, reviewStats],
  );

  const reviewTotals: ReviewTotals = useMemo(() => {
    if (reviewStats?.chapters) {
      return sumReviewStats(reviewStats.chapters);
    }
    const pendingTotal = allChapterCards.reduce((sum, c) => sum + c.totalPendingCount, 0);
    return {
      queue: pendingTotal,
      waitingReview: pendingTotal,
      inReview: 0,
      openChangeRequests: 0,
      resolvedChangeRequests: 0,
      overdueChangeRequests: 0,
      openFindings: 0,
      blockingFindings: 0,
      approved: 0,
      rejected: 0,
      firstPassApproved: 0,
      firstPassRate: null,
      tasksTotal: 0,
      tasksApproved: 0,
      tasksInProgress: 0,
      tasksRework: 0,
      tasksOverdue: 0,
      productionPercent: null,
      scriptsInReview: scriptsInReview.length,
    };
  }, [reviewStats, allChapterCards, scriptsInReview.length]);

  const effectiveBiblePending = reviewStats?.bible?.conceptSubmitted ?? pendingBibleConcepts;

  const filteredCards = useMemo(() => {
    let list = allChapterCards;
    if (paramChapterId) {
      list = list.filter((c) => c.chapterId === paramChapterId);
    }
    if (kpiFilter === 'queue') {
      list = list.filter((c) => c.totalPendingCount > 0);
    } else if (kpiFilter === 'verify') {
      list = list.filter((c) => c.resolvedChangeRequests > 0);
    } else if (kpiFilter === 'findings') {
      list = list.filter((c) => c.openFindings > 0);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (c) =>
          (c.chapterTitle ?? '').toLowerCase().includes(q) || String(c.chapterNumber).includes(q),
      );
    }
    return list;
  }, [allChapterCards, paramChapterId, kpiFilter, searchQuery]);

  const handleClearChapterFilter = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('chapterId');
      return next;
    });
  };

  const handleSelectKpi = (kpi: ReviewKpiKey) => {
    if (kpi === 'scripts') {
      setKpiFilter(null);
      if (scriptsInReview.length > 0 && preProductionRef.current) {
        preProductionRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      } else {
        navigate(buildSeriesPath(workspaceId, seriesId, 'script'));
      }
      return;
    }
    if (kpi === 'bible') {
      setKpiFilter(null);
      if (effectiveBiblePending > 0 && preProductionRef.current) {
        preProductionRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      } else {
        navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'));
      }
      return;
    }
    setKpiFilter((prev) => (prev === kpi ? null : kpi));
    chaptersRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const filteredChapterNumber = useMemo(() => {
    if (!paramChapterId) return null;
    return chaptersList.find((c) => c.id === paramChapterId)?.chapterNumber ?? null;
  }, [paramChapterId, chaptersList]);

  const numberFormatter = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const hoursFormatter = useMemo(
    () => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }),
    [lang],
  );
  const dateTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [lang],
  );

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
  };

  const decisionSeries: StatLinePoint[] = useMemo(
    () =>
      (reviewStats?.decisions ?? []).map((pt) => ({
        periodStart: pt.date,
        value: pt.approved + pt.rejected,
      })),
    [reviewStats],
  );

  const decisionTotals30d = useMemo(() => {
    let approved = 0;
    let rejected = 0;
    for (const pt of reviewStats?.decisions ?? []) {
      approved += pt.approved;
      rejected += pt.rejected;
    }
    return { approved, rejected, total: approved + rejected };
  }, [reviewStats]);

  const kpiFilterLabel =
    kpiFilter === 'queue'
      ? t('dashboard.kpi.queue')
      : kpiFilter === 'verify'
        ? t('dashboard.kpi.toVerify')
        : kpiFilter === 'findings'
          ? t('dashboard.kpi.findings')
          : null;

  return (
    <div className='flex min-h-full flex-col bg-[#FAF9F5] font-sans text-stone-900'>
      {/* Header Bàn duyệt */}
      <div className='border-b border-head-line bg-white px-4 pb-3 pt-4 sm:px-6 lg:px-8'>
        <div className='mx-auto max-w-7xl'>
          <PageHeader
            icon={<ShieldCheck className='h-5 w-5 text-accent-dark' aria-hidden='true' />}
            eyebrow={seriesInfo?.title || t('desk.defaultSeriesTitle')}
            title={t('desk.title')}
            description={t('desk.subtitle')}
            actions={
              <div className='flex flex-wrap items-center gap-2 self-start sm:self-auto'>
                <button
                  type='button'
                  data-testid='editor-desk-scripts-btn'
                  onClick={() => navigate(buildSeriesPath(workspaceId, seriesId, 'script'))}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900'
                >
                  <FileText className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                  <span>{t('desk.scriptsReview', { count: scriptsInReview.length })}</span>
                </button>
                <button
                  type='button'
                  onClick={() =>
                    navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'))
                  }
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900'
                >
                  <Palette className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                  <span>{t('desk.bibleReview', { count: effectiveBiblePending })}</span>
                </button>
                <button
                  type='button'
                  onClick={() => void loadData()}
                  disabled={loading}
                  title={t('desk.refreshQueueTitle')}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50'
                >
                  <RotateCcw
                    className={`h-3.5 w-3.5 text-accent-dark ${loading ? 'animate-spin' : ''}`}
                    aria-hidden='true'
                  />
                  <span>{t('desk.refresh')}</span>
                </button>
              </div>
            }
          />
        </div>
      </div>

      <main className='mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6 lg:p-8'>
        {/* Lỗi tải dữ liệu */}
        {error && (
          <Alert
            tone='danger'
            action={
              <button
                type='button'
                onClick={() => void loadData()}
                className='cursor-pointer rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50'
              >
                {t('desk.retry')}
              </button>
            }
          >
            {error}
          </Alert>
        )}

        {/* Trạng thái đang tải */}
        {loading && (
          <div className='space-y-4' aria-busy='true'>
            <Skeleton className='h-20 rounded-xl' />
            <div className='grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3'>
              {[0, 1, 2].map((idx) => (
                <Skeleton key={idx} className='h-56 rounded-xl' />
              ))}
            </div>
          </div>
        )}

        {!loading && !error && (
          <>
            {/* A.1: Dải 5 số KPI (từ GET /api/series/{seriesId}/editor/review-stats) */}
            <ReviewKpiStrip
              totals={reviewTotals}
              bibleConcepts={effectiveBiblePending}
              workspaceId={workspaceId}
              seriesId={seriesId}
              onSelectKpi={handleSelectKpi}
              activeKpi={kpiFilter}
            />

            {/* A.2: 'Trước sản xuất' — kịch bản chờ duyệt (Gate 1) + concept Bible chờ xác nhận */}
            {(scriptsInReview.length > 0 || effectiveBiblePending > 0) && (
              <section
                id='desk-pre-production'
                ref={preProductionRef}
                data-testid='desk-pre-production'
                className='space-y-3'
              >
                <h2 className='text-xs font-bold uppercase tracking-wider text-stone-600'>
                  {t('scrollReview.desk.preProductionTitle')}
                </h2>

                {scriptsInReview.length > 0 && (
                  <div
                    data-testid='scripts-in-review'
                    className='rounded-xl border border-amber-200 bg-white p-3.5 shadow-xs'
                  >
                    <div className='mb-2 flex items-center gap-2'>
                      <FileText className='h-4 w-4 text-amber-700' aria-hidden='true' />
                      <h3 className='text-xs font-bold uppercase tracking-wide text-stone-800'>
                        {t('scrollReview.desk.gate1Label')}
                      </h3>
                      <CountChip>{scriptsInReview.length}</CountChip>
                    </div>
                    <ul className='flex flex-wrap gap-2'>
                      {scriptsInReview
                        .filter((c) => !paramChapterId || c.id === paramChapterId)
                        .map((c) => (
                          <li
                            key={c.id}
                            className='inline-flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5'
                          >
                            <div className='min-w-0'>
                              <span className='text-xs font-semibold text-stone-900'>
                                {t('scriptReview.header.title', { number: c.chapterNumber })}
                                {c.title ? `: ${c.title}` : ''}
                              </span>
                              {c.scriptSubmittedAt && (
                                <span className='ml-2 text-xs text-stone-500'>
                                  {formatDate(c.scriptSubmittedAt)}
                                </span>
                              )}
                            </div>
                            <button
                              type='button'
                              onClick={() =>
                                navigate(buildScriptReviewUrl(workspaceId, seriesId, c.id))
                              }
                              className='cursor-pointer rounded-full bg-[#EA580C] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#C2410C]'
                            >
                              {t('scriptReview.desk.openComments')}
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}

                {effectiveBiblePending > 0 && (
                  <div
                    data-testid='concept-bible-pending-row'
                    className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-white px-4 py-3 shadow-xs'
                  >
                    <div className='flex items-center gap-2.5'>
                      <Palette className='h-4 w-4 shrink-0 text-accent-dark' aria-hidden='true' />
                      <span className='text-sm font-semibold text-stone-900'>
                        {t('desk.conceptBiblePending', { count: effectiveBiblePending })}
                      </span>
                    </div>
                    <button
                      type='button'
                      onClick={() =>
                        navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'))
                      }
                      className='cursor-pointer rounded-full border border-stone-300 bg-white px-3.5 py-1 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100'
                    >
                      {t('desk.viewBible')}
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* A.3: Danh sách chương hợp nhất (không chia tab Pencil/Letter) */}
            <section id='desk-chapters' ref={chaptersRef} className='space-y-4'>
              <div className='flex flex-col justify-between gap-3 sm:flex-row sm:items-center'>
                <div className='flex flex-wrap items-center gap-2'>
                  <h2 className='text-xs font-bold uppercase tracking-wider text-stone-600'>
                    {t('scrollReview.desk.chaptersSectionTitle', { count: filteredCards.length })}
                  </h2>

                  {kpiFilterLabel && (
                    <span
                      data-testid='editor-kpi-filter-chip'
                      className='inline-flex shrink-0 items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-900'
                    >
                      <span>{kpiFilterLabel}</span>
                      <button
                        type='button'
                        onClick={() => setKpiFilter(null)}
                        aria-label={t('scrollReview.desk.clearKpiFilter')}
                        className='inline-flex cursor-pointer items-center justify-center rounded-full p-0.5 hover:bg-orange-200'
                      >
                        <X className='h-3 w-3' aria-hidden='true' />
                      </button>
                    </span>
                  )}

                  {paramChapterId && (
                    <span
                      data-testid='editor-chapter-filter-chip'
                      className='inline-flex shrink-0 items-center gap-1 rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-800'
                    >
                      <span>
                        {filteredChapterNumber != null
                          ? t('desk.chapterFilterChip', { number: filteredChapterNumber })
                          : t('desk.chapterFilterChipGeneric')}
                      </span>
                      <button
                        type='button'
                        onClick={handleClearChapterFilter}
                        aria-label={t('desk.clearChapterFilter')}
                        className='inline-flex cursor-pointer items-center justify-center rounded-full p-0.5 hover:bg-stone-300 hover:text-stone-950'
                      >
                        <X className='h-3 w-3' aria-hidden='true' />
                      </button>
                    </span>
                  )}
                </div>

                <div className='relative w-full sm:w-64'>
                  <Search
                    className='absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500'
                    aria-hidden='true'
                  />
                  <input
                    type='text'
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('desk.searchPlaceholder')}
                    className='w-full rounded-lg border border-stone-200 bg-white py-1.5 pl-9 pr-3 text-xs text-stone-900 placeholder-stone-500 focus:border-orange-500 focus:outline-none'
                  />
                </div>
              </div>

              {filteredCards.length === 0 ? (
                <EmptyState
                  icon={<BookOpen className='h-6 w-6' aria-hidden='true' />}
                  title={
                    kpiFilter
                      ? t('scrollReview.desk.emptyFilteredTitle')
                      : t('scrollReview.desk.emptyAllTitle')
                  }
                  action={
                    kpiFilter ? (
                      <button
                        type='button'
                        onClick={() => setKpiFilter(null)}
                        className='cursor-pointer rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100'
                      >
                        {t('scrollReview.desk.emptyPendingAction')}
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <div
                  data-testid='editor-chapter-cards'
                  className='grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3'
                >
                  {filteredCards.map((card) => {
                    const waitDuration = formatWaitDuration(
                      card.oldestSubmittedAt,
                      lang === 'en' ? 'en' : 'vi',
                    );
                    const scrollUrl = buildChapterScrollReviewUrl(
                      workspaceId,
                      seriesId,
                      card.chapterId,
                      card.defaultStageId,
                    );

                    return (
                      <Card
                        key={card.chapterId}
                        tone={card.totalPendingCount > 0 ? 'warning' : 'neutral'}
                        data-testid={`editor-chapter-card-${card.chapterId}`}
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('a, button')) return;
                          navigate(scrollUrl);
                        }}
                        className='flex h-full cursor-pointer flex-col justify-between transition-shadow hover:shadow-md'
                      >
                        <div>
                          <CardHeader
                            icon={<Layers className='h-4 w-4' aria-hidden='true' />}
                            title={t('scriptReview.header.title', { number: card.chapterNumber })}
                            subtitle={card.chapterTitle || undefined}
                            actions={
                              <div className='flex items-center gap-1.5'>
                                {card.chapterStatus && (
                                  <StatusBadge kind='chapter' status={card.chapterStatus} />
                                )}
                                {card.totalPendingCount > 0 && (
                                  <CountChip>{card.totalPendingCount}</CountChip>
                                )}
                              </div>
                            }
                          />
                          <CardBody className='space-y-3'>
                            {/* Số chờ của từng cổng duyệt động ('Pencil: 1 chờ · Letter: 0 chờ') */}
                            {card.gateSummaries.length > 0 && (
                              <p
                                data-testid={`chapter-gate-summary-${card.chapterId}`}
                                className='flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-stone-600'
                              >
                                {card.gateSummaries.map((gate, idx) => (
                                  <React.Fragment key={gate.stageId}>
                                    {idx > 0 && (
                                      <span className='text-stone-400' aria-hidden='true'>
                                        ·
                                      </span>
                                    )}
                                    <span
                                      className={
                                        gate.pendingCount > 0
                                          ? 'font-semibold text-amber-900'
                                          : 'text-stone-500'
                                      }
                                    >
                                      {t('scrollReview.desk.gatePendingSegment', {
                                        stage: gate.stageName,
                                        count: gate.pendingCount,
                                      })}
                                    </span>
                                  </React.Fragment>
                                ))}
                              </p>
                            )}

                            {/* Nhãn phụ: đang sửa / chờ xác minh / lỗi nhất quán */}
                            {(card.totalReworkCount > 0 ||
                              card.resolvedChangeRequests > 0 ||
                              card.openFindings > 0) && (
                              <div className='flex flex-wrap items-center gap-1.5'>
                                {card.totalReworkCount > 0 && (
                                  <Badge tone='danger'>
                                    {t('scrollReview.desk.reworkCount', {
                                      count: card.totalReworkCount,
                                    })}
                                  </Badge>
                                )}
                                {card.resolvedChangeRequests > 0 && (
                                  <Badge tone='warning'>
                                    {t('scrollReview.desk.verifyBadgeCount', {
                                      count: card.resolvedChangeRequests,
                                    })}
                                  </Badge>
                                )}
                                {card.openFindings > 0 && (
                                  <Badge tone='danger'>
                                    {t('scrollReview.desk.findingsBadgeCount', {
                                      count: card.openFindings,
                                    })}
                                  </Badge>
                                )}
                              </div>
                            )}

                            {/* Tiến độ đã xong x/y trang */}
                            <div className='space-y-1.5'>
                              <div className='flex items-center justify-between text-xs'>
                                <span className='font-medium text-stone-600'>
                                  {t('scrollReview.desk.donePagesProgress', {
                                    done: card.completedPages,
                                    total: card.totalPages,
                                  })}
                                </span>
                                <span className='font-mono text-xs font-semibold text-stone-700'>
                                  {card.completedPages}/{card.totalPages}
                                </span>
                              </div>
                              <ProgressBar
                                label={t('scrollReview.desk.donePagesProgress', {
                                  done: card.completedPages,
                                  total: card.totalPages,
                                })}
                                value={card.completedPages}
                                max={card.totalPages}
                                tone={
                                  card.totalPages > 0 && card.completedPages >= card.totalPages
                                    ? 'success'
                                    : 'brand'
                                }
                              />
                            </div>

                            {/* Bài chờ lâu nhất */}
                            {waitDuration && (
                              <div className='flex items-start gap-2 rounded-lg border border-stone-200/80 bg-[#FAF9F5] px-3 py-2 text-xs text-stone-700'>
                                <Clock
                                  className='mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700'
                                  aria-hidden='true'
                                />
                                <div className='min-w-0'>
                                  <p className='font-semibold text-stone-900'>
                                    {t('scrollReview.desk.oldestWaiting', {
                                      duration: waitDuration,
                                    })}
                                  </p>
                                  <p className='truncate text-xs text-stone-500'>
                                    {card.oldestStageName ? `${card.oldestStageName} · ` : ''}
                                    {card.oldestPageNumber != null
                                      ? `${t('scrollReview.desk.oldestPage', { page: card.oldestPageNumber })} · `
                                      : ''}
                                    {formatDate(card.oldestSubmittedAt)}
                                  </p>
                                </div>
                              </div>
                            )}
                          </CardBody>
                        </div>

                        <div className='flex items-center justify-between border-t border-stone-100 px-4 py-3'>
                          <span className='text-xs font-semibold text-stone-600'>
                            {card.defaultStageName ?? ''}
                          </span>
                          <Link
                            to={scrollUrl}
                            data-testid={`open-chapter-scroll-${card.chapterId}`}
                            onClick={(e) => e.stopPropagation()}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.98] ${
                              card.totalPendingCount > 0
                                ? 'bg-[#EA580C] text-white hover:bg-[#C2410C]'
                                : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                            }`}
                          >
                            <span>{t('scrollReview.desk.openScroll')}</span>
                            <ArrowRight className='h-3.5 w-3.5' aria-hidden='true' />
                          </Link>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>

            {/* A.4: Khối 'Thống kê' thu gọn mặc định ở cuối */}
            <Card as='section' data-testid='editor-desk-stats-section'>
              <button
                type='button'
                data-testid='editor-desk-stats-toggle'
                aria-expanded={statsExpanded}
                onClick={() => setStatsExpanded((v) => !v)}
                className='flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-50 focus-ring'
              >
                <div className='flex items-center gap-2'>
                  <BarChart3 className='h-4 w-4 text-accent-dark' aria-hidden='true' />
                  <span className='text-sm font-bold text-stone-900'>
                    {t('scrollReview.desk.statsTitle')}
                  </span>
                </div>
                <div className='flex items-center gap-3 text-xs text-stone-500'>
                  {reviewTotals.productionPercent != null && (
                    <span className='hidden sm:inline'>
                      {t('scrollReview.desk.statsProductionShort', {
                        percent: reviewTotals.productionPercent,
                      })}
                    </span>
                  )}
                  {statsExpanded ? (
                    <ChevronDown className='h-4 w-4 text-stone-600' aria-hidden='true' />
                  ) : (
                    <ChevronRight className='h-4 w-4 text-stone-600' aria-hidden='true' />
                  )}
                </div>
              </button>

              {statsExpanded && (
                <CardBody
                  data-testid='editor-desk-stats-body'
                  className='space-y-4 border-t border-stone-200/80 pt-4'
                >
                  <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
                    <div className='rounded-lg border border-stone-200/80 bg-[#FAF9F5] px-4 py-3'>
                      <Metric
                        label={t('scrollReview.desk.statsProductionLabel')}
                        value={
                          reviewTotals.productionPercent != null
                            ? `${reviewTotals.productionPercent}%`
                            : '—'
                        }
                        hint={
                          reviewTotals.tasksTotal > 0
                            ? t('scrollReview.desk.statsProductionHint', {
                                overdue: numberFormatter.format(reviewTotals.tasksOverdue),
                                rework: numberFormatter.format(reviewTotals.tasksRework),
                              })
                            : undefined
                        }
                      />
                    </div>
                    <div className='rounded-lg border border-stone-200/80 bg-[#FAF9F5] px-4 py-3'>
                      <Metric
                        label={t('scrollReview.desk.statsFirstPassLabel')}
                        value={
                          reviewTotals.firstPassRate != null
                            ? `${reviewTotals.firstPassRate}%`
                            : '—'
                        }
                      />
                    </div>
                    <div className='rounded-lg border border-stone-200/80 bg-[#FAF9F5] px-4 py-3'>
                      <Metric
                        label={t('scrollReview.desk.statsAvgHoursLabel')}
                        value={
                          reviewStats?.avgReviewHours != null
                            ? t('scrollReview.desk.statsAvgHoursValue', {
                                hours: hoursFormatter.format(reviewStats.avgReviewHours),
                              })
                            : '—'
                        }
                      />
                    </div>
                  </div>

                  <div className='space-y-2'>
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <h3 className='text-xs font-bold uppercase tracking-wide text-stone-700'>
                        {t('scrollReview.desk.statsChart30dTitle')}
                      </h3>
                      <span className='text-xs text-stone-600'>
                        {t('scrollReview.desk.statsChart30dSummary', {
                          approved: numberFormatter.format(decisionTotals30d.approved),
                          rejected: numberFormatter.format(decisionTotals30d.rejected),
                        })}
                      </span>
                    </div>

                    {decisionSeries.length > 0 && decisionTotals30d.total > 0 ? (
                      <StatLineChart
                        data={decisionSeries}
                        granularity='Day'
                        locale={lang === 'en' ? 'en-US' : 'vi-VN'}
                        valueLabel={t('scrollReview.desk.statsChartValueLabel')}
                        formatValue={(val) => numberFormatter.format(val)}
                        ariaLabel={t('scrollReview.desk.statsChart30dTitle')}
                        height={200}
                      />
                    ) : (
                      <p className='rounded-lg border border-dashed border-stone-300 px-4 py-6 text-center text-xs text-stone-500'>
                        {t('scrollReview.desk.statsChartEmpty')}
                      </p>
                    )}
                  </div>
                </CardBody>
              )}
            </Card>
          </>
        )}
      </main>
    </div>
  );
};
