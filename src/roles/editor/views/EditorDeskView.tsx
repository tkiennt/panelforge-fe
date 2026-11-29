import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import {
  ShieldCheck,
  Eye,
  Clock,
  Lock,
  RotateCcw,
  Search,
  CheckCircle2,
  AlertCircle,
  User,
  ShieldAlert,
  Palette,
  X,
} from 'lucide-react';
import {
  ChapterReviewStatsDto,
  EditorReviewQueueItemDto,
  normalizeWorkspaceRole,
  SeriesReviewStatsDto,
  TaskGridReviewItemDto,
  WorkspaceRole,
} from '@/types';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { panelService } from '@/services/panel.service';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import {
  buildEditorDashboardUrl,
  buildScriptReviewUrl,
  buildSeriesPath,
  buildTaskReviewUrl,
} from '@/app/routePaths';
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, PageHeader } from '@/shared/ui';
import { isReadyForChapterApproval } from '@/shared/lib/productionPhase';

export interface EditorDeskViewProps {
  currentUserId?: string | null;
  workspaceRole?: WorkspaceRole | null;
  onShowToast?: (title: string, desc: string) => void;
}

type DeskQueueItem = Omit<EditorReviewQueueItemDto, 'gate'> & {
  isGridItem?: boolean;
  taskId?: string;
  reviewerUserId?: string | null;
  reviewerName?: string | null;
  isInputOutdated?: boolean;
  awaitingStageName?: string | null;
  priority?: any;
};

export const EditorDeskView: React.FC<EditorDeskViewProps> = ({
  currentUserId,
  workspaceRole,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('review');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isProducer = normalizeWorkspaceRole(workspaceRole) === 'PRODUCER';
  const {
    workspaceId,
    seriesId,
    chapterId: routeChapterId,
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId?: string;
  }>();

  const paramChapterId = searchParams.get('chapterId') || routeChapterId || undefined;

  // State
  const [queueItems, setQueueItems] = useState<DeskQueueItem[]>([]);
  const [seriesInfo, setSeriesInfo] = useState<SeriesDetailDto | null>(null);
  const [chaptersList, setChaptersList] = useState<ChapterDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewStats, setReviewStats] = useState<SeriesReviewStatsDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'Submitted' | 'UnderReview'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openingReviewId, setOpeningReviewId] = useState<string | null>(null);
  const [gridBusyTaskId, setGridBusyTaskId] = useState<string | null>(null);
  const [rejectingGridTaskId, setRejectingGridTaskId] = useState<string | null>(null);
  const [rejectComment, setRejectComment] = useState('');

  // Load Queue & Series Detail
  const [pendingBibleConcepts, setPendingBibleConcepts] = useState(0);
  /** D12: chương có kịch bản đang chờ duyệt (không đi qua Assignment). */
  const [scriptsInReview, setScriptsInReview] = useState<ChapterDto[]>([]);

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    try {
      setLoading(true);
      setError(null);

      let gridFailed = false;
      let legacyFailed = false;

      const [gridItems, legacyItems, series, bible, chapterPage, reviewStatsData] =
        await Promise.all([
          workspaceId && typeof assignmentService.getTaskGridReviewQueue === 'function'
            ? assignmentService.getTaskGridReviewQueue(workspaceId, { seriesId }).catch((err) => {
                console.error('Task grid review queue failed:', err);
                gridFailed = true;
                return [] as TaskGridReviewItemDto[];
              })
            : Promise.resolve([] as TaskGridReviewItemDto[]),
          typeof assignmentService.getEditorReviewQueue === 'function'
            ? assignmentService
                .getEditorReviewQueue(seriesId, {
                  status: statusFilter !== 'all' ? statusFilter : undefined,
                })
                .catch((err) => {
                  console.error('Editor review queue failed:', err);
                  legacyFailed = true;
                  return [] as EditorReviewQueueItemDto[];
                })
            : Promise.resolve([] as EditorReviewQueueItemDto[]),
          seriesService.getSeriesById(seriesId).catch(() => null),
          bibleService.getSeriesBible(seriesId).catch(() => null),
          chapterService.getChaptersBySeries(seriesId, 1, 100).catch(() => null),
          // Chỉ tab Hậu kỳ dùng số liệu này: lỗi thì tab đó trống, không chặn hàng đợi duyệt.
          assignmentService.getSeriesReviewStats(seriesId).catch(() => null),
        ]);

      if (gridFailed && legacyFailed) {
        setError(t('desk.errors.loadQueue'));
        return;
      }

      const memberList =
        workspaceId && (gridItems || []).some((g) => Boolean(g.assigneeUserId))
          ? await workspaceService.getMembers(workspaceId).catch(() => [])
          : [];

      const mappedGridItems: DeskQueueItem[] = (gridItems || []).map((g) => {
        const m = (memberList || []).find((x) => x.userId === g.assigneeUserId);
        const reviewerName =
          g.reviewerName || (g.reviewerUserId ? g.reviewerUserId.slice(0, 8) : null);
        return {
          isGridItem: true,
          taskId: g.taskId,
          assignmentId: g.taskId,
          reviewerUserId: g.reviewerUserId ?? null,
          reviewerName,
          isInputOutdated: Boolean(g.isInputOutdated),
          awaitingStageName: g.awaitingStageName ?? null,
          chapterId: g.chapterId,
          chapterNumber: g.chapterNumber,
          chapterTitle: g.chapterTitle ?? null,
          seriesId: g.seriesId,
          seriesTitle: g.seriesTitle,
          pipelineStageId: g.pipelineStageId,
          stageName: g.stageName,
          stageSlug: g.stageName.toLowerCase(),
          stageOrder: 0,
          stageColorCode: null as any,
          status: g.status === 'UnderReview' ? 'UnderReview' : 'Submitted',
          entityType: g.pageId ? 'Page' : 'Chapter',
          targetEntityId: g.pageId ?? g.chapterId,
          scopeLabel:
            g.pageNumber != null
              ? t('artworkReview.header.page', { number: g.pageNumber })
              : t('chapterReview.wholeChapter'),
          assigneeUserId: g.assigneeUserId ?? '',
          assigneeName: m
            ? m.fullName || m.email.split('@')[0]
            : g.assigneeUserId
              ? g.assigneeUserId.slice(0, 8)
              : t('desk.unknownArtist'),
          assigneeAvatarUrl: m?.avatarUrl ?? null,
          latestSubmissionId: null,
          submissionAttempt: g.attemptNumber ?? 1,
          submittedAt: g.submittedAt ?? null,
          isSelfSubmission: Boolean(currentUserId && g.assigneeUserId === currentUserId),
          openChangeRequestsCount: 0,
          dueDate: null,
          priority: null,
          createdAt: g.submittedAt ?? new Date().toISOString(),
          artworkReferenceIds: [],
        };
      });

      const filteredGrid = mappedGridItems.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        return true;
      });

      // D12: duyệt kịch bản không còn đi qua Assignment — bỏ việc kịch bản cũ khỏi hàng đợi
      const filteredLegacy = (legacyItems || []).filter((i) => i.stageSlug !== 'script');
      setQueueItems([...filteredGrid, ...filteredLegacy]);
      setChaptersList(chapterPage?.items ?? []);
      setScriptsInReview(
        (chapterPage?.items ?? [])
          .filter((c) => c.scriptStatus === 'InReview')
          .sort((a, b) => a.chapterNumber - b.chapterNumber),
      );
      setPendingBibleConcepts(
        (bible?.entries ?? []).filter((e) => {
          const r = e.effectiveRevision;
          return (
            !!r && !r.isLocked && (r.reviewStatus === 'ConceptSubmitted' || r.reviewStatus === 2)
          );
        }).length,
      );
      setReviewStats(reviewStatsData);
      if (series) setSeriesInfo(series);
    } catch (err: any) {
      console.error('Failed to load Editor review queue:', err);
      setError(err.message || t('desk.errors.loadQueue'));
    } finally {
      setLoading(false);
    }
  }, [seriesId, workspaceId, statusFilter, currentUserId, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Helper to determine destination review URL
  const getReviewUrl = (item: DeskQueueItem) => {
    if (!workspaceId || !seriesId) return '/workspaces';
    return item.stageSlug === 'script'
      ? buildScriptReviewUrl(workspaceId, seriesId, item.chapterId)
      : buildTaskReviewUrl(workspaceId, seriesId, item.assignmentId, item.chapterId);
  };

  // Handle Open Review
  const handleOpenReview = async (item: DeskQueueItem) => {
    if (!workspaceId || !seriesId) return;
    if (item.isSelfSubmission) {
      onShowToast?.(t('desk.toast.fourEyesTitle'), t('desk.toast.fourEyesDesc'));
      return;
    }

    try {
      setOpeningReviewId(item.assignmentId);
      if (item.status === 'Submitted') {
        await assignmentService.openReview(item.chapterId, item.assignmentId);
        onShowToast?.(
          t('desk.toast.startReviewTitle'),
          t('desk.toast.startReviewDesc', { scope: item.scopeLabel }),
        );
      }
      navigate(getReviewUrl(item));
    } catch (err: any) {
      console.error('Failed to open review session:', err);
      onShowToast?.(t('desk.toast.openErrorTitle'), err.message || t('desk.toast.openErrorDesc'));
    } finally {
      setOpeningReviewId(null);
    }
  };

  const handleContinueReview = (item: DeskQueueItem) => {
    if (!workspaceId || !seriesId) return;
    navigate(getReviewUrl(item));
  };

  const handleOpenGridReview = async (item: DeskQueueItem) => {
    if (!workspaceId || !seriesId || item.isSelfSubmission) return;
    const taskId = item.taskId || item.assignmentId;
    setGridBusyTaskId(`open:${taskId}`);
    try {
      if (
        item.status === 'Submitted' &&
        typeof assignmentService.openStageTaskReview === 'function'
      ) {
        await assignmentService.openStageTaskReview(item.chapterId, taskId);
      }
      navigate(getReviewUrl(item));
    } catch (err: any) {
      onShowToast?.(
        t('desk.toast.openErrorTitle'),
        err?.message || t('desk.toast.openGridErrorDesc'),
      );
      if (err?.status === 409) await loadData();
    } finally {
      setGridBusyTaskId(null);
    }
  };

  const handleReleaseGridReview = async (item: DeskQueueItem) => {
    const taskId = item.taskId || item.assignmentId;
    setGridBusyTaskId(`release:${taskId}`);
    try {
      const released = await assignmentService.releaseStageTaskReview(item.chapterId, taskId);
      onShowToast?.(
        t('chapterReview.releaseReviewToast'),
        t('desk.gridItemSummary', {
          chapter: item.chapterNumber,
          stage: item.stageName,
          scope: item.scopeLabel,
        }),
      );
      setQueueItems((prev) =>
        prev
          .map((q) =>
            q.assignmentId === item.assignmentId
              ? {
                  ...q,
                  status: (released?.status === 'UnderReview' ? 'UnderReview' : 'Submitted') as any,
                  reviewerUserId: released?.reviewerUserId ?? null,
                  reviewerName: null,
                  submissionAttempt: released?.attemptCount || q.submissionAttempt,
                  isInputOutdated: released?.isInputOutdated ?? q.isInputOutdated,
                }
              : q,
          )
          .filter((q) => statusFilter === 'all' || q.status === statusFilter),
      );
    } catch (err: any) {
      onShowToast?.(
        t('desk.toast.releaseErrorTitle'),
        err?.message || t('desk.toast.releaseErrorDesc'),
      );
      if (err?.status === 409) await loadData();
    } finally {
      setGridBusyTaskId(null);
    }
  };

  const handleApproveGridItem = async (item: DeskQueueItem) => {
    const taskId = item.taskId || item.assignmentId;
    if (item.isSelfSubmission) return;
    setGridBusyTaskId(`approve:${taskId}`);
    try {
      await assignmentService.approveStageTask(item.chapterId, taskId);
      onShowToast?.(
        t('desk.toast.gridApprovedTitle'),
        t('desk.gridItemSummary', {
          chapter: item.chapterNumber,
          stage: item.stageName,
          scope: item.scopeLabel,
        }),
      );
      await loadData();
    } catch (err: any) {
      onShowToast?.(
        t('desk.toast.gridApproveErrorTitle'),
        err?.message || t('desk.toast.gridApproveErrorDesc'),
      );
      if (err?.status === 409) await loadData();
    } finally {
      setGridBusyTaskId(null);
    }
  };

  const handleRejectGridItem = async (item: DeskQueueItem) => {
    const taskId = item.taskId || item.assignmentId;
    const trimmed = rejectComment.trim();
    if (item.isSelfSubmission || !trimmed) return;
    setGridBusyTaskId(`reject:${taskId}`);
    try {
      const pageId = item.entityType === 'Page' ? item.targetEntityId : undefined;
      const panels = pageId ? await panelService.getPanelsByPage(pageId).catch(() => []) : [];
      const layer = item.stageSlug?.includes('letter') ? 'Lettering' : 'Artwork';
      const items = panels.map((p) => ({
        panelId: p.id,
        layer: layer as any,
        comment: trimmed,
      }));
      await assignmentService.requestStageTaskChanges(item.chapterId, taskId, {
        items: items.length > 0 ? items : undefined,
        comment: trimmed,
      });
      setRejectingGridTaskId(null);
      setRejectComment('');
      onShowToast?.(
        t('desk.toast.gridRejectedTitle'),
        t('desk.gridItemSummary', {
          chapter: item.chapterNumber,
          stage: item.stageName,
          scope: item.scopeLabel,
        }),
      );
      await loadData();
    } catch (err: any) {
      onShowToast?.(
        t('desk.toast.gridRejectErrorTitle'),
        err?.message || t('desk.toast.gridRejectErrorDesc'),
      );
      if (err?.status === 409) await loadData();
    } finally {
      setGridBusyTaskId(null);
    }
  };

  // Counts & Phase Selection
  const preCount = useMemo(() => {
    return scriptsInReview.length + pendingBibleConcepts;
  }, [scriptsInReview.length, pendingBibleConcepts]);

  const inCount = queueItems.length;

  const postCount = useMemo(() => {
    return (reviewStats?.chapters ?? []).reduce((sum, c) => sum + (c.editionsInReview ?? 0), 0);
  }, [reviewStats]);

  const defaultPhase = useMemo((): 'pre' | 'in' | 'post' => {
    if (inCount > 0) return 'in';
    if (preCount > 0) return 'pre';
    if (postCount > 0) return 'post';
    return 'in';
  }, [inCount, preCount, postCount]);

  const rawPhase = searchParams.get('phase');
  const activePhase: 'pre' | 'in' | 'post' =
    rawPhase === 'pre' || rawPhase === 'in' || rawPhase === 'post' ? rawPhase : defaultPhase;

  const handleSelectPhase = (phase: 'pre' | 'in' | 'post') => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('phase', phase);
      return next;
    });
  };

  const postProductionChapters = useMemo(() => {
    if (!reviewStats?.chapters) return [];
    return reviewStats.chapters.filter((c) => !paramChapterId || c.chapterId === paramChapterId);
  }, [reviewStats, paramChapterId]);

  const chaptersWithEditionsInReview = useMemo(() => {
    return postProductionChapters.filter((c) => (c.editionsInReview ?? 0) > 0);
  }, [postProductionChapters]);

  const chaptersReadyOrApproved = useMemo(() => {
    return postProductionChapters.filter(
      (c) => isReadyForChapterApproval(c) || c.status === 'ChapterApproved',
    );
  }, [postProductionChapters]);

  const isPostEmpty =
    chaptersWithEditionsInReview.length === 0 && chaptersReadyOrApproved.length === 0;

  // Filtered Items (Client-side search and optional chapter filter)
  const filteredItems = useMemo(() => {
    let result = queueItems;

    if (paramChapterId) {
      result = result.filter((i) => i.chapterId === paramChapterId);
    }

    if (scopeFilter === 'mine') {
      result = result.filter((i) =>
        Boolean(currentUserId && i.reviewerUserId && i.reviewerUserId === currentUserId),
      );
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (i) =>
          i.chapterTitle?.toLowerCase().includes(q) ||
          i.chapterNumber.toString().includes(q) ||
          i.assigneeName?.toLowerCase().includes(q) ||
          i.scopeLabel?.toLowerCase().includes(q) ||
          i.stageName?.toLowerCase().includes(q),
      );
    }

    return result;
  }, [queueItems, paramChapterId, scopeFilter, currentUserId, searchQuery]);

  // Date formatter using Intl (D3 & D8)
  const dateTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(lang, {
        day: 'numeric',
        month: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [lang],
  );

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      if (Number.isNaN(d.getTime())) return '—';
      return dateTimeFormatter.format(d);
    } catch {
      return '—';
    }
  };

  // Chapter filter chip label
  const filteredChapterNumber = useMemo(() => {
    if (!paramChapterId) return null;
    const fromQueue = queueItems.find((i) => i.chapterId === paramChapterId)?.chapterNumber;
    if (fromQueue != null) return fromQueue;
    const fromScripts = scriptsInReview.find((c) => c.id === paramChapterId)?.chapterNumber;
    if (fromScripts != null) return fromScripts;
    const fromList = chaptersList.find((c) => c.id === paramChapterId)?.chapterNumber;
    if (fromList != null) return fromList;
    return null;
  }, [paramChapterId, queueItems, scriptsInReview, chaptersList]);

  const handleClearChapterFilter = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('chapterId');
      return next;
    });
  };

  return (
    <div className='flex flex-col min-h-full bg-stone-50 text-stone-900 font-sans'>
      {/* Studio Workbench Header (PageHeader) */}
      <div className='px-4 sm:px-6 lg:px-8 pt-4 pb-2 border-b border-stone-200 bg-white shadow-2xs'>
        <div className='max-w-7xl mx-auto'>
          <PageHeader
            icon={<ShieldCheck className='w-5 h-5 text-orange-600' aria-hidden='true' />}
            eyebrow={seriesInfo?.title || t('desk.defaultSeriesTitle')}
            title={t('desk.title')}
            description={t('desk.subtitle')}
            actions={
              <div className='flex items-center gap-2 self-start sm:self-auto flex-wrap'>
                <Link
                  to={buildEditorDashboardUrl(workspaceId || '', seriesId || '')}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 border border-stone-300 bg-white shadow-2xs transition-colors'
                >
                  <span>{t('desk.seriesOverview')}</span>
                </Link>
                <button
                  type='button'
                  onClick={() =>
                    navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'))
                  }
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 border border-stone-300 bg-white shadow-2xs transition-colors cursor-pointer'
                >
                  <Palette className='w-3.5 h-3.5 text-orange-600' />
                  <span>{t('desk.bibleReview', { count: pendingBibleConcepts })}</span>
                </button>
                <button
                  type='button'
                  onClick={loadData}
                  disabled={loading}
                  className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 border border-stone-300 bg-white shadow-2xs transition-colors cursor-pointer disabled:opacity-50'
                  title={t('desk.refreshQueueTitle')}
                >
                  <RotateCcw
                    className={`w-3.5 h-3.5 text-orange-600 ${loading ? 'animate-spin' : ''}`}
                  />
                  <span>{t('desk.refresh')}</span>
                </button>
              </div>
            }
          />
        </div>
      </div>

      {/* Main Container */}
      <main className='flex-1 max-w-7xl mx-auto w-full p-4 sm:p-6 lg:p-8 space-y-5'>
        {/* Filter & Search Bar */}
        <div className='flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-2.5 rounded-xl border border-stone-300 shadow-2xs'>
          {/* Segmented Phase Switcher */}
          <div
            role='tablist'
            aria-label={t('desk.phasesTablistAria')}
            className='flex items-center gap-1 p-1 bg-stone-100 rounded-lg border border-stone-200 overflow-x-auto'
          >
            <button
              type='button'
              role='tab'
              data-testid='editor-phase-pre'
              aria-selected={activePhase === 'pre'}
              onClick={() => handleSelectPhase('pre')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activePhase === 'pre'
                  ? 'bg-white text-stone-900 shadow-xs font-bold'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t('desk.phasePre', { count: preCount })}
            </button>
            <button
              type='button'
              role='tab'
              data-testid='editor-phase-in'
              aria-selected={activePhase === 'in'}
              onClick={() => handleSelectPhase('in')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activePhase === 'in'
                  ? 'bg-white text-stone-900 shadow-xs font-bold'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t('desk.phaseIn', { count: inCount })}
            </button>
            <button
              type='button'
              role='tab'
              data-testid='editor-phase-post'
              aria-selected={activePhase === 'post'}
              onClick={() => handleSelectPhase('post')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activePhase === 'post'
                  ? 'bg-white text-stone-900 shadow-xs font-bold'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t('desk.phasePost', { count: postCount })}
            </button>
          </div>

          {/* Search & Status Filter */}
          <div className='flex items-center gap-2.5 flex-wrap md:flex-nowrap'>
            {/* Scope Filter: Tất cả / Của tôi */}
            <div
              role='group'
              aria-label={t('desk.scopeFilterAria')}
              className='inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg border border-stone-200'
            >
              <button
                type='button'
                data-testid='editor-scope-all'
                aria-pressed={scopeFilter === 'all'}
                onClick={() => setScopeFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  scopeFilter === 'all'
                    ? 'bg-white text-stone-900 shadow-xs font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t('desk.scopeAll')}
              </button>
              <button
                type='button'
                data-testid='editor-scope-mine'
                aria-pressed={scopeFilter === 'mine'}
                onClick={() => setScopeFilter('mine')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  scopeFilter === 'mine'
                    ? 'bg-white text-stone-900 shadow-xs font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t('desk.scopeMine')}
              </button>
            </div>

            {/* Status Select */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label={t('desk.filterStatusAria')}
              className='px-3 py-1.5 bg-stone-100 border border-stone-200 rounded-lg text-xs font-medium text-stone-900 focus:outline-none focus:border-orange-600 cursor-pointer'
            >
              <option value='all'>{t('desk.filterStatusAll')}</option>
              <option value='Submitted'>{t('desk.filterStatusSubmitted')}</option>
              <option value='UnderReview'>{t('desk.filterStatusUnderReview')}</option>
            </select>

            {/* Chapter filter chip (D4) */}
            {paramChapterId && (
              <span
                data-testid='editor-chapter-filter-chip'
                className='inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-stone-200 text-stone-800 shrink-0'
              >
                <span>
                  {filteredChapterNumber != null
                    ? t('desk.chapterFilterChip', { number: filteredChapterNumber })
                    : t('desk.chapterFilterChipGeneric')}
                </span>
                <button
                  type='button'
                  onClick={handleClearChapterFilter}
                  className='hover:text-stone-950 cursor-pointer p-0.5 rounded-full hover:bg-stone-300 inline-flex items-center justify-center'
                  aria-label={t('desk.clearChapterFilter')}
                >
                  <X className='w-3 h-3' />
                </button>
              </span>
            )}

            {/* Search Input */}
            <div className='relative flex-1 md:w-64'>
              <Search className='w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-500' />
              <input
                type='text'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('desk.searchPlaceholder')}
                className='w-full pl-9 pr-3 py-1.5 bg-stone-100 border border-stone-200 rounded-lg text-xs text-stone-900 placeholder-stone-500 focus:outline-none focus:border-orange-600'
              />
            </div>
          </div>
        </div>

        {/* Error Alert (D9) */}
        {error && (
          <Alert
            tone='danger'
            action={
              <button
                type='button'
                onClick={loadData}
                className='px-2.5 py-1 bg-white border border-rose-300 rounded-md font-semibold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer text-xs'
              >
                {t('desk.retry')}
              </button>
            }
          >
            {error}
          </Alert>
        )}

        {/* Loading Spinner */}
        {loading && (
          <div className='p-12 text-center bg-white border border-stone-300 rounded-2xl shadow-2xs'>
            <RotateCcw className='w-7 h-7 text-orange-600 animate-spin mx-auto mb-2.5' />
            <p className='text-xs font-semibold text-stone-600'>{t('desk.loadingQueue')}</p>
          </div>
        )}

        {/* Phase: Tiền kỳ */}
        {!loading && !error && activePhase === 'pre' && (
          <div className='space-y-4' data-testid='editor-phase-pre-content'>
            {preCount === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className='w-5 h-5 text-emerald-600' />}
                title={t('desk.emptyPreTitle')}
                description={t('desk.emptyPreDesc')}
              />
            ) : (
              <>
                {/* D12: Kịch bản chờ duyệt — Editor mở để góp ý theo dòng */}
                {scriptsInReview.length > 0 && (
                  <Card data-testid='scripts-in-review'>
                    <CardHeader
                      title={t('scriptReview.desk.scriptsInReview', {
                        count: scriptsInReview.length,
                      })}
                    />
                    <CardBody>
                      <ul className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                        {scriptsInReview
                          .filter((c) => !paramChapterId || c.id === paramChapterId)
                          .map((c) => (
                            <li
                              key={c.id}
                              className='flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3'
                            >
                              <div className='min-w-0'>
                                <p className='truncate text-sm font-semibold text-stone-900'>
                                  {t('scriptReview.header.title', { number: c.chapterNumber })}
                                  {c.title ? `: ${c.title}` : ''}
                                </p>
                                <p className='text-xs text-stone-500'>
                                  {formatDate(c.scriptSubmittedAt)}
                                </p>
                              </div>
                              <button
                                type='button'
                                onClick={() =>
                                  navigate(buildScriptReviewUrl(workspaceId, seriesId, c.id))
                                }
                                className='shrink-0 rounded-full bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 transition-colors cursor-pointer'
                              >
                                {t('scriptReview.desk.openComments')}
                              </button>
                            </li>
                          ))}
                      </ul>
                    </CardBody>
                  </Card>
                )}

                {/* Concept Bible chờ xác nhận */}
                <div
                  data-testid='concept-bible-pending-row'
                  className='flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 shadow-2xs'
                >
                  <div className='flex items-center gap-2.5 min-w-0'>
                    <Palette className='w-4 h-4 text-orange-600 shrink-0' />
                    <span className='text-sm font-semibold text-stone-900'>
                      {t('desk.conceptBiblePending', { count: pendingBibleConcepts })}
                    </span>
                  </div>
                  <button
                    type='button'
                    onClick={() =>
                      navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'))
                    }
                    className='shrink-0 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 transition-colors cursor-pointer'
                  >
                    {t('desk.viewBible')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Phase: Sản xuất */}
        {!loading && !error && activePhase === 'in' && (
          <div className='space-y-4' data-testid='editor-phase-in-content'>
            {filteredItems.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className='w-5 h-5 text-emerald-600' />}
                title={t('desk.emptyTitle')}
                description={t('desk.emptyDesc')}
              />
            ) : (
              <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
                {filteredItems.map((item) => {
                  const isUnderReview = item.status === 'UnderReview';
                  const isOpening = openingReviewId === item.assignmentId;
                  const isLockedByOther = Boolean(
                    item.isGridItem &&
                    isUnderReview &&
                    item.reviewerUserId &&
                    item.reviewerUserId !== currentUserId,
                  );
                  const isLockedBySelf = Boolean(
                    item.isGridItem &&
                    isUnderReview &&
                    currentUserId &&
                    item.reviewerUserId === currentUserId,
                  );
                  const isSuggestedForSelf = Boolean(
                    item.isGridItem &&
                    item.status === 'Submitted' &&
                    currentUserId &&
                    item.reviewerUserId === currentUserId,
                  );

                  return (
                    <div
                      key={item.assignmentId}
                      className={`relative flex flex-col justify-between bg-white border rounded-xl p-4 sm:p-5 shadow-xs transition-all hover:shadow-md ${
                        item.isSelfSubmission
                          ? 'border-rose-300 bg-rose-50/20'
                          : 'border-stone-300 hover:border-orange-500'
                      }`}
                    >
                      {/* Top: Metadata & Title */}
                      <div>
                        {/* Stage & Status Row */}
                        <div className='flex items-center justify-between text-xs mb-2 pt-1'>
                          <Badge tone='neutral'>{item.stageName}</Badge>

                          <span className='flex items-center gap-1 text-stone-600 font-medium'>
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isUnderReview ? 'bg-sky-500' : 'bg-amber-500 animate-pulse'
                              }`}
                            />
                            {isUnderReview
                              ? t('desk.statusUnderReview')
                              : t('desk.statusSubmitted')}
                          </span>
                        </div>

                        {/* Main Title: Chapter & Scope */}
                        <div className='mb-2'>
                          <div className='flex items-center justify-between gap-2 flex-wrap'>
                            <h3 className='text-sm font-bold text-stone-900 leading-snug'>
                              {t('scriptReview.header.title', { number: item.chapterNumber })} ·{' '}
                              <span className='text-orange-700'>{item.scopeLabel}</span>
                            </h3>
                            <div className='flex items-center gap-1.5 flex-wrap'>
                              {isSuggestedForSelf && (
                                <span
                                  data-testid={`editor-assigned-to-you-${item.assignmentId}`}
                                  className='inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold'
                                >
                                  <User className='w-3 h-3 text-orange-600 shrink-0' />
                                  <span>{t('desk.assignedToYouChip')}</span>
                                </span>
                              )}
                              {item.isInputOutdated && (
                                <span
                                  data-testid={`editor-input-outdated-${item.assignmentId}`}
                                  className='inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold'
                                >
                                  <AlertCircle className='w-3 h-3 text-amber-700 shrink-0' />
                                  <span>{t('chapterReview.inputOutdatedBadge')}</span>
                                </span>
                              )}
                              {item.awaitingStageName && (
                                <Badge
                                  tone='warning'
                                  icon={
                                    <Clock
                                      className='w-3 h-3 text-amber-700 shrink-0'
                                      aria-hidden='true'
                                    />
                                  }
                                  data-testid={`editor-awaiting-stage-${item.assignmentId}`}
                                >
                                  {t('chapterReview.awaitingStageBadge', {
                                    stage: item.awaitingStageName,
                                  })}
                                </Badge>
                              )}
                            </div>
                          </div>
                          <p className='text-xs text-stone-600 mt-0.5 truncate'>
                            {item.chapterTitle || t('desk.untitledChapter')} ·{' '}
                            <span className='font-medium text-stone-900'>{item.stageName}</span>
                          </p>
                        </div>

                        {/* Artist & Submission Context */}
                        <div className='pt-2.5 pb-2 border-t border-stone-200 text-xs text-stone-600 space-y-1.5'>
                          <div className='flex items-center justify-between'>
                            <div className='flex items-center gap-1.5 truncate font-medium text-stone-900'>
                              {item.assigneeAvatarUrl ? (
                                <img
                                  src={item.assigneeAvatarUrl}
                                  alt={item.assigneeName || 'Avatar'}
                                  className='w-4 h-4 rounded-full object-cover shrink-0'
                                />
                              ) : (
                                <span className='w-4 h-4 rounded-full bg-stone-200 text-stone-700 flex items-center justify-center font-bold text-xs shrink-0'>
                                  {item.assigneeName
                                    ? item.assigneeName.charAt(0).toUpperCase()
                                    : 'A'}
                                </span>
                              )}
                              <span className='truncate'>
                                {item.assigneeName || t('desk.unknownArtist')}
                              </span>
                            </div>
                            <span className='text-stone-500 font-mono'>
                              {t('desk.attemptLabel', { attempt: item.submissionAttempt })}
                            </span>
                          </div>

                          <div className='flex items-center justify-between text-stone-500'>
                            <span>
                              {item.submittedAt
                                ? t('desk.submittedAt', { date: formatDate(item.submittedAt) })
                                : '—'}
                            </span>
                            {item.priority &&
                            (item.priority === 'Urgent' || (item.priority as any) === 4) ? (
                              <span className='text-rose-700 font-semibold'>
                                {t('desk.priorityUrgent')}
                              </span>
                            ) : null}
                          </div>

                          {item.openChangeRequestsCount > 0 && (
                            <div className='pt-1 text-amber-800 flex items-center gap-1 font-medium'>
                              <span className='w-1.5 h-1.5 rounded-full bg-amber-500' />
                              <span>
                                {t('desk.openChangeRequests', {
                                  count: item.openChangeRequestsCount,
                                })}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Anti-Self-Approval Note (Rule BR-26) */}
                        {item.isSelfSubmission && (
                          <div className='mt-1 mb-2 p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-1.5 leading-relaxed'>
                            <ShieldAlert className='w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5' />
                            <div>
                              <span className='font-bold'>{t('desk.toast.fourEyesTitle')}:</span>{' '}
                              {t('desk.selfSubmissionNotice')}
                            </div>
                          </div>
                        )}

                        {isLockedByOther && (
                          <div
                            data-testid={`editor-locked-by-other-${item.assignmentId}`}
                            className='mt-1 mb-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-1.5 font-medium'
                          >
                            <Lock className='w-3.5 h-3.5 text-amber-600 shrink-0' />
                            <span>
                              {t('chapterReview.underReviewBy', {
                                name: item.reviewerName || item.reviewerUserId || '',
                              })}
                            </span>
                          </div>
                        )}

                        {isLockedBySelf && (
                          <div className='mt-1 mb-2 p-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-xs flex items-center gap-1.5 font-medium'>
                            <Eye className='w-3.5 h-3.5 text-sky-600 shrink-0' />
                            <span>{t('chapterReview.underReviewByYou')}</span>
                          </div>
                        )}
                      </div>

                      {/* Footer & Action Button (D5) */}
                      <div className='pt-2.5 mt-2 border-t border-stone-200 space-y-2'>
                        <div className='flex flex-wrap items-center justify-end gap-2'>
                          {item.isSelfSubmission ? (
                            <button
                              type='button'
                              disabled
                              className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-stone-400 bg-stone-100 border border-stone-200 cursor-not-allowed'
                              title={t('desk.lockedSelfTitle')}
                            >
                              <Lock className='w-3 h-3' />
                              <span>{t('desk.lockedSelfAction')}</span>
                            </button>
                          ) : item.isGridItem ? (
                            <>
                              {isProducer && isLockedByOther && (
                                <button
                                  type='button'
                                  data-testid={`editor-force-release-${item.assignmentId}`}
                                  disabled={gridBusyTaskId !== null}
                                  onClick={() => void handleReleaseGridReview(item)}
                                  className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 transition-colors cursor-pointer disabled:opacity-50'
                                >
                                  <RotateCcw className='w-3.5 h-3.5' />
                                  <span>{t('chapterReview.forceReleaseReviewBtn')}</span>
                                </button>
                              )}
                              {isLockedBySelf && (
                                <button
                                  type='button'
                                  data-testid={`editor-release-own-${item.assignmentId}`}
                                  disabled={gridBusyTaskId !== null}
                                  onClick={() => void handleReleaseGridReview(item)}
                                  className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 border border-stone-300 transition-colors cursor-pointer disabled:opacity-50'
                                >
                                  <RotateCcw className='w-3.5 h-3.5' />
                                  <span>{t('chapterReview.releaseReviewBtn')}</span>
                                </button>
                              )}
                              <button
                                type='button'
                                data-testid={`editor-open-grid-review-${item.assignmentId}`}
                                disabled={isLockedByOther || gridBusyTaskId !== null}
                                onClick={() => void handleOpenGridReview(item)}
                                className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                              >
                                <Eye className='w-3.5 h-3.5 text-orange-500' />
                                <span>
                                  {gridBusyTaskId === `open:${item.assignmentId}`
                                    ? t('desk.opening')
                                    : t('chapterReview.openDetailReview')}
                                </span>
                              </button>
                              <button
                                type='button'
                                onClick={() =>
                                  navigate(
                                    `/workspaces/${workspaceId}/series/${seriesId}/workspace?chapterId=${encodeURIComponent(item.chapterId)}&board=grid-v3`,
                                  )
                                }
                                className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-stone-900 bg-stone-100 hover:bg-stone-200 border border-stone-300 transition-colors cursor-pointer'
                              >
                                <Eye className='w-3.5 h-3.5 text-orange-600' />
                                <span>{t('desk.openGridV3')}</span>
                              </button>
                              {/* D5: Nút Duyệt và Trả nhanh chỉ hiện khi isLockedBySelf */}
                              {isLockedBySelf && (
                                <>
                                  <button
                                    type='button'
                                    data-testid={`editor-reject-toggle-${item.assignmentId}`}
                                    disabled={gridBusyTaskId !== null}
                                    onClick={() => {
                                      setRejectingGridTaskId((prev) =>
                                        prev === item.assignmentId ? null : item.assignmentId,
                                      );
                                      setRejectComment('');
                                    }}
                                    className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                                  >
                                    <RotateCcw className='w-3.5 h-3.5' />
                                    <span>{t('chapterReview.gate2GridRequestChanges')}</span>
                                  </button>
                                  <button
                                    type='button'
                                    data-testid={`editor-approve-grid-${item.assignmentId}`}
                                    disabled={
                                      Boolean(item.isInputOutdated) ||
                                      Boolean(item.awaitingStageName) ||
                                      gridBusyTaskId !== null
                                    }
                                    onClick={() => void handleApproveGridItem(item)}
                                    className='inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                                  >
                                    <CheckCircle2 className='w-3.5 h-3.5' />
                                    <span>
                                      {gridBusyTaskId === `approve:${item.assignmentId}`
                                        ? t('desk.approving')
                                        : t('desk.approveShort')}
                                    </span>
                                  </button>
                                </>
                              )}
                            </>
                          ) : isUnderReview ? (
                            <button
                              type='button'
                              onClick={() => handleContinueReview(item)}
                              className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 active:bg-stone-950 shadow-xs transition-colors cursor-pointer'
                            >
                              <Eye className='w-3.5 h-3.5' />
                              <span>{t('desk.continueReviewAction')}</span>
                            </button>
                          ) : (
                            <button
                              type='button'
                              onClick={() => handleOpenReview(item)}
                              disabled={isOpening}
                              className='inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 active:bg-orange-800 shadow-xs transition-colors cursor-pointer disabled:opacity-50'
                            >
                              <Eye className={`w-3.5 h-3.5 ${isOpening ? 'animate-spin' : ''}`} />
                              <span>
                                {isOpening ? t('desk.opening') : t('desk.openReviewAction')}
                              </span>
                            </button>
                          )}
                        </div>

                        {item.isGridItem &&
                          !item.isSelfSubmission &&
                          isLockedBySelf &&
                          rejectingGridTaskId === item.assignmentId && (
                            <div className='rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 space-y-2'>
                              <textarea
                                rows={2}
                                value={rejectComment}
                                onChange={(e) => setRejectComment(e.target.value)}
                                placeholder={t('chapterReview.gate2GridCommentPlaceholder')}
                                aria-label={t('desk.rejectCommentAria')}
                                className='w-full rounded border border-rose-300 bg-white px-2.5 py-1.5 text-xs text-stone-900'
                              />
                              <div className='flex items-center justify-end gap-1.5'>
                                <button
                                  type='button'
                                  onClick={() => {
                                    setRejectingGridTaskId(null);
                                    setRejectComment('');
                                  }}
                                  className='px-2.5 py-1 rounded border border-stone-300 bg-white text-xs font-semibold text-stone-700 cursor-pointer'
                                >
                                  {t('desk.cancel')}
                                </button>
                                <button
                                  type='button'
                                  data-testid={`editor-confirm-reject-${item.assignmentId}`}
                                  disabled={gridBusyTaskId !== null || !rejectComment.trim()}
                                  onClick={() => void handleRejectGridItem(item)}
                                  className='px-3 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50'
                                >
                                  {gridBusyTaskId === `reject:${item.assignmentId}`
                                    ? t('desk.sending')
                                    : t('chapterReview.gate2GridConfirmReturn')}
                                </button>
                              </div>
                            </div>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Phase: Hậu kỳ */}
        {!loading && !error && activePhase === 'post' && (
          <div className='space-y-4' data-testid='editor-phase-post-content'>
            {isPostEmpty ? (
              <EmptyState
                icon={<CheckCircle2 className='w-5 h-5 text-emerald-600' />}
                title={t('desk.emptyPostTitle')}
                description={t('desk.emptyPostDesc')}
              />
            ) : (
              <>
                {/* (a) Bản dịch chờ duyệt */}
                {chaptersWithEditionsInReview.length > 0 && (
                  <Card data-testid='editions-in-review'>
                    <CardHeader
                      title={t('desk.editionsInReviewTitle', {
                        count: chaptersWithEditionsInReview.length,
                      })}
                    />
                    <CardBody>
                      <ul className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                        {chaptersWithEditionsInReview.map((c) => (
                          <li
                            key={c.chapterId}
                            data-testid={`edition-review-chapter-${c.chapterId}`}
                            className='flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3'
                          >
                            <div className='min-w-0'>
                              <p className='truncate text-sm font-semibold text-stone-900'>
                                {t('desk.chapterEditionsInReview', {
                                  number: c.chapterNumber,
                                  count: c.editionsInReview,
                                })}
                              </p>
                              {c.title && (
                                <p className='text-xs text-stone-500 truncate'>{c.title}</p>
                              )}
                            </div>
                            <Badge tone='info'>{t('desk.statusUnderReview')}</Badge>
                          </li>
                        ))}
                      </ul>
                    </CardBody>
                  </Card>
                )}

                {/* (b) Trạng thái chốt chương */}
                {chaptersReadyOrApproved.length > 0 && (
                  <Card data-testid='chapter-close-status-card'>
                    <CardHeader title={t('desk.chapterCloseStatusTitle')} />
                    <CardBody>
                      <ul className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                        {chaptersReadyOrApproved.map((c) => {
                          const isReady = isReadyForChapterApproval(c);
                          const label = isReady
                            ? t('desk.waitingProducerClose')
                            : t('desk.chapterApprovedWaitingHandoff');
                          return (
                            <li
                              key={c.chapterId}
                              data-testid={`chapter-close-status-${c.chapterId}`}
                              className='flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/60 px-4 py-3'
                            >
                              <div className='min-w-0'>
                                <p className='truncate text-sm font-semibold text-stone-900'>
                                  {t('scriptReview.header.title', { number: c.chapterNumber })}
                                  {c.title ? `: ${c.title}` : ''}
                                </p>
                              </div>
                              <span
                                data-testid={`chapter-close-badge-${c.chapterId}`}
                                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                  isReady
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {label}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </CardBody>
                  </Card>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
