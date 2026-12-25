import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { cn } from '@/lib/utils';
import React, { useState, useMemo } from 'react';
import { chapterReadinessQueryKey, taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { BookOpen, X } from 'lucide-react';
import { useTabListKeyboard } from '@/shared/ui/useTabListKeyboard';
import { StudioStatStrip, type StudioStat } from '../components/StudioStatStrip';
import { Button } from '@/shared/ui/Button';
import { Card, EmptyState, Skeleton } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard/DashboardErrorState';
import { Panel } from '@/shared/ui/dashboard/Panel';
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
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import {
  isChapterTrulyPublished,
  normalizeOverviewChapters,
  calculateOpenCrKpi,
} from '../lib/seriesOverview';
import {
  buildStudioTodos,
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
import { workDeadlineBucket } from '@/shared/lib/workDisplay';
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
  onOpenAuditModal?: () => void;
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

const DETAIL_TABS = ['progress', 'chapters', 'members', 'sales', 'activity', 'resources'] as const;

/** Hàng của tab Tiến độ: tên | thanh | số; trên điện thoại thanh xuống dòng dưới. */
const PROGRESS_ROW =
  'grid min-h-15 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-studio-line-soft px-1.5 py-2.5 text-xs max-md:grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[220px_minmax(0,1fr)_56px] max-md:[&>:nth-child(2)]:order-last max-md:[&>:nth-child(2)]:col-span-2';
const ACTIVE_PHASES = ['preProduction', 'production', 'postProduction'] as const;

export const ProducerStudioOverview: React.FC<ProducerStudioOverviewProps> = ({
  notice,
  workspaceId,
  workspaceName,
  workspaceUsage: initialUsage,
  isPendingUsage = false,
  isErrorUsage: initialErrorUsage,
  onOpenAuditModal,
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
  const [searchParams, setSearchParams] = useSearchParams();
  const detail = DETAIL_TABS.find((id) => id === searchParams.get('detail')) ?? 'progress';
  const tabs = DETAIL_TABS.map((id) => ({
    id,
    label: t(`producerStudioOverview.dashboard.tabs.${id}`),
  }));
  const changeDetail = (id: string) => {
    if (id === detail) return;
    const next = new URLSearchParams(searchParams);
    next.set('detail', id);
    setSearchParams(next, { preventScrollReset: true });
  };
  const { setButtonRef, handleKeyDown } = useTabListKeyboard(tabs, changeDetail);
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
  const {
    data: queryUsage = null,
    isError: isErrorUsageQuery,
    isLoading: loadingUsageQuery,
    refetch: refetchUsage,
  } = useQuery({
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

  const retryUsage = onRetryUsage ?? (() => void refetchUsage());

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

  // 4a. Chapters for all series: fetches all pages (API caps pageSize at 100)
  const chapterQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: allChaptersQueryKey(id),
      queryFn: () => fetchAllChapters(id),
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
    if (isErrorUsage) retryUsage();
    for (let i = 0; i < seriesIds.length; i++) {
      if (chapterQueries[i]?.isError) void chapterQueries[i].refetch();
      if (progressQueries[i]?.isError) void progressQueries[i].refetch();
      if (reviewStatsQueries[i]?.isError) void reviewStatsQueries[i].refetch();
    }
    for (let i = 0; i < readinessQueries.length; i++) {
      if (readinessQueries[i]?.isError) void readinessQueries[i].refetch();
    }
    for (let i = 0; i < taskGridQueries.length; i++) {
      if (detail === 'progress' && taskGridQueries[i]?.isError) void taskGridQueries[i].refetch();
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
        isProgressError: boolean;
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
      const isProgressError = pq?.isError || false;

      const rawChapters: ChapterDto[] = cq?.data ?? [];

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
        isProgressError,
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
      enabled: detail === 'progress' && Boolean(target.chapter.chapter.id),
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
    return isErrorSeriesList || seriesDataStatusList.some((s) => s.hasError);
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
    hasAnySeriesPending ||
    isPendingMembers ||
    isPendingUsage ||
    loadingUsageQuery ||
    progressQueries.some((q) => q.isPending) ||
    reviewStatsQueries.some((q) => q.isPending) ||
    readinessQueries.some((q) => q.isPending);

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

  const largeLibrary = seriesList.length > SERIES_PREVIEW;
  const visibleMode = largeLibrary ? seriesViewMode : 'list';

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

  const phaseSummary = (counts: number[]) =>
    ACTIVE_PHASES.flatMap((phase, i) =>
      counts[i] > 0
        ? [`${numberFmt.format(counts[i])} ${t(`shared.dashboard.phaseLower.${phase}`)}`]
        : [],
    ).join(' · ');
  // Series không còn chương nào đang làm đã có ở danh sách phía trên, không lặp lại ở đây.
  const progressSeries = seriesList.filter((s) => {
    const data = seriesDataMap.get(s.id);
    return (
      !data ||
      data.isPending ||
      data.hasError ||
      data.chapters.some((c) => ACTIVE_PHASES.some((phase) => phase === c.phase))
    );
  });
  const hasStageBars = taskGridQueries.some((q) => q.data);

  const attention = useMemo(
    () =>
      computeAttentionKpis(
        progressQueries.map((q) => q.data),
        [...seriesDataMap.values()].flatMap((d) => d.chapters),
      ),
    [progressQueries, seriesDataMap],
  );
  const progressReady =
    !isPendingSeriesList &&
    !isErrorSeriesList &&
    !progressQueries.some((q) => q.isPending || q.isError);
  const attentionValue = (count: number) =>
    isErrorSeriesList || hasOverdueError ? '—' : progressReady ? numberFmt.format(count) : '…';

  const seriesById = new Map(seriesList.map((s) => [s.id, s]));
  const riskError =
    isErrorSeriesList || hasOverdueError || chapterQueries.some((query) => query.isError);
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
              `shared.${phaseTokens[c.phase].shortLabelKey}`,
              phaseTokens[c.phase].defaultShortLabel,
            ),
            due,
            overdue: bucket === 'overdue',
          },
        ];
      }),
    )
    .sort((a, b) => a.due.getTime() - b.due.getTime());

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

  const stats: StudioStat[] = [
    {
      id: 'overdue',
      label: t('producerStudioOverview.kpi.overdue'),
      value: attentionValue(attention.overdueTasks),
      tone: 'danger',
      muted: progressReady && attention.overdueTasks === 0,
      onActivate: () => navigate(buildStudioBoardUrl(workspaceId, { flags: 'overdue' })),
      testId: 'kpi-overdue-studio',
    },
    {
      id: 'review',
      label: t('producerStudioOverview.kpi.waitingReview'),
      value: attentionValue(attention.waitingReview),
      tone: 'warning',
      muted: progressReady && attention.waitingReview === 0,
      onActivate: () => navigate(buildStudioBoardUrl(workspaceId, { statuses: 'review' })),
      testId: 'kpi-waiting-review-studio',
    },
    {
      id: 'due-soon',
      label: t('producerStudioOverview.kpi.dueSoon'),
      value: kpiValue(attention.dueSoon),
      muted: totalsReady && attention.dueSoon === 0,
      onActivate: () => navigate(buildStudioScheduleUrl(workspaceId)),
      testId: 'kpi-due-soon-studio',
    },
    {
      id: 'revenue',
      label: t('producerStudioOverview.band.revenue'),
      value: revenueQuery.isError
        ? '—'
        : monthRevenue == null
          ? '…'
          : formatCurrency(monthRevenue, 'VND', lang),
      muted: monthRevenue === 0,
      onActivate: () => navigate(`/workspaces/${workspaceId}/revenue`),
      testId: 'kpi-revenue-studio',
    },
  ];

  return (
    <div className='space-y-5 text-xs' data-testid='producer-studio-overview'>
      <h1 className='sr-only'>
        {workspaceName || t('producerStudioOverview.header.defaultTitle')}
      </h1>
      <StudioStatStrip
        aria-label={t('producerStudioOverview.band.label')}
        items={stats}
        data-testid='overview-kpi-scope'
      />
      {revenueQuery.isError && (
        <InlineRetry
          message={t('producerStudioOverview.band.revenueError')}
          retryLabel={retryLabel}
          onRetry={() => void revenueQuery.refetch()}
          block
        />
      )}
      <div className='grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]'>
        <Panel
          as='section'
          aria-label={t('producerStudioOverview.series.heading')}
          title={t('producerStudioOverview.series.heading')}
          count={
            isPendingSeriesList || seriesListFailed
              ? undefined
              : numberFmt.format(seriesList.length)
          }
          headerClassName='min-h-12'
          actions={
            canCreateSeries && (
              <Button
                variant='primary'
                size='sm'
                onClick={onCreateSeries}
                data-testid='btn-create-series'
              >
                {t('producerStudioOverview.header.newSeriesBtn')}
              </Button>
            )
          }
        >
          <div className='space-y-3 [&>[data-variant=list]:first-child]:-mt-3'>
            {(largeLibrary || isFiltering) && (
              <SeriesFilterBar
                sticky={false}
                viewMode={visibleMode}
                onViewModeChange={largeLibrary ? handleSeriesViewMode : undefined}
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
            )}
            {riskError && !seriesListFailed && (
              <InlineRetry
                message={t('producerStudioOverview.risks.loadError')}
                retryLabel={retryLabel}
                onRetry={refetchAllErrored}
                block
              />
            )}

            {isPendingSeriesList && !seriesListFailed ? (
              <SeriesCompactListSkeleton variant={visibleMode} />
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
              />
            ) : filteredAndSortedSeries.length === 0 ? (
              <Card className='border-dashed p-4'>
                <div className='flex flex-col sm:flex-row items-center justify-between gap-3'>
                  <div className='flex-1'>
                    <h3 className='text-sm font-bold text-studio-ink'>
                      {t('workspace.seriesShelf.noMatchTitle')}
                    </h3>
                    <p className='text-studio-ink-muted'>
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
              <SeriesCompactList
                rows={visibleSeriesRows}
                variant={visibleMode}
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
          </div>
        </Panel>
        <div className='min-w-0 space-y-4 order-first lg:order-last [--studio-action:var(--studio-ink)] [--studio-action-hover:var(--studio-ink)] [--studio-accent-ink:var(--studio-paper-pure)]'>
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
            primaryRowAction
            headerClassName='min-h-12'
            limit={3}
            testIds={{
              panel: 'panel-todos',
              item: (id) => `todo-item-${id}`,
              toggle: 'todos-toggle-all',
            }}
          />
          {notice && <div className='empty:hidden [overflow-wrap:anywhere]'>{notice}</div>}
          <StudioDeadlinesPanel
            workspaceId={workspaceId}
            deadlines={deadlines}
            loading={hasAnySeriesPending}
          />
        </div>
      </div>

      <section
        className='min-w-0 space-y-3'
        aria-labelledby='studio-details-heading'
        data-testid='panel-studio-dashboard'
      >
        <h2 id='studio-details-heading' className='text-lg font-semibold text-studio-ink'>
          {t('producerStudioOverview.dashboard.title')}
        </h2>
        <div
          role='tablist'
          aria-labelledby='studio-details-heading'
          className='flex flex-wrap gap-x-4 border-b border-studio-line'
        >
          {tabs.map(({ id, label }, index) => (
            <button
              key={id}
              type='button'
              role='tab'
              id={`studio-tab-${id}`}
              aria-selected={id === detail}
              aria-controls='studio-detail-panel'
              tabIndex={id === detail ? 0 : -1}
              ref={setButtonRef(index)}
              onKeyDown={handleKeyDown(index)}
              onClick={() => changeDetail(id)}
              data-testid={`dashboard-tab-${id}`}
              className={cn(
                'focus-ring min-h-10 cursor-pointer border-b-2 px-1 text-sm font-semibold',
                id === detail
                  ? 'border-studio-ink text-studio-ink'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          role='tabpanel'
          id='studio-detail-panel'
          tabIndex={0}
          aria-labelledby={`studio-tab-${detail}`}
          className='focus-ring min-w-0'
        >
          {detail === 'progress' && (
            <Panel
              data-testid='panel-work-status'
              headerClassName='min-h-12 flex-wrap'
              title={
                <span data-testid='panel-headline'>
                  {t('producerStudioOverview.progress.headline', {
                    count: kpiValue(studioTotals.inProgressCount),
                  })}
                </span>
              }
              note={
                totalsReady && (studioTotals.inProgressCount ?? 0) > 0
                  ? phaseSummary(phaseCounts)
                  : undefined
              }
              actions={
                <Link
                  to={buildStudioBoardUrl(workspaceId)}
                  className='focus-ring rounded-sm text-xs font-semibold text-accent-dark hover:underline'
                >
                  {t('producerStudioOverview.progress.boardLink')}
                </Link>
              }
            >
              {!isErrorSeriesList && kpiError && <div className='mb-3'>{kpiError}</div>}
              {isPendingSeriesList ? (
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
                <div className='-mt-3'>
                  {progressSeries.length === 0 && totalsReady && (
                    <p className='py-4 text-studio-ink-muted'>
                      {t('producerStudioOverview.progress.empty')}
                    </p>
                  )}
                  {progressSeries.map((s) => {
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

                    const label = (
                      <>
                        <span className='block truncate text-sm font-semibold text-studio-ink'>
                          {s.title}
                        </span>
                        <span className='block truncate text-xs font-normal text-studio-ink-muted'>
                          {phaseSummary(
                            ACTIVE_PHASES.map(
                              (phase) =>
                                data?.chapters.filter((c) => c.phase === phase).length ?? 0,
                            ),
                          )}
                        </span>
                      </>
                    );
                    const statusRow = (content: React.ReactNode) => (
                      <div key={s.id} className={PROGRESS_ROW}>
                        <span className='min-w-0' title={s.title}>
                          {label}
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
                              if (progressQueries[idx]?.isError)
                                void progressQueries[idx].refetch();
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
                          <span className='truncate text-studio-ink-muted'>
                            {t('producerStudioOverview.status.noProdChapter')}
                          </span>
                        </>,
                      );
                    }

                    return (
                      <StageStackBar
                        key={s.id}
                        className={cn(
                          PROGRESS_ROW,
                          '[&_[data-testid=stage-stack-track]]:h-2.5 [&_[data-testid=stage-stack-track]]:rounded-none [&_[data-testid=stage-stack-track]]:p-0',
                        )}
                        tooltipTitle={s.title}
                        label={label}
                        stages={sumStageCounts(seriesGrids.map((q) => countTaskGridStages(q.data)))}
                      />
                    );
                  })}

                  {hasStageBars && <StageLegend className='mt-0 flex-wrap border-t-0 pt-3' />}

                  {mostFixChapter && (
                    <p data-testid='most-fix-note' className='mt-2 text-studio-ink-muted'>
                      {t('producerStudioOverview.status.mostFix', {
                        series: mostFixChapter.seriesTitle,
                        chapter: mostFixChapter.chapterNumber,
                      })}
                    </p>
                  )}
                </div>
              )}
            </Panel>
          )}
          {(detail === 'chapters' || detail === 'members' || detail === 'sales') && (
            <StudioDashboardTables
              workspaceId={workspaceId}
              seriesList={seriesList}
              tab={detail}
              progress={progressQueries.map((q) => q.data)}
              members={members}
              pending={!progressReady || (detail === 'members' && isPendingMembers)}
              error={
                isErrorSeriesList || hasOverdueError || (detail === 'members' && isErrorMembers)
              }
              onRetry={refetchAllErrored}
            />
          )}
          {detail === 'activity' && (
            <StudioRecentActivity
              workspaceId={workspaceId}
              members={members}
              onOpenAuditModal={onOpenAuditModal}
            />
          )}
          {detail === 'resources' && (
            <Panel
              headerClassName='flex-wrap'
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
                <InlineRetry
                  message={t('producerStudioOverview.kpi.storageError')}
                  retryLabel={retryLabel}
                  onRetry={retryUsage}
                  block
                />
              ) : workspaceUsage ? (
                <StudioUsageChips usage={workspaceUsage} />
              ) : (
                <Skeleton className='h-6 rounded' />
              )}
            </Panel>
          )}
        </div>
      </section>
    </div>
  );
};
