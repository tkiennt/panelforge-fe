import React, { useState, useMemo, useCallback } from 'react';
import {
  chapterReadinessQueryKey,
  invalidateChapterProduction,
  taskGridQueryKey,
} from '@/shared/lib/chapterQueryKeys';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  useMutation,
  useQuery,
  useQueries,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Archive, MoreVertical } from 'lucide-react';
import { bibleService } from '@/services/bible.service';
import { Card } from '@/shared/ui/Surface';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { useToast } from '@/shared/context/ToastContext';
import { systemImageToFile } from '@/shared/utils/systemImages';
import { CoverPickerModal, UPLOAD_COVER_ID } from '@/shared/views/studio-overview/SeriesModals';
import { Button } from '@/shared/ui/Button';
import { Popover, EmptyState, Skeleton } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { StudioStatStrip, type StudioStat } from '../components/StudioStatStrip';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Tabs } from '@/shared/ui/Tabs';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  buildBibleUrl,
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
  selectPagesDoneChapter,
  normalizeOverviewChapters,
  buildSeriesTodos,
} from '../lib/seriesOverview';
import { computeAttentionKpis } from '../lib/studioOverview';
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { useCreateChapterInArcs } from '@/shared/features/script-list/useCreateChapterInArcs';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { ArchivedChaptersModal } from './series-overview/ArchivedChaptersModal';
import { SeriesChapterTable } from './series-overview/SeriesChapterTable';
import { SeriesBiblePanel } from './series-overview/SeriesBiblePanel';
import { SeriesInsightsPanel } from './series-overview/SeriesInsightsPanel';
import { StageLoadChart } from './series-overview/StageLoadChart';
import { NeedsYouPanel, type NeedsYouSourceError } from '@/shared/features/needs-you/NeedsYouPanel';
import { AttentionPanel } from '@/shared/features/attention/AttentionPanel';
import { StageGateMarker } from '@/shared/features/production/StageGateMarker';
import { AiImageUsagePanel } from '@/shared/features/ai-agents/AiImageUsagePanel';
import { isAiImageSeries } from '@/shared/features/ai-agents/aiImageFeature';
import { Pressable } from '@/shared/ui/Pressable';

const CHAPTER_PREVIEW = 8;
const PROGRESS_ROW =
  'grid min-h-15 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-studio-line-soft px-1.5 py-2.5 text-xs max-md:grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[220px_minmax(0,1fr)_56px] max-md:[&>:nth-child(2)]:order-last max-md:[&>:nth-child(2)]:col-span-2';
const MENU_ITEM =
  'focus-ring flex min-h-10 w-full cursor-pointer items-center px-3 text-left text-sm hover:bg-studio-hover';

const PreProductionRow: React.FC<{
  chapter: ChapterDto;
  readiness?: ChapterReadinessDto | null;
  failed: boolean;
  onRetry: () => void;
  onNavigate: (id: string) => void;
}> = ({ chapter, readiness, failed, onRetry, onNavigate }) => {
  const { t } = useTranslation('production');
  const name = `Ch.${chapter.chapterNumber} · ${chapter.title || t('producerOverview.chapters.untitled')}`;
  if (failed)
    return (
      <div
        data-testid={'pre-row-error-' + chapter.id}
        className='flex min-h-15 flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft px-1.5'
      >
        <span className='min-w-0 truncate'>{name}</span>
        <InlineRetry
          block
          message={t('producerOverview.panels.preReadinessError')}
          onRetry={onRetry}
        />
      </div>
    );
  if (!readiness) return <Skeleton className='h-15 w-full' />;
  const { conditions, passedCount, totalMandatoryCount } = evaluateChapterPreProductionConditions(
    chapter,
    readiness,
    t,
  );
  return (
    <Pressable
      className={PROGRESS_ROW + ' focus-ring w-full cursor-pointer text-left hover:bg-studio-hover'}
      data-testid={'pre-row-' + chapter.id}
      onClick={() => onNavigate(chapter.id)}
    >
      <span className='truncate font-semibold text-studio-ink' title={name}>
        {name}
      </span>
      <span className='flex flex-wrap gap-1.5'>
        {conditions
          .filter((cond) => !cond.passed)
          .map((cond) => (
            <span
              key={cond.id}
              className={'px-1.5 py-0.5 border [overflow-wrap:anywhere] ' + toneTokens.warn.chip}
            >
              {cond.name}
            </span>
          ))}
      </span>
      <span className='text-right tabular-nums text-studio-ink-muted'>
        {t('producerOverview.panels.readyCount', {
          passed: passedCount,
          total: totalMandatoryCount,
        })}
      </span>
    </Pressable>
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
  const createChapterInArcs = useCreateChapterInArcs();
  const [renderTime] = useState(() => Date.now());

  const numberFmt = useMemo(() => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US'), [lang]);

  // Series detail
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

  const [searchParams, setSearchParams] = useSearchParams();
  const [expanded, setExpanded] = useState(false);
  const coverRef = React.useRef<HTMLButtonElement>(null);
  const boardRef = React.useRef<HTMLAnchorElement>(null);
  const detailId = React.useId();
  const bibleQuery = useQuery({
    queryKey: ['bible-work-cells', seriesId, 'all'],
    queryFn: () => bibleService.getBibleWorkCells(seriesId, false),
    enabled: Boolean(seriesId),
    staleTime: 30_000,
    select: (cells) =>
      cells
        .filter((cell) => cell.kind === 'GateBlock' && cell.chapterId)
        .sort((a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0)),
  });
  const blocked = bibleQuery.data ?? [];
  const tabs = [
    'progress',
    'bible',
    'insights',
    ...(isAiImageSeries(series?.aiImageLevel) ? ['ai-image'] : []),
  ].map((id) => ({
    id,
    label: t('producerOverview.details.' + id),
    count: id === 'bible' && blocked.length ? blocked.length : undefined,
    testId: 'series-detail-tab-' + id,
  }));
  const detail = tabs.find((tab) => tab.id === searchParams.get('detail'))?.id ?? 'progress';
  const changeDetail = (id: string) => {
    if (id === detail) return;
    const next = new URLSearchParams(searchParams);
    next.set('detail', id);
    setSearchParams(next, { preventScrollReset: true });
  };

  // Chapters list
  const {
    data: chapters = [],
    isPending: isPendingChapters,
    isError: isErrorChapters,
    refetch: refetchChapters,
  } = useQuery({
    queryKey: allChaptersQueryKey(seriesId),
    queryFn: () => fetchAllChapters(seriesId),
    enabled: Boolean(seriesId),
  });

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

  // Series Progress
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

  // Series Review Stats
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

  const sortedChapters = useMemo(
    () => [...overviewChapters].sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber),
    [overviewChapters],
  );
  const inProgressChapters = sortedChapters.filter((c) => c.phase !== 'published');
  const preProductionChapters = inProgressChapters.filter((c) => c.phase === 'preProduction');
  const stageProgressChapters = inProgressChapters.filter(
    (c) => c.phase === 'production' || c.phase === 'postProduction',
  );
  const [pickedStageChapterId, setPickedStageChapterId] = useState('');
  const targetChapter =
    stageProgressChapters.find((c) => c.chapter.id === pickedStageChapterId) ??
    selectPagesDoneChapter(overviewChapters);
  const remaining =
    stageLoads.length > 0 && (pickedStageChapterId === 'remaining' || !targetChapter);
  const loadStages =
    detail === 'progress' &&
    !!targetChapter &&
    !remaining &&
    !isPendingReviewStats &&
    !isErrorReviewStats &&
    !isErrorChapters;
  const latestPublished =
    !isPendingChapters && !isErrorChapters && !inProgressChapters.length
      ? sortedChapters[0]?.chapter
      : undefined;
  const readerQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'series', seriesId, 'readerStats'],
    queryFn: () => monetizationService.getReaderStats(workspaceId),
    enabled: Boolean(workspaceId && seriesId && latestPublished),
  });
  const reads = readerQuery.data?.series
    ?.find((s) => s.seriesId === seriesId)
    ?.chapters?.find((ch) => ch.chapterId === latestPublished?.id)?.views;

  // Task grid for target chapter
  const {
    data: taskGrid,
    isPending: isPendingTaskGrid,
    isError: isErrorTaskGrid,
    refetch: refetchTaskGrid,
  } = useQuery({
    queryKey: taskGridQueryKey(targetChapter?.chapter?.id ?? ''),
    queryFn: () => (targetChapter ? assignmentService.getTaskGrid(targetChapter.chapter.id) : null),
    enabled: loadStages,
  });

  // Pipeline stages for series (strict query like ReadTab)
  const {
    data: pipelineStages = [],
    isPending: isPendingPipelineStages,
    isError: isErrorPipelineStages,
    refetch: refetchPipelineStages,
  } = useQuery({
    queryKey: ['series', seriesId, 'pipelineStages', 'strict'],
    queryFn: () => pipelineService.fetchPipelineStages(seriesId),
    enabled: loadStages && !isPendingTaskGrid && !isErrorTaskGrid && !taskGrid?.stages?.length,
  });

  // KPI Calculations
  const attention = useMemo(
    () => computeAttentionKpis([progress], overviewChapters, new Date(renderTime)),
    [progress, overviewChapters, renderTime],
  );

  // Pipeline summary for target chapter
  const pipelineSummary = useMemo(() => {
    if (!loadStages || !targetChapter) return null;
    return buildPipelineSummary(
      taskGrid,
      taskGrid?.stages?.length ? taskGrid.stages : pipelineStages,
      targetChapter.phase,
      targetChapter.locked,
    );
  }, [loadStages, targetChapter, taskGrid, pipelineStages]);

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
      className={PROGRESS_ROW}
      data-testid={`stage-bar-${stg.id}`}
      label={
        <Pressable
          onClick={() => openStageGrid(chapterId, stg.id)}
          title={t('producerOverview.panels.openStageGrid', { stage: stg.name })}
          className='focus-ring max-w-full truncate rounded text-left hover:text-studio-ink hover:underline cursor-pointer'
        >
          {stg.name}
        </Pressable>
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

  const stats: StudioStat[] = [
    {
      id: 'overdue',
      label: tStudio('producerStudioOverview.kpi.overdue'),
      value: isErrorProgress ? '—' : isPendingProgress ? '…' : attention.overdueTasks,
      tone: 'danger',
      muted: !isPendingProgress && !isErrorProgress && attention.overdueTasks === 0,
      onActivate: () =>
        navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId, { flags: 'overdue' })),
      testId: 'kpi-overdue',
    },
    {
      id: 'review',
      label: tStudio('producerStudioOverview.kpi.waitingReview'),
      value: isErrorProgress ? '—' : isPendingProgress ? '…' : attention.waitingReview,
      tone: 'warning',
      muted: !isPendingProgress && !isErrorProgress && attention.waitingReview === 0,
      onActivate: () =>
        navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId, { statuses: 'review' })),
      testId: 'kpi-waiting-review',
    },
    {
      id: 'due-soon',
      label: tStudio('producerStudioOverview.kpi.dueSoon'),
      value: isErrorChapters ? '—' : isPendingChapters ? '…' : attention.dueSoon,
      muted: !isPendingChapters && !isErrorChapters && attention.dueSoon === 0,
      onActivate: () => navigate(buildStudioScheduleUrl(workspaceId, { seriesId })),
      testId: 'kpi-due-soon',
    },
    latestPublished
      ? {
          id: 'reads',
          label: t('producerOverview.kpi.reads', { number: latestPublished.chapterNumber }),
          value: readerQuery.isError
            ? '—'
            : readerQuery.isPending
              ? '…'
              : reads == null
                ? '—'
                : numberFmt.format(reads),
          onActivate: () =>
            navigate('/workspaces/' + workspaceId + '/series/' + seriesId + '/revenue'),
          testId: 'kpi-reads',
        }
      : {
          id: 'in-progress',
          label: t('producerOverview.kpi.inProgress'),
          value: isErrorChapters ? '—' : isPendingChapters ? '…' : inProgressChapters.length,
          onActivate: () => navigate(buildSeriesWorkBoardUrl(workspaceId, seriesId)),
          testId: 'kpi-in-progress',
        },
  ];
  const reviewError = isErrorReviewStats && (
    <InlineRetry
      block
      message={t('producerOverview.errors.loadReviewStatsFailed')}
      onRetry={() => void refetchReviewStats()}
    />
  );
  const loading = (
    <p className='py-3 text-studio-ink-muted' aria-busy='true'>
      …
    </p>
  );
  const renderProgress = () => {
    if (isErrorChapters)
      return (
        <InlineRetry
          block
          message={t('producerOverview.errors.loadChaptersFailed')}
          onRetry={() => void refetchChapters()}
        />
      );
    if (reviewError) return reviewError;
    if (isPendingChapters || isPendingReviewStats) return loading;
    if (!targetChapter) {
      if (!preProductionChapters.length && !remaining)
        return (
          <p className='text-studio-ink-muted'>
            {t('producerOverview.panels.noInProgressChapters')}
          </p>
        );
      return (
        <>
          {preProductionChapters.length > 0 && (
            <Panel flush title={t('producerOverview.panels.preProductionReady')}>
              {preProductionChapters.map(({ chapter }) => (
                <PreProductionRow
                  key={chapter.id}
                  chapter={chapter}
                  readiness={readinessMaps.readinessMap.get(chapter.id)}
                  failed={!!readinessMaps.readinessErrorMap.get(chapter.id)}
                  onRetry={readinessMaps.refetchFailed}
                  onNavigate={handleOpenPreChapter}
                />
              ))}
            </Panel>
          )}
          {remaining && <StageLoadChart stageLoads={stageLoads} />}
        </>
      );
    }
    return (
      <Panel
        flush
        headerClassName='flex-wrap [&>div]:max-w-full'
        title={
          remaining
            ? t('producerOverview.remaining')
            : t(
                targetChapter.pageCount > 0
                  ? 'producerOverview.panels.stageProgressNote'
                  : 'producerOverview.panels.stageProgressNoteNoPages',
                {
                  number: targetChapter.chapter.chapterNumber,
                  count: targetChapter.pageCount,
                },
              )
        }
        actions={
          stageProgressChapters.length > 1 || stageLoads.length > 0 ? (
            <select
              aria-label={t('producerOverview.panels.selectStageChapter')}
              value={remaining ? 'remaining' : targetChapter.chapter.id}
              onChange={(e) => setPickedStageChapterId(e.target.value)}
              data-testid='stage-progress-chapter-select'
              className='focus-ring max-w-full border border-studio-line-control bg-studio-paper-pure px-2 py-1.5 text-xs font-medium text-studio-ink cursor-pointer'
            >
              {stageProgressChapters.map((c) => (
                <option key={c.chapter.id} value={c.chapter.id}>
                  Ch.{c.chapter.chapterNumber}
                </option>
              ))}
              {stageLoads.length > 0 && (
                <option value='remaining'>{t('producerOverview.remaining')}</option>
              )}
            </select>
          ) : undefined
        }
      >
        {remaining ? (
          <StageLoadChart stageLoads={stageLoads} />
        ) : isErrorTaskGrid ? (
          <InlineRetry
            block
            message={t('producerOverview.errors.loadProgressFailed')}
            onRetry={() => void refetchTaskGrid()}
          />
        ) : isPendingTaskGrid ? (
          loading
        ) : isErrorPipelineStages && (!taskGrid?.stages || taskGrid.stages.length === 0) ? (
          <InlineRetry
            block
            message={t('producerOverview.panels.pipelineStagesError')}
            onRetry={() => void refetchPipelineStages()}
          />
        ) : isPendingPipelineStages && !taskGrid?.stages?.length ? (
          loading
        ) : pipelineSummary && pipelineSummary.allStages.length > 0 ? (
          <>
            <div className='pb-3'>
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
            <StageLegend className='flex-wrap mt-0 border-t-0' />
          </>
        ) : (
          <div className='text-xs text-studio-ink-subtle py-6 text-center'>
            {t('producerOverview.panels.noTasks', 'Chưa có việc')}
          </div>
        )}
      </Panel>
    );
  };

  return (
    <div
      className='min-w-0 space-y-5 px-7 pt-6 pb-10 text-xs max-md:p-4'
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

      <StudioStatStrip
        items={stats}
        aria-label={tStudio('overviewScope.producerSeries')}
        data-testid='overview-kpi-scope'
      />
      {isErrorProgress && (
        <InlineRetry
          block
          data-testid='kpi-progress-error'
          message={t('producerOverview.errors.loadProgressFailed')}
          onRetry={() => void refetchProgress()}
        />
      )}
      {isErrorChapters && (
        <InlineRetry
          block
          data-testid='kpi-chapters-error'
          message={t('producerOverview.errors.loadChaptersFailed')}
          onRetry={() => void refetchChapters()}
        />
      )}
      {latestPublished && readerQuery.isError && (
        <InlineRetry
          block
          data-testid='kpi-reads-error'
          message={t('producerOverview.errors.loadReaderStatsFailed')}
          onRetry={() => void readerQuery.refetch()}
        />
      )}
      <div className='grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]'>
        <Panel
          as='section'
          flush
          headingLevel='h2'
          title={t('producerOverview.chapters.title')}
          data-testid='panel-series-chapters'
          count={
            !isPendingChapters && !isErrorChapters
              ? numberFmt.format(overviewChapters.length)
              : undefined
          }
          headerClassName='min-h-12 flex-wrap'
          actions={
            <>
              <Button
                variant='primary'
                size='sm'
                disabled={isPendingChapters || isErrorChapters}
                onClick={() => setCreateChapterOpen(true)}
                data-testid='btn-create-chapter'
              >
                {t('producerOverview.createChapterBtn')}
              </Button>
              <Popover
                placement='bottom-end'
                aria-label={t('producerOverview.more')}
                className='rounded-none border border-studio-ink shadow-none'
                initialFocusRef={coverRef}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    (e.target === coverRef.current ? boardRef : coverRef).current?.focus();
                  }
                }}
                trigger={(props) => (
                  <Pressable
                    {...props}
                    className='focus-ring grid size-9 cursor-pointer place-items-center hover:bg-studio-hover'
                    aria-label={t('producerOverview.more')}
                    data-testid='series-chapter-menu'
                  >
                    <MoreVertical className='size-5' aria-hidden='true' />
                  </Pressable>
                )}
              >
                {({ close }) => (
                  <>
                    <Pressable
                      ref={coverRef}
                      className={MENU_ITEM}
                      data-testid='btn-change-cover'
                      onClick={() => {
                        close();
                        setCoverPickerOpen(true);
                      }}
                    >
                      {t(
                        series?.coverUrl || series?.avatarUrl
                          ? 'workspace.studioHub.series.menuChangeCover'
                          : 'workspace.studioHub.series.menuAddCover',
                      )}
                    </Pressable>
                    <Link
                      ref={boardRef}
                      className={MENU_ITEM}
                      to={buildSeriesWorkBoardUrl(workspaceId, seriesId)}
                      onClick={close}
                      data-testid='link-work-board'
                    >
                      {t('producerOverview.workBoard')}
                    </Link>
                  </>
                )}
              </Popover>
            </>
          }
        >
          {isErrorReviewStats && (
            <InlineRetry
              block
              className='mt-3'
              data-testid='table-review-stats-error'
              message={t('producerOverview.errors.loadReviewStatsFailed')}
              onRetry={() => void refetchReviewStats()}
            />
          )}
          {isErrorChapters ? (
            <InlineRetry
              block
              className='mt-3'
              message={t('producerOverview.errors.loadChaptersFailed')}
              onRetry={() => void refetchChapters()}
            />
          ) : isPendingChapters || (isPendingReviewStats && !isErrorReviewStats) ? (
            <Skeleton className='mt-3 h-64 w-full rounded-xl' />
          ) : overviewChapters.length === 0 ? (
            <EmptyState title={t('producerOverview.chapters.empty')} />
          ) : (
            <>
              <SeriesChapterTable
                workspaceId={workspaceId}
                seriesId={seriesId}
                chapters={expanded ? sortedChapters : sortedChapters.slice(0, CHAPTER_PREVIEW)}
                arcs={storyOutline?.arcs ?? []}
                readiness={readinessMaps.readinessMap}
                readinessErrors={readinessMaps.readinessErrorMap}
                onRetryReadiness={readinessMaps.refetchFailed}
                onArchive={(chapter) => void handleArchive(chapter)}
                now={renderTime}
              />

              {sortedChapters.length > CHAPTER_PREVIEW && (
                <Button
                  size='sm'
                  variant='ghost'
                  className='mt-3'
                  data-testid='chapters-show-all'
                  aria-expanded={expanded}
                  onClick={() => setExpanded((prev) => !prev)}
                >
                  {expanded
                    ? t('producerOverview.todos.showLess')
                    : t('producerOverview.todos.showAll', { count: sortedChapters.length })}
                </Button>
              )}
            </>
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
        </Panel>
        <div className='min-w-0 space-y-4 order-first lg:order-last [--studio-action:var(--studio-ink)] [--studio-action-hover:var(--studio-ink)] [--studio-accent-ink:var(--studio-paper-pure)]'>
          <AttentionPanel workspaceId={workspaceId} seriesId={seriesId} />
          <NeedsYouPanel
            primaryRowAction
            limit={3}
            headerClassName='min-h-12'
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
        </div>
      </div>
      <section className='min-w-0 space-y-3' aria-labelledby={detailId + '-heading'}>
        <h2 id={detailId + '-heading'} className='text-lg font-semibold text-studio-ink'>
          {t('producerOverview.details.title')}
        </h2>
        <Tabs
          idPrefix={detailId}
          items={tabs}
          value={detail}
          onChange={changeDetail}
          aria-label={t('producerOverview.details.title')}
          className='flex-wrap gap-x-2 v3:gap-x-4 v3:gap-y-0'
        />
        {tabs.map(({ id }) => (
          <div
            key={id}
            role='tabpanel'
            id={`${detailId}-panel-${id}`}
            aria-labelledby={`${detailId}-tab-${id}`}
            hidden={id !== detail}
            tabIndex={0}
            className='focus-ring min-w-0'
          >
            {id === detail &&
              (id === 'progress' ? (
                <div data-testid='panel-stage-or-readiness'>{renderProgress()}</div>
              ) : id === 'bible' ? (
                <>
                  {reviewError}
                  <SeriesBiblePanel
                    bibleUrl={buildBibleUrl(workspaceId, seriesId)}
                    stats={seriesReviewStats}
                    blocked={blocked}
                    statsError={isErrorReviewStats}
                    isPending={bibleQuery.isPending || isPendingReviewStats}
                    isError={bibleQuery.isError}
                    onRetry={() => void bibleQuery.refetch()}
                    onOpenChapter={handleOpenPreChapter}
                  />
                </>
              ) : id === 'insights' ? (
                reviewError ||
                (isPendingReviewStats ? (
                  loading
                ) : (
                  <SeriesInsightsPanel
                    stats={seriesReviewStats}
                    throughput={throughputData}
                    crReasons={crReasons}
                    originalLanguage={series?.originalLanguage}
                  />
                ))
              ) : (
                <AiImageUsagePanel className='space-y-4' scope='series' seriesId={seriesId} />
              ))}
          </div>
        ))}
      </section>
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
