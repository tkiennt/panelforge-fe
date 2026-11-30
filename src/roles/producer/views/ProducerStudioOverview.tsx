import React, { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Plus, AlertCircle, AlertTriangle, Users, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui';
import { KpiRow } from '@/shared/ui/dashboard/KpiRow';
import { KpiCard } from '@/shared/ui/dashboard/KpiCard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import {
  workspaceService,
  type WorkspaceUsageDto,
  type WorkspaceMemberDto,
} from '@/services/workspace.service';
import { computeProducerChaptersList, type ProducerChapterInfo } from '../lib/chapterProduction';
import { isChapterTrulyPublished } from '../lib/seriesOverview';
import {
  buildStudioTodos,
  calculateStudioTotals,
  countTaskGridStages,
  findSingleHighestFixChapter,
  type StudioTodoItem,
  type SeriesDataStatus,
  type ProductionChapterFixInfo,
} from '../lib/studioOverview';
import {
  SeriesFilterBar,
  type SeriesStatusFilter,
  type SeriesViewMode,
} from '@/shared/views/studio-overview/SeriesFilterBar';
import { SeriesResourceStrip } from '@/shared/views/studio-overview/SeriesResourceStrip';
import { SeriesOptionsMenu } from '@/shared/views/studio-overview/SeriesCardItem';
import { formatReadingDirection } from '@/shared/views/studio-overview/formatters';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useToast } from '@/shared/context/ToastContext';

export interface ProducerStudioOverviewProps {
  workspaceId: string;
  storageUsed?: number;
  storageQuota?: number;
  workspaceUsage?: WorkspaceUsageDto | null;
  canCreateSeries?: boolean;
  onCreateSeries: () => void;
  onOpenPipeline: (series: { id: string; title: string }) => void;
  onOpenPresets: (series: { id: string; title: string }) => void;
  onOpenMembers: (series: { id: string; title: string }) => void;
  onPickCover: (series: { id: string; title: string }) => void;
  onClearCover: (seriesId: string) => void;
  onEditSeries: (series: SeriesDto) => void;
  onDeleteSeries: (series: SeriesDto) => void;
  onSwitchTab?: (tab: string) => void;
}

export const ProducerStudioOverview: React.FC<ProducerStudioOverviewProps> = ({
  workspaceId,
  storageUsed,
  storageQuota,
  workspaceUsage: initialUsage,
  onCreateSeries,
  onOpenPipeline,
  onOpenPresets,
  onOpenMembers,
  onPickCover,
  onClearCover,
  onEditSeries,
  onDeleteSeries,
  onSwitchTab,
}) => {
  const { t } = useTranslation('workspace');
  const { t: tProd } = useTranslation('production');
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [resendingMemberId, setResendingMemberId] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('ALL');
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<SeriesStatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<'recent' | 'az' | 'za' | 'chapters'>('recent');
  const [seriesViewMode, setSeriesViewMode] = useState<SeriesViewMode>(() => {
    try {
      return localStorage.getItem('pf.studioSeriesView') === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });

  const handleSeriesViewMode = (mode: SeriesViewMode) => {
    setSeriesViewMode(mode);
    try {
      localStorage.setItem('pf.studioSeriesView', mode);
    } catch {
      /* ignore */
    }
  };

  // 1. Current user for greeting
  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || '{}');
    } catch {
      return {};
    }
  }, []);
  const userName =
    currentUser?.fullName ||
    currentUser?.name ||
    currentUser?.username ||
    currentUser?.email?.split('@')[0];

  // 2. Fetch series list using fetchSeriesList (does not swallow errors)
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

  // 3. Workspace Usage
  const { data: queryUsage = null, isError: isErrorUsageQuery } = useQuery({
    queryKey: ['workspace', workspaceId, 'usage'],
    queryFn: () => workspaceService.getWorkspaceUsage(workspaceId),
    enabled: Boolean(workspaceId) && initialUsage === undefined,
  });

  const workspaceUsage = initialUsage !== undefined ? initialUsage : queryUsage;
  const isErrorUsage = initialUsage === undefined ? isErrorUsageQuery : false;

  // 4. Workspace Members (for invites and pending checks)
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

  // 5. Per-series queries using exact query keys and queryFn from P06
  const seriesIds = useMemo(() => seriesList.map((s) => s.id), [seriesList]);

  // 5a. Chapters for all series
  const chapterQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'chapters'],
      queryFn: () => chapterService.getChaptersBySeries(id),
      enabled: Boolean(id),
    })),
  });

  // 5b. Progress for all series
  const progressQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(id),
      enabled: Boolean(id),
    })),
  });

  // 5c. Review stats for all series
  const reviewStatsQueries = useQueries({
    queries: seriesIds.map((id) => ({
      queryKey: ['series', id, 'reviewStats'],
      queryFn: () => assignmentService.getSeriesReviewStats(id),
      enabled: Boolean(id),
    })),
  });

  // Refetch all queries for errored series
  const refetchAllErrored = () => {
    void refetchSeriesList();
    void refetchMembers();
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
        openCrCount: number | null;
        productionChapter: ProducerChapterInfo | null;
        readinessMap?: Map<string, any>;
        readinessErrorMap?: Map<string, boolean>;
      }
    >();

    for (let i = 0; i < seriesIds.length; i++) {
      const sId = seriesIds[i];
      const cq = chapterQueries[i];
      const pq = progressQueries[i];
      const rq = reviewStatsQueries[i];

      const hasError = cq?.isError || pq?.isError || rq?.isError || false;
      const isPending = cq?.isPending || pq?.isPending || rq?.isPending || false;

      const rawChapters = Array.isArray(cq?.data) ? cq.data : [];
      const progressData = pq?.data?.chapters;
      const reviewData = rq?.data?.chapters;

      const computed = computeProducerChaptersList(rawChapters, progressData, reviewData);
      const overviewChaps = computed.map((c) => {
        if (c.phase === 'published' && !isChapterTrulyPublished(c.chapter)) {
          return {
            ...c,
            phase: 'postProduction' as const,
          };
        }
        return c;
      });

      let openCrCount: number | null = null;
      if (rq?.data?.chapters) {
        openCrCount = rq.data.chapters.reduce((sum, ch) => sum + (ch.openChangeRequests ?? 0), 0);
      }

      const prodChap = overviewChaps.find((c) => c.phase === 'production') || null;

      map.set(sId, {
        chapters: overviewChaps,
        hasError,
        isPending,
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
    const map = new Map<string, any>();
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

  // Overdue assignments total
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

  // Calculate studio totals
  const seriesDataStatusList: SeriesDataStatus[] = useMemo(() => {
    return seriesList.map((s) => {
      const data = seriesDataMap.get(s.id);
      return {
        seriesId: s.id,
        hasError: data?.hasError || false,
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
    return (
      isPendingSeriesList ||
      chapterQueries.some((q) => q.isPending) ||
      progressQueries.some((q) => q.isPending) ||
      reviewStatsQueries.some((q) => q.isPending)
    );
  }, [isPendingSeriesList, chapterQueries, progressQueries, reviewStatsQueries]);

  const hasAnySeriesError = useMemo(() => {
    return (
      isErrorSeriesList ||
      chapterQueries.some((q) => q.isError) ||
      progressQueries.some((q) => q.isError) ||
      reviewStatsQueries.some((q) => q.isError)
    );
  }, [isErrorSeriesList, chapterQueries, progressQueries, reviewStatsQueries]);

  // Build studio todos
  const todos: StudioTodoItem[] = useMemo(() => {
    // Map with readiness data
    const mapWithReadiness = new Map(seriesDataMap);
    for (const [sId, data] of mapWithReadiness) {
      mapWithReadiness.set(sId, {
        ...data,
        readinessMap,
        readinessErrorMap,
      });
    }

    return buildStudioTodos({
      workspaceId,
      seriesList,
      seriesDataMap: mapWithReadiness,
      totalOverdueAssignments,
      workspaceUsage,
      members,
      t: (key, opts, def) => t(key as any, opts, def || key),
    });
  }, [
    workspaceId,
    seriesList,
    seriesDataMap,
    readinessMap,
    readinessErrorMap,
    totalOverdueAssignments,
    workspaceUsage,
    members,
    t,
  ]);

  // Todos loading / error state
  const hasTodosPending =
    hasAnySeriesPending || isPendingMembers || readinessQueries.some((q) => q.isPending);

  const hasTodosError = hasAnySeriesError || isErrorMembers || isErrorUsage;

  // Status panel: Task grid fix counts & highest fix chapter
  const allGridsLoaded =
    productionChapterTargets.length > 0 && taskGridQueries.every((q) => !q.isPending && !q.isError);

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
  const handleResendInvite = async (memberId?: string, email?: string) => {
    const identifier = memberId || email;
    if (!identifier) return;

    setResendingMemberId(identifier);
    try {
      await workspaceService.resendInvitation(workspaceId, identifier);
      toast.success(
        t('producerStudioOverview.todos.inviteSuccess', undefined, 'Đã gửi lại lời mời'),
      );
      void refetchMembers();
    } catch {
      toast.danger(
        t('producerStudioOverview.todos.inviteError', undefined, 'Không thể gửi lại lời mời'),
      );
    } finally {
      setResendingMemberId(null);
    }
  };

  return (
    <div className='space-y-6 text-xs' data-testid='producer-studio-overview'>
      {/* 1. Page Header */}
      <PageHeader
        title={
          userName
            ? t('producerStudioOverview.header.greeting', { name: userName }, `Chào ${userName}`)
            : t('producerStudioOverview.header.defaultTitle', undefined, 'Tổng quan studio')
        }
        description={
          hasTodosPending
            ? '…'
            : hasTodosError
              ? t(
                  'producerStudioOverview.header.subtitleError',
                  undefined,
                  'Hôm nay có việc cần bạn quyết định',
                )
              : todos.length > 0
                ? t(
                    'producerStudioOverview.header.subtitle',
                    { count: todos.length },
                    `Hôm nay có ${todos.length} việc cần bạn quyết định`,
                  )
                : t(
                    'producerStudioOverview.header.subtitleEmpty',
                    undefined,
                    'Không có việc cần bạn quyết định',
                  )
        }
        actions={
          <Button
            variant='primary'
            size='sm'
            onClick={onCreateSeries}
            data-testid='btn-create-series'
          >
            <Plus className='size-3.5 mr-1' aria-hidden='true' />
            {t('producerStudioOverview.header.newSeriesBtn', undefined, '+ Series mới')}
          </Button>
        }
      />

      {/* 2. KPI Row (2 Cards balanced) */}
      <KpiRow>
        {/* KPI 1: Chương đang làm */}
        <KpiCard
          data-testid='kpi-in-progress-studio'
          label={t('producerStudioOverview.kpi.inProgress', undefined, 'Chương đang làm')}
          value={
            hasAnySeriesError
              ? '—'
              : hasAnySeriesPending
                ? '…'
                : studioTotals.inProgressCount != null
                  ? studioTotals.inProgressCount
                  : '—'
          }
          subLine={
            hasAnySeriesError ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <span>
                  {t(
                    'producerStudioOverview.kpi.missingData',
                    { count: studioTotals.missingSeriesCount },
                    `Thiếu dữ liệu của ${studioTotals.missingSeriesCount} series`,
                  )}
                </span>
                <button
                  type='button'
                  onClick={refetchAllErrored}
                  className='underline hover:text-rose-800 cursor-pointer ml-1 font-medium'
                >
                  {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                </button>
              </span>
            ) : !hasAnySeriesPending && studioTotals.inProgressCount != null ? (
              t(
                'producerStudioOverview.kpi.inProgressSub',
                {
                  pre: studioTotals.preProductionCount ?? 0,
                  prod: studioTotals.productionCount ?? 0,
                  post: studioTotals.postProductionCount ?? 0,
                },
                `${studioTotals.preProductionCount ?? 0} tiền SX · ${studioTotals.productionCount ?? 0} sản xuất · ${studioTotals.postProductionCount ?? 0} hậu kỳ`,
              )
            ) : undefined
          }
        />

        {/* KPI 2: Yêu cầu sửa đang mở */}
        <KpiCard
          data-testid='kpi-open-cr-studio'
          label={t('producerStudioOverview.kpi.openCr', undefined, 'Yêu cầu sửa đang mở')}
          value={
            hasAnySeriesError
              ? '—'
              : hasAnySeriesPending
                ? '…'
                : studioTotals.openCrCount != null
                  ? studioTotals.openCrCount
                  : '—'
          }
          subLine={
            hasAnySeriesError ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <span>
                  {t(
                    'producerStudioOverview.kpi.missingData',
                    { count: studioTotals.missingSeriesCount },
                    `Thiếu dữ liệu của ${studioTotals.missingSeriesCount} series`,
                  )}
                </span>
                <button
                  type='button'
                  onClick={refetchAllErrored}
                  className='underline hover:text-rose-800 cursor-pointer ml-1 font-medium'
                >
                  {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                </button>
              </span>
            ) : undefined
          }
        />
      </KpiRow>

      {/* 3. Row 2: "Cần bạn làm" (1.6fr) + "Tình trạng việc theo series" (1fr) */}
      <div className='grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3.5'>
        {/* Left Panel: Cần bạn làm */}
        <Panel
          data-testid='panel-todos'
          title={t('producerStudioOverview.todos.panelTitle', undefined, 'Cần bạn làm')}
          note={t('producerStudioOverview.todos.panelNote', undefined, 'quan trọng trước')}
        >
          {hasTodosPending ? (
            <div className='py-6 text-center text-stone-400 animate-pulse'>…</div>
          ) : hasTodosError ? (
            <div className='p-3 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between'>
              <span>
                {t(
                  'producerStudioOverview.todos.loadError',
                  undefined,
                  'Không thể tải danh sách việc',
                )}
              </span>
              <button
                type='button'
                onClick={refetchAllErrored}
                className='underline hover:text-rose-900 font-medium cursor-pointer'
              >
                {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
              </button>
            </div>
          ) : todos.length === 0 ? (
            <div className='py-6 text-center text-stone-500'>
              {t(
                'producerStudioOverview.todos.empty',
                undefined,
                'Không có việc cần bạn quyết định',
              )}
            </div>
          ) : (
            <div className='divide-y divide-stone-100 dark:divide-stone-800'>
              {todos.map((todo) => {
                const dotClass =
                  todo.severity === 'bad'
                    ? 'bg-rose-500'
                    : todo.severity === 'warn'
                      ? 'bg-amber-500'
                      : 'bg-stone-400';

                const isLockedResending =
                  todo.action === 'resend-invite' &&
                  (resendingMemberId === todo.memberId || resendingMemberId === todo.memberEmail);

                const handleAction = () => {
                  if (todo.action === 'resend-invite') {
                    void handleResendInvite(todo.memberId, todo.memberEmail);
                  } else if (todo.action === 'switch-tab' && todo.targetTab) {
                    onSwitchTab?.(todo.targetTab);
                  } else if (todo.targetUrl) {
                    navigate(todo.targetUrl);
                  }
                };

                return (
                  <div
                    key={todo.id}
                    data-testid={`todo-item-${todo.id}`}
                    className='py-2.5 flex items-center justify-between gap-3 text-xs'
                  >
                    <div className='flex items-start gap-2.5 min-w-0'>
                      <span
                        className={`size-2 rounded-full shrink-0 mt-1.5 ${dotClass}`}
                        aria-hidden='true'
                      />
                      <div className='min-w-0'>
                        <div className='font-semibold text-stone-900 dark:text-stone-100 truncate'>
                          {todo.title}
                        </div>
                        <div className='text-stone-500 dark:text-stone-400 mt-0.5 flex items-center gap-1.5 flex-wrap'>
                          <span>{todo.description}</span>
                          {todo.kind === 'start-production' &&
                            todo.chapterId &&
                            readinessErrorMap.get(todo.chapterId) && (
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const idx = preProductionChapterTargets.findIndex(
                                    (t) => t.chapterId === todo.chapterId,
                                  );
                                  if (idx >= 0) void readinessQueries[idx]?.refetch();
                                }}
                                className='underline text-rose-600 hover:text-rose-800 cursor-pointer font-medium'
                              >
                                {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                              </button>
                            )}
                        </div>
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
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* Right Panel: Tình trạng việc theo series */}
        <Panel
          data-testid='panel-work-status'
          title={t(
            'producerStudioOverview.status.panelTitle',
            undefined,
            'Tình trạng việc theo series',
          )}
          note={t(
            'producerStudioOverview.status.panelNote',
            undefined,
            'trang × công đoạn đang mở',
          )}
        >
          {isPendingSeriesList ? (
            <div className='py-6 text-center text-stone-400 animate-pulse'>…</div>
          ) : isErrorSeriesList ? (
            <div className='p-3 text-xs text-rose-600'>
              {t('producerStudioOverview.status.loadError', undefined, 'Không thể tải tiến độ')}
            </div>
          ) : seriesList.length === 0 ? (
            <div className='py-6 text-center text-stone-500'>
              {t('producerStudioOverview.series.empty', undefined, 'Không có series nào.')}
            </div>
          ) : (
            <div className='space-y-2'>
              {seriesList.map((s) => {
                const data = seriesDataMap.get(s.id);
                const prodChap = data?.productionChapter;

                if (!prodChap) {
                  return (
                    <div
                      key={s.id}
                      className='grid grid-cols-[110px_1fr_44px] max-md:grid-cols-[80px_1fr_36px] items-center gap-2.5 text-xs py-1'
                    >
                      <span
                        className='truncate font-medium text-stone-700 dark:text-stone-300'
                        title={s.title}
                      >
                        {s.title}
                      </span>
                      <span className='text-stone-400 text-center italic'>
                        {t(
                          'producerStudioOverview.status.noProdChapter',
                          undefined,
                          'Chưa có chương sản xuất',
                        )}
                      </span>
                      <span className='text-right text-stone-400'>—</span>
                    </div>
                  );
                }

                // Find corresponding task grid query
                const targetIdx = productionChapterTargets.findIndex((pt) => pt.seriesId === s.id);
                const tq = targetIdx >= 0 ? taskGridQueries[targetIdx] : null;

                if (tq?.isPending) {
                  return (
                    <div
                      key={s.id}
                      className='grid grid-cols-[110px_1fr_44px] max-md:grid-cols-[80px_1fr_36px] items-center gap-2.5 text-xs py-1'
                    >
                      <span
                        className='truncate font-medium text-stone-700 dark:text-stone-300'
                        title={s.title}
                      >
                        {s.title}
                      </span>
                      <span className='text-stone-400 text-center animate-pulse'>…</span>
                      <span className='text-right text-stone-400'>…</span>
                    </div>
                  );
                }

                if (tq?.isError) {
                  return (
                    <div
                      key={s.id}
                      className='grid grid-cols-[110px_1fr_44px] max-md:grid-cols-[80px_1fr_36px] items-center gap-2.5 text-xs py-1'
                    >
                      <span
                        className='truncate font-medium text-stone-700 dark:text-stone-300'
                        title={s.title}
                      >
                        {s.title}
                      </span>
                      <span className='text-rose-500 text-center text-xs'>Lỗi tải</span>
                      <span className='text-right text-stone-400'>—</span>
                    </div>
                  );
                }

                const stageCounts = countTaskGridStages(tq?.data);
                return <StageStackBar key={s.id} label={s.title} stages={stageCounts} />;
              })}

              {/* Highest fix chapter footnote */}
              {mostFixChapter && (
                <p
                  data-testid='most-fix-note'
                  className='mt-3 pt-2 border-t border-stone-100 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-xs'
                >
                  {t(
                    'producerStudioOverview.status.mostFix',
                    {
                      series: mostFixChapter.seriesTitle,
                      chapter: mostFixChapter.chapterNumber,
                    },
                    `${mostFixChapter.seriesTitle} Ch.${mostFixChapter.chapterNumber} đang có nhiều việc cần sửa nhất.`,
                  )}
                </p>
              )}
            </div>
          )}
        </Panel>
      </div>

      {/* 4. Series Section */}
      <div className='space-y-4 pt-2'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <h2 className='text-base font-bold text-stone-900 dark:text-stone-100'>
            {t('producerStudioOverview.series.sectionTitle', undefined, 'Series của studio')}{' '}
            <span className='text-stone-400 dark:text-stone-500 font-normal text-xs'>
              ·{' '}
              {t(
                'producerStudioOverview.series.sectionSub',
                undefined,
                'chọn để mở tài nguyên và sản xuất chương',
              )}
            </span>
          </h2>
          <button
            type='button'
            onClick={() => onSwitchTab?.('members')}
            data-testid='studio-hub-members-link'
            className='focus-ring inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-stone-600 hover:text-accent-dark transition-studio cursor-pointer tabular-nums'
          >
            <Users className='size-3.5 shrink-0 text-stone-400' aria-hidden='true' />
            <span>
              {t(
                'workspace.studioHub.series.metaMembers',
                { members: members.length },
                `${members.length} thành viên`,
              )}
            </span>
            <ChevronRight className='size-3.5 shrink-0 text-stone-400' aria-hidden='true' />
          </button>
        </div>

        {/* Existing toolbar & Resource strip */}
        <div className='space-y-3'>
          <SeriesResourceStrip
            storageUsed={storageUsed}
            storageQuota={storageQuota}
            usage={workspaceUsage}
          />

          <SeriesFilterBar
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
        </div>

        {/* Series Cards Grid / List */}
        {isPendingSeriesList ? (
          <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
            {[1, 2, 3].map((n) => (
              <Card key={n} className='p-3.5 space-y-3 animate-pulse'>
                <div className='h-[90px] rounded-lg bg-stone-200 dark:bg-stone-800' />
                <div className='h-4 rounded bg-stone-200 dark:bg-stone-800 w-3/4' />
                <div className='h-3 rounded bg-stone-200 dark:bg-stone-800 w-1/2' />
              </Card>
            ))}
          </div>
        ) : isErrorSeriesList ? (
          <div className='p-4 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between'>
            <span>Không thể tải danh sách series</span>
            <Button variant='danger' size='sm' onClick={() => void refetchSeriesList()}>
              Thử lại
            </Button>
          </div>
        ) : filteredAndSortedSeries.length === 0 ? (
          <div className='py-12 text-center text-stone-500'>
            {isFiltering
              ? t(
                  'producerStudioOverview.series.emptyFiltered',
                  undefined,
                  'Không tìm thấy bộ truyện phù hợp.',
                )
              : t('producerStudioOverview.series.empty', undefined, 'Không có series nào.')}
          </div>
        ) : (
          <div
            className={
              seriesViewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
                : 'flex flex-col gap-3'
            }
          >
            {filteredAndSortedSeries.map((s) => {
              const sData = seriesDataMap.get(s.id);
              const chapters = sData?.chapters || [];
              const isChaptersPending = sData?.isPending || false;
              const isChaptersError = sData?.hasError || false;

              const relChapters = chapters.filter((c) => isChapterTrulyPublished(c.chapter));
              const actChapters = chapters.filter((c) => !isChapterTrulyPublished(c.chapter));

              const currentChapter =
                actChapters.find((c) => c.phase === 'production') || actChapters[0];

              const formatKey = s.format ? `formats.${s.format.toLowerCase()}` : '';
              const formatLabel = s.format ? tProd(formatKey as any, undefined, s.format) : '';

              const colorToken = getSeriesToken(s.id, seriesIds);

              return (
                <Card
                  key={s.id}
                  role='article'
                  data-variant={seriesViewMode}
                  data-testid={`series-card-${s.id}`}
                  className='relative group hover:border-stone-300 dark:hover:border-stone-700 transition-colors p-3.5 flex flex-col justify-between'
                >
                  {/* Options Menu button (not inside Link) */}
                  <div className='absolute top-3 right-3 z-10' data-testid={`series-menu-${s.id}`}>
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

                  {/* Clickable Card Body navigating via Link */}
                  <Link
                    to={`/workspaces/${workspaceId}/series/${s.id}/overview`}
                    className='focus-ring block rounded-lg text-inherit no-underline'
                    data-testid={`link-series-${s.id}`}
                  >
                    {/* Cover: 90px height */}
                    <div className='h-[90px] rounded-lg overflow-hidden mb-3 relative bg-stone-100 dark:bg-stone-850'>
                      {s.coverUrl || s.avatarUrl ? (
                        <AuthenticatedImage
                          src={s.coverUrl || s.avatarUrl}
                          alt=''
                          width={480}
                          height={180}
                          loading='lazy'
                          className='w-full h-full object-cover group-hover:scale-[1.02] transition-transform'
                          fallback={
                            <div
                              className={`w-full h-full grid place-items-center font-bold text-sm px-3 text-center ${colorToken.bgClass} bg-opacity-20 ${colorToken.textClass}`}
                            >
                              <span className='truncate max-w-full'>{s.title}</span>
                            </div>
                          }
                        />
                      ) : (
                        <div
                          className={`w-full h-full grid place-items-center font-bold text-sm px-3 text-center ${colorToken.bgClass} bg-opacity-20 ${colorToken.textClass}`}
                        >
                          <span className='truncate max-w-full'>{s.title}</span>
                        </div>
                      )}
                    </div>

                    {/* Title & Format */}
                    <div className='flex items-baseline justify-between gap-2 pr-6'>
                      <span className='font-bold text-stone-900 dark:text-stone-100 truncate text-sm'>
                        {s.title}
                      </span>
                      {formatLabel && (
                        <span className='text-stone-400 dark:text-stone-500 font-medium shrink-0'>
                          {formatLabel}
                        </span>
                      )}
                    </div>

                    {/* Subtitle: N đã phát hành · M đang làm */}
                    <div className='text-stone-500 dark:text-stone-400 mt-1 mb-2.5 text-xs'>
                      {isChaptersPending
                        ? '…'
                        : isChaptersError
                          ? '—'
                          : t(
                              'producerStudioOverview.series.publishedAndActive',
                              { rel: relChapters.length, act: actChapters.length },
                              `${relChapters.length} đã phát hành · ${actChapters.length} đang làm`,
                            )}
                    </div>

                    {/* Chips for unreleased chapters */}
                    {actChapters.length > 0 && (
                      <div className='flex flex-wrap gap-1.5 mb-2.5'>
                        {actChapters.map((c) => {
                          const phaseLabel =
                            c.phase === 'preProduction'
                              ? t('producerStudioOverview.series.phasePre', undefined, 'Tiền SX')
                              : c.phase === 'production'
                                ? t(
                                    'producerStudioOverview.series.phaseProd',
                                    undefined,
                                    'Sản xuất',
                                  )
                                : t('producerStudioOverview.series.phasePost', undefined, 'Hậu kỳ');

                          const chipTone =
                            c.phase === 'preProduction'
                              ? toneTokens.ai
                              : c.phase === 'production'
                                ? toneTokens.doing
                                : toneTokens.ok;

                          return (
                            <span
                              key={c.chapter.id}
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium border ${chipTone.chip}`}
                            >
                              Ch.{c.chapter.chapterNumber} · {phaseLabel}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* PhaseBar & Due Date for Current Chapter */}
                    {currentChapter && (
                      <div className='mt-2.5 pt-2 border-t border-stone-100 dark:border-stone-800/80'>
                        <PhaseBar phases={currentChapter.prog} />
                        <div className='flex items-center justify-between text-stone-400 dark:text-stone-500 mt-1 text-[11px]'>
                          <span>Ch.{currentChapter.chapter.chapterNumber}</span>
                          <span>
                            {currentChapter.targetReleaseDate
                              ? t(
                                  'producerStudioOverview.series.due',
                                  { date: formatDate(currentChapter.targetReleaseDate) },
                                  `Hạn ${formatDate(currentChapter.targetReleaseDate)}`,
                                )
                              : '—'}
                          </span>
                        </div>
                      </div>
                    )}
                  </Link>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
