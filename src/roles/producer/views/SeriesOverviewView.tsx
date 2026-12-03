import React, { useState, useMemo, useCallback } from 'react';
import {
  ProducerTranslationQuota,
  TRANSLATION_QUOTA_ANCHOR,
} from '../components/ProducerTranslationQuota';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { AlertCircle, Plus, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ScreentoneCover } from '@/shared/views/studio-overview/ScreentoneCover';
import { Button } from '@/shared/ui/Button';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { BarChart, type BarChartDatum } from '@/shared/ui/dashboard/BarChart';
import { HBarList } from '@/shared/ui/dashboard/HBarList';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { ProgressRing } from '@/shared/ui/dashboard/ProgressRing';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  buildChapterProductionUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
} from '@/app/routePaths';
import { seriesService } from '@/services/series.service';
import {
  chapterService,
  type ChapterDto,
  type ChapterReadinessDto,
} from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { monetizationService } from '@/services/payment.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesOverviewPendingAdapter } from '@/services/pending/seriesOverviewPending.adapter';
import {
  computeProducerChaptersList,
  evaluateChapterPreProductionConditions,
} from '../lib/chapterProduction';
import {
  buildPipelineSummary,
  type PipelineStageSummary,
} from '@/shared/features/production/pipelineSummary';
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
  buildSeriesTodos,
  isDueDatePassed,
} from '../lib/seriesOverview';
import { CreateChapterModal } from '../modals/CreateChapterModal';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { NeedsYouPanel, type NeedsYouSourceError } from '@/shared/features/needs-you/NeedsYouPanel';

/** Vạch cổng duyệt giữa hai nhóm công đoạn: emerald khi đã duyệt hết, amber khi còn trang chờ duyệt. */
const StageGateMarker: React.FC<{
  label: string;
  approved: number;
  waiting: number;
  total: number;
}> = ({ label, approved, waiting, total }) => {
  const tone =
    total > 0 && approved >= total
      ? 'text-emerald-700 dark:text-emerald-300'
      : waiting > 0
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-stone-500 dark:text-stone-400';
  return (
    <div
      className={`flex items-center gap-2 py-0.5 text-xs ${tone}`}
      data-testid='stage-gate-layout'
    >
      <ShieldCheck className='size-3.5 shrink-0' aria-hidden='true' />
      <span className='font-medium'>{label}</span>
      <span
        className='h-0 flex-1 border-t border-dashed border-current opacity-40'
        aria-hidden='true'
      />
      <span className='tabular-nums'>
        {approved}/{total}
      </span>
    </div>
  );
};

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
  const { t: tStudio } = useTranslation('workspace');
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
  const { data: throughputData } = useQuery({
    queryKey: ['series', seriesId, 'throughput'],
    queryFn: () => seriesOverviewPendingAdapter.getSeriesThroughput(seriesId),
    enabled: Boolean(seriesId),
  });

  // 7. Change Request Reasons - Pending Adapter
  const { data: crReasons } = useQuery({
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
      taskGrid?.stages?.length ? taskGrid.stages : pipelineStages,
      targetChapter.phase,
      targetChapter.locked,
    );
  }, [targetChapter, taskGrid, pipelineStages]);

  const combineReadiness = useCallback(
    (results: UseQueryResult<ChapterReadinessDto>[]) => {
      const readinessMap = new Map<string, ChapterReadinessDto | null>();
      const readinessErrorMap = new Map<string, boolean>();
      preProductionChapters.forEach((c, i) => {
        const q = results[i];
        if (q?.data) readinessMap.set(c.chapter.id, q.data);
        if (q?.isError) readinessErrorMap.set(c.chapter.id, true);
      });
      return { readinessMap, readinessErrorMap };
    },
    [preProductionChapters],
  );

  const readinessMaps = useQueries({
    queries: preProductionChapters.map((c) => ({
      queryKey: ['chapter', c.chapter.id, 'readiness'],
      queryFn: () => chapterService.getChapterReadiness(c.chapter.id),
    })),
    combine: combineReadiness,
  });

  const seriesTodos = useMemo(() => {
    if (!series || isPendingChapters || isErrorChapters) return [];
    return buildSeriesTodos({
      workspaceId,
      series,
      chapters: overviewChapters,
      readinessMap: readinessMaps.readinessMap,
      readinessErrorMap: readinessMaps.readinessErrorMap,
      progress: isErrorProgress ? null : progress,
      disputedCrCount,
      tStudio,
      t,
    });
  }, [
    series,
    isPendingChapters,
    isErrorChapters,
    workspaceId,
    overviewChapters,
    readinessMaps,
    isErrorProgress,
    progress,
    disputedCrCount,
    tStudio,
    t,
  ]);

  const todoErrors: NeedsYouSourceError[] = [];
  if (isErrorChapters) {
    todoErrors.push({
      key: 'chapters',
      message: t('producerOverview.errors.loadChaptersFailed'),
      onRetry: () => void refetchChapters(),
    });
  }
  if (isErrorReviewStats) {
    todoErrors.push({
      key: 'reviewStats',
      message: t('producerOverview.errors.loadReviewStatsFailed'),
      onRetry: () => void refetchReviewStats(),
    });
  }
  if (isErrorProgress) {
    todoErrors.push({
      key: 'progress',
      message: t('producerOverview.errors.loadProgressFailed'),
      onRetry: () => void refetchProgress(),
    });
  }
  const isTodoLoading =
    (isPendingChapters && !isErrorChapters) ||
    (isPendingReviewStats && !isErrorReviewStats) ||
    (isPendingProgress && !isErrorProgress);

  const openStageGrid = (chapterId: string, stageId: string) => {
    navigate(
      buildChapterProductionUrl(workspaceId, seriesId, { chapterId, tab: 'grid', stage: stageId }),
    );
  };

  const showReadsPanel = !isPendingChapters && !isErrorChapters && publishedChapters.length > 0;
  // Series đã ra hết chương đang làm: số liệu ưu tiên nội dung đã phát hành thay cho các ô "0"
  const isQuietSeries = showReadsPanel && inProgressChapters.length === 0;
  const latestReleaseAt = useMemo(() => {
    const times = publishedChapters
      .map((c) => (c.chapter.publishedAt ? new Date(c.chapter.publishedAt).getTime() : NaN))
      .filter((v) => !Number.isNaN(v));
    return times.length > 0 ? new Date(Math.max(...times)).toISOString() : null;
  }, [publishedChapters]);
  const totalReads = useMemo(
    () =>
      seriesReaderStats?.chapters
        ? publishedChapters.reduce((n, c) => n + (viewsByChapterMap.get(c.chapter.id) ?? 0), 0)
        : null,
    [seriesReaderStats, publishedChapters, viewsByChapterMap],
  );

  // Suggested chapter number for CreateChapterModal
  const suggestedChapterNumber = useMemo(() => {
    if (chapters.length === 0) return 1;
    return Math.max(...chapters.map((c) => c.chapterNumber)) + 1;
  }, [chapters]);

  // Subtitle generation
  const seriesCover = series?.coverUrl || series?.avatarUrl || null;

  const subtitleParts = useMemo(() => {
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
    return parts;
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

  const renderStageBar = (stg: PipelineStageSummary, chapterId: string) => (
    <StageStackBar
      key={stg.id}
      data-testid={`stage-bar-${stg.id}`}
      label={
        <button
          type='button'
          onClick={() => openStageGrid(chapterId, stg.id)}
          title={t('producerOverview.panels.openStageGrid', { stage: stg.name })}
          className='focus-ring max-w-full truncate rounded text-left hover:text-stone-900 hover:underline dark:hover:text-stone-100 cursor-pointer'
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

  const reviewDataReady =
    !isPendingChapters && !isErrorChapters && !isPendingReviewStats && !isErrorReviewStats;
  const showPagesDoneKpi = !reviewDataReady || Boolean(targetChapter);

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
    // Khung nội dung có lề như Tổng quan studio (shell không thêm padding)
    <div
      className='min-h-full px-4 py-6 text-xs md:px-8 xl:px-10'
      data-testid='series-overview-view'
    >
      <div className='mx-auto w-full max-w-[1440px] space-y-4'>
        {/* Header: bìa series + tên + thông tin dạng chip */}
        <PageHeader
          media={
            series ? (
              <div
                className='aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-lg border border-stone-200/80 bg-head-wash shadow-xs'
                data-testid='series-header-cover'
              >
                {seriesCover ? (
                  <AuthenticatedImage
                    src={seriesCover}
                    alt=''
                    width={56}
                    height={75}
                    className='h-full w-full object-cover'
                    fallback={<ScreentoneCover id={series.id} title={series.title} />}
                  />
                ) : (
                  <ScreentoneCover id={series.id} title={series.title} />
                )}
              </div>
            ) : undefined
          }
          title={series?.title}
          description={
            <span className='inline-flex flex-wrap items-center gap-1.5'>
              {subtitleParts.map((part) => (
                <span
                  key={part}
                  className='rounded-full border border-stone-200/80 bg-white px-2 py-0.5 text-xs font-medium text-stone-600'
                >
                  {part}
                </span>
              ))}
              <ProducerTranslationQuota
                workspaceId={workspaceId}
                variant='chip'
                href={`${buildSeriesPath(workspaceId, seriesId, 'settings')}#${TRANSLATION_QUOTA_ANCHOR}`}
              />
            </span>
          }
          actions={
            <div className='flex items-center gap-2'>
              <Link
                to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
                className='focus-ring text-xs text-stone-600 hover:text-stone-900 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-850 transition-colors font-medium'
                data-testid='link-work-board'
              >
                {t('producerOverview.workBoard', 'Bảng việc')}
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

        {/* KPI Row */}
        <KpiRow>
          {/* KPI 1: Chương đang làm (series không còn chương đang làm → chương đã phát hành) */}
          {isQuietSeries ? (
            <KpiCard
              data-testid='kpi-published'
              label={t('producerOverview.kpi.published')}
              value={publishedChapters.length}
              subLine={
                latestReleaseAt
                  ? t('producerOverview.kpi.latestRelease', { date: formatDate(latestReleaseAt) })
                  : undefined
              }
            />
          ) : (
            <KpiCard
              data-testid='kpi-in-progress'
              label={t('producerOverview.kpi.inProgress', 'Chương đang làm')}
              value={
                isErrorChapters ? (
                  <InlineRetry onRetry={() => void refetchChapters()} />
                ) : isPendingChapters ? (
                  '…'
                ) : (
                  inProgressKpi.inProgressCount
                )
              }
              footer={
                !isPendingChapters &&
                !isErrorChapters &&
                !isPendingReviewStats &&
                !isErrorReviewStats &&
                inProgressKpi.inProgressCount > 0 ? (
                  <PhaseBar
                    mode='counts'
                    showLabels
                    phases={{
                      pre: inProgressKpi.preProductionCount,
                      in: inProgressKpi.productionCount,
                      post: inProgressKpi.postProductionCount,
                    }}
                  />
                ) : undefined
              }
            />
          )}

          {/* KPI 2: Trang xong · Ch.n — ẩn khi không có chương đang sản xuất */}
          {showPagesDoneKpi && (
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
                  <InlineRetry onRetry={() => void refetchChapters()} />
                ) : isErrorReviewStats ? (
                  <InlineRetry onRetry={() => void refetchReviewStats()} />
                ) : isPendingChapters || isPendingReviewStats ? (
                  '…'
                ) : !targetChapter ? (
                  '—'
                ) : isErrorTaskGrid ? (
                  <InlineRetry onRetry={() => void refetchTaskGrid()} />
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
              visual={
                targetChapter && !isErrorTaskGrid && pagesDoneKpi.percent != null ? (
                  <span className='relative inline-flex shrink-0 items-center justify-center'>
                    <ProgressRing
                      value={pagesDoneKpi.percent}
                      tone='ok'
                      label={t('producerOverview.kpi.pagesDonePercent', {
                        percent: pagesDoneKpi.percent,
                      })}
                    />
                    <span className='absolute text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-300'>
                      {pagesDoneKpi.percent}%
                    </span>
                  </span>
                ) : undefined
              }
            />
          )}

          {/* KPI 3: Yêu cầu sửa đang mở (series không còn chương đang làm và không có yêu cầu sửa → tổng lượt đọc) */}
          {isQuietSeries && !isPendingReviewStats && !isErrorReviewStats && !openCrKpi.openCount ? (
            <KpiCard
              data-testid='kpi-total-reads'
              label={t('producerOverview.kpi.totalReads')}
              value={
                isErrorReaderStats ? (
                  <InlineRetry onRetry={() => void refetchReaderStats()} />
                ) : isPendingReaderStats ? (
                  '…'
                ) : totalReads != null ? (
                  numberFmt.format(totalReads)
                ) : (
                  '—'
                )
              }
              subLine={t('producerOverview.kpi.totalReadsSub', {
                count: publishedChapters.length,
              })}
            />
          ) : (
            <KpiCard
              data-testid='kpi-open-cr'
              label={t('producerOverview.kpi.openCr', 'Yêu cầu sửa đang mở')}
              value={
                isErrorChapters ? (
                  <InlineRetry onRetry={() => void refetchChapters()} />
                ) : isErrorReviewStats ? (
                  <InlineRetry onRetry={() => void refetchReviewStats()} />
                ) : isPendingChapters || isPendingReviewStats ? (
                  '…'
                ) : openCrKpi.openCount != null ? (
                  <span
                    className={openCrKpi.openCount > 0 ? 'text-rose-600 dark:text-rose-400' : ''}
                  >
                    {openCrKpi.openCount}
                  </span>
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
              subLineTone={
                openCrKpi.disputedCount && openCrKpi.disputedCount > 0 ? 'bad' : undefined
              }
            />
          )}

          {/* KPI 4: Lượt đọc · Ch.n — chỉ khi đã có chương phát hành */}
          {showReadsPanel && (
            <KpiCard
              data-testid='kpi-reads'
              visual={
                !isErrorReaderStats &&
                recentPublishedChartData.length > 1 &&
                recentPublishedChartData.some((c) => c.views > 0) ? (
                  <MiniBars
                    label={t('producerOverview.panels.chapterReadsNote', {
                      count: recentPublishedChartData.length,
                    })}
                    data={recentPublishedChartData.map((c) => ({
                      value: c.views,
                      title: `${c.label}: ${t('producerOverview.tooltips.chapterReads', {
                        count: numberFmt.format(c.views),
                      })}`,
                    }))}
                  />
                ) : undefined
              }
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
                  <InlineRetry onRetry={() => void refetchChapters()} />
                ) : isErrorReaderStats ? (
                  <InlineRetry
                    data-testid='kpi-reads-error'
                    onRetry={() => void refetchReaderStats()}
                  />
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
          )}
        </KpiRow>

        <div className='grid grid-cols-1 items-start gap-3.5 lg:grid-cols-12'>
          <div className='min-w-0 space-y-3.5 lg:col-span-4 lg:col-start-9 lg:row-start-1'>
            <NeedsYouPanel
              variant='compact'
              items={seriesTodos.map(({ targetUrl, ...item }) => ({ ...item, href: targetUrl }))}
              isLoading={isTodoLoading}
              sourceErrors={todoErrors}
              labels={{
                title: t('producerOverview.todos.title'),
                note: isTodoLoading
                  ? undefined
                  : t('producerOverview.todos.note', { count: seriesTodos.length }),
                empty: t('producerOverview.todos.empty'),
                showAll: t('producerOverview.todos.showAll', { count: seriesTodos.length }),
                showLess: t('producerOverview.todos.showLess'),
              }}
              testIds={{
                panel: 'panel-series-todos',
                item: (id) => `series-todo-${id}`,
                empty: 'series-todo-empty',
              }}
            />
            <div data-testid='panel-stage-or-readiness'>
              {isErrorChapters ? (
                <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
                  <InlineRetry
                    className='p-4'
                    message={t('producerOverview.errors.loadProgressFailed')}
                    onRetry={() => void refetchChapters()}
                  />
                </Panel>
              ) : isPendingChapters ? (
                <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
                  <div className='py-6 text-center text-stone-400'>…</div>
                </Panel>
              ) : isErrorReviewStats ? (
                <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
                  <InlineRetry
                    className='p-4'
                    message={t('producerOverview.errors.loadProgressFailed')}
                    onRetry={() => void refetchReviewStats()}
                  />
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
                    <InlineRetry
                      className='p-3'
                      message={t('producerOverview.errors.loadProgressFailed')}
                      onRetry={() => void refetchTaskGrid()}
                    />
                  ) : isPendingTaskGrid ? (
                    <div className='py-6 text-center text-stone-400'>…</div>
                  ) : isErrorPipelineStages &&
                    (!taskGrid?.stages || taskGrid.stages.length === 0) ? (
                    <InlineRetry
                      className='p-3'
                      message={t('producerOverview.panels.pipelineStagesError')}
                      onRetry={() => void refetchPipelineStages()}
                    />
                  ) : isPendingPipelineStages ? (
                    <div className='py-6 text-center text-stone-400'>…</div>
                  ) : pipelineSummary && pipelineSummary.allStages.length > 0 ? (
                    <>
                      <div className='space-y-2 py-1'>
                        {pipelineSummary.stagesBeforeGate.map((stg) =>
                          renderStageBar(stg, targetChapter.chapter.id),
                        )}
                        {pipelineSummary.layoutGate && (
                          <StageGateMarker
                            label={t('pipelineTab.layoutGate')}
                            approved={pipelineSummary.layoutGate.approvedCount}
                            waiting={pipelineSummary.layoutGate.waitingReviewCount}
                            total={pipelineSummary.layoutGate.total}
                          />
                        )}
                        {pipelineSummary.stagesAfterGate.map((stg) =>
                          renderStageBar(stg, targetChapter.chapter.id),
                        )}
                      </div>
                      <StageLegend />
                    </>
                  ) : (
                    <div className='text-xs text-stone-400 py-6 text-center'>
                      {t('producerOverview.panels.noTasks', 'Chưa có việc')}
                    </div>
                  )}
                </Panel>
              ) : preProductionChapters.length > 0 ? (
                <Panel
                  title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}
                  note={t(
                    'producerOverview.panels.preProductionReadyNote',
                    'chương ở tiền sản xuất',
                  )}
                >
                  <div className='divide-y divide-stone-100 dark:divide-stone-800'>
                    {preProductionChapters.map((ch) => (
                      <PreProductionRow
                        key={ch.chapter.id}
                        chapter={ch.chapter}
                        onNavigate={handleOpenPreChapter}
                      />
                    ))}
                  </div>
                </Panel>
              ) : null}
            </div>
          </div>
          <div className='min-w-0 lg:col-span-8 lg:col-start-1 lg:row-start-1'>
            {/* Panel 5: Các chương đang làm */}
            <Panel
              data-testid='panel-in-progress-chapters'
              title={t('producerOverview.panels.inProgressChapters', 'Các chương đang làm')}
              note={t('producerOverview.panels.inProgressChaptersNote', 'bấm để mở chương')}
            >
              {isErrorChapters ? (
                <InlineRetry
                  className='p-4'
                  message={t('producerOverview.errors.loadProgressFailed')}
                  onRetry={() => void refetchChapters()}
                />
              ) : isPendingChapters ? (
                <div className='py-6 text-center text-stone-400'>…</div>
              ) : inProgressChapters.length === 0 ? (
                <div className='flex flex-col items-center gap-2.5 py-6 text-center text-xs text-stone-500'>
                  <span>
                    {publishedChapters.length > 0
                      ? t('producerOverview.panels.noInProgressHint')
                      : t(
                          'producerOverview.panels.noInProgressChapters',
                          'Không có chương đang làm.',
                        )}
                  </span>
                  <Button
                    variant='secondary'
                    size='sm'
                    onClick={() => setCreateChapterOpen(true)}
                    data-testid='btn-create-chapter-empty'
                  >
                    <Plus className='size-3.5 mr-1' aria-hidden='true' />
                    {t('producerOverview.createChapterBtn', '+ Chương')}
                  </Button>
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
                              ? t(
                                  'producerOverview.table.waitPostApproved',
                                  'Đã chốt · chờ bàn giao',
                                )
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

                        const dueDateStr = c.targetReleaseDate
                          ? formatDate(c.targetReleaseDate)
                          : '—';
                        const isOverdue = isDueDatePassed(c.targetReleaseDate, renderTime);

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
                            <td className='py-2.5 px-3 text-stone-500 dark:text-stone-400'>
                              {waitText}
                            </td>
                            <td
                              className={`py-2.5 pl-3 text-right font-medium tabular-nums ${
                                isOverdue
                                  ? toneTokens.bad.text
                                  : 'text-stone-600 dark:text-stone-300'
                              }`}
                              title={isOverdue ? t('producerOverview.table.overdueDue') : undefined}
                            >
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
              {(isPendingChapters || isErrorChapters || publishedChapters.length > 0) && (
                <details
                  open={isQuietSeries}
                  className='mt-3.5 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs'
                >
                  <summary
                    className='text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer font-medium select-none'
                    data-testid='details-published-summary'
                  >
                    {isPendingChapters
                      ? '…'
                      : isErrorChapters
                        ? t(
                            'producerOverview.panels.publishedChaptersHeader',
                            'Chương đã phát hành',
                          )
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
                      {t(
                        'producerOverview.panels.noPublishedChapters',
                        'Chưa có chương đã phát hành.',
                      )}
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
              )}
            </Panel>
          </div>
        </div>

        {(throughputData || crReasons) && (
          <div className='grid grid-cols-1 gap-3.5 lg:grid-cols-2'>
            {throughputData && (
              <Panel
                data-testid='panel-weekly-throughput'
                title={t('producerOverview.panels.weeklyPages')}
                note={
                  throughputData.goal && throughputData.goal > 0
                    ? t('producerOverview.panels.weeklyPagesGoal', { goal: throughputData.goal })
                    : undefined
                }
              >
                {throughputData.points.length === 0 ? (
                  <div className='h-[150px] flex items-center justify-center text-stone-500 text-xs text-center px-4'>
                    {t('producerOverview.panels.weeklyPagesEmpty')}
                  </div>
                ) : (
                  <BarChart
                    data={throughputData.points.map((p, idx): BarChartDatum => ({
                      label: p.week,
                      value: p.count,
                      tone: idx === throughputData.points.length - 1 ? 'brand' : 'doing',
                      tooltip: t('producerOverview.tooltips.weeklyPages', { count: p.count }),
                    }))}
                    goal={throughputData.goal ?? undefined}
                    height={150}
                  />
                )}
              </Panel>
            )}
            {crReasons && (
              <Panel
                data-testid='panel-cr-reasons'
                title={t('producerOverview.panels.crReasons')}
                note={t('producerOverview.panels.crReasonsNote')}
              >
                {crReasons.length === 0 ? (
                  <div className='h-[150px] flex items-center justify-center text-stone-500 text-xs text-center px-4'>
                    {t('producerOverview.panels.crReasonsEmpty')}
                  </div>
                ) : (
                  <HBarList
                    items={crReasons.map((r) => ({
                      label: r.reason,
                      value: r.count,
                      tooltip: `${r.reason}
  ${t('producerOverview.tooltips.requests', { count: r.count })}`,
                    }))}
                  />
                )}
              </Panel>
            )}
          </div>
        )}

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
    </div>
  );
};

export default SeriesOverviewView;
