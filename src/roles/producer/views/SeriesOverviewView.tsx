import React, { useState, useMemo } from 'react';
import { ProducerTranslationQuota } from '../components/ProducerTranslationQuota';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { AlertCircle, Plus } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { BarChart, type BarChartDatum } from '@/shared/ui/dashboard/BarChart';
import { HBarList } from '@/shared/ui/dashboard/HBarList';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { buildSeriesWorkBoardUrl } from '@/app/routePaths';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { monetizationService } from '@/services/payment.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesOverviewPendingAdapter } from '@/services/pending/seriesOverviewPending.adapter';
import {
  computeProducerChaptersList,
  buildPipelineSummary,
  evaluateChapterPreProductionConditions,
} from '../lib/chapterProduction';
import {
  calculateInProgressKpi,
  selectPagesDoneChapter,
  calculatePagesDoneKpi,
  calculateOpenCrKpi,
  calculateReaderKpi,
  getRecentPublishedChaptersForChart,
  formatReadingDirection,
  isChapterTrulyPublished,
  isChapterScheduledRelease,
  isChapterPhaseUncertain,
  normalizeOverviewChapters,
} from '../lib/seriesOverview';
import { CreateChapterModal } from '../modals/CreateChapterModal';

interface PreProductionRowProps {
  chapter: ChapterDto;
  onNavigate: (chapterId: string) => void;
}

const PreProductionRow: React.FC<PreProductionRowProps> = ({ chapter, onNavigate }) => {
  const { t } = useTranslation('production');
  const {
    data: readiness,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['chapter', chapter.id, 'readiness'],
    queryFn: () => chapterService.getChapterReadiness(chapter.id),
    enabled: Boolean(chapter.id),
  });

  if (isPending) {
    return (
      <div className='py-2.5 flex items-center justify-between text-xs animate-pulse'>
        <div className='h-4 bg-stone-200 dark:bg-stone-800 rounded w-1/3' />
        <div className='h-4 bg-stone-200 dark:bg-stone-800 rounded w-1/4' />
      </div>
    );
  }

  if (isError) {
    return (
      <div
        data-testid={`pre-row-error-${chapter.id}`}
        className='py-2.5 flex items-center justify-between text-xs border-b border-stone-100 dark:border-stone-800'
      >
        <span className='font-semibold text-stone-900 dark:text-stone-100'>
          Ch.{chapter.chapterNumber} · {chapter.title}
        </span>
        <span className='text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5'>
          <AlertCircle className='size-3.5 shrink-0' aria-hidden='true' />
          <span>{t('producerOverview.panels.preReadinessError', 'Lỗi tải điều kiện')}</span>
          <button
            type='button'
            onClick={() => void refetch()}
            className='underline ml-1 cursor-pointer hover:text-rose-700'
          >
            {t('producerOverview.errors.retry', 'Thử lại')}
          </button>
        </span>
      </div>
    );
  }

  const { conditions, allMandatoryPassed, passedCount, totalMandatoryCount } =
    evaluateChapterPreProductionConditions(chapter, readiness, t);

  const dotClass = allMandatoryPassed ? 'bg-emerald-500' : 'bg-amber-500';

  const handleClick = () => {
    onNavigate(chapter.id);
  };

  return (
    <div
      role='button'
      tabIndex={0}
      data-testid={`pre-row-${chapter.id}`}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (!e.nativeEvent.isComposing) {
            e.preventDefault();
            handleClick();
          }
        }
      }}
      className='py-2.5 px-2 -mx-2 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-850/60 transition-colors cursor-pointer border-b border-stone-100 dark:border-stone-800 last:border-b-0 flex items-center justify-between gap-3 text-xs'
    >
      <div className='flex items-center gap-2 min-w-0'>
        <span className={`size-2 rounded-full shrink-0 ${dotClass}`} aria-hidden='true' />
        <div className='min-w-0'>
          <div className='font-semibold text-stone-900 dark:text-stone-100 truncate'>
            Ch.{chapter.chapterNumber} · {chapter.title}
          </div>
          <div className='flex flex-wrap items-center gap-1.5 mt-1'>
            {conditions.map((cond) => {
              const chipTone = cond.passed ? toneTokens.ok : toneTokens.warn;
              const mark = cond.passed ? '✓' : '!';
              return (
                <span
                  key={cond.id}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium border ${chipTone.chip}`}
                >
                  <span>{mark}</span>
                  <span>{cond.name}</span>
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <div className='text-stone-500 dark:text-stone-400 font-medium shrink-0'>
        {t(
          'producerOverview.panels.readyCount',
          { passed: passedCount, total: totalMandatoryCount },
          `${passedCount}/${totalMandatoryCount} đạt`,
        )}
      </div>
    </div>
  );
};

export const SeriesOverviewView: React.FC = () => {
  const { t, lang } = useTranslation('production');
  const navigate = useNavigate();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const [createChapterOpen, setCreateChapterOpen] = useState(false);
  const [renderTime] = useState(() => Date.now());

  const numberFmt = useMemo(() => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US'), [lang]);

  // 1. Series detail
  const {
    data: series,
    isPending: isPendingSeries,
    isError: isErrorSeries,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['series', seriesId, 'detail'],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // 2. Chapters list
  const {
    data: chaptersData,
    isPending: isPendingChapters,
    isError: isErrorChapters,
    refetch: refetchChapters,
  } = useQuery({
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });

  const chapters: ChapterDto[] = useMemo(() => {
    return Array.isArray(chaptersData) ? chaptersData : (chaptersData?.items ?? []);
  }, [chaptersData]);

  // 3. Series Progress
  const {
    data: progress,
    isPending: isPendingProgress,
    isError: isErrorProgress,
    refetch: refetchProgress,
  } = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });

  // 4. Series Review Stats
  const {
    data: seriesReviewStats,
    isPending: isPendingReviewStats,
    isError: isErrorReviewStats,
    refetch: refetchReviewStats,
  } = useQuery({
    queryKey: ['series', seriesId, 'reviewStats'],
    queryFn: () => assignmentService.getSeriesReviewStats(seriesId),
    enabled: Boolean(seriesId),
  });

  // 5. Reader Stats
  const {
    data: readerStats,
    isPending: isPendingReaderStats,
    isError: isErrorReaderStats,
    refetch: refetchReaderStats,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'series', seriesId, 'readerStats'],
    queryFn: () => monetizationService.getReaderStats(workspaceId),
    enabled: Boolean(workspaceId && seriesId),
  });

  // 6. Throughput (Weekly pages) - Pending Adapter
  const { data: throughputData, isPending: isPendingThroughput } = useQuery({
    queryKey: ['series', seriesId, 'throughput'],
    queryFn: () => seriesOverviewPendingAdapter.getSeriesThroughput(seriesId),
    enabled: Boolean(seriesId),
  });

  // 7. Change Request Reasons - Pending Adapter
  const { data: crReasons = null, isPending: isPendingCrReasons } = useQuery({
    queryKey: ['series', seriesId, 'changeRequestReasons'],
    queryFn: () => seriesOverviewPendingAdapter.getChangeRequestReasons(seriesId),
    enabled: Boolean(seriesId),
  });

  // 8. Disputed Change Requests count - Pending Adapter
  const { data: disputedCrCount } = useQuery({
    queryKey: ['series', seriesId, 'changeRequestsDisputed'],
    queryFn: () => seriesOverviewPendingAdapter.getSeriesDisputedCrCount(seriesId),
    enabled: Boolean(seriesId),
  });

  // Computed producer chapters list
  const computedChapters = useMemo(() => {
    return computeProducerChaptersList(chapters, progress?.chapters, seriesReviewStats?.chapters);
  }, [chapters, progress?.chapters, seriesReviewStats?.chapters]);

  // In this screen, handed-off chapters that are not yet truly published are assigned to postProduction
  const overviewChapters = useMemo(() => {
    return normalizeOverviewChapters(computedChapters, new Date(renderTime));
  }, [computedChapters, renderTime]);

  // Published chapters: only truly published chapters
  const publishedChapters = useMemo(() => {
    return overviewChapters.filter((c) => c.phase === 'published');
  }, [overviewChapters]);

  // In-progress chapters for the table
  const inProgressChapters = useMemo(() => {
    return overviewChapters
      .filter((c) => c.phase !== 'published')
      .sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber);
  }, [overviewChapters]);

  // Pre-production chapters
  const preProductionChapters = useMemo(() => {
    return overviewChapters.filter((c) => c.phase === 'preProduction');
  }, [overviewChapters]);

  // Target chapter for "Trang xong" KPI and "Tiến độ công đoạn" panel
  // When chapters or reviewStats are pending or in error, do not select target chapter
  const targetChapter = useMemo(() => {
    if (isPendingChapters || isErrorChapters || isPendingReviewStats || isErrorReviewStats) {
      return null;
    }
    return selectPagesDoneChapter(overviewChapters);
  }, [
    isPendingChapters,
    isErrorChapters,
    isPendingReviewStats,
    isErrorReviewStats,
    overviewChapters,
  ]);

  // 9. Task grid for target chapter
  const {
    data: taskGrid,
    isPending: isPendingTaskGrid,
    isError: isErrorTaskGrid,
    refetch: refetchTaskGrid,
  } = useQuery({
    queryKey: ['series', seriesId, 'chapters', targetChapter?.chapter?.id, 'taskGrid'],
    queryFn: () => (targetChapter ? assignmentService.getTaskGrid(targetChapter.chapter.id) : null),
    enabled: Boolean(targetChapter?.chapter?.id),
  });

  // 10. Pipeline stages for series (strict query like ReadTab)
  const {
    data: pipelineStages = [],
    isPending: isPendingPipelineStages,
    isError: isErrorPipelineStages,
    refetch: refetchPipelineStages,
  } = useQuery({
    queryKey: ['series', seriesId, 'pipelineStages', 'strict'],
    queryFn: () => pipelineService.fetchPipelineStages(seriesId),
    enabled: Boolean(seriesId),
  });

  // KPI Calculations
  const inProgressKpi = useMemo(() => calculateInProgressKpi(overviewChapters), [overviewChapters]);

  const pagesDoneKpi = useMemo(
    () => calculatePagesDoneKpi(targetChapter, taskGrid),
    [targetChapter, taskGrid],
  );

  const openCrKpi = useMemo(
    () => calculateOpenCrKpi(overviewChapters, disputedCrCount),
    [overviewChapters, disputedCrCount],
  );

  const seriesReaderStats = useMemo(() => {
    return readerStats?.series?.find((s) => s.seriesId === seriesId);
  }, [readerStats, seriesId]);

  const viewsByChapterMap = useMemo(() => {
    const map = new Map<string, number>();
    if (seriesReaderStats?.chapters) {
      for (const ch of seriesReaderStats.chapters) {
        if (ch.chapterId) map.set(ch.chapterId, ch.views);
      }
    }
    return map;
  }, [seriesReaderStats]);

  const statsByChapterMap = useMemo(() => {
    const map = new Map<string, { views: number }>();
    if (seriesReaderStats?.chapters) {
      for (const ch of seriesReaderStats.chapters) {
        if (ch.chapterId) map.set(ch.chapterId, { views: ch.views });
      }
    }
    return map;
  }, [seriesReaderStats]);

  const readerKpi = useMemo(
    () => calculateReaderKpi(publishedChapters, viewsByChapterMap),
    [publishedChapters, viewsByChapterMap],
  );

  // Chart data for recent published chapters (old to new, only chapters with view stats)
  const recentPublishedChartData = useMemo(() => {
    return getRecentPublishedChaptersForChart(publishedChapters, statsByChapterMap, 10);
  }, [publishedChapters, statsByChapterMap]);

  // Pipeline summary for target chapter
  const pipelineSummary = useMemo(() => {
    if (!targetChapter) return null;
    return buildPipelineSummary(
      taskGrid,
      pipelineStages,
      targetChapter.phase,
      targetChapter.locked,
    );
  }, [targetChapter, taskGrid, pipelineStages]);

  // Suggested chapter number for CreateChapterModal
  const suggestedChapterNumber = useMemo(() => {
    if (chapters.length === 0) return 1;
    return Math.max(...chapters.map((c) => c.chapterNumber)) + 1;
  }, [chapters]);

  // Subtitle generation
  const subtitle = useMemo(() => {
    const parts: string[] = [];
    if (series?.format) {
      const formatKey = `producerOverview.formats.${series.format.toLowerCase()}`;
      const formatLabel = t(formatKey, undefined, series.format);
      parts.push(formatLabel);
    }
    const readingDirKey = formatReadingDirection(series?.readingDirection);
    if (readingDirKey) {
      parts.push(t(readingDirKey));
    }
    if (!isPendingChapters && !isErrorChapters) {
      parts.push(
        t(
          'producerOverview.publishedChapters',
          { count: publishedChapters.length },
          `${publishedChapters.length} chương đã phát hành`,
        ),
      );
      parts.push(
        t(
          'producerOverview.inProgressChapters',
          { count: inProgressChapters.length },
          `${inProgressChapters.length} đang làm`,
        ),
      );
    }
    return parts.join(' · ');
  }, [
    series?.format,
    series?.readingDirection,
    isPendingChapters,
    isErrorChapters,
    publishedChapters.length,
    inProgressChapters.length,
    t,
  ]);

  const handleOpenChapter = (chapterId: string) => {
    navigate(`/workspaces/${workspaceId}/series/${seriesId}/production?chapter=${chapterId}`);
  };

  const handleOpenPreChapter = (chapterId: string) => {
    navigate(
      `/workspaces/${workspaceId}/series/${seriesId}/production?chapter=${chapterId}&tab=pre`,
    );
  };

  if (isPendingSeries) {
    return (
      <div className='p-6 space-y-4'>
        <div className='h-8 bg-stone-200 dark:bg-stone-800 rounded w-1/4 animate-pulse' />
        <div className='h-4 bg-stone-200 dark:bg-stone-800 rounded w-1/3 animate-pulse' />
      </div>
    );
  }

  if (isErrorSeries) {
    return (
      <div className='p-6'>
        <div className='p-4 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between'>
          <div className='flex items-center gap-2'>
            <AlertCircle className='size-4 shrink-0' aria-hidden='true' />
            <span>
              {t('producerOverview.errors.loadSeriesFailed', 'Không thể tải thông tin series')}
            </span>
          </div>
          <Button variant='danger' size='sm' onClick={() => void refetchSeries()}>
            {t('producerOverview.errors.retry', 'Thử lại')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className='space-y-4 text-xs' data-testid='series-overview-view'>
      {/* Header */}
      <PageHeader
        title={series?.title}
        description={subtitle}
        actions={
          <div className='flex items-center gap-2'>
            <Link
              to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
              className='focus-ring text-xs text-stone-600 hover:text-stone-900 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-850 transition-colors font-medium'
              data-testid='link-work-board'
            >
              {t('producerOverview.workBoard', 'Việc đang làm')}
            </Link>
            <Button
              variant='primary'
              size='sm'
              disabled={isPendingChapters || isErrorChapters}
              onClick={() => setCreateChapterOpen(true)}
              data-testid='btn-create-chapter'
            >
              <Plus className='size-3.5 mr-1' aria-hidden='true' />
              {t('producerOverview.createChapterBtn', '+ Chương')}
            </Button>
          </div>
        }
      />

      <ProducerTranslationQuota workspaceId={workspaceId} />

      {/* KPI Row */}
      <KpiRow>
        {/* KPI 1: Chương đang làm */}
        <KpiCard
          data-testid='kpi-in-progress'
          label={t('producerOverview.kpi.inProgress', 'Chương đang làm')}
          value={
            isErrorChapters ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchChapters()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isPendingChapters ? (
              '…'
            ) : (
              inProgressKpi.inProgressCount
            )
          }
          subLine={
            !isPendingChapters && !isErrorChapters && !isPendingReviewStats && !isErrorReviewStats
              ? t(
                  'producerOverview.kpi.inProgressSub',
                  {
                    pre: inProgressKpi.preProductionCount,
                    prod: inProgressKpi.productionCount,
                    post: inProgressKpi.postProductionCount,
                  },
                  `${inProgressKpi.preProductionCount} tiền SX · ${inProgressKpi.productionCount} sản xuất · ${inProgressKpi.postProductionCount} hậu kỳ`,
                )
              : undefined
          }
        />

        {/* KPI 2: Trang xong · Ch.n */}
        <KpiCard
          data-testid='kpi-pages-done'
          label={
            targetChapter
              ? t(
                  'producerOverview.kpi.pagesDone',
                  { number: targetChapter.chapter.chapterNumber },
                  `Trang xong · Ch.${targetChapter.chapter.chapterNumber}`,
                )
              : t('producerOverview.kpi.pagesDoneNoChapter', 'Trang xong')
          }
          value={
            isErrorChapters ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchChapters()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isErrorReviewStats ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchReviewStats()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isPendingChapters || isPendingReviewStats ? (
              '…'
            ) : !targetChapter ? (
              '—'
            ) : isErrorTaskGrid ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchTaskGrid()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isPendingTaskGrid ? (
              '…'
            ) : pagesDoneKpi.donePages != null ? (
              pagesDoneKpi.donePages
            ) : (
              '—'
            )
          }
          subValue={
            targetChapter && !isErrorTaskGrid && pagesDoneKpi.totalPages != null
              ? `/ ${pagesDoneKpi.totalPages}`
              : undefined
          }
          subLine={
            !isPendingChapters &&
            !isErrorChapters &&
            !isPendingReviewStats &&
            !isErrorReviewStats &&
            !targetChapter
              ? t('producerOverview.kpi.noChapterInProd', 'Chưa có chương đang sản xuất')
              : undefined
          }
          bar={
            targetChapter && !isErrorTaskGrid && pagesDoneKpi.percent != null
              ? { value: pagesDoneKpi.percent, max: 100, tone: 'ok' }
              : undefined
          }
        />

        {/* KPI 3: Yêu cầu sửa đang mở */}
        <KpiCard
          data-testid='kpi-open-cr'
          label={t('producerOverview.kpi.openCr', 'Yêu cầu sửa đang mở')}
          value={
            isErrorChapters ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchChapters()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isErrorReviewStats ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchReviewStats()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isPendingChapters || isPendingReviewStats ? (
              '…'
            ) : openCrKpi.openCount != null ? (
              openCrKpi.openCount
            ) : (
              '—'
            )
          }
          subLine={
            !isErrorChapters && !isErrorReviewStats && openCrKpi.hasDisputedData
              ? openCrKpi.disputedCount && openCrKpi.disputedCount > 0
                ? t(
                    'producerOverview.kpi.crDisputed',
                    { count: openCrKpi.disputedCount },
                    `${openCrKpi.disputedCount} đang tranh luận`,
                  )
                : t('producerOverview.kpi.crNoDispute', 'Không có tranh luận')
              : undefined
          }
          subLineTone={openCrKpi.disputedCount && openCrKpi.disputedCount > 0 ? 'bad' : undefined}
        />

        {/* KPI 4: Lượt đọc · Ch.n */}
        <KpiCard
          data-testid='kpi-reads'
          label={
            readerKpi.latestChapterNumber != null
              ? t(
                  'producerOverview.kpi.reads',
                  { number: readerKpi.latestChapterNumber },
                  `Lượt đọc · Ch.${readerKpi.latestChapterNumber}`,
                )
              : t('producerOverview.kpi.readsNoChapter', 'Lượt đọc')
          }
          value={
            isErrorChapters ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchChapters()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isErrorReaderStats ? (
              <span
                data-testid='kpi-reads-error'
                className='text-xs font-normal text-rose-600 flex items-center gap-1'
              >
                <AlertCircle className='size-3.5' />
                <button
                  type='button'
                  onClick={() => void refetchReaderStats()}
                  className='underline hover:text-rose-800 cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </span>
            ) : isPendingChapters || isPendingReaderStats ? (
              '…'
            ) : readerKpi.views != null ? (
              numberFmt.format(readerKpi.views)
            ) : (
              '—'
            )
          }
          subLine={
            !isErrorChapters && !isErrorReaderStats && readerKpi.percentChange != null
              ? t(
                  'producerOverview.kpi.readsCompared',
                  {
                    sign: readerKpi.isPositive ? '+' : '',
                    percent: readerKpi.percentChange,
                    prevNumber: readerKpi.prevChapterNumber,
                  },
                  `${readerKpi.isPositive ? '+' : ''}${readerKpi.percentChange}% so với Ch.${readerKpi.prevChapterNumber}`,
                )
              : undefined
          }
          subLineTone={
            readerKpi.percentChange != null ? (readerKpi.isPositive ? 'ok' : 'bad') : undefined
          }
        />
      </KpiRow>

      {/* 2x2 Grid */}
      <div className='grid grid-cols-2 max-lg:grid-cols-1 gap-3.5 mb-3.5'>
        {/* Panel 1: Tiến độ công đoạn HOẶC Sẵn sàng sản xuất */}
        <div data-testid='panel-stage-or-readiness'>
          {isErrorChapters ? (
            <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
              <div className='p-4 text-xs text-rose-600 flex items-center justify-between'>
                <span>
                  {t('producerOverview.errors.loadProgressFailed', 'Không thể tải tiến độ')}
                </span>
                <button
                  type='button'
                  onClick={() => void refetchChapters()}
                  className='underline cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </div>
            </Panel>
          ) : isPendingChapters ? (
            <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
              <div className='py-6 text-center text-stone-400'>…</div>
            </Panel>
          ) : isErrorReviewStats ? (
            <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
              <div className='p-4 text-xs text-rose-600 flex items-center justify-between'>
                <span>
                  {t('producerOverview.errors.loadProgressFailed', 'Không thể tải tiến độ')}
                </span>
                <button
                  type='button'
                  onClick={() => void refetchReviewStats()}
                  className='underline cursor-pointer'
                >
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </button>
              </div>
            </Panel>
          ) : isPendingReviewStats ? (
            <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
              <div className='py-6 text-center text-stone-400'>…</div>
            </Panel>
          ) : targetChapter ? (
            <Panel
              title={t('producerOverview.panels.stageProgress', 'Tiến độ công đoạn')}
              note={
                targetChapter.pageCount > 0
                  ? t(
                      'producerOverview.panels.stageProgressNote',
                      {
                        number: targetChapter.chapter.chapterNumber,
                        count: targetChapter.pageCount,
                      },
                      `Ch.${targetChapter.chapter.chapterNumber} · ${targetChapter.pageCount} trang`,
                    )
                  : t(
                      'producerOverview.panels.stageProgressNoteNoPages',
                      { number: targetChapter.chapter.chapterNumber },
                      `Ch.${targetChapter.chapter.chapterNumber} · —`,
                    )
              }
            >
              {isErrorTaskGrid ? (
                <div className='p-3 text-xs text-rose-600 flex items-center justify-between'>
                  <span>
                    {t('producerOverview.errors.loadProgressFailed', 'Không thể tải tiến độ')}
                  </span>
                  <button
                    type='button'
                    onClick={() => void refetchTaskGrid()}
                    className='underline cursor-pointer'
                  >
                    {t('producerOverview.errors.retry', 'Thử lại')}
                  </button>
                </div>
              ) : isPendingTaskGrid ? (
                <div className='py-6 text-center text-stone-400'>…</div>
              ) : isErrorPipelineStages && (!taskGrid?.stages || taskGrid.stages.length === 0) ? (
                <div className='p-3 text-xs text-rose-600 flex items-center justify-between'>
                  <span>
                    {t('producerOverview.panels.pipelineStagesError', 'Lỗi tải công đoạn')}
                  </span>
                  <button
                    type='button'
                    onClick={() => void refetchPipelineStages()}
                    className='underline cursor-pointer'
                  >
                    {t('producerOverview.errors.retry', 'Thử lại')}
                  </button>
                </div>
              ) : isPendingPipelineStages ? (
                <div className='py-6 text-center text-stone-400'>…</div>
              ) : pipelineSummary && pipelineSummary.allStages.length > 0 ? (
                <div className='space-y-2 py-1'>
                  {pipelineSummary.allStages.map((stg) => (
                    <StageStackBar
                      key={stg.id}
                      label={stg.name}
                      tooltipTitle={stg.name}
                      stages={{
                        done: stg.done,
                        review: stg.review,
                        doing: stg.doing,
                        fix: stg.fix,
                        todo: stg.todo,
                      }}
                    />
                  ))}
                </div>
              ) : (
                <div className='text-xs text-stone-400 py-6 text-center'>
                  {t('producerOverview.panels.noTasks', 'Chưa có việc')}
                </div>
              )}
            </Panel>
          ) : (
            <Panel
              title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}
              note={t('producerOverview.panels.preProductionReadyNote', 'chương ở tiền sản xuất')}
            >
              {preProductionChapters.length === 0 ? (
                <div className='text-xs text-stone-500 py-6 text-center'>
                  {t('producerOverview.panels.noPreChapters', 'Không có chương ở tiền sản xuất.')}
                </div>
              ) : (
                <div className='divide-y divide-stone-100 dark:divide-stone-800'>
                  {preProductionChapters.map((ch) => (
                    <PreProductionRow
                      key={ch.chapter.id}
                      chapter={ch.chapter}
                      onNavigate={handleOpenPreChapter}
                    />
                  ))}
                </div>
              )}
            </Panel>
          )}
        </div>

        {/* Panel 2: Trang hoàn thành theo tuần */}
        <Panel
          data-testid='panel-weekly-throughput'
          title={t('producerOverview.panels.weeklyPages', 'Trang hoàn thành theo tuần')}
          note={
            throughputData?.goal && throughputData.goal > 0
              ? t(
                  'producerOverview.panels.weeklyPagesGoal',
                  { goal: throughputData.goal },
                  `mục tiêu ${throughputData.goal}`,
                )
              : undefined
          }
        >
          {isPendingThroughput ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400'>…</div>
          ) : throughputData === null ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400 text-xs text-center px-4'>
              {t('producerOverview.panels.noData', 'Chưa có số liệu')}
            </div>
          ) : throughputData.points.length === 0 ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400 text-xs text-center px-4'>
              {t(
                'producerOverview.panels.weeklyPagesEmpty',
                'Chưa có số liệu hoàn thành theo tuần.',
              )}
            </div>
          ) : (
            <BarChart
              data={throughputData.points.map((p, idx): BarChartDatum => ({
                label: p.week,
                value: p.count,
                tone: idx === throughputData.points.length - 1 ? 'brand' : 'doing',
                tooltip: t(
                  'producerOverview.tooltips.weeklyPages',
                  { count: p.count },
                  `${p.count} trang`,
                ),
              }))}
              goal={throughputData.goal ?? undefined}
              height={150}
            />
          )}
        </Panel>

        {/* Panel 3: Lượt đọc theo chương */}
        <Panel
          data-testid='panel-chapter-reads'
          title={t('producerOverview.panels.chapterReads', 'Lượt đọc theo chương')}
          note={
            recentPublishedChartData.length > 0
              ? t(
                  'producerOverview.panels.chapterReadsNote',
                  { count: recentPublishedChartData.length },
                  `${recentPublishedChartData.length} chương gần nhất`,
                )
              : undefined
          }
        >
          {isErrorChapters ? (
            <div className='h-[150px] flex flex-col items-center justify-center gap-2 text-xs text-rose-600'>
              <span>
                {t('producerOverview.errors.loadSeriesFailed', 'Không thể tải thông tin series')}
              </span>
              <button
                type='button'
                onClick={() => void refetchChapters()}
                className='underline cursor-pointer'
              >
                {t('producerOverview.errors.retry', 'Thử lại')}
              </button>
            </div>
          ) : isPendingChapters ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400'>…</div>
          ) : isErrorReaderStats ? (
            <div
              data-testid='reads-chart-error'
              className='h-[150px] flex flex-col items-center justify-center gap-2 text-xs text-rose-600'
            >
              <span>
                {t(
                  'producerOverview.errors.loadReaderStatsFailed',
                  'Không thể tải số liệu độc giả',
                )}
              </span>
              <button
                type='button'
                onClick={() => void refetchReaderStats()}
                className='underline cursor-pointer'
              >
                {t('producerOverview.errors.retry', 'Thử lại')}
              </button>
            </div>
          ) : isPendingReaderStats ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400'>…</div>
          ) : publishedChapters.length === 0 ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400 text-xs text-center px-4'>
              {t('producerOverview.panels.chapterReadsEmpty', 'Chưa phát hành chương nào.')}
            </div>
          ) : recentPublishedChartData.length === 0 ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400 text-xs text-center px-4'>
              {t('producerOverview.panels.chapterReadsNoData', 'Chưa có số liệu lượt đọc')}
            </div>
          ) : (
            <BarChart
              data={recentPublishedChartData.map((c): BarChartDatum => ({
                label: c.label,
                value: c.views,
                tone: 'brand',
                tooltip: t(
                  'producerOverview.tooltips.chapterReads',
                  { count: numberFmt.format(c.views) },
                  `${numberFmt.format(c.views)} lượt đọc`,
                ),
              }))}
              height={150}
            />
          )}
        </Panel>

        {/* Panel 4: Lý do yêu cầu sửa */}
        <Panel
          data-testid='panel-cr-reasons'
          title={t('producerOverview.panels.crReasons', 'Lý do yêu cầu sửa')}
          note={t('producerOverview.panels.crReasonsNote', 'tháng này')}
        >
          {isPendingCrReasons ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400'>…</div>
          ) : crReasons === null ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400 text-xs text-center px-4'>
              {t('producerOverview.panels.noData', 'Chưa có số liệu')}
            </div>
          ) : crReasons.length === 0 ? (
            <div className='h-[150px] flex items-center justify-center text-stone-400 text-xs text-center px-4'>
              {t('producerOverview.panels.crReasonsEmpty', 'Chưa có yêu cầu sửa.')}
            </div>
          ) : (
            <HBarList
              items={crReasons.map((r) => ({
                label: r.reason,
                value: r.count,
                tooltip: `${r.reason}\n${t('producerOverview.tooltips.requests', { count: r.count }, `${r.count} yêu cầu`)}`,
              }))}
            />
          )}
        </Panel>
      </div>

      {/* Panel 5: Các chương đang làm */}
      <Panel
        data-testid='panel-in-progress-chapters'
        title={t('producerOverview.panels.inProgressChapters', 'Các chương đang làm')}
        note={t('producerOverview.panels.inProgressChaptersNote', 'bấm để mở chương')}
      >
        {isErrorChapters ? (
          <div className='p-4 text-xs text-rose-600 flex items-center justify-between'>
            <span>{t('producerOverview.errors.loadProgressFailed', 'Không thể tải tiến độ')}</span>
            <button
              type='button'
              onClick={() => void refetchChapters()}
              className='underline cursor-pointer'
            >
              {t('producerOverview.errors.retry', 'Thử lại')}
            </button>
          </div>
        ) : isPendingChapters ? (
          <div className='py-6 text-center text-stone-400'>…</div>
        ) : inProgressChapters.length === 0 ? (
          <div className='text-xs text-stone-500 py-6 text-center'>
            {t('producerOverview.panels.noInProgressChapters', 'Không có chương đang làm.')}
          </div>
        ) : (
          <div className='overflow-x-auto min-w-0 max-w-full'>
            {isErrorReviewStats && (
              <div
                data-testid='table-review-stats-error'
                className='mb-3 p-2.5 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between'
              >
                <span>
                  {t(
                    'producerOverview.errors.loadReviewStatsFailed',
                    'Không thể tải thống kê duyệt',
                  )}
                </span>
                <Button variant='danger' size='sm' onClick={() => void refetchReviewStats()}>
                  {t('producerOverview.errors.retry', 'Thử lại')}
                </Button>
              </div>
            )}
            <table className='w-full text-left text-xs'>
              <thead>
                <tr className='border-b border-stone-200 dark:border-stone-800 text-stone-500 font-medium'>
                  <th className='py-2.5 pr-3'>
                    {t('producerOverview.table.colChapter', 'Chương')}
                  </th>
                  <th className='py-2.5 px-3'>
                    {t('producerOverview.table.colPhase', 'Giai đoạn')}
                  </th>
                  <th className='py-2.5 px-3 w-[30%]'>
                    {t('producerOverview.table.colProgress', 'Tiến độ')}
                  </th>
                  <th className='py-2.5 px-3'>
                    {t('producerOverview.table.colWaiting', 'Đang chờ')}
                  </th>
                  <th className='py-2.5 pl-3 text-right'>
                    {t('producerOverview.table.colDueDate', 'Hạn')}
                  </th>
                </tr>
              </thead>
              <tbody className='divide-y divide-stone-100 dark:divide-stone-800'>
                {inProgressChapters.map((c) => {
                  const isPhaseUncertain = isChapterPhaseUncertain(
                    c.chapter,
                    isPendingReviewStats || isErrorReviewStats,
                  );

                  let waitText = '—';
                  if (c.phase === 'postProduction') {
                    if (isChapterScheduledRelease(c.chapter, renderTime)) {
                      waitText = t(
                        'producerOverview.table.waitScheduledRelease',
                        { date: formatDate(c.chapter.publishedAt!) },
                        `Hẹn phát hành ${formatDate(c.chapter.publishedAt!)}`,
                      );
                    } else if (
                      c.chapter.isHandedOff ||
                      c.chapter.status === 'HandedOffAndPublished'
                    ) {
                      waitText = t(
                        'producerOverview.table.waitHandedOffPending',
                        'Đã bàn giao · chờ phát hành',
                      );
                    } else {
                      waitText = c.locked
                        ? t('producerOverview.table.waitPostApproved', 'Đã chốt · chờ bàn giao')
                        : t('producerOverview.table.waitPostPending', 'Chờ bạn chốt');
                    }
                  } else if (c.phase === 'production' && c.reviewStats) {
                    waitText = t(
                      'producerOverview.table.waitProdReview',
                      {
                        cr: c.reviewStats.openChangeRequests,
                        review: c.reviewStats.waitingReview,
                      },
                      `${c.reviewStats.openChangeRequests} yêu cầu sửa · ${c.reviewStats.waitingReview} việc chờ duyệt`,
                    );
                  } else if (c.phase === 'preProduction') {
                    waitText = '—';
                  }

                  // Overdue tasks from ChapterProgressDto
                  const overdueCount = c.progress?.overdueAssignments ?? 0;
                  if (overdueCount > 0) {
                    const overdueStr = t(
                      'producerOverview.table.overdueCount',
                      { count: overdueCount },
                      `${overdueCount} việc trễ`,
                    );
                    waitText = waitText !== '—' ? `${waitText} · ${overdueStr}` : overdueStr;
                  }

                  const dueDateStr = c.targetReleaseDate ? formatDate(c.targetReleaseDate) : '—';

                  const handleRowClick = () => {
                    handleOpenChapter(c.chapter.id);
                  };

                  return (
                    <tr
                      key={c.chapter.id}
                      data-testid={`chapter-row-${c.chapter.id}`}
                      onClick={handleRowClick}
                      className='hover:bg-stone-50 dark:hover:bg-stone-850/60 cursor-pointer transition-colors'
                    >
                      <td className='py-2.5 pr-3'>
                        <Link
                          to={`/workspaces/${workspaceId}/series/${seriesId}/production?chapter=${c.chapter.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                          className='font-semibold text-stone-900 dark:text-stone-100 hover:text-accent focus-ring rounded transition-colors inline-block'
                        >
                          Ch.{c.chapter.chapterNumber} · {c.chapter.title}
                        </Link>
                        <div className='text-stone-500 dark:text-stone-400'>
                          {c.pageCount > 0
                            ? t(
                                'producerOverview.table.pagesUnit',
                                { count: c.pageCount },
                                `${c.pageCount} trang`,
                              )
                            : '—'}
                        </div>
                      </td>
                      <td className='py-2.5 px-3'>
                        {isPhaseUncertain && isPendingReviewStats ? (
                          <span className='text-stone-400'>…</span>
                        ) : isPhaseUncertain && isErrorReviewStats ? (
                          <span className='text-stone-500 dark:text-stone-400 font-medium'>
                            {t('producerOverview.table.phaseUncertain', 'Chưa rõ')}
                          </span>
                        ) : (
                          <PhasePill phase={c.phase} />
                        )}
                      </td>
                      <td className='py-2.5 px-3'>
                        <div className='w-full min-w-[120px] max-w-[200px]'>
                          {isPhaseUncertain && isPendingReviewStats ? (
                            <span className='text-stone-400'>…</span>
                          ) : isPhaseUncertain && isErrorReviewStats ? (
                            <span className='text-stone-400'>—</span>
                          ) : c.phase === 'production' && isErrorProgress ? (
                            <span className='text-xs text-rose-600 flex items-center gap-1'>
                              <span>—</span>
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void refetchProgress();
                                }}
                                className='underline cursor-pointer hover:text-rose-800'
                              >
                                {t('producerOverview.errors.retry', 'Thử lại')}
                              </button>
                            </span>
                          ) : c.phase === 'production' && isPendingProgress ? (
                            <span className='text-stone-400'>…</span>
                          ) : c.phase === 'production' && !c.progress ? (
                            <span className='text-stone-400'>—</span>
                          ) : (
                            <PhaseBar phases={c.prog} />
                          )}
                        </div>
                      </td>
                      <td className='py-2.5 px-3 text-stone-500 dark:text-stone-400'>{waitText}</td>
                      <td className='py-2.5 pl-3 text-right text-stone-600 dark:text-stone-300 font-medium tabular-nums'>
                        {dueDateStr}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Collapsible Published Chapters Section */}
        <details className='mt-3.5 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs'>
          <summary
            className='text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer font-medium select-none'
            data-testid='details-published-summary'
          >
            {isPendingChapters
              ? '…'
              : isErrorChapters
                ? t('producerOverview.panels.publishedChaptersHeader', 'Chương đã phát hành')
                : t(
                    'producerOverview.panels.publishedChaptersCount',
                    { count: publishedChapters.length },
                    `${publishedChapters.length} chương đã phát hành`,
                  )}
          </summary>
          {isErrorChapters ? (
            <div className='py-2 text-rose-600 flex items-center gap-2'>
              <span>
                {t('producerOverview.errors.loadProgressFailed', 'Không thể tải tiến độ')}
              </span>
              <button
                type='button'
                onClick={() => void refetchChapters()}
                className='underline cursor-pointer'
              >
                {t('producerOverview.errors.retry', 'Thử lại')}
              </button>
            </div>
          ) : isPendingChapters ? (
            <div className='py-2 text-stone-400'>…</div>
          ) : publishedChapters.length === 0 ? (
            <div className='py-2 text-stone-400'>
              {t('producerOverview.panels.noPublishedChapters', 'Chưa có chương đã phát hành.')}
            </div>
          ) : (
            <table className='w-full mt-2 text-left text-xs'>
              <tbody className='divide-y divide-stone-100 dark:divide-stone-800'>
                {[...publishedChapters]
                  .sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber)
                  .map((c) => {
                    const views = viewsByChapterMap.get(c.chapter.id);
                    const relDate = c.chapter.publishedAt;

                    return (
                      <tr key={c.chapter.id} className='py-2'>
                        <td className='py-2 font-medium text-stone-800 dark:text-stone-200'>
                          Ch.{c.chapter.chapterNumber} · {c.chapter.title}
                        </td>
                        <td className='py-2 text-stone-500 dark:text-stone-400'>
                          {relDate
                            ? t(
                                'producerOverview.table.publishedOn',
                                { date: formatDate(relDate) },
                                `Phát hành ${formatDate(relDate)}`,
                              )
                            : '—'}
                        </td>
                        <td className='py-2 text-right font-medium text-stone-800 dark:text-stone-200 tabular-nums'>
                          {views != null
                            ? t(
                                'producerOverview.table.readsUnit',
                                { count: numberFmt.format(views) },
                                `${numberFmt.format(views)} lượt đọc`,
                              )
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}
        </details>
      </Panel>

      {/* Modal tạo chương */}
      {createChapterOpen && (
        <CreateChapterModal
          isOpen={createChapterOpen}
          onClose={() => setCreateChapterOpen(false)}
          seriesId={seriesId}
          suggestedChapterNumber={suggestedChapterNumber}
          onCreated={(created) => {
            setCreateChapterOpen(false);
            void refetchChapters();
            navigate(
              `/workspaces/${workspaceId}/series/${seriesId}/production?chapter=${created.id}&tab=pre`,
            );
          }}
        />
      )}
    </div>
  );
};

export default SeriesOverviewView;
