import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { cn } from '@/lib/utils';
import React, { useState, useMemo } from 'react';
import { chapterReadinessQueryKey, taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  Plus,
  X,
} from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Badge, Card, EmptyState, Skeleton } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { CountChip } from '@/shared/ui/CountChip';
import { SummaryBand, type SummaryBandItem } from '@/shared/ui/dashboard/SummaryBand';
import { StackedBarChart } from '@/shared/ui/dashboard/StackedBarChart';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { formatCurrency } from '@/lib/format';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import {
  chapterService,
  type ChapterDto,
  type ChapterReadinessDto,
} from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService, type WorkspaceUsageDto } from '@/services/workspace.service';
import { studioRevenueService } from '@/services/studioRevenue.service';
import { computeProducerChaptersList, type ProducerChapterInfo } from '../lib/chapterProduction';
import {
  isChapterTrulyPublished,
  normalizeOverviewChapters,
  calculateOpenCrKpi,
} from '../lib/seriesOverview';
import {
  buildStudioTodos,
  buildStudioSeriesRisks,
  calculateStudioTotals,
  countTaskGridStages,
  computeAttentionKpis,
  sumStageCounts,
  findSingleHighestFixChapter,
  type StudioTodoItem,
  type SeriesDataStatus,
  type ProductionChapterFixInfo,
  type TranslationFn,
} from '../lib/studioOverview';
import {
  SeriesFilterBar,
  type SeriesStatusFilter,
  type SeriesViewMode,
} from '@/shared/views/studio-overview/SeriesFilterBar';
import { SeriesOptionsMenu } from '@/shared/views/studio-overview/SeriesOptionsMenu';
import { StudioUsageChips } from '@/shared/views/studio-overview/StudioUsageChips';
import { formatReadingDirection } from '@/shared/views/studio-overview/formatters';
import { useToast } from '@/shared/context/ToastContext';
import {
  buildSeriesOverviewUrl,
  buildStudioBoardUrl,
  buildStudioScheduleUrl,
} from '@/app/routePaths';
import { parseScheduleDate } from '@/shared/lib/schedule';
import { formatWorkDeadline, workDeadlineBucket } from '@/shared/lib/workDisplay';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import {
  SeriesCompactList,
  SeriesCompactListSkeleton,
  type SeriesCompactRow,
} from '@/shared/features/series-list/SeriesCompactList';
import { NeedsYouPanel, type NeedsYouItem } from '@/shared/features/needs-you/NeedsYouPanel';
import { StudioDashboardTables } from '../components/StudioDashboardTables';
import { StudioDeadlinesPanel, type StudioDeadline } from '../components/StudioDeadlinesPanel';
import { StudioRecentActivity } from '../components/StudioRecentActivity';

const SERIES_VIEW_STORAGE_KEY = 'pf.studioSeriesView';
/** Số thẻ Series hiện trước khi bấm xem tất cả. */
const SERIES_PREVIEW = 6;

export interface ProducerStudioOverviewProps {
  notice?: React.ReactNode;
  workspaceId: string;
  workspaceName?: string | null;
  workspaceUsage?: WorkspaceUsageDto | null;
  isPendingUsage?: boolean;
  isErrorUsage?: boolean;
  onRetryUsage?: () => void;
  viewsBySeries?: Record<string, number>;
  canCreateSeries?: boolean;
  onCreateSeries: () => void;
  onOpenMembers?: (series: { id: string; title: string }) => void;
  onPickCover: (series: { id: string; title: string }) => void;
  onClearCover: (seriesId: string) => void;
  onEditSeries: (series: SeriesDto) => void;
  onDeleteSeries: (series: SeriesDto) => void;
  onOpenSeries?: (seriesId: string) => void;
}

const CHART_PHASES = ['preProduction', 'production', 'postProduction', 'published'] as const;

export const ProducerStudioOverview: React.FC<ProducerStudioOverviewProps> = ({
  notice,
  workspaceId,
  workspaceName,
  workspaceUsage: initialUsage,
  isPendingUsage = false,
  isErrorUsage: initialErrorUsage,
  onRetryUsage,
  viewsBySeries,
  canCreateSeries = true,
  onCreateSeries,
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
      navigate(buildSeriesOverviewUrl(workspaceId, seriesId));
    }
  };

  // Filter & View Mode states for Series Library Section
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('ALL');
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<SeriesStatusFilter>('ALL');
  const [showAllSeries, setShowAllSeries] = useState(false);
  const [progressTab, setProgressTab] = useState<'stages' | 'series'>('stages');
  const [sortBy, setSortBy] = useState<'recent' | 'az' | 'za' | 'chapters'>('recent');
  const [resendingMemberId, setResendingMemberId] = useState<string | null>(null);
  // Mặc định là thẻ bìa; nhớ lựa chọn của người dùng, dùng chung khoá với thư viện series.
  const [seriesViewMode, setSeriesViewMode] = useState<SeriesViewMode>(() => {
    try {
      return localStorage.getItem(SERIES_VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const handleSeriesViewMode = (mode: SeriesViewMode) => {
    setSeriesViewMode(mode);
    try {
      localStorage.setItem(SERIES_VIEW_STORAGE_KEY, mode);
    } catch {
      /* localStorage có thể bị chặn: chỉ nhớ trong phiên */
    }
  };

  // 1. Series List
  const {
    data: seriesList = [],
    isPending: isPendingSeriesList,
    isError: isErrorSeriesList,
    errorUpdateCount: seriesListErrorCount,
    refetch: refetchSeriesList,
  } = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId),
    queryFn: () => seriesService.fetchSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // A refetch with no data drops back to pending; once a query has failed, keep its error widget
  // mounted through the retry so the countdown, backoff and attempt dots carry on.
  const seriesListFailed = isErrorSeriesList || (isPendingSeriesList && seriesListErrorCount > 0);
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

  // Cùng query key với màn Doanh thu (1 tháng) để dùng lại cache khi Producer mở màn đó.
  const revenueQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'revenue', 'monthly', 6],
    queryFn: () => studioRevenueService.getStudioRevenueMonthly(workspaceId, 6),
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

  // Every production chapter, not only the first: a series' open work is often spread over chapters.
  const productionChapterTargets = useMemo(() => {
    const list: { seriesId: string; seriesTitle: string; chapter: ProducerChapterInfo }[] = [];
    for (const s of seriesList) {
      const data = seriesDataMap.get(s.id);
      if (!data?.productionChapter) continue;
      for (const chapter of data.chapters) {
        if (chapter.phase !== 'production') continue;
        list.push({ seriesId: s.id, seriesTitle: s.title, chapter });
      }
    }
    return list;
  }, [seriesList, seriesDataMap]);

  const taskGridQueries = useQueries({
    queries: productionChapterTargets.map((target) => ({
      queryKey: taskGridQueryKey(target.chapter.chapter.id),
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
      queryKey: chapterReadinessQueryKey(target.chapterId),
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
      result = result.filter(
        (s) => formatReadingDirection(s.readingDirection, s.readerLayout).type === want,
      );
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
      return (
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
      );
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
  const [now] = useState(() => new Date());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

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

  const attention = useMemo(
    () =>
      computeAttentionKpis(
        progressQueries.map((q) => q.data),
        [...seriesDataMap.values()].flatMap((d) => d.chapters),
      ),
    [progressQueries, seriesDataMap],
  );
  const progressReady = !progressQueries.some((q) => q.isPending || q.isError);
  const attentionValue = (count: number) =>
    hasOverdueError ? '—' : progressReady ? numberFmt.format(count) : '…';

  const seriesById = new Map(seriesList.map((s) => [s.id, s]));
  const seriesRisks = buildStudioSeriesRisks(
    seriesList.map((series, index) => ({
      seriesId: series.id,
      title: series.title,
      chapters: seriesDataMap.get(series.id)?.chapters,
      progress: progressQueries[index]?.data,
    })),
    now,
  );
  const riskLoading = hasAnySeriesPending || progressQueries.some((query) => query.isPending);
  const riskError =
    isErrorSeriesList || hasOverdueError || chapterQueries.some((query) => query.isError);
  const riskIncomplete = seriesDataStatusList.some((series) => series.hasIncompleteData);
  const seriesRows: SeriesCompactRow[] = filteredAndSortedSeries.map((s) => {
    const sData = seriesDataMap.get(s.id);
    const chapters = sData?.chapters || [];
    const isChaptersPending = sData?.isChaptersPending || false;
    const isChaptersError = sData?.isChaptersError || false;
    const actChapters = chapters.filter((c) => !isChapterTrulyPublished(c.chapter));
    const currentChapter = actChapters.find((c) => c.phase === 'production') || actChapters[0];
    const dueTimes = actChapters
      .map((c) => parseScheduleDate(c.targetReleaseDate)?.getTime())
      .filter((v): v is number => v !== undefined);
    const nearestDue = dueTimes.length > 0 ? Math.min(...dueTimes) : null;
    const isCompleted = Boolean(s.isCompleted);
    const isPreProd = !isCompleted && (s.chaptersCount ?? 0) === 0;
    return {
      id: s.id,
      title: s.title,
      coverUrl: s.bannerUrl || s.coverUrl || s.avatarUrl || null,
      originAuthor: s.originAuthorName ?? null,
      colorClass: getSeriesToken(s.id, seriesIds).bgClass,
      status: isCompleted ? 'completed' : isPreProd ? 'pre-prod' : 'in-prod',
      statusLabel: isCompleted
        ? t('workspace.studioHub.series.statusCompleted')
        : isPreProd
          ? t('workspace.studioHub.series.statusPreProd')
          : t('workspace.studioHub.series.statusInProd'),
      formatLabel: s.format
        ? t(`producerStudioOverview.formats.${s.format.toLowerCase()}`, s.format)
        : null,
      views: viewsBySeries?.[s.id],
      isPending: isChaptersPending,
      isError: isChaptersError,
      currentChapter:
        !isChaptersError && !sData?.isProgressError && currentChapter?.prog
          ? { chapterNumber: currentChapter.chapter.chapterNumber, prog: currentChapter.prog }
          : null,
      activeCount: actChapters.length,
      chapterCount: s.chaptersCount,
      updatedAt: s.updatedAt || s.createdAt,
      nearestDue,
      isDueOverdue: nearestDue !== null && nearestDue < today,
      openCr: sData?.openCrCount ?? null,
    };
  });

  const visibleSeriesRows =
    showAllSeries || isFiltering ? seriesRows : seriesRows.slice(0, SERIES_PREVIEW);

  const deadlines: StudioDeadline[] = seriesList
    .flatMap((s) =>
      (seriesDataMap.get(s.id)?.chapters ?? []).flatMap((c) => {
        if (isChapterTrulyPublished(c.chapter)) return [];
        const due = parseScheduleDate(c.targetReleaseDate);
        const bucket = workDeadlineBucket(c.targetReleaseDate, now);
        if (!due || (bucket !== 'overdue' && bucket !== 'soon')) return [];
        return [
          {
            seriesId: s.id,
            seriesTitle: s.title,
            chapterId: c.chapter.id,
            chapterNumber: c.chapter.chapterNumber,
            phaseLabel: t(
              phaseTokens[c.phase].shortLabelKey,
              phaseTokens[c.phase].defaultShortLabel,
            ),
            due,
            overdue: bucket === 'overdue',
          },
        ];
      }),
    )
    .sort((a, b) => a.due.getTime() - b.due.getTime());

  const studioIsQuiet =
    !hasTodosPending &&
    !hasTodosError &&
    todos.length === 0 &&
    !isPendingSeriesList &&
    !isErrorSeriesList &&
    seriesList.length > 0 &&
    seriesList.every((s) => {
      const d = seriesDataMap.get(s.id);
      return (
        d !== undefined &&
        !d.isPending &&
        !d.hasError &&
        !d.isReviewPending &&
        !d.isReviewError &&
        !d.productionChapter
      );
    });

  const todoItems: NeedsYouItem[] = todos.map((todo) => ({
    id: todo.id,
    severity: todo.severity === 'todo' ? 'info' : todo.severity,
    title: todo.title,
    description: todo.description,
    actionLabel: todo.buttonText || undefined,
    href: todo.targetUrl,
    onClick:
      todo.action === 'resend-invite' ? () => void handleResendInvite(todo.memberId) : undefined,
    actionDisabled: todo.action === 'resend-invite' && resendingMemberId === todo.memberId,
    onRetryDescription: todo.readinessFailed
      ? () => {
          const idx = preProductionChapterTargets.findIndex(
            (pt) => pt.chapterId === todo.chapterId,
          );
          if (idx >= 0) void readinessQueries[idx]?.refetch();
        }
      : undefined,
  }));

  const monthRevenue = revenueQuery.data?.seriesBreakdown.reduce(
    (sum, row) => sum + (row.monthlyAmounts[row.monthlyAmounts.length - 1] ?? 0),
    0,
  );
  const progressCountsReady = progressReady && !hasOverdueError;
  const revenueByMonth =
    revenueQuery.data?.months.map((month, i) => ({
      month,
      value: revenueQuery.data.seriesBreakdown.reduce(
        (sum, row) => sum + (row.monthlyAmounts[i] ?? 0),
        0,
      ),
    })) ?? [];
  const openMeter = (value: number) =>
    progressCountsReady && attention.openTasks > 0
      ? {
          value,
          max: attention.openTasks,
          label: t('producerStudioOverview.band.ofOpen', {
            value: numberFmt.format(value),
            max: numberFmt.format(attention.openTasks),
          }),
        }
      : undefined;

  // Chương mỗi bộ, xếp chồng theo đúng giai đoạn và màu của thanh giai đoạn ở khối chính.
  // Theo bộ lọc bộ truyện của trang (tìm kiếm, thể loại, chiều đọc, trạng thái, sắp xếp).
  const chaptersBySeries = filteredAndSortedSeries
    .map((series) => {
      const chapters = seriesDataMap.get(series.id)?.chapters ?? [];
      const count = (phase: (typeof CHART_PHASES)[number]) =>
        chapters.filter((c) => c.phase === phase).length;
      return {
        // Trục X chỉ đủ ~10 ký tự mỗi cột; tên đầy đủ nằm ở thư viện bộ truyện bên dưới.
        label: series.title.length > 10 ? `${series.title.slice(0, 9).trimEnd()}…` : series.title,
        values: Object.fromEntries(CHART_PHASES.map((phase) => [phase, count(phase)])),
      };
    })
    .filter((row) => Object.values(row.values).some((v) => v > 0));
  const chaptersChartPending = hasAnySeriesPending;
  const chaptersChartError = isErrorSeriesList || chapterQueries.some((q) => q.isError);

  const summaryItems: SummaryBandItem[] = [
    {
      id: 'overdue',
      icon: <AlertTriangle aria-hidden='true' />,
      label: t('producerStudioOverview.kpi.overdue'),
      value: attentionValue(attention.overdueTasks),
      hint:
        progressCountsReady && attention.overdueCr > 0
          ? t('producerStudioOverview.kpi.overdueCr', {
              count: numberFmt.format(attention.overdueCr),
            })
          : undefined,
      tone: 'danger',
      meter: openMeter(attention.overdueTasks),
      muted: progressCountsReady && attention.overdueTasks === 0 && attention.overdueCr === 0,
      onActivate: () => navigate(buildStudioBoardUrl(workspaceId, { flags: 'overdue' })),
      testId: 'kpi-overdue-studio',
    },
    {
      id: 'review',
      icon: <ClipboardCheck aria-hidden='true' />,
      label: t('producerStudioOverview.kpi.waitingReview'),
      value: attentionValue(attention.waitingReview),
      tone: 'warning',
      meter: openMeter(attention.waitingReview),
      muted: progressCountsReady && attention.waitingReview === 0,
      onActivate: () => navigate(buildStudioBoardUrl(workspaceId, { statuses: 'review' })),
      testId: 'kpi-waiting-review-studio',
    },
    {
      id: 'due-soon',
      icon: <CalendarClock aria-hidden='true' />,
      label: t('producerStudioOverview.kpi.dueSoon'),
      value: kpiValue(attention.dueSoon),
      hint:
        totalsReady && attention.noDue > 0
          ? t('producerStudioOverview.kpi.noDue', { count: numberFmt.format(attention.noDue) })
          : undefined,
      tone: 'default',
      meter:
        totalsReady && attention.activeChapters > 0
          ? {
              value: attention.dueSoon,
              max: attention.activeChapters,
              label: t('producerStudioOverview.band.ofActiveChapters', {
                value: numberFmt.format(attention.dueSoon),
                max: numberFmt.format(attention.activeChapters),
              }),
            }
          : undefined,
      muted: totalsReady && attention.dueSoon === 0 && attention.noDue === 0,
      onActivate: () => navigate(buildStudioScheduleUrl(workspaceId)),
      testId: 'kpi-due-soon-studio',
    },
    {
      id: 'revenue',
      icon: <Coins aria-hidden='true' />,
      label: t('producerStudioOverview.band.revenue'),
      value: revenueQuery.isError
        ? '—'
        : monthRevenue == null
          ? '…'
          : formatCurrency(monthRevenue, 'VND', lang),
      hint: monthRevenue != null ? t('producerStudioOverview.band.toDate') : undefined,
      tone: 'default',
      visual:
        revenueByMonth.length > 1 && revenueByMonth.some((m) => m.value > 0) ? (
          <MiniBars
            tone='ok'
            height={28}
            label={t('producerStudioOverview.band.revenueTrend')}
            data={revenueByMonth.map((m) => ({
              value: m.value,
              title: `${m.month}: ${formatCurrency(m.value, 'VND', lang)}`,
            }))}
          />
        ) : undefined,
      muted: monthRevenue === 0,
      onActivate: () => navigate(`/workspaces/${workspaceId}/revenue`),
      testId: 'kpi-revenue-studio',
    },
  ];

  return (
    <div className='space-y-5 text-xs' data-testid='producer-studio-overview'>
      <PageHeader
        eyebrow={t('producerStudioOverview.header.eyebrow')}
        title={workspaceName || t('producerStudioOverview.header.defaultTitle')}
        description={
          <span className='inline-flex flex-wrap items-center gap-x-2 tabular-nums'>
            {seriesListFailed
              ? '—'
              : isPendingSeriesList
                ? '…'
                : t('workspace.studioHub.series.metaContent', {
                    series: numberFmt.format(seriesList.length),
                    chapters: numberFmt.format(totalChapters),
                  })}
            <span aria-hidden='true'>·</span>
            <Link
              to={`/workspaces/${workspaceId}/members`}
              data-testid='studio-hub-members-link'
              className='focus-ring rounded-sm font-semibold text-studio-accent-text hover:underline'
            >
              {t('workspace.studioHub.series.metaMembers', {
                members: isPendingMembers
                  ? '…'
                  : isErrorMembers
                    ? '—'
                    : numberFmt.format(members.length),
              })}
            </Link>
          </span>
        }
      />
      {notice}

      {studioIsQuiet && (
        <p
          data-testid='studio-quiet-strip'
          className='flex items-center gap-2 rounded-xl border border-studio-success/40 bg-studio-mint-soft px-4 py-2.5 text-xs font-medium text-studio-success'
        >
          <CheckCircle2 className='size-4 shrink-0' aria-hidden='true' />
          {t('producerStudioOverview.status.quietStrip')}
        </p>
      )}

      <div className='grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_350px]'>
        <section className='min-w-0 space-y-3' aria-labelledby='studio-series-heading'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h2 id='studio-series-heading' className='text-lg font-semibold text-studio-ink'>
              {t('producerStudioOverview.series.heading', {
                count: numberFmt.format(seriesList.length),
              })}
            </h2>
            {canCreateSeries && (
              <Button variant='primary' onClick={onCreateSeries} data-testid='btn-create-series'>
                {t('producerStudioOverview.header.newSeriesBtn')}
              </Button>
            )}
          </div>

          <SeriesFilterBar
            sticky={false}
            viewMode={seriesViewMode}
            onViewModeChange={handleSeriesViewMode}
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

          {isPendingSeriesList && !seriesListFailed ? (
            <SeriesCompactListSkeleton variant={seriesViewMode} />
          ) : seriesListFailed ? (
            <Card>
              <DashboardErrorState
                title={t('producerStudioOverview.kpi.seriesListError')}
                onRetry={() => refetchSeriesList({ throwOnError: true })}
              />
            </Card>
          ) : seriesList.length === 0 ? (
            <EmptyState
              data-testid='series-empty-card'
              icon={<BookOpen aria-hidden='true' />}
              title={t('workspace.seriesShelf.emptyTitle')}
              description={t('workspace.seriesShelf.emptyDesc')}
              action={
                canCreateSeries ? (
                  <Button
                    variant='primary'
                    leadingIcon={<Plus aria-hidden='true' />}
                    data-testid='btn-create-series-now'
                    onClick={onCreateSeries}
                  >
                    {t('workspace.seriesShelf.createNow')}
                  </Button>
                ) : undefined
              }
            />
          ) : filteredAndSortedSeries.length === 0 ? (
            <Card className='border-dashed p-4'>
              <div className='flex flex-col sm:flex-row items-center justify-between gap-3'>
                <div className='flex-1'>
                  <h3 className='text-sm font-bold text-studio-ink'>
                    {t('workspace.seriesShelf.noMatchTitle')}
                  </h3>
                  <p className='text-studio-ink-muted'>{t('workspace.seriesShelf.noMatchDesc')}</p>
                </div>
                <Button variant='secondary' size='sm' onClick={handleClearFilters}>
                  <X className='size-3.5 mr-1' aria-hidden='true' />
                  <span>{t('workspace.seriesShelf.clearAllFilters')}</span>
                </Button>
              </div>
            </Card>
          ) : (
            <SeriesCompactList
              rows={visibleSeriesRows}
              variant={seriesViewMode}
              onOpen={handleOpen}
              renderMenu={(seriesId) => {
                const s = seriesById.get(seriesId);
                return s ? (
                  <SeriesOptionsMenu
                    series={s}
                    onOpenMembers={onOpenMembers}
                    onPickCover={onPickCover}
                    onClearCover={onClearCover}
                    onEditSeries={onEditSeries}
                    onDeleteSeries={onDeleteSeries}
                  />
                ) : null;
              }}
            />
          )}
          {seriesRows.length > SERIES_PREVIEW && !isFiltering && (
            <Button
              variant='ghost'
              size='sm'
              aria-expanded={showAllSeries}
              onClick={() => setShowAllSeries((prev) => !prev)}
              data-testid='series-show-all'
            >
              {showAllSeries
                ? t('producerStudioOverview.series.showLess')
                : t('producerStudioOverview.series.showAll', {
                    count: numberFmt.format(seriesRows.length),
                  })}
            </Button>
          )}
        </section>
        <div className='min-w-0 space-y-4'>
          {!studioIsQuiet && (
            <NeedsYouPanel
              items={todoItems}
              isLoading={hasTodosPending}
              error={hasTodosError ? { onRetry: refetchAllErrored } : null}
              labels={{
                title: t('producerStudioOverview.todos.panelTitle'),
                empty: t('producerStudioOverview.todos.empty'),
                showAll: t('producerStudioOverview.todos.viewAll', {
                  count: numberFmt.format(todos.length),
                }),
                showLess: t('producerStudioOverview.todos.showLess'),
                loadError: t('producerStudioOverview.todos.loadError'),
                partialError: t('producerStudioOverview.todos.partialWarning'),
                retry: retryLabel,
              }}
              emphasis
              limit={3}
              testIds={{
                panel: 'panel-todos',
                item: (id) => `todo-item-${id}`,
                toggle: 'todos-toggle-all',
              }}
            />
          )}
          <StudioDeadlinesPanel
            workspaceId={workspaceId}
            deadlines={deadlines}
            loading={hasAnySeriesPending}
          />
        </div>
      </div>

      <SummaryBand
        aria-label={t('producerStudioOverview.band.label')}
        variant='tinted'
        items={summaryItems}
        data-testid='overview-kpi-scope'
      />

      <div className='grid grid-cols-1 items-start gap-5 lg:grid-cols-12'>
        <Panel
          data-testid='panel-work-status'
          className='lg:col-span-7'
          headerClassName='flex-wrap'
          title={t('producerStudioOverview.progress.title')}
          actions={
            <div className='flex flex-wrap items-center gap-3'>
              <SegTabs
                aria-label={t('producerStudioOverview.progress.tabsAria')}
                value={progressTab}
                onChange={(id) => setProgressTab(id as 'stages' | 'series')}
                items={[
                  {
                    id: 'stages',
                    label: t('producerStudioOverview.progress.tabStages'),
                    testId: 'progress-tab-stages',
                  },
                  {
                    id: 'series',
                    label: t('producerStudioOverview.chaptersChart.title'),
                    testId: 'progress-tab-series',
                  },
                ]}
              />
              <Link
                to={buildStudioBoardUrl(workspaceId)}
                className='focus-ring rounded-sm text-xs font-semibold text-accent-dark hover:underline'
              >
                {t('producerStudioOverview.progress.boardLink')}
              </Link>
            </div>
          }
          headline={
            totalsReady && studioTotals.inProgressCount != null
              ? t('producerStudioOverview.progress.headline', {
                  count: numberFmt.format(studioTotals.inProgressCount),
                })
              : kpiValue(studioTotals.inProgressCount)
          }
          headlineNote={
            kpiError ??
            (totalsReady && studioTotals.inProgressCount != null
              ? t('producerStudioOverview.kpi.inProgressSub', {
                  pre: phaseCounts[0],
                  prod: phaseCounts[1],
                  post: phaseCounts[2],
                })
              : undefined)
          }
        >
          {totalsReady && (studioTotals.inProgressCount ?? 0) > 0 && (
            <PhaseBar phases={phaseCounts} mode='counts' className='mb-4 max-w-sm' />
          )}
          {progressTab === 'series' ? (
            <div data-testid='studio-chapters-chart'>
              {chaptersChartError ? (
                <InlineRetry
                  message={t('producerStudioOverview.status.loadError')}
                  retryLabel={retryLabel}
                  onRetry={refetchAllErrored}
                  block
                />
              ) : chaptersBySeries.length === 0 ? (
                <p className='py-2 text-studio-ink-muted'>
                  {t('producerStudioOverview.chaptersChart.empty')}
                </p>
              ) : (
                <>
                  {/* Dưới ~520px SVG co lại làm chữ trục nhỏ hơn 12px: giữ kích thước và cuộn trong panel. */}
                  <div className='overflow-x-auto'>
                    <StackedBarChart
                      className='min-w-[520px] max-w-[720px]'
                      data={chaptersBySeries}
                      series={CHART_PHASES.map((phase) => ({
                        key: phase,
                        label: t(
                          phaseTokens[phase].shortLabelKey,
                          phaseTokens[phase].defaultShortLabel,
                        ),
                        className: phaseTokens[phase].fill,
                      }))}
                      showGridlines
                      height={200}
                    />
                  </div>
                  <div className='mt-2 flex flex-wrap items-center gap-3 text-xs text-studio-ink-muted'>
                    {CHART_PHASES.map((phase) => (
                      <span key={phase} className='inline-flex items-center gap-1.5'>
                        <span
                          aria-hidden='true'
                          className={cn('size-2.5 rounded-xs', phaseTokens[phase].dot)}
                        />
                        {t(phaseTokens[phase].shortLabelKey, phaseTokens[phase].defaultShortLabel)}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : isPendingSeriesList ? (
            <div className='space-y-2' aria-busy='true'>
              {[0, 1].map((n) => (
                <Skeleton key={n} className='h-4 rounded' />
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
            <p className='py-2 text-studio-ink-subtle'>
              {t('producerStudioOverview.series.empty')}
            </p>
          ) : (
            <div className='space-y-2'>
              {seriesList.map((s) => {
                const data = seriesDataMap.get(s.id);
                const seriesGrids = taskGridQueries.filter(
                  (_, i) => productionChapterTargets[i]?.seriesId === s.id,
                );
                const tq = {
                  isPending: seriesGrids.some((q) => q.isPending),
                  isError: seriesGrids.some((q) => q.isError),
                  refetch: () =>
                    Promise.all(seriesGrids.filter((q) => q.isError).map((q) => q.refetch())),
                };

                const statusRow = (content: React.ReactNode) => (
                  <div
                    key={s.id}
                    className='grid grid-cols-[110px_1fr_auto] max-md:grid-cols-[80px_1fr_auto] items-center gap-2.5 py-0.5'
                  >
                    <span className='truncate font-medium text-studio-ink-muted' title={s.title}>
                      {s.title}
                    </span>
                    {content}
                  </div>
                );

                if (data?.isPending || data?.isReviewPending || tq?.isPending) {
                  return statusRow(
                    <>
                      <Skeleton className='h-3.5 rounded' />
                      <span className='text-studio-ink-subtle'>…</span>
                    </>,
                  );
                }

                if (data?.hasError || data?.isReviewError || tq?.isError) {
                  return statusRow(
                    <>
                      <span className='text-studio-danger'>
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
                        className='focus-ring underline text-studio-danger hover:text-studio-danger cursor-pointer font-medium'
                      >
                        {retryLabel}
                      </button>
                    </>,
                  );
                }

                if (!data?.productionChapter) {
                  return statusRow(
                    <>
                      <span className='text-studio-ink-subtle italic truncate'>
                        {t('producerStudioOverview.status.noProdChapter')}
                      </span>
                      <span className='text-studio-ink-subtle'>—</span>
                    </>,
                  );
                }

                return (
                  <StageStackBar
                    key={s.id}
                    label={s.title}
                    stages={sumStageCounts(seriesGrids.map((q) => countTaskGridStages(q.data)))}
                  />
                );
              })}

              <StageLegend />

              {mostFixChapter && (
                <p data-testid='most-fix-note' className='text-studio-ink-muted'>
                  {t('producerStudioOverview.status.mostFix', {
                    series: mostFixChapter.seriesTitle,
                    chapter: mostFixChapter.chapterNumber,
                  })}
                </p>
              )}
            </div>
          )}
        </Panel>

        <div className='min-w-0 lg:col-span-5'>
          <StudioRecentActivity workspaceId={workspaceId} members={members} />
        </div>
      </div>

      <section
        aria-label={t('producerStudioOverview.band.detailZone')}
        className='grid grid-cols-1 items-start gap-5 lg:grid-cols-2'
      >
        <Panel
          title={t('producerStudioOverview.risks.title')}
          count={riskLoading || riskError || riskIncomplete ? undefined : seriesRisks.length}
          loading={riskLoading && seriesRisks.length === 0}
          data-testid='studio-series-risks'
        >
          {riskError && (
            <InlineRetry
              message={t('producerStudioOverview.risks.loadError')}
              retryLabel={retryLabel}
              onRetry={refetchAllErrored}
              block
            />
          )}
          {riskIncomplete && (
            <p className='py-2 text-studio-ink-muted'>
              {t('producerStudioOverview.risks.incomplete')}
            </p>
          )}
          {seriesRisks.length > 0 ? (
            <ul className='divide-y divide-studio-line-soft'>
              {seriesRisks.map((risk) => {
                const dangerParts: string[] = [];
                if (risk.overdueChapters > 0) {
                  dangerParts.push(
                    t('producerStudioOverview.risks.overdueChapters', {
                      count: risk.overdueChapters,
                    }),
                  );
                }
                if (risk.overdueTasks > 0) {
                  dangerParts.push(
                    t('producerStudioOverview.risks.overdueTasks', {
                      count: risk.overdueTasks,
                    }),
                  );
                }
                if (risk.overdueChanges > 0) {
                  dangerParts.push(
                    t('producerStudioOverview.kpi.overdueCr', {
                      count: risk.overdueChanges,
                    }),
                  );
                }
                const [primaryDanger, ...restDanger] = dangerParts;
                const extraParts = [
                  ...restDanger,
                  ...(risk.dueSoon > 0
                    ? [t('producerStudioOverview.risks.dueSoon', { count: risk.dueSoon })]
                    : []),
                ];

                return (
                  <li
                    key={risk.seriesId}
                    className='flex flex-wrap items-center justify-between gap-2 py-2.5'
                  >
                    <div className='min-w-0 space-y-1'>
                      <Link
                        to={buildSeriesOverviewUrl(workspaceId, risk.seriesId)}
                        className='focus-ring rounded-sm text-sm font-semibold text-studio-ink hover:underline'
                      >
                        {risk.title}
                      </Link>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        {primaryDanger && (
                          <Badge size='sm' tone='danger'>
                            {primaryDanger}
                          </Badge>
                        )}
                        {extraParts.length > 0 && (
                          <span className='text-xs text-studio-ink-muted'>
                            {extraParts.join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>
                    {Number.isFinite(risk.earliest) && (
                      <time
                        dateTime={new Date(risk.earliest).toISOString()}
                        className='tabular-nums text-studio-ink-muted'
                      >
                        {formatWorkDeadline(new Date(risk.earliest), lang)}
                      </time>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : !riskLoading && !riskError && !riskIncomplete ? (
            <p className='py-2 text-studio-ink-muted'>{t('producerStudioOverview.risks.empty')}</p>
          ) : null}
        </Panel>

        <Panel
          title={t('producerStudioOverview.resources.title')}
          actions={
            <Link
              to={`/workspaces/${workspaceId}/settings#translation-quota`}
              className='focus-ring rounded-sm text-xs font-semibold text-accent-dark hover:underline'
            >
              {t('producerStudioOverview.resources.settingsLink')}
            </Link>
          }
          data-testid='studio-resources'
        >
          {isErrorUsage ? (
            <p className='py-2 text-studio-ink-muted'>
              {t('producerStudioOverview.kpi.storageError')}
            </p>
          ) : workspaceUsage ? (
            <StudioUsageChips usage={workspaceUsage} />
          ) : (
            <Skeleton className='h-6 rounded' />
          )}
        </Panel>
      </section>

      {seriesList.length > 0 && (
        <StudioDashboardTables workspaceId={workspaceId} seriesList={seriesList} />
      )}
    </div>
  );
};
