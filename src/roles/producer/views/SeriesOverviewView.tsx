import { ReviewInsights } from '@/shared/features/production/ReviewInsights';
import React, { useState, useMemo, useCallback } from 'react';
import { chapterReadinessQueryKey, taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import {
  ProducerTranslationQuota,
  TRANSLATION_QUOTA_ANCHOR,
} from '../components/ProducerTranslationQuota';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { AlertCircle, Check, ImagePlus, Plus } from 'lucide-react';
import { useToast } from '@/shared/context/ToastContext';
import { systemImageToFile } from '@/shared/utils/systemImages';
import { CoverPickerModal, UPLOAD_COVER_ID } from '@/shared/views/studio-overview/SeriesModals';
import { Card, PageHeader } from '@/shared/ui/Surface';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ScreentoneCover } from '@/shared/views/studio-overview/ScreentoneCover';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { BarChart, type BarChartDatum } from '@/shared/ui/dashboard/BarChart';
import { HBarList } from '@/shared/ui/dashboard/HBarList';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  buildChapterProductionUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
  buildStudioScheduleUrl,
} from '@/app/routePaths';
import { seriesService } from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import {
  chapterService,
  type ChapterDto,
  type ChapterReadinessDto,
} from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { monetizationService } from '@/services/payment.service';
import { pipelineService } from '@/services/pipeline.service';
import { reviewReasons } from '@/shared/lib/reviewReasons';
import { SeriesProductionStats } from '../components/SeriesProductionStats';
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
  calculateReaderKpi,
  getRecentPublishedChaptersForChart,
  formatReaderLayout,
  formatReadingDirection,
  normalizeOverviewChapters,
  buildSeriesTodos,
} from '../lib/seriesOverview';
import { computeAttentionKpis } from '../lib/studioOverview';
import { cn } from '@/lib/utils';
import { CreateChapterModal } from '../modals/CreateChapterModal';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { ChapterPhaseTabs } from './series-overview/ChapterPhaseTabs';
import { BibleGateBlockPanel } from './series-overview/BibleGateBlockPanel';
import { NeedsYouPanel, type NeedsYouSourceError } from '@/shared/features/needs-you/NeedsYouPanel';
import { StageGateMarker } from '@/shared/features/production/StageGateMarker';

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
    queryKey: chapterReadinessQueryKey(chapter.id),
    queryFn: () => chapterService.getChapterReadiness(chapter.id),
    enabled: Boolean(chapter.id),
  });

  if (isPending) {
    return (
      <div className='py-2.5 flex items-center justify-between text-xs'>
        <Skeleton className='h-4 rounded w-1/3' />
        <Skeleton className='h-4 rounded w-1/4' />
      </div>
    );
  }

  if (isError) {
    return (
      <div
        data-testid={`pre-row-error-${chapter.id}`}
        className='py-2.5 flex items-center justify-between text-xs border-b border-studio-line-soft dark:border-stone-800'
      >
        <span className='font-semibold text-studio-ink dark:text-stone-100'>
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
      className='py-2.5 px-2 -mx-2 rounded-lg hover:bg-studio-paper-warm dark:hover:bg-stone-850/60 transition-colors cursor-pointer border-b border-studio-line-soft dark:border-stone-800 last:border-b-0 flex items-center justify-between gap-3 text-xs'
    >
      <div className='flex items-center gap-2 min-w-0'>
        <span className={`size-2 rounded-full shrink-0 ${dotClass}`} aria-hidden='true' />
        <div className='min-w-0'>
          <div className='font-semibold text-studio-ink dark:text-stone-100 truncate'>
            Ch.{chapter.chapterNumber} · {chapter.title}
          </div>
          <div className='flex flex-wrap items-center gap-1.5 mt-1'>
            {conditions.map((cond) => {
              const chipTone = cond.passed ? toneTokens.ok : toneTokens.warn;
              const mark = cond.passed ? <Check className='w-3 h-3' /> : '!';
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
      <div className='text-studio-ink-subtle dark:text-stone-400 font-medium shrink-0'>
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
    errorUpdateCount: seriesErrorCount,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: SERIES_QUERY_KEYS.detail(seriesId),
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // Đổi ảnh bìa ngay tại trang series (cùng popup với menu thẻ truyện ở tổng quan Studio).
  const queryClient = useQueryClient();
  const toast = useToast();
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [savingCoverId, setSavingCoverId] = useState<string | null>(null);
  const saveCover = async (savingId: string, label: string, getFile: () => Promise<File>) => {
    if (!series || savingCoverId) return;
    setSavingCoverId(savingId);
    try {
      const coverUrl = await seriesService.setCover(series.id, await getFile());
      queryClient.setQueryData(SERIES_QUERY_KEYS.detail(seriesId), { ...series, coverUrl });
      void queryClient.invalidateQueries({ queryKey: SERIES_QUERY_KEYS.all(workspaceId) });
      toast.success(t('workspace.overviewView.coverUpdatedTitle'), `${series.title}: ${label}`);
      setCoverPickerOpen(false);
    } catch (err) {
      toast.error(
        t('workspace.overviewView.coverErrorTitle'),
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSavingCoverId(null);
    }
  };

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

  const throughputData = seriesReviewStats?.weeklyPages?.map((row) => ({
    week: new Date(row.start + 'T00:00:00Z').toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
      day: 'numeric',
      month: 'numeric',
      timeZone: 'UTC',
    }),
    count: row.count,
  }));
  const crReasons = seriesReviewStats?.reasons
    ? reviewReasons(seriesReviewStats.reasons, lang)
    : null;
  const disputedCrCount = seriesReviewStats?.disputedCount ?? null;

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

  const [pickedStageChapterId, setPickedStageChapterId] = useState<string | null>(null);
  const stageProgressChapters = useMemo(() => {
    return inProgressChapters.filter(
      (c) => c.phase === 'production' || c.phase === 'postProduction',
    );
  }, [inProgressChapters]);

  // Target chapter for "Trang xong" KPI and "Tiến độ công đoạn" panel
  // When chapters or reviewStats are pending or in error, do not select target chapter
  const targetChapter = useMemo(() => {
    if (isPendingChapters || isErrorChapters || isPendingReviewStats || isErrorReviewStats) {
      return null;
    }
    if (pickedStageChapterId) {
      const picked = stageProgressChapters.find((c) => c.chapter.id === pickedStageChapterId);
      if (picked) return picked;
    }
    return selectPagesDoneChapter(overviewChapters);
  }, [
    isPendingChapters,
    isErrorChapters,
    isPendingReviewStats,
    isErrorReviewStats,
    pickedStageChapterId,
    stageProgressChapters,
    overviewChapters,
  ]);

  // 9. Task grid for target chapter
  const {
    data: taskGrid,
    isPending: isPendingTaskGrid,
    isError: isErrorTaskGrid,
    refetch: refetchTaskGrid,
  } = useQuery({
    queryKey: taskGridQueryKey(targetChapter?.chapter?.id ?? ''),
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

  const attention = useMemo(
    () => computeAttentionKpis([progress], overviewChapters, new Date(renderTime)),
    [progress, overviewChapters, renderTime],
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

  // Tab Tiền kỳ (kịch bản, Bible) và Sản xuất (trang xong) đọc cùng readiness của API.
  const readinessChapters = useMemo(
    () => overviewChapters.filter((c) => c.phase === 'preProduction' || c.phase === 'production'),
    [overviewChapters],
  );

  const combineReadiness = useCallback(
    (results: UseQueryResult<ChapterReadinessDto>[]) => {
      const readinessMap = new Map<string, ChapterReadinessDto | null>();
      const readinessErrorMap = new Map<string, boolean>();
      readinessChapters.forEach((c, i) => {
        const q = results[i];
        if (q?.data) readinessMap.set(c.chapter.id, q.data);
        if (q?.isError) readinessErrorMap.set(c.chapter.id, true);
      });
      const refetchFailed = () =>
        results.forEach((q) => {
          if (q.isError) void q.refetch();
        });
      return { readinessMap, readinessErrorMap, refetchFailed };
    },
    [readinessChapters],
  );

  const readinessMaps = useQueries({
    queries: readinessChapters.map((c) => ({
      queryKey: chapterReadinessQueryKey(c.chapter.id),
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
    const readerLayoutKey = formatReaderLayout(series?.readerLayout);
    if (readerLayoutKey) {
      parts.push(t(readerLayoutKey));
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
          className='focus-ring max-w-full truncate rounded text-left hover:text-studio-ink hover:underline dark:hover:text-stone-100 cursor-pointer'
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

  // A refetch with no data drops back to pending; once a query has failed, keep its error widget
  // mounted through the retry so the countdown, backoff and attempt dots carry on.
  const seriesFailed = isErrorSeries || (isPendingSeries && seriesErrorCount > 0);

  if (isPendingSeries && !seriesFailed) {
    return (
      <div className='p-6 space-y-4'>
        <Skeleton className='h-8 rounded w-1/4' />
        <Skeleton className='h-4 rounded w-1/3' />
      </div>
    );
  }

  if (seriesFailed) {
    return (
      <div className='p-6'>
        <Card>
          <DashboardErrorState
            title={t('producerOverview.errors.loadSeriesFailed', 'Không thể tải thông tin series')}
            onRetry={() => refetchSeries({ throwOnError: true })}
          />
        </Card>
      </div>
    );
  }

  return (
    <div
      className='space-y-4 px-7 pt-5 pb-10 min-w-0 text-xs max-md:p-4'
      data-testid='series-overview-view'
    >
      {/* Header: bìa series + tên + thông tin dạng chip */}
      <PageHeader
        media={
          series ? (
            <div
              className='aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-lg border border-studio-line-soft bg-studio-paper-warm shadow-xs'
              data-testid='series-header-cover'
            >
              {seriesCover ? (
                <AuthenticatedImage
                  src={seriesCover}
                  alt=''
                  width={56}
                  height={75}
                  className='h-full w-full object-cover'
                  fallback={<ScreentoneCover id={series.id} title={series.title} compact />}
                />
              ) : (
                <ScreentoneCover id={series.id} title={series.title} compact />
              )}
            </div>
          ) : undefined
        }
        title={series?.title}
        description={
          <span className='inline-flex flex-wrap items-center gap-2 text-xs text-studio-ink-muted'>
            {subtitleParts.length > 0 && <span>{subtitleParts.join(' · ')}</span>}
            <ProducerTranslationQuota
              workspaceId={workspaceId}
              variant='chip'
              href={`${buildSeriesPath(workspaceId, seriesId, 'settings')}#${TRANSLATION_QUOTA_ANCHOR}`}
            />
          </span>
        }
        actions={
          <div className='flex items-center gap-2'>
            <Button
              variant='secondary'
              size='sm'
              disabled={!series}
              onClick={() => setCoverPickerOpen(true)}
              data-testid='btn-change-cover'
            >
              <ImagePlus className='size-3.5 mr-1' aria-hidden='true' />
              {t(
                seriesCover
                  ? 'workspace.studioHub.series.menuChangeCover'
                  : 'workspace.studioHub.series.menuAddCover',
              )}
            </Button>
            <Link
              to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
              className='focus-ring text-xs text-studio-ink-muted hover:text-studio-ink px-2.5 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 hover:bg-studio-paper-warm dark:hover:bg-stone-850 transition-colors font-medium'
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

      <CoverPickerModal
        series={coverPickerOpen && series ? { id: series.id, title: series.title } : null}
        savingCoverId={savingCoverId}
        onClose={() => !savingCoverId && setCoverPickerOpen(false)}
        onPickSystemCover={(img) => void saveCover(img.id, img.name, () => systemImageToFile(img))}
        onUploadCover={(file) =>
          void saveCover(UPLOAD_COVER_ID, file.name, () => Promise.resolve(file))
        }
      />

      {/* KPI Row */}
      {/* Việc cần làm ở series: vùng chính đầu trang */}
      <NeedsYouPanel
        emphasis
        items={seriesTodos.map(({ targetUrl, ...item }) => ({ ...item, href: targetUrl }))}
        isLoading={isTodoLoading}
        sourceErrors={todoErrors}
        labels={{
          title: t('producerOverview.todos.title'),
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

      <KpiRow>
        <KpiCard
          data-testid='kpi-overdue'
          label={tStudio('producerStudioOverview.kpi.overdue')}
          value={
            isErrorProgress ? (
              <InlineRetry onRetry={() => void refetchProgress()} />
            ) : isPendingProgress ? (
              '…'
            ) : (
              <span className={cn(attention.overdueTasks > 0 && toneTokens.bad.text)}>
                {attention.overdueTasks}
              </span>
            )
          }
          subLine={
            !isPendingProgress && attention.overdueCr > 0
              ? tStudio('producerStudioOverview.kpi.overdueCr', { count: attention.overdueCr })
              : tStudio('producerStudioOverview.kpi.overdueSub')
          }
          subLineTone={!isPendingProgress && attention.overdueCr > 0 ? 'bad' : undefined}
          onClick={() =>
            navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId, { flags: 'overdue' }))
          }
        />

        <KpiCard
          data-testid='kpi-waiting-review'
          label={tStudio('producerStudioOverview.kpi.waitingReview')}
          value={isErrorProgress ? '—' : isPendingProgress ? '…' : attention.waitingReview}
          subLine={tStudio('producerStudioOverview.kpi.waitingReviewSub')}
          onClick={() =>
            navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId, { statuses: 'review' }))
          }
        />

        <KpiCard
          data-testid='kpi-due-soon'
          label={tStudio('producerStudioOverview.kpi.dueSoon')}
          value={
            isErrorChapters ? (
              '—'
            ) : isPendingChapters ? (
              '…'
            ) : (
              <span className={cn(attention.dueSoon > 0 && toneTokens.warn.text)}>
                {attention.dueSoon}
              </span>
            )
          }
          subLine={
            !isPendingChapters && attention.noDue > 0
              ? tStudio('producerStudioOverview.kpi.noDue', { count: attention.noDue })
              : tStudio('producerStudioOverview.kpi.dueSoonSub')
          }
          subLineTone={!isPendingChapters && attention.noDue > 0 ? 'warn' : undefined}
          onClick={() => navigate(buildStudioScheduleUrl(workspaceId, { seriesId }))}
        />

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
                <div className='py-6 text-center text-studio-ink-faint'>…</div>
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
                <div className='py-6 text-center text-studio-ink-faint'>…</div>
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
                actions={
                  stageProgressChapters.length > 1 ? (
                    <select
                      aria-label={t(
                        'producerOverview.panels.selectStageChapter',
                        'Chọn chương xem tiến độ',
                      )}
                      value={targetChapter.chapter.id}
                      onChange={(e) => setPickedStageChapterId(e.target.value)}
                      data-testid='stage-progress-chapter-select'
                      className='rounded-lg border border-studio-line-control bg-studio-paper-pure px-2 py-1 text-xs font-medium text-studio-ink cursor-pointer'
                    >
                      {stageProgressChapters.map((c) => (
                        <option key={c.chapter.id} value={c.chapter.id}>
                          Ch.{c.chapter.chapterNumber}
                        </option>
                      ))}
                    </select>
                  ) : undefined
                }
              >
                {isErrorTaskGrid ? (
                  <InlineRetry
                    className='p-3'
                    message={t('producerOverview.errors.loadProgressFailed')}
                    onRetry={() => void refetchTaskGrid()}
                  />
                ) : isPendingTaskGrid ? (
                  <div className='py-6 text-center text-studio-ink-faint'>…</div>
                ) : isErrorPipelineStages && (!taskGrid?.stages || taskGrid.stages.length === 0) ? (
                  <InlineRetry
                    className='p-3'
                    message={t('producerOverview.panels.pipelineStagesError')}
                    onRetry={() => void refetchPipelineStages()}
                  />
                ) : isPendingPipelineStages ? (
                  <div className='py-6 text-center text-studio-ink-faint'>…</div>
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
                  <div className='text-xs text-studio-ink-faint py-6 text-center'>
                    {t('producerOverview.panels.noTasks', 'Chưa có việc')}
                  </div>
                )}
              </Panel>
            ) : preProductionChapters.length > 0 ? (
              <Panel
                title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}
                note={t('producerOverview.panels.preProductionReadyNote', 'chương ở tiền sản xuất')}
              >
                <div className='divide-y divide-studio-line-soft dark:divide-stone-800'>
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
          {seriesId && (
            <BibleGateBlockPanel seriesId={seriesId} onOpenChapter={handleOpenPreChapter} />
          )}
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
            ) : isPendingChapters || (isPendingReviewStats && !isErrorReviewStats) ? (
              <div className='py-6 text-center text-studio-ink-faint'>…</div>
            ) : (
              <>
                {isErrorReviewStats && (
                  <InlineRetry
                    block
                    data-testid='table-review-stats-error'
                    className='mb-3'
                    message={t('producerOverview.errors.loadReviewStatsFailed')}
                    onRetry={() => void refetchReviewStats()}
                  />
                )}
                <ChapterPhaseTabs
                  workspaceId={workspaceId}
                  seriesId={seriesId}
                  chapters={inProgressChapters}
                  readiness={readinessMaps.readinessMap}
                  readinessErrors={readinessMaps.readinessErrorMap}
                  onRetryReadiness={readinessMaps.refetchFailed}
                  now={renderTime}
                />
              </>
            )}

            {/* Collapsible Published Chapters Section */}
            {(isPendingChapters || isErrorChapters || publishedChapters.length > 0) && (
              <details
                open={isQuietSeries}
                className='mt-3.5 pt-3 border-t border-studio-line-soft dark:border-stone-800 text-xs'
              >
                <summary
                  className='text-studio-ink-subtle hover:text-studio-ink dark:hover:text-stone-200 cursor-pointer font-medium select-none'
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
                  <div className='py-2 text-studio-ink-faint'>…</div>
                ) : publishedChapters.length === 0 ? (
                  <div className='py-2 text-studio-ink-faint'>
                    {t(
                      'producerOverview.panels.noPublishedChapters',
                      'Chưa có chương đã phát hành.',
                    )}
                  </div>
                ) : (
                  <table className='w-full mt-2 text-left text-xs'>
                    <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                      {[...publishedChapters]
                        .sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber)
                        .map((c) => {
                          const views = viewsByChapterMap.get(c.chapter.id);
                          const relDate = c.chapter.publishedAt;

                          return (
                            <tr key={c.chapter.id} className='py-2'>
                              <td className='py-2 font-medium text-studio-ink dark:text-stone-200'>
                                Ch.{c.chapter.chapterNumber}
                                {c.chapter.title ? ` · ${c.chapter.title}` : ''}
                              </td>
                              <td className='py-2 text-studio-ink-subtle dark:text-stone-400'>
                                {relDate
                                  ? t(
                                      'producerOverview.table.publishedOn',
                                      { date: formatDate(relDate) },
                                      `Phát hành ${formatDate(relDate)}`,
                                    )
                                  : '—'}
                              </td>
                              <td className='py-2 text-right font-medium text-studio-ink dark:text-stone-200 tabular-nums'>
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

      {seriesReviewStats && <ReviewInsights stats={seriesReviewStats} />}
      {seriesReviewStats && (
        <SeriesProductionStats stats={seriesReviewStats} original={series?.originalLanguage} />
      )}
      {(throughputData || crReasons) && (
        <div className='grid grid-cols-1 gap-3.5 lg:grid-cols-2'>
          {throughputData && (
            <Panel
              data-testid='panel-weekly-throughput'
              title={t('producerOverview.panels.weeklyPages')}
              note={
                lang === 'vi'
                  ? 'Trang đang sẵn sàng · 8 tuần UTC'
                  : 'Currently ready pages · 8 weeks UTC'
              }
            >
              {throughputData.length === 0 ? (
                <div className='h-[150px] flex items-center justify-center text-studio-ink-subtle text-xs text-center px-4'>
                  {t('producerOverview.panels.weeklyPagesEmpty')}
                </div>
              ) : (
                <BarChart
                  data={throughputData.map((p, idx): BarChartDatum => ({
                    label: p.week,
                    value: p.count,
                    tone: idx === throughputData.length - 1 ? 'brand' : 'doing',
                    tooltip: t('producerOverview.tooltips.weeklyPages', { count: p.count }),
                  }))}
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
                <div className='h-[150px] flex items-center justify-center text-studio-ink-subtle text-xs text-center px-4'>
                  {t('producerOverview.panels.crReasonsEmpty')}
                </div>
              ) : (
                <HBarList
                  items={crReasons.map((r) => ({
                    label: r.label,
                    value: r.value,
                    tooltip: `${r.label}
  ${t('producerOverview.tooltips.requests', { count: r.value })}`,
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
  );
};

export default SeriesOverviewView;
