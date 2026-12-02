import React, { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { ProducerTranslationQuota } from '../components/ProducerTranslationQuota';
import {
  Plus,
  AlertCircle,
  Users,
  ChevronRight,
  Eye,
  CheckCircle2,
  Clock,
  Layers,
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
import { StageStackBar } from '@/shared/ui/dashboard/StageStackBar';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { getSeriesToken } from '@/roles/producer/lib/seriesTokens';
import { seriesService, type SeriesDto } from '@/services/series.service';
import {
  chapterService,
  type ChapterDto,
  type ChapterReadinessDto,
} from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import {
  workspaceService,
  type WorkspaceUsageDto,
  type WorkspaceMemberDto,
} from '@/services/workspace.service';
import { computeProducerChaptersList, type ProducerChapterInfo } from '../lib/chapterProduction';
import {
  isChapterTrulyPublished,
  isChapterPhaseUncertain,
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
  type SeriesViewMode,
} from '@/shared/views/studio-overview/SeriesFilterBar';
import { SeriesResourceStrip } from '@/shared/views/studio-overview/SeriesResourceStrip';
import { SeriesOptionsMenu } from '@/shared/views/studio-overview/SeriesCardItem';
import { formatGenre, formatReadingDirection } from '@/shared/views/studio-overview/formatters';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useToast } from '@/shared/context/ToastContext';

const formatRelativeUpdated = (raw: string | null | undefined, lang: string): string | null => {
  if (!raw) return null;
  const time = new Date(raw).getTime();
  if (Number.isNaN(time)) return null;
  const diffSec = Math.round((time - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang === 'vi' ? 'vi' : 'en', { numeric: 'auto' });
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, seconds] of units) {
    if (Math.abs(diffSec) >= seconds) return rtf.format(Math.round(diffSec / seconds), unit);
  }
  return rtf.format(0, 'minute');
};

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
  onSwitchTab?: (tab: string) => void;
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
  onSwitchTab,
  onOpenSeries,
}) => {
  const { t, lang } = useTranslation('workspace');
  const { t: tProd } = useTranslation('production');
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
  const [seriesViewMode, setSeriesViewMode] = useState<SeriesViewMode>(() => {
    try {
      const saved = localStorage.getItem('pf.studioSeriesView');
      if (saved === 'grid' || saved === 'list') return saved;
    } catch {
      // ignore
    }
    return 'list';
  });
  const [resendingMemberId, setResendingMemberId] = useState<string | null>(null);

  const handleSeriesViewMode = (mode: SeriesViewMode) => {
    setSeriesViewMode(mode);
    try {
      localStorage.setItem('pf.studioSeriesView', mode);
    } catch {
      // ignore
    }
  };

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

  const numberFmt = useMemo(() => new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US'), [lang]);

  const openLabel = t('workspace.library.open.default', undefined, 'Mở bộ truyện');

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
          hasTodosPending && todos.length === 0
            ? '…'
            : hasTodosError
              ? t(
                  'producerStudioOverview.header.subtitleError',
                  undefined,
                  'Chưa tải đủ danh sách việc',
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
          canCreateSeries ? (
            <Button
              variant='primary'
              size='sm'
              onClick={onCreateSeries}
              data-testid='btn-create-series'
            >
              <Plus className='size-3.5 mr-1' aria-hidden='true' />
              {t('producerStudioOverview.header.newSeriesBtn', undefined, '+ Series mới')}
            </Button>
          ) : undefined
        }
      />

      {/* 2. KPI Row (2 Cards balanced) */}
      <KpiRow>
        {/* KPI 1: Chương đang làm */}
        <KpiCard
          data-testid='kpi-in-progress-studio'
          label={t('producerStudioOverview.kpi.inProgress', undefined, 'Chương đang làm')}
          value={
            isErrorSeriesList
              ? '—'
              : hasAnySeriesError
                ? '—'
                : hasAnySeriesPending
                  ? '…'
                  : studioTotals.inProgressCount != null
                    ? studioTotals.inProgressCount
                    : '—'
          }
          subLine={
            isErrorSeriesList ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <span>
                  {t(
                    'producerStudioOverview.kpi.seriesListError',
                    undefined,
                    'Không tải được danh sách series',
                  )}
                </span>
                <button
                  type='button'
                  onClick={() => void refetchSeriesList()}
                  className='underline hover:text-rose-800 cursor-pointer ml-1 font-medium'
                >
                  {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                </button>
              </span>
            ) : studioTotals.missingSeriesCount > 0 ? (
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
            isErrorSeriesList
              ? '—'
              : hasAnySeriesError
                ? '—'
                : hasAnySeriesPending
                  ? '…'
                  : studioTotals.openCrCount != null
                    ? studioTotals.openCrCount
                    : '—'
          }
          subLine={
            isErrorSeriesList ? (
              <span className='text-xs font-normal text-rose-600 flex items-center gap-1'>
                <AlertCircle className='size-3.5' />
                <span>
                  {t(
                    'producerStudioOverview.kpi.seriesListError',
                    undefined,
                    'Không tải được danh sách series',
                  )}
                </span>
                <button
                  type='button'
                  onClick={() => void refetchSeriesList()}
                  className='underline hover:text-rose-800 cursor-pointer ml-1 font-medium'
                >
                  {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                </button>
              </span>
            ) : studioTotals.missingSeriesCount > 0 ? (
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

      {/* 3. Balanced Panels Grid: Cần bạn làm & Tình trạng việc theo series */}
      <div className='grid grid-cols-1 lg:grid-cols-2 gap-5'>
        {/* Left Panel: Cần bạn làm */}
        <Panel
          data-testid='panel-todos'
          title={t('producerStudioOverview.todos.panelTitle', undefined, 'Cần bạn làm')}
          note={t('producerStudioOverview.todos.panelNote', undefined, 'quan trọng trước')}
        >
          {hasTodosPending && todos.length === 0 ? (
            <div className='py-6 text-center text-stone-400 animate-pulse'>…</div>
          ) : hasTodosError && todos.length === 0 ? (
            <div className='p-3 text-xs text-rose-600 flex items-center justify-between'>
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
                className='underline hover:text-rose-800 cursor-pointer font-medium'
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
            <div className='space-y-2.5'>
              {hasTodosError && (
                <div className='p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between'>
                  <span>
                    {t(
                      'producerStudioOverview.todos.partialWarning',
                      undefined,
                      'Danh sách có thể chưa đầy đủ',
                    )}
                  </span>
                  <button
                    type='button'
                    onClick={refetchAllErrored}
                    className='underline hover:text-amber-950 dark:hover:text-amber-100 cursor-pointer font-medium'
                  >
                    {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                  </button>
                </div>
              )}
              {todos.map((todo) => {
                const borderClass =
                  todo.severity === 'bad'
                    ? 'border-l-4 border-l-rose-500'
                    : todo.severity === 'warn'
                      ? 'border-l-4 border-l-amber-500'
                      : 'border-l-4 border-l-stone-300 dark:border-l-stone-700';

                const isLockedResending =
                  todo.action === 'resend-invite' && resendingMemberId === todo.memberId;

                const handleAction = () => {
                  if (todo.action === 'resend-invite') {
                    void handleResendInvite(todo.memberId);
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
                    className={`p-3 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex items-center justify-between gap-3 ${borderClass}`}
                  >
                    <div className='min-w-0 flex-1'>
                      <div className='font-bold text-stone-900 dark:text-stone-100 text-xs truncate'>
                        {todo.title}
                      </div>
                      <div className='text-stone-500 dark:text-stone-400 text-xs mt-0.5 truncate'>
                        <span>{todo.description}</span>
                        {todo.kind === 'start-production' &&
                          todo.description.includes(
                            t(
                              'producerStudioOverview.todos.readinessError',
                              undefined,
                              'Chưa tải được điều kiện',
                            ),
                          ) && (
                            <button
                              type='button'
                              onClick={(e) => {
                                e.stopPropagation();
                                const idx = preProductionChapterTargets.findIndex(
                                  (pt) => pt.chapterId === todo.chapterId,
                                );
                                if (idx >= 0) void readinessQueries[idx]?.refetch();
                              }}
                              className='underline text-rose-600 hover:text-rose-800 cursor-pointer ml-1.5 font-medium'
                            >
                              {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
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
            <div className='p-3 text-xs text-rose-600 flex items-center justify-between'>
              <span>
                {t('producerStudioOverview.status.loadError', undefined, 'Không thể tải tiến độ')}
              </span>
              <button
                type='button'
                onClick={() => void refetchSeriesList()}
                className='underline hover:text-rose-800 cursor-pointer font-medium'
              >
                {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
              </button>
            </div>
          ) : seriesList.length === 0 ? (
            <div className='py-6 text-center text-stone-500'>
              {t('producerStudioOverview.series.empty', undefined, 'Không có series nào.')}
            </div>
          ) : (
            <div className='space-y-2'>
              {seriesList.map((s) => {
                const data = seriesDataMap.get(s.id);

                if (data?.isPending || data?.isReviewPending) {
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

                if (data?.hasError || data?.isReviewError) {
                  return (
                    <div
                      key={s.id}
                      className='grid grid-cols-[110px_1fr_64px] max-md:grid-cols-[80px_1fr_56px] items-center gap-2.5 text-xs py-1'
                    >
                      <span
                        className='truncate font-medium text-stone-700 dark:text-stone-300'
                        title={s.title}
                      >
                        {s.title}
                      </span>
                      <span className='text-rose-500 text-center text-xs'>
                        {t('producerStudioOverview.status.gridError', undefined, 'Lỗi tải')}
                      </span>
                      <button
                        type='button'
                        onClick={() => {
                          const idx = seriesIds.indexOf(s.id);
                          if (idx >= 0) {
                            if (chapterQueries[idx]?.isError) void chapterQueries[idx].refetch();
                            if (progressQueries[idx]?.isError) void progressQueries[idx].refetch();
                            if (reviewStatsQueries[idx]?.isError)
                              void reviewStatsQueries[idx].refetch();
                          }
                        }}
                        className='text-right underline text-rose-600 hover:text-rose-800 cursor-pointer font-medium'
                      >
                        {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                      </button>
                    </div>
                  );
                }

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
                      className='grid grid-cols-[110px_1fr_64px] max-md:grid-cols-[80px_1fr_56px] items-center gap-2.5 text-xs py-1'
                    >
                      <span
                        className='truncate font-medium text-stone-700 dark:text-stone-300'
                        title={s.title}
                      >
                        {s.title}
                      </span>
                      <span className='text-rose-500 text-center text-xs'>
                        {t('producerStudioOverview.status.gridError', undefined, 'Lỗi tải')}
                      </span>
                      <button
                        type='button'
                        onClick={() => void tq?.refetch()}
                        className='text-right underline text-rose-600 hover:text-rose-800 cursor-pointer font-medium'
                      >
                        {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
                      </button>
                    </div>
                  );
                }

                const stageCounts = countTaskGridStages(tq?.data);
                return <StageStackBar key={s.id} label={s.title} stages={stageCounts} />;
              })}

              {/* Highest fix chapter footnote: only rendered when all grids loaded cleanly */}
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

      {/* 4. Series Library Section */}
      <div className='space-y-4 pt-2'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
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
            <CountChip className='tabular-nums'>
              {t(
                'workspace.studioHub.series.metaContent',
                {
                  series: numberFmt.format(seriesList.length),
                  chapters: numberFmt.format(totalChapters),
                },
                `${numberFmt.format(seriesList.length)} bộ · ${numberFmt.format(totalChapters)} chương`,
              )}
            </CountChip>
          </div>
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
          <ProducerTranslationQuota workspaceId={workspaceId} usage={workspaceUsage} />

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
            <span>
              {t(
                'producerStudioOverview.kpi.seriesListError',
                undefined,
                'Không tải được danh sách series',
              )}
            </span>
            <Button variant='danger' size='sm' onClick={() => void refetchSeriesList()}>
              {t('producerStudioOverview.kpi.retry', undefined, 'Thử lại')}
            </Button>
          </div>
        ) : seriesList.length === 0 ? (
          <div
            className='p-8 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 text-center flex flex-col sm:flex-row items-center gap-6 justify-between'
            data-testid='series-empty-card'
          >
            <div className='flex-1 space-y-1.5 text-left'>
              <h3 className='font-serif text-lg font-bold text-stone-900 dark:text-stone-100'>
                {t('workspace.seriesShelf.emptyTitle')}
              </h3>
              <p className='text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-xl'>
                {t('workspace.seriesShelf.emptyDesc')}
              </p>
            </div>
            {canCreateSeries && (
              <Button
                variant='primary'
                onClick={onCreateSeries}
                data-testid='btn-create-series-now'
              >
                <Plus className='w-4 h-4 mr-1.5' aria-hidden='true' />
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
                <p className='text-xs text-stone-600 dark:text-stone-400 leading-relaxed'>
                  {t('workspace.seriesShelf.noMatchDesc')}
                </p>
              </div>
              <Button variant='secondary' size='sm' onClick={handleClearFilters}>
                <X className='w-3.5 h-3.5 mr-1' aria-hidden='true' />
                <span>{t('workspace.seriesShelf.clearAllFilters')}</span>
              </Button>
            </div>
          </Card>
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
              const isChaptersPending = sData?.isChaptersPending || false;
              const isChaptersError = sData?.isChaptersError || false;
              const isReviewPending = sData?.isReviewPending || false;
              const isReviewError = sData?.isReviewError || false;

              const relChapters = chapters.filter((c) => isChapterTrulyPublished(c.chapter));
              const actChapters = chapters.filter((c) => !isChapterTrulyPublished(c.chapter));

              const currentChapter =
                actChapters.find((c) => c.phase === 'production') || actChapters[0];

              const formatKey = s.format
                ? `producerOverview.formats.${s.format.toLowerCase()}`
                : '';
              const formatLabel = s.format
                ? (
                    tProd as unknown as (
                      k: string,
                      o?: Record<string, string | number>,
                      d?: string,
                    ) => string
                  )(formatKey, undefined, s.format)
                : '';

              const colorToken = getSeriesToken(s.id, seriesIds);
              const readingDir = formatReadingDirection(s.readingDirection);

              const isCompleted = Boolean(s.isCompleted);
              const isPreProd = !isCompleted && (s.chaptersCount ?? 0) === 0;

              const seriesStatus = isCompleted
                ? {
                    label: t('workspace.studioHub.series.statusCompleted', undefined, 'Hoàn tất'),
                    badgeClass:
                      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800',
                    icon: (
                      <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' aria-hidden='true' />
                    ),
                  }
                : isPreProd
                  ? {
                      label: t(
                        'workspace.studioHub.series.statusPreProd',
                        undefined,
                        'Tiền sản xuất',
                      ),
                      badgeClass:
                        'bg-stone-50 text-stone-700 border-stone-200 dark:bg-stone-850 dark:text-stone-300 dark:border-stone-700',
                      icon: <Clock className='w-3.5 h-3.5 text-stone-500' aria-hidden='true' />,
                    }
                  : {
                      label: t(
                        'workspace.studioHub.series.statusInProd',
                        undefined,
                        'Đang sản xuất',
                      ),
                      badgeClass:
                        'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800',
                      icon: <Layers className='w-3.5 h-3.5 text-blue-600' aria-hidden='true' />,
                    };

              const views = viewsBySeries?.[s.id];
              const viewsText =
                views !== undefined && views > 0 ? new Intl.NumberFormat(lang).format(views) : null;

              const formattedUpdated = formatRelativeUpdated(s.updatedAt || s.createdAt, lang);
              const updatedText = formattedUpdated
                ? t(
                    'workspace.shelf.updated',
                    { days: formattedUpdated },
                    `Cập nhật ${formattedUpdated}`,
                  )
                : null;

              const isGrid = seriesViewMode === 'grid';

              const coverContent = (
                <div
                  className={`rounded-lg overflow-hidden relative bg-stone-100 dark:bg-stone-850 ${
                    isGrid
                      ? 'h-[110px] w-full mb-3'
                      : 'w-28 sm:w-36 aspect-[3/4] shrink-0 self-stretch'
                  }`}
                >
                  {s.coverUrl || s.avatarUrl ? (
                    <AuthenticatedImage
                      src={s.coverUrl || s.avatarUrl}
                      alt=''
                      width={480}
                      height={240}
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
              );

              return (
                <Card
                  key={s.id}
                  role='article'
                  data-status={isCompleted ? 'completed' : isPreProd ? 'pre-prod' : 'in-prod'}
                  data-variant={seriesViewMode}
                  data-testid={`series-card-${s.id}`}
                  className={`relative group hover:border-stone-300 dark:hover:border-stone-700 transition-colors p-3.5 ${
                    isGrid ? 'flex flex-col justify-between' : 'flex flex-row gap-4'
                  }`}
                >
                  {/* Options Menu button */}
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

                  {/* Cover click to open */}
                  <button
                    type='button'
                    onClick={() => handleOpen(s.id)}
                    aria-label={`${openLabel}: ${s.title}`}
                    title={`${openLabel}: ${s.title}`}
                    data-testid={`open-series-btn-${s.id}`}
                    className='focus-ring block text-left cursor-pointer shrink-0 rounded-lg'
                  >
                    {coverContent}
                  </button>

                  {/* Card Details Body */}
                  <div className='flex flex-1 flex-col justify-between min-w-0'>
                    <div>
                      {/* Title & Format */}
                      <div className='flex items-baseline justify-between gap-2 pr-7'>
                        <button
                          type='button'
                          onClick={() => handleOpen(s.id)}
                          data-testid={`series-title-btn-${s.id}`}
                          className='focus-ring text-left font-serif font-bold text-stone-900 dark:text-stone-100 hover:text-accent-dark transition-colors truncate text-sm'
                        >
                          {s.title}
                        </button>
                        {formatLabel && (
                          <span className='text-stone-400 dark:text-stone-500 font-medium shrink-0 text-xs'>
                            {formatLabel}
                          </span>
                        )}
                      </div>

                      {/* Status, Direction, Views row */}
                      <div className='flex flex-wrap items-center gap-2 mt-1 mb-2 text-xs text-stone-500 dark:text-stone-400'>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${seriesStatus.badgeClass}`}
                        >
                          {seriesStatus.icon}
                          <span>{seriesStatus.label}</span>
                        </span>
                        <span className='whitespace-nowrap'>{readingDir.label}</span>
                        <span className='tabular-nums'>
                          {t('workspace.portal.chapterCount', { count: s.chaptersCount ?? 0 })}
                        </span>
                        {viewsText !== null && (
                          <span
                            className='inline-flex items-center gap-1 whitespace-nowrap text-xs text-stone-600 dark:text-stone-400 tabular-nums'
                            data-testid={`series-views-${s.id}`}
                          >
                            <Eye
                              className='w-3.5 h-3.5 text-stone-400 shrink-0'
                              aria-hidden='true'
                            />
                            <span>
                              {t('workspace.studioHub.series.viewsCount', { views: viewsText })}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Subtitle: N đã phát hành · M đang làm */}
                      <div className='text-stone-500 dark:text-stone-400 mb-2 text-xs'>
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

                      {/* Chips for unreleased chapters: hidden when chapters are loading or errored */}
                      {!isChaptersPending && !isChaptersError && actChapters.length > 0 && (
                        <div className='flex flex-wrap gap-1.5 mb-2.5'>
                          {actChapters.map((c) => {
                            const isPhaseUncertain = isChapterPhaseUncertain(
                              c.chapter,
                              isReviewPending || isReviewError,
                            );

                            let phaseLabel = '';
                            let chipTone = toneTokens.doing;

                            if (isPhaseUncertain) {
                              phaseLabel = isReviewPending
                                ? '…'
                                : t(
                                    'producerStudioOverview.status.phaseUncertain',
                                    undefined,
                                    'Chưa rõ',
                                  );
                              chipTone = toneTokens.todo;
                            } else {
                              phaseLabel =
                                c.phase === 'preProduction'
                                  ? t(
                                      'producerStudioOverview.series.phasePre',
                                      undefined,
                                      'Tiền SX',
                                    )
                                  : c.phase === 'production'
                                    ? t(
                                        'producerStudioOverview.series.phaseProd',
                                        undefined,
                                        'Sản xuất',
                                      )
                                    : t(
                                        'producerStudioOverview.series.phasePost',
                                        undefined,
                                        'Hậu kỳ',
                                      );

                              chipTone =
                                c.phase === 'preProduction'
                                  ? toneTokens.ai
                                  : c.phase === 'production'
                                    ? toneTokens.doing
                                    : toneTokens.ok;
                            }

                            return (
                              <span
                                key={c.chapter.id}
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium border ${chipTone.chip}`}
                              >
                                Ch.{c.chapter.chapterNumber} · {phaseLabel}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* PhaseBar & Due Date for Current Chapter: hidden when chapters are loading or errored */}
                      {!isChaptersPending && !isChaptersError && currentChapter && (
                        <div className='mt-2 pt-2 border-t border-stone-100 dark:border-stone-800/80'>
                          {sData?.isProgressError || !currentChapter.prog ? (
                            <div className='h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 flex overflow-hidden'>
                              <div className='h-full w-full bg-stone-200 dark:bg-stone-700 opacity-40' />
                            </div>
                          ) : (
                            <PhaseBar phases={currentChapter.prog} />
                          )}
                          <div className='flex items-center justify-between text-stone-400 dark:text-stone-500 mt-1 text-xs'>
                            <span>Ch.{currentChapter.chapter.chapterNumber}</span>
                            <span>
                              {sData?.isProgressError
                                ? '—'
                                : currentChapter.targetReleaseDate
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
                    </div>

                    {/* Bottom row: updated & quick link */}
                    <div className='mt-3 pt-2 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between text-xs text-stone-400'>
                      <span>{updatedText || '—'}</span>
                      <Link
                        to={`/workspaces/${workspaceId}/series/${s.id}/overview`}
                        onClick={
                          onOpenSeries
                            ? (e) => {
                                e.preventDefault();
                                onOpenSeries(s.id);
                              }
                            : undefined
                        }
                        className='focus-ring text-accent-dark hover:underline font-semibold inline-flex items-center gap-1'
                        data-testid={`link-series-${s.id}`}
                      >
                        <span>{openLabel}</span>
                        <ChevronRight className='size-3.5' aria-hidden='true' />
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
