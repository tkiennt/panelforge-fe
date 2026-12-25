import React, { useState, useMemo, useCallback } from 'react';
import {
  chapterReadinessQueryKey,
  invalidateChapterProduction,
  taskGridQueryKey,
} from '@/shared/lib/chapterQueryKeys';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useMutation,
  useQuery,
  useQueries,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BookCheck,
  CalendarClock,
  Check,
  ClipboardCheck,
  Eye,
  ImagePlus,
  Layers,
  Plus,
} from 'lucide-react';
import { Card } from '@/shared/ui/Surface';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { systemImageToFile } from '@/shared/utils/systemImages';
import { CoverPickerModal, UPLOAD_COVER_ID } from '@/shared/views/studio-overview/SeriesModals';
import { Button } from '@/shared/ui/Button';
import { ButtonLink, EmptyState, SectionHeader, Skeleton } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { SummaryBand, type SummaryBandItem } from '@/shared/ui/dashboard/SummaryBand';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Tabs } from '@/shared/ui/Tabs';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  buildChapterProductionUrl,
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
import { storyService } from '@/services/story.service';
import { reviewReasons } from '@/shared/lib/reviewReasons';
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
  normalizeOverviewChapters,
  buildSeriesTodos,
  getRecentPublishedChaptersForChart,
} from '../lib/seriesOverview';
import { computeAttentionKpis } from '../lib/studioOverview';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { useCreateChapterInArcs } from '@/shared/features/script-list/useCreateChapterInArcs';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { ArchivedChaptersModal } from './series-overview/ArchivedChaptersModal';
import { SeriesChapterTable } from './series-overview/SeriesChapterTable';
import { SeriesBiblePanel } from './series-overview/SeriesBiblePanel';
import { SeriesInsightsPanel } from './series-overview/SeriesInsightsPanel';
import { SeriesPhaseCounts } from './series-overview/SeriesPhaseCounts';
import { StageLoadChart } from './series-overview/StageLoadChart';
import { NeedsYouPanel, type NeedsYouSourceError } from '@/shared/features/needs-you/NeedsYouPanel';
import { StageGateMarker } from '@/shared/features/production/StageGateMarker';
import { AiImageUsagePanel } from '@/shared/features/ai-agents/AiImageUsagePanel';
import { isAiImageSeries } from '@/shared/features/ai-agents/aiImageFeature';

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
        className='py-2.5 flex items-center justify-between text-xs border-b border-studio-line-soft'
      >
        <span className='font-semibold text-studio-ink'>
          Ch.{chapter.chapterNumber} · {chapter.title}
        </span>
        <span className='text-studio-danger font-medium flex items-center gap-1.5'>
          <AlertCircle className='size-3.5 shrink-0' aria-hidden='true' />
          <span>{t('producerOverview.panels.preReadinessError', 'Lỗi tải điều kiện')}</span>
          <button
            type='button'
            onClick={() => void refetch()}
            className='underline ml-1 cursor-pointer hover:text-studio-danger'
          >
            {t('producerOverview.errors.retry', 'Thử lại')}
          </button>
        </span>
      </div>
    );
  }

  const { conditions, allMandatoryPassed, passedCount, totalMandatoryCount } =
    evaluateChapterPreProductionConditions(chapter, readiness, t);

  const dotClass = allMandatoryPassed ? 'bg-studio-success' : 'bg-studio-warning';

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
      className='py-2.5 px-2 -mx-2 rounded-lg hover:bg-studio-hover transition-colors cursor-pointer border-b border-studio-line-soft last:border-b-0 flex items-center justify-between gap-3 text-xs'
    >
      <div className='flex items-center gap-2 min-w-0'>
        <span className={`size-2 rounded-full shrink-0 ${dotClass}`} aria-hidden='true' />
        <div className='min-w-0'>
          <div className='font-semibold text-studio-ink truncate'>
            Ch.{chapter.chapterNumber} · {chapter.title}
          </div>
          <div className='flex flex-wrap items-center gap-1.5 mt-1'>
            {conditions
              .filter((cond) => !cond.passed)
              .map((cond) => {
                return (
                  <span
                    key={cond.id}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium border ${toneTokens.warn.chip}`}
                  >
                    {cond.name}
                  </span>
                );
              })}
          </div>
        </div>
      </div>
      <div className='text-studio-ink-subtle font-medium shrink-0'>
        {t(
          'producerOverview.panels.readyCount',
          { passed: passedCount, total: totalMandatoryCount },
          `${passedCount}/${totalMandatoryCount} đạt`,
        )}
      </div>
    </div>
  );
};

/** Cột bên chỉ nêu vài chương đầu; màn Sản xuất chương có đủ danh sách. */
const PRE_ROWS_SHOWN = 3;

export const SeriesOverviewView: React.FC = () => {
  const { t, lang } = useTranslation('production');
  const { t: tStudio } = useTranslation('workspace');
  const navigate = useNavigate();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const [createChapterOpen, setCreateChapterOpen] = useState(false);
  const createChapterInArcs = useCreateChapterInArcs();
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

  // REL-11: danh sách trên không trả chương đã lưu trữ, nên đọc riêng.
  const {
    data: archivedData,
    isError: isErrorArchived,
    refetch: refetchArchived,
  } = useQuery({
    queryKey: ['series', seriesId, 'chapters', 'archived'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100, true),
    enabled: Boolean(seriesId),
  });
  const archivedChapters = useMemo(() => archivedData?.items ?? [], [archivedData]);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const confirm = useConfirm();
  const archive = useMutation({
    mutationFn: (chapter: ChapterDto) => chapterService.archiveChapter(chapter.id),
    onSuccess: (_, chapter) =>
      toast.success(t('producerOverview.archive.archivedToast', { number: chapter.chapterNumber })),
    onError: (err: Error) => toast.error(err.message),
    onSettled: (_data, _err, chapter) =>
      Promise.all([
        invalidateChapterProduction(queryClient, chapter.id, seriesId),
        queryClient.invalidateQueries({ queryKey: ['story-outline', seriesId] }),
      ]),
  });
  const handleArchive = async (chapter: ChapterDto) => {
    const ok = await confirm({
      title: t('producerOverview.archive.confirmTitle', { number: chapter.chapterNumber }),
      description: t('producerOverview.archive.confirmDesc'),
      confirmLabel: t('producerOverview.archive.confirmBtn'),
    });
    if (ok) archive.mutate(chapter);
  };

  // Cột Arc của bảng chương; lỗi thì bảng vẫn hiện, chỉ thiếu tên arc.
  const { data: storyOutline } = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: Boolean(seriesId),
  });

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
  const stageLoads = seriesReviewStats?.stageLoads ?? [];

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
  const [stageTab, setStageTab] = useState<'chapter' | 'remaining'>('chapter');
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
    // Chương lưu trữ vẫn giữ số của nó, API từ chối tạo trùng.
    const numbers = [...chapters, ...archivedChapters].map((c) => c.chapterNumber);
    return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
  }, [chapters, archivedChapters]);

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
          className='focus-ring max-w-full truncate rounded text-left hover:text-studio-ink hover:underline cursor-pointer'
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
            title={t('producerOverview.errors.loadSeriesFailed', 'Không thể tải thông tin Series')}
            onRetry={() => refetchSeries({ throwOnError: true })}
          />
        </Card>
      </div>
    );
  }

  const recentPublishedChartData = getRecentPublishedChaptersForChart(
    publishedChapters,
    statsByChapterMap,
    10,
  );
  const openMeter = (value: number) =>
    !isPendingProgress && !isErrorProgress && attention.openTasks > 0
      ? {
          value,
          max: attention.openTasks,
          label: tStudio('producerStudioOverview.band.ofOpen', {
            value: numberFmt.format(value),
            max: numberFmt.format(attention.openTasks),
          }),
        }
      : undefined;

  const summaryItems: SummaryBandItem[] = [
    {
      id: 'overdue',
      icon: <AlertTriangle aria-hidden='true' />,
      label: tStudio('producerStudioOverview.kpi.overdue'),
      value: isErrorProgress ? (
        <InlineRetry onRetry={() => void refetchProgress()} />
      ) : isPendingProgress ? (
        '…'
      ) : (
        attention.overdueTasks
      ),
      hint:
        !isPendingProgress && attention.overdueCr > 0
          ? tStudio('producerStudioOverview.kpi.overdueCr', { count: attention.overdueCr })
          : undefined,
      tone: 'danger',
      meter: openMeter(attention.overdueTasks),
      muted: !isPendingProgress && !isErrorProgress && attention.overdueTasks === 0,
      // Ô có nút thử lại không được là nút (không lồng nút).
      onActivate: isErrorProgress
        ? undefined
        : () => navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId, { flags: 'overdue' })),
      testId: 'kpi-overdue',
    },
    {
      id: 'review',
      icon: <ClipboardCheck aria-hidden='true' />,
      label: tStudio('producerStudioOverview.kpi.waitingReview'),
      value: isErrorProgress ? '—' : isPendingProgress ? '…' : attention.waitingReview,
      tone: 'warning',
      meter: openMeter(attention.waitingReview),
      muted: !isPendingProgress && !isErrorProgress && attention.waitingReview === 0,
      onActivate: () =>
        navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId, { statuses: 'review' })),
      testId: 'kpi-waiting-review',
    },
    {
      id: 'due-soon',
      icon: <CalendarClock aria-hidden='true' />,
      label: tStudio('producerStudioOverview.kpi.dueSoon'),
      value: isErrorChapters ? '—' : isPendingChapters ? '…' : attention.dueSoon,
      tone: 'default',
      meter:
        !isPendingChapters && !isErrorChapters && attention.activeChapters > 0
          ? {
              value: attention.dueSoon,
              max: attention.activeChapters,
              label: tStudio('producerStudioOverview.band.ofActiveChapters', {
                value: numberFmt.format(attention.dueSoon),
                max: numberFmt.format(attention.activeChapters),
              }),
            }
          : undefined,
      muted: !isPendingChapters && !isErrorChapters && attention.dueSoon === 0,
      onActivate: () => navigate(buildStudioScheduleUrl(workspaceId, { seriesId })),
      testId: 'kpi-due-soon',
    },
    isQuietSeries
      ? {
          id: 'published',
          icon: <BookCheck aria-hidden='true' />,
          label: t('producerOverview.kpi.published'),
          value: publishedChapters.length,
          hint: latestReleaseAt
            ? t('producerOverview.kpi.latestRelease', { date: formatDate(latestReleaseAt) })
            : undefined,
          tone: 'default',
          testId: 'kpi-published',
        }
      : {
          id: 'in-progress',
          icon: <Layers aria-hidden='true' />,
          label: t('producerOverview.kpi.inProgress', 'Chương đang làm'),
          value: isErrorChapters ? (
            <InlineRetry onRetry={() => void refetchChapters()} />
          ) : isPendingChapters ? (
            '…'
          ) : (
            inProgressKpi.inProgressCount
          ),
          tone: 'default',
          visual:
            !isPendingChapters &&
            !isErrorChapters &&
            !isPendingReviewStats &&
            !isErrorReviewStats &&
            inProgressKpi.inProgressCount > 0 ? (
              <PhaseBar
                mode='counts'
                phases={{
                  pre: inProgressKpi.preProductionCount,
                  in: inProgressKpi.productionCount,
                  post: inProgressKpi.postProductionCount,
                }}
              />
            ) : undefined,
          testId: 'kpi-in-progress',
        },
    ...(showReadsPanel
      ? [
          {
            id: 'reads',
            icon: <Eye aria-hidden='true' />,
            label:
              readerKpi.latestChapterNumber != null
                ? t('producerOverview.kpi.reads', { number: readerKpi.latestChapterNumber })
                : t('producerOverview.kpi.readsNoChapter', 'Lượt đọc'),
            value: isErrorChapters ? (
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
            ),
            hint:
              !isErrorChapters && !isErrorReaderStats && readerKpi.percentChange != null
                ? t('producerOverview.kpi.readsCompared', {
                    sign: readerKpi.isPositive ? '+' : '',
                    percent: readerKpi.percentChange,
                    prevNumber: readerKpi.prevChapterNumber,
                  })
                : undefined,
            tone: 'default' as const,
            visual:
              !isErrorReaderStats &&
              recentPublishedChartData.length > 1 &&
              recentPublishedChartData.some((c) => c.views > 0) ? (
                <MiniBars
                  tone={isQuietSeries ? 'doing' : 'ok'}
                  height={28}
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
              ) : undefined,
            testId: 'kpi-reads',
          },
        ]
      : []),
  ];

  return (
    <div
      className='min-w-0 space-y-6 px-7 pt-6 pb-10 text-xs max-md:p-4'
      data-testid='series-overview-view'
    >
      {/* Tên series đã có ở sidebar và breadcrumb; giữ h1 cho trình đọc màn hình. */}
      <h1 className='sr-only'>{series?.title}</h1>

      <CoverPickerModal
        series={coverPickerOpen && series ? { id: series.id, title: series.title } : null}
        savingCoverId={savingCoverId}
        onClose={() => !savingCoverId && setCoverPickerOpen(false)}
        onPickSystemCover={(img) => void saveCover(img.id, img.name, () => systemImageToFile(img))}
        onUploadCover={(file) =>
          void saveCover(UPLOAD_COVER_ID, file.name, () => Promise.resolve(file))
        }
      />

      <div className='grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_348px]'>
        <section className='min-w-0 space-y-3' data-testid='panel-series-chapters'>
          <SectionHeader
            title={t('producerOverview.chapters.title')}
            count={!isPendingChapters && !isErrorChapters ? overviewChapters.length : undefined}
            actions={
              <>
                <Button
                  variant='secondary'
                  size='sm'
                  disabled={!series}
                  onClick={() => setCoverPickerOpen(true)}
                  leadingIcon={<ImagePlus className='size-4' aria-hidden='true' />}
                  data-testid='btn-change-cover'
                >
                  {t(
                    series?.coverUrl || series?.avatarUrl
                      ? 'workspace.studioHub.series.menuChangeCover'
                      : 'workspace.studioHub.series.menuAddCover',
                  )}
                </Button>
                <ButtonLink
                  size='sm'
                  to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
                  data-testid='link-work-board'
                >
                  {t('producerOverview.workBoard')}
                </ButtonLink>
                <Button
                  variant='primary'
                  size='sm'
                  disabled={isPendingChapters || isErrorChapters}
                  onClick={() => setCreateChapterOpen(true)}
                  leadingIcon={<Plus className='size-4' aria-hidden='true' />}
                  data-testid='btn-create-chapter'
                >
                  {t('producerOverview.createChapterBtn')}
                </Button>
              </>
            }
          />
          {isErrorReviewStats && (
            <InlineRetry
              block
              data-testid='table-review-stats-error'
              message={t('producerOverview.errors.loadReviewStatsFailed')}
              onRetry={() => void refetchReviewStats()}
            />
          )}
          {isErrorChapters ? (
            <InlineRetry
              block
              message={t('producerOverview.errors.loadChaptersFailed')}
              onRetry={() => void refetchChapters()}
            />
          ) : isPendingChapters || (isPendingReviewStats && !isErrorReviewStats) ? (
            <Skeleton className='h-64 w-full rounded-xl' />
          ) : overviewChapters.length === 0 ? (
            <EmptyState title={t('producerOverview.chapters.empty')} />
          ) : (
            <Card className='overflow-hidden p-0'>
              <SeriesChapterTable
                workspaceId={workspaceId}
                seriesId={seriesId}
                chapters={overviewChapters}
                arcs={storyOutline?.arcs ?? []}
                readiness={readinessMaps.readinessMap}
                readinessErrors={readinessMaps.readinessErrorMap}
                onRetryReadiness={readinessMaps.refetchFailed}
                onArchive={(chapter) => void handleArchive(chapter)}
                now={renderTime}
              />
            </Card>
          )}
          {isErrorArchived ? (
            <InlineRetry
              message={t('producerOverview.archive.loadFailed')}
              onRetry={() => void refetchArchived()}
            />
          ) : (
            archivedChapters.length > 0 && (
              <Button
                variant='ghost'
                size='sm'
                leadingIcon={<Archive aria-hidden='true' />}
                onClick={() => setArchivedOpen(true)}
                data-testid='btn-archived-chapters'
              >
                {t('producerOverview.archive.listBtn', { count: archivedChapters.length })}
              </Button>
            )
          )}
        </section>
        <div className='min-w-0 space-y-4'>
          {seriesId && (
            <SeriesBiblePanel
              seriesId={seriesId}
              stats={seriesReviewStats}
              onOpenChapter={handleOpenPreChapter}
            />
          )}
          {!isPendingChapters &&
            !isErrorChapters &&
            !isPendingReviewStats &&
            !isErrorReviewStats && <SeriesPhaseCounts chapters={overviewChapters} />}
        </div>
      </div>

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

      <SummaryBand
        variant='tinted'
        aria-label={tStudio('overviewScope.producerSeries')}
        data-testid='overview-kpi-scope'
        items={summaryItems}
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
            <div className='py-6 text-center text-studio-ink-subtle'>…</div>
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
            <div className='py-6 text-center text-studio-ink-subtle'>…</div>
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
            {stageLoads.length > 0 && (
              <Tabs
                className='mb-3'
                aria-label={t('producerOverview.panels.stageProgress')}
                value={stageTab}
                onChange={(id) => setStageTab(id as 'chapter' | 'remaining')}
                items={[
                  {
                    id: 'chapter',
                    label: t('producerOverview.stageTabs.chapter'),
                    testId: 'stage-tab-chapter',
                  },
                  {
                    id: 'remaining',
                    label: t('producerOverview.stageTabs.remaining'),
                    testId: 'stage-tab-remaining',
                  },
                ]}
              />
            )}
            {stageLoads.length > 0 && stageTab === 'remaining' ? (
              <StageLoadChart stageLoads={stageLoads} />
            ) : isErrorTaskGrid ? (
              <InlineRetry
                className='p-3'
                message={t('producerOverview.errors.loadProgressFailed')}
                onRetry={() => void refetchTaskGrid()}
              />
            ) : isPendingTaskGrid ? (
              <div className='py-6 text-center text-studio-ink-subtle'>…</div>
            ) : isErrorPipelineStages && (!taskGrid?.stages || taskGrid.stages.length === 0) ? (
              <InlineRetry
                className='p-3'
                message={t('producerOverview.panels.pipelineStagesError')}
                onRetry={() => void refetchPipelineStages()}
              />
            ) : isPendingPipelineStages ? (
              <div className='py-6 text-center text-studio-ink-subtle'>…</div>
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
              <div className='text-xs text-studio-ink-subtle py-6 text-center'>
                {t('producerOverview.panels.noTasks', 'Chưa có việc')}
              </div>
            )}
          </Panel>
        ) : preProductionChapters.length > 0 ? (
          <Panel title={t('producerOverview.panels.preProductionReady', 'Sẵn sàng sản xuất')}>
            <div className='divide-y divide-studio-line-soft'>
              {preProductionChapters.slice(0, PRE_ROWS_SHOWN).map((ch) => (
                <PreProductionRow
                  key={ch.chapter.id}
                  chapter={ch.chapter}
                  onNavigate={handleOpenPreChapter}
                />
              ))}
            </div>
            {preProductionChapters.length > PRE_ROWS_SHOWN && (
              <Button
                size='sm'
                variant='ghost'
                className='mt-1'
                onClick={() => handleOpenPreChapter(preProductionChapters[0].chapter.id)}
              >
                {t('producerOverview.panels.preProductionAll', {
                  count: preProductionChapters.length,
                })}
              </Button>
            )}
          </Panel>
        ) : null}
      </div>

      <SeriesInsightsPanel
        stats={seriesReviewStats}
        throughput={throughputData}
        crReasons={crReasons}
        originalLanguage={series?.originalLanguage}
      />

      {seriesId && isAiImageSeries(series?.aiImageLevel) && (
        <AiImageUsagePanel scope='series' seriesId={seriesId} />
      )}

      <ArchivedChaptersModal
        isOpen={archivedOpen}
        seriesId={seriesId}
        chapters={archivedChapters}
        onClose={() => setArchivedOpen(false)}
      />

      {/* Modal tạo chương */}
      {createChapterOpen && (
        <CreateChapterModal
          isOpen={createChapterOpen}
          onClose={() => setCreateChapterOpen(false)}
          nextChapterNumber={suggestedChapterNumber}
          arcs={storyOutline?.arcs}
          onCreateChapter={async (data, arcIds) => {
            const created = await createChapterInArcs(seriesId, data, arcIds);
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
