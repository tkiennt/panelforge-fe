import React, { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  Plus,
  AlertCircle,
  Users,
  ChevronDown,
  ChevronRight,
  Eye,
  CheckCircle2,
  X,
} from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui';
import { CountChip } from '@/shared/ui/CountChip';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { ProgressRing } from '@/shared/ui/dashboard/ProgressRing';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { seriesService, type SeriesDto } from '@/services/series.service';
import {
  chapterService,
  type ChapterDto,
  type ChapterReadinessDto,
} from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService, type WorkspaceUsageDto } from '@/services/workspace.service';
import { computeProducerChaptersList, type ProducerChapterInfo } from '../lib/chapterProduction';
import {
  isChapterTrulyPublished,
  normalizeOverviewChapters,
  calculateOpenCrKpi,
} from '../lib/seriesOverview';
import {
  buildStudioTodos,
  calculateStudioTotals,
  countTaskGridStages,
  findSingleHighestFixChapter,
  type StudioTodoItem,
  type SeriesDataStatus,
  type ProductionChapterFixInfo,
  type TranslationFn,
} from '../lib/studioOverview';
import {
  SeriesFilterBar,
  type SeriesStatusFilter,
} from '@/shared/views/studio-overview/SeriesFilterBar';
import { SeriesOptionsMenu } from '@/shared/views/studio-overview/SeriesCardItem';
import { StudioUsageChips } from '@/shared/views/studio-overview/StudioUsageChips';
import { formatBytes, formatReadingDirection } from '@/shared/views/studio-overview/formatters';
import { useToast } from '@/shared/context/ToastContext';

export interface ProducerStudioOverviewProps {
  workspaceId: string;
  storageUsed?: number;
  storageQuota?: number;
  workspaceUsage?: WorkspaceUsageDto | null;
  isPendingUsage?: boolean;
  isErrorUsage?: boolean;
  onRetryUsage?: () => void;
  viewsBySeries?: Record<string, number>;
  canCreateSeries?: boolean;
  onCreateSeries: () => void;
  onOpenPipeline: (series: { id: string; title: string }) => void;
  onOpenPresets: (series: { id: string; title: string }) => void;
  onOpenMembers?: (series: { id: string; title: string }) => void;
  onPickCover: (series: { id: string; title: string }) => void;
  onClearCover: (seriesId: string) => void;
  onEditSeries: (series: SeriesDto) => void;
  onDeleteSeries: (series: SeriesDto) => void;
  onOpenSeries?: (seriesId: string) => void;
}

export const ProducerStudioOverview: React.FC<ProducerStudioOverviewProps> = ({
  workspaceId,
  storageUsed,
  storageQuota,
  workspaceUsage: initialUsage,
  isPendingUsage = false,
  isErrorUsage: initialErrorUsage,
  onRetryUsage,
  viewsBySeries,
  canCreateSeries = true,
  onCreateSeries,
  onOpenPipeline,
  onOpenPresets,
  onOpenMembers,
  onPickCover,
  onClearCover,
  onEditSeries,
  onDeleteSeries,
  onOpenSeries,
}) => {
  const { t, lang } = useTranslation('workspace');
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const handleOpen = (seriesId: string) => {
    if (onOpenSeries) {
      onOpenSeries(seriesId);
    } else {
      navigate(`/workspaces/${workspaceId}/series/${seriesId}/overview`);
    }
  };

  // User info for greeting
  const userName = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem('user') || '{}');
      return u.fullName || u.email?.split('@')[0] || '';
    } catch {
      return '';
    }
  }, []);

  // Filter & View Mode states for Series Library Section
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('ALL');
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<SeriesStatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'az' | 'za' | 'chapters'>('recent');
  const [resendingMemberId, setResendingMemberId] = useState<string | null>(null);
  const [showAllTodos, setShowAllTodos] = useState(false);

  // 1. Series List
  const {
    data: seriesList = [],
    isPending: isPendingSeriesList,
    isError: isErrorSeriesList,
    refetch: refetchSeriesList,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'seriesList'],
    queryFn: () => seriesService.fetchSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const seriesIds = useMemo(() => seriesList.map((s) => s.id), [seriesList]);

  // 2. Workspace Usage
  const { data: queryUsage = null, isError: isErrorUsageQuery } = useQuery({
    queryKey: ['workspace', workspaceId, 'usage'],
    queryFn: () => workspaceService.getWorkspaceUsage(workspaceId),
    enabled: Boolean(workspaceId) && initialUsage === undefined && !isPendingUsage,
  });

  const workspaceUsage = initialUsage !== undefined ? initialUsage : queryUsage;
  const isErrorUsage =
    initialErrorUsage !== undefined
      ? initialErrorUsage
      : initialUsage === undefined
        ? isErrorUsageQuery
        : false;

  // 3. Workspace Members
  const {
    data: members = [],
    isPending: isPendingMembers,
    isError: isErrorMembers,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 4a. Chapters for all series: P06 calls with (id, 1, 100)
  const chapterQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'chapters'],
      queryFn: () => chapterService.getChaptersBySeries(id, 1, 100),
      enabled: Boolean(id),
    })),
  });

  // 4b. Progress for all series
  const progressQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(id),
      enabled: Boolean(id),
    })),
  });

  // 4c. Review stats for all series
  const reviewStatsQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'reviewStats'],
      queryFn: () => assignmentService.getSeriesReviewStats(id),
      enabled: Boolean(id),
    })),
  });

  // Refetch all queries for errored series
  const refetchAllErrored = () => {
    if (isErrorSeriesList) void refetchSeriesList();
    if (isErrorMembers) void refetchMembers();
    if (isErrorUsage && onRetryUsage) onRetryUsage();
    for (let i = 0; i < seriesIds.length; i++) {
      if (chapterQueries[i]?.isError) void chapterQueries[i].refetch();
      if (progressQueries[i]?.isError) void progressQueries[i].refetch();
      if (reviewStatsQueries[i]?.isError) void reviewStatsQueries[i].refetch();
    }
    for (let i = 0; i < readinessQueries.length; i++) {
      if (readinessQueries[i]?.isError) void readinessQueries[i].refetch();
    }
    for (let i = 0; i < taskGridQueries.length; i++) {
      if (taskGridQueries[i]?.isError) void taskGridQueries[i].refetch();
    }
  };

  // Build computed chapters for each series
  const seriesDataMap = useMemo(() => {
    const map = new Map<
      string,
      {
        chapters: ProducerChapterInfo[];
        hasError: boolean;
        isPending: boolean;
        isChaptersPending: boolean;
        isChaptersError: boolean;
        isReviewPending: boolean;
        isReviewError: boolean;
        isProgressPending: boolean;
        isProgressError: boolean;
        hasIncompleteData: boolean;
        openCrCount: number | null;
        productionChapter: ProducerChapterInfo | null;
        readinessMap?: Map<string, ChapterReadinessDto | null>;
        readinessErrorMap?: Map<string, boolean>;
      }
    >();

    for (let i = 0; i < seriesIds.length; i++) {
      const sId = seriesIds[i];
      const cq = chapterQueries[i];
      const pq = progressQueries[i];
      const rq = reviewStatsQueries[i];

      const isChaptersPending = cq?.isPending || false;
      const isChaptersError = cq?.isError || false;
      const isReviewPending = rq?.isPending || false;
      const isReviewError = rq?.isError || false;
      const isProgressPending = pq?.isPending || false;
      const isProgressError = pq?.isError || false;

      // Extract rawChapters from PagedResult or array
      const rawChapters: ChapterDto[] =
        cq?.data &&
        typeof cq.data === 'object' &&
        'items' in cq.data &&
        Array.isArray((cq.data as { items: unknown }).items)
          ? (cq.data as { items: ChapterDto[] }).items
          : Array.isArray(cq?.data)
            ? cq.data
            : [];

      const totalCount: number =
        cq?.data &&
        typeof cq.data === 'object' &&
        'totalCount' in cq.data &&
        typeof (cq.data as { totalCount: unknown }).totalCount === 'number'
          ? (cq.data as { totalCount: number }).totalCount
          : rawChapters.length;

      const hasIncompleteData = totalCount > rawChapters.length;

      // Progress error does NOT break series card or series overview
      const hasError = isChaptersError || isReviewError;
      const isPending = isChaptersPending;

      const progressData = pq?.data?.chapters;
      const reviewData = rq?.data?.chapters;

      const computed = computeProducerChaptersList(rawChapters, progressData, reviewData);
      const overviewChaps = normalizeOverviewChapters(computed);

      const isReviewPendingOrError = isReviewPending || isReviewError;

      // Use calculateOpenCrKpi for each series
      let openCrCount: number | null = null;
      if (!isReviewPendingOrError) {
        const crKpi = calculateOpenCrKpi(overviewChaps);
        openCrCount = crKpi.openCount;
      }

      // If review stats has error or pending: don't choose production chapter for this series
      const prodChap = !isReviewPendingOrError
        ? overviewChaps.find((c) => c.phase === 'production') || null
        : null;

      map.set(sId, {
        chapters: overviewChaps,
        hasError,
        isPending,
        isChaptersPending,
        isChaptersError,
        isReviewPending,
        isReviewError,
        isProgressPending,
        isProgressError,
        hasIncompleteData,
        openCrCount,
        productionChapter: prodChap,
      });
    }

    return map;
  }, [seriesIds, chapterQueries, progressQueries, reviewStatsQueries]);

  // Production chapters across series for task grid queries
  const productionChapterTargets = useMemo(() => {
    const list: { seriesId: string; seriesTitle: string; chapter: ProducerChapterInfo }[] = [];
    for (const s of seriesList) {
      const data = seriesDataMap.get(s.id);
      if (data?.productionChapter) {
        list.push({
          seriesId: s.id,
          seriesTitle: s.title,
          chapter: data.productionChapter,
        });
      }
    }
    return list;
  }, [seriesList, seriesDataMap]);

  // TaskGrid queries for first production chapter of each series
  const taskGridQueries = useQueries({
    queries: productionChapterTargets.map((target) => ({
      queryKey: ['series', target.seriesId, 'chapters', target.chapter.chapter.id, 'taskGrid'],
      queryFn: () => assignmentService.getTaskGrid(target.chapter.chapter.id),
      enabled: Boolean(target.chapter.chapter.id),
    })),
  });

  // PreProduction chapters across series for readiness queries (deduplicated by chapterId)
  const preProductionChapterTargets = useMemo(() => {
    const map = new Map<string, { seriesId: string; chapterId: string }>();
    for (const s of seriesList) {
      const data = seriesDataMap.get(s.id);
      if (data?.chapters) {
        for (const c of data.chapters) {
          if (c.phase === 'preProduction' && !map.has(c.chapter.id)) {
            map.set(c.chapter.id, { seriesId: s.id, chapterId: c.chapter.id });
          }
        }
      }
    }
    return Array.from(map.values());
  }, [seriesList, seriesDataMap]);

  const readinessQueries = useQueries({
    queries: preProductionChapterTargets.map((target) => ({
      queryKey: ['chapter', target.chapterId, 'readiness'],
      queryFn: () => chapterService.getChapterReadiness(target.chapterId),
      enabled: Boolean(target.chapterId),
    })),
  });

  const readinessMap = useMemo(() => {
    const map = new Map<string, ChapterReadinessDto | null>();
    for (let i = 0; i < preProductionChapterTargets.length; i++) {
      const target = preProductionChapterTargets[i];
      const rq = readinessQueries[i];
      if (rq?.data) {
        map.set(target.chapterId, rq.data);
      }
    }
    return map;
  }, [preProductionChapterTargets, readinessQueries]);

  const readinessErrorMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (let i = 0; i < preProductionChapterTargets.length; i++) {
      const target = preProductionChapterTargets[i];
      const rq = readinessQueries[i];
      map.set(target.chapterId, rq?.isError || false);
    }
    return map;
  }, [preProductionChapterTargets, readinessQueries]);

  // Overdue assignments total across progressQueries
  const totalOverdueAssignments = useMemo(() => {
    let sum = 0;
    for (const pq of progressQueries) {
      if (pq.data?.chapters) {
        for (const ch of pq.data.chapters) {
          sum += ch.overdueAssignments ?? 0;
        }
      }
    }
    return sum;
  }, [progressQueries]);

  const overdueCrCount = useMemo(() => {
    if (progressQueries.some((pq) => pq.isPending || pq.isError)) return null;
    let sum: number | null = null;
    for (const pq of progressQueries) {
      for (const ch of pq.data?.chapters ?? []) {
        if (ch.overdueChangeRequests != null) sum = (sum ?? 0) + ch.overdueChangeRequests;
      }
    }
    return sum;
  }, [progressQueries]);

  const hasOverdueError = useMemo(() => {
    return progressQueries.some((pq) => pq.isError);
  }, [progressQueries]);

  // Calculate studio totals
  const seriesDataStatusList: SeriesDataStatus[] = useMemo(() => {
    return seriesList.map((s) => {
      const data = seriesDataMap.get(s.id);
      return {
        seriesId: s.id,
        hasError: data?.hasError || false,
        isPending: data?.isPending || false,
        hasIncompleteData: data?.hasIncompleteData || false,
        chapters: data?.chapters,
        openCrCount: data?.openCrCount,
      };
    });
  }, [seriesList, seriesDataMap]);

  const studioTotals = useMemo(
    () => calculateStudioTotals(seriesDataStatusList),
    [seriesDataStatusList],
  );

  const hasAnySeriesPending = useMemo(() => {
    return isPendingSeriesList || chapterQueries.some((q) => q.isPending);
  }, [isPendingSeriesList, chapterQueries]);

  const hasAnySeriesError = useMemo(() => {
    return isErrorSeriesList || seriesDataStatusList.some((s) => s.hasError || s.hasIncompleteData);
  }, [isErrorSeriesList, seriesDataStatusList]);

  // Build studio todos
  const todos: StudioTodoItem[] = useMemo(() => {
    const mapWithReadiness = new Map(seriesDataMap);
    for (const [sId, data] of mapWithReadiness) {
      mapWithReadiness.set(sId, {
        ...data,
        readinessMap,
        readinessErrorMap,
      });
    }

    const tBridge: TranslationFn = (key, opts, def) => {
      return (
        t as unknown as (k: string, o?: Record<string, string | number>, d?: string) => string
      )(key, opts, def || key);
    };

    return buildStudioTodos({
      workspaceId,
      seriesList,
      seriesDataMap: mapWithReadiness,
      totalOverdueAssignments,
      hasOverdueError,
      workspaceUsage,
      members,
      t: tBridge,
    });
  }, [
    workspaceId,
    seriesList,
    seriesDataMap,
    readinessMap,
    readinessErrorMap,
    totalOverdueAssignments,
    hasOverdueError,
    workspaceUsage,
    members,
    t,
  ]);

  // Todos loading / error states
  const hasTodosPending =
    hasAnySeriesPending || isPendingMembers || readinessQueries.some((q) => q.isPending);

  const hasTodosError =
    hasAnySeriesError ||
    isErrorMembers ||
    isErrorUsage ||
    hasOverdueError ||
    readinessQueries.some((q) => q.isError);

  // Status panel: Task grid fix counts & highest fix chapter
  const allGridsLoaded =
    !hasAnySeriesPending &&
    !hasAnySeriesError &&
    productionChapterTargets.length > 0 &&
    taskGridQueries.every((q) => !q.isPending && !q.isError);

  const fixChapterInfos: ProductionChapterFixInfo[] = useMemo(() => {
    return productionChapterTargets.map((target, idx) => {
      const tq = taskGridQueries[idx];
      const counts = countTaskGridStages(tq?.data);
      return {
        seriesId: target.seriesId,
        seriesTitle: target.seriesTitle,
        chapterNumber: target.chapter.chapter.chapterNumber,
        fixCount: counts.fix ?? 0,
      };
    });
  }, [productionChapterTargets, taskGridQueries]);

  const mostFixChapter = useMemo(() => {
    return findSingleHighestFixChapter(fixChapterInfos, allGridsLoaded);
  }, [fixChapterInfos, allGridsLoaded]);

  // Filtering and sorting series list for the library section
  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    seriesList.forEach((s) => {
      if (s.genre) set.add(s.genre);
    });
    return Array.from(set);
  }, [seriesList]);

  const totalChapters = useMemo(() => {
    return seriesList.reduce((acc, s) => acc + (s.chaptersCount || 0), 0);
  }, [seriesList]);

  const statusCounts = useMemo(() => {
    const counts = { all: seriesList.length, inProd: 0, preProd: 0, completed: 0 };
    seriesList.forEach((s) => {
      if (s.isCompleted) counts.completed++;
      else if ((s.chaptersCount ?? 0) > 0) counts.inProd++;
      else counts.preProd++;
    });
    return counts;
  }, [seriesList]);

  const isFiltering =
    Boolean(searchQuery) ||
    genreFilter !== 'ALL' ||
    directionFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const handleClearFilters = () => {
    setSearchQuery('');
    setGenreFilter('ALL');
    setDirectionFilter('ALL');
    setStatusFilter('ALL');
  };

  const filteredAndSortedSeries = useMemo(() => {
    let result = [...seriesList];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.synopsis?.toLowerCase().includes(q) ||
          s.genre?.toLowerCase().includes(q),
      );
    }

    if (genreFilter !== 'ALL') {
      result = result.filter((s) => s.genre === genreFilter);
    }

    if (directionFilter !== 'ALL') {
      const want = { RTL: 'rtl', LTR: 'ltr', VERTICAL: 'vertical' }[directionFilter];
      result = result.filter((s) => formatReadingDirection(s.readingDirection).type === want);
    }

    if (statusFilter !== 'ALL') {
      result = result.filter((s) => {
        if (statusFilter === 'COMPLETED') return Boolean(s.isCompleted);
        if (s.isCompleted) return false;
        const hasChapters = (s.chaptersCount ?? 0) > 0;
        return statusFilter === 'IN_PROD' ? hasChapters : !hasChapters;
      });
    }

    result.sort((a, b) => {
      if (sortBy === 'az') return a.title.localeCompare(b.title);
      if (sortBy === 'za') return b.title.localeCompare(a.title);
      if (sortBy === 'chapters') return (b.chaptersCount ?? 0) - (a.chaptersCount ?? 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return result;
  }, [seriesList, searchQuery, genreFilter, directionFilter, statusFilter, sortBy]);

  // Handle Resend Invitation
  const handleResendInvite = async (memberId?: string) => {
    if (!memberId) return;

    setResendingMemberId(memberId);
    try {
      await workspaceService.resendInvitation(workspaceId, memberId);
      toast.success(
        t('producerStudioOverview.todos.inviteSuccess', undefined, 'Đã gửi lại lời mời'),
      );
      void refetchMembers();
      void queryClient.invalidateQueries({
        queryKey: ['workspace', workspaceId, 'members'],
      });
    } catch (err: unknown) {
      const anyErr = err as { response?: { data?: { detail?: string } }; message?: string };
      const msg =
        anyErr?.response?.data?.detail ||
        anyErr?.message ||
        t('producerStudioOverview.todos.inviteError', undefined, 'Không thể gửi lại lời mời');
      toast.danger(msg);
    } finally {
      setResendingMemberId(null);
    }
  };

  const numberFmt = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const dayMonthFmt = useMemo(
    () => new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' }),
    [lang],
  );
  const [today] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  });

  const openLabel = t('workspace.library.open.default');
  const retryLabel = t('producerStudioOverview.kpi.retry');

  const kpiValue = (count: number | null) =>
    isErrorSeriesList || hasAnySeriesError
      ? '—'
      : hasAnySeriesPending
        ? '…'
        : count != null
          ? numberFmt.format(count)
          : '—';

  const kpiError = isErrorSeriesList ? (
    <InlineRetry
      message={t('producerStudioOverview.kpi.seriesListError')}
      retryLabel={retryLabel}
      onRetry={() => void refetchSeriesList()}
    />
  ) : studioTotals.missingSeriesCount > 0 ? (
    <InlineRetry
      message={t('producerStudioOverview.kpi.missingData', {
        count: studioTotals.missingSeriesCount,
      })}
      retryLabel={retryLabel}
      onRetry={refetchAllErrored}
    />
  ) : null;

  const totalsReady = !hasAnySeriesPending && kpiError === null;
  const phaseCounts: [number, number, number] = [
    studioTotals.preProductionCount ?? 0,
    studioTotals.productionCount ?? 0,
    studioTotals.postProductionCount ?? 0,
  ];

  const storageMeter = workspaceUsage?.storage;
  const storageUnlimited = storageMeter
    ? storageMeter.isUnlimited
    : storageQuota !== undefined && storageQuota <= 0;
  const storageUsedBytes = storageMeter?.used ?? storageUsed;
  const storageQuotaBytes = storageMeter?.quota ?? storageQuota;
  const storagePercent =
    !storageUnlimited && storageUsedBytes !== undefined && storageQuotaBytes
      ? (storageMeter?.percentUsed ?? (storageUsedBytes / storageQuotaBytes) * 100)
      : null;
  const hasStorageSource = storageMeter !== undefined || storageUsed !== undefined;
  const storageTone =
    storagePercent !== null && storagePercent >= 95
      ? 'bad'
      : storagePercent !== null && storagePercent >= 80
        ? 'warn'
        : 'brand';

  const subtitleParts = t('producerStudioOverview.header.subtitle', {
    count: '\u0000',
  }).split('\u0000');

  const visibleTodos = showAllTodos ? todos : todos.slice(0, TODO_LIMIT);

  return (
    <div className='space-y-5 text-xs' data-testid='producer-studio-overview'>
      <PageHeader
        title={
          userName
            ? t('producerStudioOverview.header.greeting', { name: userName })
            : t('producerStudioOverview.header.defaultTitle')
        }
        description={
          hasTodosPending && todos.length === 0 ? (
            '…'
          ) : hasTodosError && todos.length === 0 ? (
            t('producerStudioOverview.header.subtitleError')
          ) : todos.length > 0 ? (
            <>
              {subtitleParts[0]}
              <strong className='font-bold text-stone-900 dark:text-stone-100 tabular-nums'>
                {numberFmt.format(todos.length)}
              </strong>
              {subtitleParts[1]}
            </>
          ) : (
            t('producerStudioOverview.header.subtitleEmpty')
          )
        }
        actions={
          canCreateSeries ? (
            <Button
              variant='primary'
              size='sm'
              onClick={onCreateSeries}
              data-testid='btn-create-series'
            >
              {t('producerStudioOverview.header.newSeriesBtn')}
            </Button>
          ) : undefined
        }
      />

      <KpiRow>
        <KpiCard
          data-testid='kpi-in-progress-studio'
          label={t('producerStudioOverview.kpi.inProgress')}
          value={kpiValue(studioTotals.inProgressCount)}
          subLine={
            kpiError ??
            (totalsReady && studioTotals.inProgressCount != null
              ? t('producerStudioOverview.kpi.inProgressSub', {
                  pre: phaseCounts[0],
                  prod: phaseCounts[1],
                  post: phaseCounts[2],
                })
              : undefined)
          }
          footer={
            totalsReady && (studioTotals.inProgressCount ?? 0) > 0 ? (
              <PhaseBar phases={phaseCounts} mode='counts' />
            ) : undefined
          }
        />

        <KpiCard
          data-testid='kpi-open-cr-studio'
          label={t('producerStudioOverview.kpi.openCr')}
          value={kpiValue(studioTotals.openCrCount)}
          subLine={
            kpiError ??
            (totalsReady && overdueCrCount !== null && overdueCrCount > 0 ? (
              <span className='inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-medium'>
                <span className={`size-2 rounded-full ${toneTokens.bad.dot}`} aria-hidden='true' />
                {t('producerStudioOverview.kpi.openCrOverdue', {
                  count: numberFmt.format(overdueCrCount),
                })}
              </span>
            ) : undefined)
          }
        />

        {(hasStorageSource || isPendingUsage || isErrorUsage) && (
          <KpiCard
            data-testid='kpi-storage-studio'
            label={t('producerStudioOverview.kpi.storage')}
            value={
              isErrorUsage
                ? '—'
                : isPendingUsage && !storageMeter
                  ? '…'
                  : storagePercent !== null
                    ? `${numberFmt.format(Math.round(storagePercent))}%`
                    : formatBytes(storageUsedBytes)
            }
            visual={
              !isErrorUsage && storagePercent !== null ? (
                <ProgressRing
                  value={storagePercent}
                  tone={storageTone}
                  label={t('producerStudioOverview.kpi.storage')}
                />
              ) : undefined
            }
            subLine={
              isErrorUsage ? (
                onRetryUsage ? (
                  <InlineRetry
                    message={t('producerStudioOverview.kpi.storageError')}
                    retryLabel={retryLabel}
                    onRetry={onRetryUsage}
                  />
                ) : (
                  t('producerStudioOverview.kpi.storageError')
                )
              ) : isPendingUsage && !storageMeter ? undefined : storageUnlimited ? (
                t('producerStudioOverview.kpi.storageUnlimited')
              ) : (
                t('producerStudioOverview.kpi.storageUsed', {
                  used: formatBytes(storageUsedBytes),
                  quota: formatBytes(storageQuotaBytes),
                })
              )
            }
          />
        )}
      </KpiRow>

      <div className='grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'>
        <Panel
          data-testid='panel-todos'
          className='lg:col-span-8'
          title={t('producerStudioOverview.todos.panelTitle')}
          note={t('producerStudioOverview.todos.panelNote')}
          actions={
            todos.length > 0 ? (
              <CountChip className='tabular-nums'>{numberFmt.format(todos.length)}</CountChip>
            ) : undefined
          }
        >
          {hasTodosPending && todos.length === 0 ? (
            <div className='space-y-2' aria-busy='true'>
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className='h-10 rounded-lg bg-stone-100 dark:bg-stone-800 animate-pulse'
                />
              ))}
            </div>
          ) : hasTodosError && todos.length === 0 ? (
            <InlineRetry
              message={t('producerStudioOverview.todos.loadError')}
              retryLabel={retryLabel}
              onRetry={refetchAllErrored}
              block
            />
          ) : todos.length === 0 ? (
            <p className='flex items-center gap-2 py-2 text-emerald-700 dark:text-emerald-300 font-medium'>
              <CheckCircle2 className='size-4 shrink-0' aria-hidden='true' />
              {t('producerStudioOverview.todos.empty')}
            </p>
          ) : (
            <div>
              {hasTodosError && (
                <div className='mb-2 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2'>
                  <span>{t('producerStudioOverview.todos.partialWarning')}</span>
                  <button
                    type='button'
                    onClick={refetchAllErrored}
                    className='focus-ring underline font-medium cursor-pointer'
                  >
                    {retryLabel}
                  </button>
                </div>
              )}
              <ul className='divide-y divide-stone-100 dark:divide-stone-800'>
                {visibleTodos.map((todo) => {
                  const isLockedResending =
                    todo.action === 'resend-invite' && resendingMemberId === todo.memberId;
                  const readinessFailed =
                    todo.kind === 'start-production' &&
                    todo.description.includes(t('producerStudioOverview.todos.readinessError'));

                  const handleAction = () => {
                    if (todo.action === 'resend-invite') {
                      void handleResendInvite(todo.memberId);
                    } else if (todo.targetUrl) {
                      navigate(todo.targetUrl);
                    }
                  };

                  return (
                    <li
                      key={todo.id}
                      data-testid={`todo-item-${todo.id}`}
                      data-severity={todo.severity}
                      className='flex items-center gap-3 py-2 first:pt-0 last:pb-0'
                    >
                      <span
                        className={`size-2.5 rounded-full shrink-0 ${TODO_DOT[todo.severity]}`}
                        aria-hidden='true'
                      />
                      <div className='min-w-0 flex-1'>
                        <div className='font-semibold text-stone-900 dark:text-stone-100 truncate'>
                          {todo.title}
                        </div>
                        <div className='text-stone-500 dark:text-stone-400 truncate'>
                          <span>{todo.description}</span>
                          {readinessFailed && (
                            <button
                              type='button'
                              onClick={() => {
                                const idx = preProductionChapterTargets.findIndex(
                                  (pt) => pt.chapterId === todo.chapterId,
                                );
                                if (idx >= 0) void readinessQueries[idx]?.refetch();
                              }}
                              className='focus-ring underline text-rose-700 hover:text-rose-800 cursor-pointer ml-1.5 font-medium'
                            >
                              {retryLabel}
                            </button>
                          )}
                        </div>
                      </div>
                      {todo.buttonText && (
                        <Button
                          size='sm'
                          variant={todo.severity === 'bad' ? 'primary' : 'secondary'}
                          disabled={isLockedResending}
                          onClick={handleAction}
                          className='shrink-0'
                        >
                          {todo.buttonText}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {todos.length > TODO_LIMIT && (
                <button
                  type='button'
                  onClick={() => setShowAllTodos((v) => !v)}
                  aria-expanded={showAllTodos}
                  data-testid='todos-toggle-all'
                  className='focus-ring mt-2 inline-flex items-center gap-1 rounded-sm font-semibold text-accent-dark hover:underline cursor-pointer'
                >
                  {showAllTodos
                    ? t('producerStudioOverview.todos.showLess')
                    : t('producerStudioOverview.todos.viewAll', {
                        count: numberFmt.format(todos.length),
                      })}
                  <ChevronDown
                    className={`size-3.5 transition-transform ${showAllTodos ? 'rotate-180' : ''}`}
                    aria-hidden='true'
                  />
                </button>
              )}
            </div>
          )}
        </Panel>

        <Panel
          data-testid='panel-work-status'
          className='lg:col-span-4'
          title={t('producerStudioOverview.status.panelTitle')}
          note={t('producerStudioOverview.status.panelNote')}
        >
          {isPendingSeriesList ? (
            <div className='space-y-2' aria-busy='true'>
              {[0, 1].map((n) => (
                <div key={n} className='h-4 rounded bg-stone-100 dark:bg-stone-800 animate-pulse' />
              ))}
            </div>
          ) : isErrorSeriesList ? (
            <InlineRetry
              message={t('producerStudioOverview.status.loadError')}
              retryLabel={retryLabel}
              onRetry={() => void refetchSeriesList()}
              block
            />
          ) : seriesList.length === 0 ? (
            <p className='py-2 text-stone-500'>{t('producerStudioOverview.series.empty')}</p>
          ) : (
            <div className='space-y-2'>
              {seriesList.map((s) => {
                const data = seriesDataMap.get(s.id);
                const targetIdx = productionChapterTargets.findIndex((pt) => pt.seriesId === s.id);
                const tq = targetIdx >= 0 ? taskGridQueries[targetIdx] : null;

                const statusRow = (content: React.ReactNode) => (
                  <div
                    key={s.id}
                    className='grid grid-cols-[110px_1fr_auto] max-md:grid-cols-[80px_1fr_auto] items-center gap-2.5 py-0.5'
                  >
                    <span
                      className='truncate font-medium text-stone-700 dark:text-stone-300'
                      title={s.title}
                    >
                      {s.title}
                    </span>
                    {content}
                  </div>
                );

                if (data?.isPending || data?.isReviewPending || tq?.isPending) {
                  return statusRow(
                    <>
                      <span className='h-3.5 rounded bg-stone-100 dark:bg-stone-800 animate-pulse' />
                      <span className='text-stone-500'>…</span>
                    </>,
                  );
                }

                if (data?.hasError || data?.isReviewError || tq?.isError) {
                  return statusRow(
                    <>
                      <span className='text-rose-700 dark:text-rose-300'>
                        {t('producerStudioOverview.status.gridError')}
                      </span>
                      <button
                        type='button'
                        onClick={() => {
                          if (tq?.isError) {
                            void tq.refetch();
                            return;
                          }
                          const idx = seriesIds.indexOf(s.id);
                          if (idx < 0) return;
                          if (chapterQueries[idx]?.isError) void chapterQueries[idx].refetch();
                          if (progressQueries[idx]?.isError) void progressQueries[idx].refetch();
                          if (reviewStatsQueries[idx]?.isError)
                            void reviewStatsQueries[idx].refetch();
                        }}
                        className='focus-ring underline text-rose-700 hover:text-rose-800 cursor-pointer font-medium'
                      >
                        {retryLabel}
                      </button>
                    </>,
                  );
                }

                if (!data?.productionChapter) {
                  return statusRow(
                    <>
                      <span className='text-stone-500 italic truncate'>
                        {t('producerStudioOverview.status.noProdChapter')}
                      </span>
                      <span className='text-stone-500'>—</span>
                    </>,
                  );
                }

                return (
                  <StageStackBar
                    key={s.id}
                    label={s.title}
                    stages={countTaskGridStages(tq?.data)}
                  />
                );
              })}

              <StageLegend />

              {mostFixChapter && (
                <p data-testid='most-fix-note' className='text-stone-600 dark:text-stone-400'>
                  {t('producerStudioOverview.status.mostFix', {
                    series: mostFixChapter.seriesTitle,
                    chapter: mostFixChapter.chapterNumber,
                  })}
                </p>
              )}
            </div>
          )}
        </Panel>
      </div>

      <section className='space-y-3 pt-1' aria-labelledby='studio-series-heading'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <h2
              id='studio-series-heading'
              className='text-base font-bold text-stone-900 dark:text-stone-100'
            >
              {t('producerStudioOverview.series.sectionTitle')}
            </h2>
            <CountChip className='tabular-nums'>
              {t('workspace.studioHub.series.metaContent', {
                series: numberFmt.format(seriesList.length),
                chapters: numberFmt.format(totalChapters),
              })}
            </CountChip>
            <Link
              to={`/workspaces/${workspaceId}/members`}
              data-testid='studio-hub-members-link'
              className='focus-ring inline-flex items-center gap-1 rounded-sm font-semibold text-stone-600 hover:text-accent-dark transition-studio tabular-nums'
            >
              <Users className='size-3.5 shrink-0 text-stone-400' aria-hidden='true' />
              <span>
                {t('workspace.studioHub.series.metaMembers', {
                  members: numberFmt.format(members.length),
                })}
              </span>
              <ChevronRight className='size-3.5 shrink-0 text-stone-400' aria-hidden='true' />
            </Link>
          </div>
          <StudioUsageChips
            usage={workspaceUsage}
            translationHref={`/workspaces/${workspaceId}/settings#translation-quota`}
          />
        </div>

        <SeriesFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onClearSearch={() => setSearchQuery('')}
          genreFilter={genreFilter}
          onGenreFilterChange={setGenreFilter}
          availableGenres={availableGenres}
          directionFilter={directionFilter}
          onDirectionFilterChange={setDirectionFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          statusCounts={statusCounts}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          isFiltering={isFiltering}
          onClearFilters={handleClearFilters}
        />

        {isPendingSeriesList ? (
          <Card className='divide-y divide-stone-100 dark:divide-stone-800' aria-busy='true'>
            {[0, 1, 2].map((n) => (
              <div key={n} className='flex items-center gap-3 px-4 py-3 animate-pulse'>
                <span className='size-2.5 rounded-full bg-stone-200 dark:bg-stone-700' />
                <span className='h-3.5 w-40 rounded bg-stone-200 dark:bg-stone-700' />
                <span className='h-2 w-24 rounded bg-stone-100 dark:bg-stone-800' />
              </div>
            ))}
          </Card>
        ) : isErrorSeriesList ? (
          <div className='p-4 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3'>
            <span>{t('producerStudioOverview.kpi.seriesListError')}</span>
            <Button variant='danger' size='sm' onClick={() => void refetchSeriesList()}>
              {retryLabel}
            </Button>
          </div>
        ) : seriesList.length === 0 ? (
          <div
            className='p-6 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 flex flex-col sm:flex-row items-center gap-4 justify-between'
            data-testid='series-empty-card'
          >
            <div className='flex-1 space-y-1 text-left'>
              <h3 className='font-serif text-lg font-bold text-stone-900 dark:text-stone-100'>
                {t('workspace.seriesShelf.emptyTitle')}
              </h3>
              <p className='text-sm text-stone-600 dark:text-stone-400 max-w-xl'>
                {t('workspace.seriesShelf.emptyDesc')}
              </p>
            </div>
            {canCreateSeries && (
              <Button
                variant='primary'
                onClick={onCreateSeries}
                data-testid='btn-create-series-now'
              >
                <Plus className='size-4 mr-1.5' aria-hidden='true' />
                <span>{t('workspace.seriesShelf.createNow')}</span>
              </Button>
            )}
          </div>
        ) : filteredAndSortedSeries.length === 0 ? (
          <Card className='border-dashed p-4'>
            <div className='flex flex-col sm:flex-row items-center justify-between gap-3'>
              <div className='flex-1'>
                <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100'>
                  {t('workspace.seriesShelf.noMatchTitle')}
                </h3>
                <p className='text-stone-600 dark:text-stone-400'>
                  {t('workspace.seriesShelf.noMatchDesc')}
                </p>
              </div>
              <Button variant='secondary' size='sm' onClick={handleClearFilters}>
                <X className='size-3.5 mr-1' aria-hidden='true' />
                <span>{t('workspace.seriesShelf.clearAllFilters')}</span>
              </Button>
            </div>
          </Card>
        ) : (
          <Card className='divide-y divide-stone-100 dark:divide-stone-800'>
            {filteredAndSortedSeries.map((s) => {
              const sData = seriesDataMap.get(s.id);
              const chapters = sData?.chapters || [];
              const isChaptersPending = sData?.isChaptersPending || false;
              const isChaptersError = sData?.isChaptersError || false;
              const actChapters = chapters.filter((c) => !isChapterTrulyPublished(c.chapter));
              const currentChapter =
                actChapters.find((c) => c.phase === 'production') || actChapters[0];
              const dueTimes = actChapters
                .map((c) => (c.targetReleaseDate ? new Date(c.targetReleaseDate).getTime() : NaN))
                .filter((v) => !Number.isNaN(v));
              const nearestDue = dueTimes.length > 0 ? Math.min(...dueTimes) : null;
              const isDueOverdue = nearestDue !== null && nearestDue < today;

              const isCompleted = Boolean(s.isCompleted);
              const isPreProd = !isCompleted && (s.chaptersCount ?? 0) === 0;
              const statusLabel = isCompleted
                ? t('workspace.studioHub.series.statusCompleted')
                : isPreProd
                  ? t('workspace.studioHub.series.statusPreProd')
                  : t('workspace.studioHub.series.statusInProd');
              const formatLabel = s.format
                ? t(`producerStudioOverview.formats.${s.format.toLowerCase()}`, s.format)
                : null;
              const views = viewsBySeries?.[s.id];
              const openCr = sData?.openCrCount ?? null;
              const colorToken = getSeriesToken(s.id, seriesIds);

              return (
                <div
                  key={s.id}
                  role='article'
                  aria-label={s.title}
                  data-status={isCompleted ? 'completed' : isPreProd ? 'pre-prod' : 'in-prod'}
                  data-testid={`series-card-${s.id}`}
                  className='flex flex-wrap md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_6.5rem_7rem_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors'
                >
                  <div className='flex items-center gap-2.5 min-w-0 basis-full md:basis-auto'>
                    <span
                      className={`size-2.5 rounded-full shrink-0 ${colorToken.bgClass}`}
                      aria-hidden='true'
                    />
                    <div className='min-w-0'>
                      <button
                        type='button'
                        onClick={() => handleOpen(s.id)}
                        title={`${openLabel}: ${s.title}`}
                        data-testid={`series-title-btn-${s.id}`}
                        className='focus-ring block max-w-full truncate rounded-sm text-left font-serif text-sm font-bold text-stone-900 dark:text-stone-100 hover:text-accent-dark transition-colors cursor-pointer'
                      >
                        {s.title}
                      </button>
                      <div className='flex items-center gap-1.5 text-stone-500 dark:text-stone-400 truncate'>
                        <span>{statusLabel}</span>
                        {formatLabel && (
                          <>
                            <span aria-hidden='true'>·</span>
                            <span>{formatLabel}</span>
                          </>
                        )}
                        {views !== undefined && views > 0 && (
                          <span
                            className='inline-flex items-center gap-1 tabular-nums'
                            data-testid={`series-views-${s.id}`}
                          >
                            <span aria-hidden='true'>·</span>
                            <Eye className='size-3.5 text-stone-400' aria-hidden='true' />
                            {t('workspace.studioHub.series.viewsCount', {
                              views: numberFmt.format(views),
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className='min-w-0 w-32 md:w-auto'>
                    {isChaptersPending ? (
                      <span className='block h-2 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse' />
                    ) : !isChaptersError && !sData?.isProgressError && currentChapter?.prog ? (
                      <div className='flex items-center gap-2'>
                        <span className='shrink-0 text-stone-500 tabular-nums'>
                          {t('producerStudioOverview.series.chapterShort', {
                            number: currentChapter.chapter.chapterNumber,
                          })}
                        </span>
                        <PhaseBar phases={currentChapter.prog} />
                      </div>
                    ) : (
                      <span className='text-stone-500'>—</span>
                    )}
                  </div>

                  <span className='text-stone-600 dark:text-stone-300 tabular-nums'>
                    {isChaptersPending
                      ? '…'
                      : isChaptersError
                        ? '—'
                        : t('producerStudioOverview.series.activeCount', {
                            count: numberFmt.format(actChapters.length),
                          })}
                  </span>

                  <span
                    className={`tabular-nums ${
                      isDueOverdue
                        ? 'text-rose-700 dark:text-rose-300 font-semibold'
                        : 'text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {isChaptersPending
                      ? '…'
                      : nearestDue !== null
                        ? t('producerStudioOverview.series.due', {
                            date: dayMonthFmt.format(new Date(nearestDue)),
                          })
                        : t('producerStudioOverview.series.noDue')}
                  </span>

                  <span className='tabular-nums'>
                    {openCr === null ? (
                      <span className='text-stone-500'>—</span>
                    ) : openCr > 0 ? (
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${toneTokens.bad.chip}`}
                      >
                        {t('producerStudioOverview.series.openCr', {
                          count: numberFmt.format(openCr),
                        })}
                      </span>
                    ) : (
                      <span className='text-stone-500'>
                        {t('producerStudioOverview.series.noOpenCr')}
                      </span>
                    )}
                  </span>

                  <div className='ml-auto md:ml-0' data-testid={`series-menu-${s.id}`}>
                    <SeriesOptionsMenu
                      series={s}
                      onOpenPipeline={onOpenPipeline}
                      onOpenPresets={onOpenPresets}
                      onOpenMembers={onOpenMembers}
                      onPickCover={onPickCover}
                      onClearCover={onClearCover}
                      onEditSeries={onEditSeries}
                      onDeleteSeries={onDeleteSeries}
                    />
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </section>
    </div>
  );
};

const TODO_LIMIT = 8;

const TODO_DOT: Record<StudioTodoItem['severity'], string> = {
  bad: toneTokens.bad.dot,
  warn: toneTokens.warn.dot,
  todo: toneTokens.doing.dot,
};

const InlineRetry: React.FC<{
  message: string;
  retryLabel: string;
  onRetry: () => void;
  block?: boolean;
}> = ({ message, retryLabel, onRetry, block = false }) => (
  <span
    role='alert'
    className={`flex items-center gap-1.5 text-xs font-normal text-rose-700 dark:text-rose-300 ${
      block ? 'justify-between py-2' : ''
    }`}
  >
    <span className='inline-flex items-center gap-1 min-w-0'>
      <AlertCircle className='size-3.5 shrink-0' aria-hidden='true' />
      <span className='truncate'>{message}</span>
    </span>
    <button
      type='button'
      onClick={onRetry}
      className='focus-ring underline hover:text-rose-800 cursor-pointer font-medium shrink-0'
    >
      {retryLabel}
    </button>
  </span>
);
