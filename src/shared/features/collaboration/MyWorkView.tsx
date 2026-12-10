import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, CountChip, IconButton, PageHeader, Spinner } from '@/shared/ui';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  ChevronRight,
  ClipboardList,
  CalendarClock,
  Film,
  Layers,
  MessageSquare,
  Palette,
  PenLine,
  RefreshCw,
  CheckCircle2,
  Globe,
  RotateCcw,
  User,
} from 'lucide-react';
import { assignmentService } from '@/services/assignment.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import {
  bibleService,
  type BibleDesignQueueItemDto,
  type BibleEntryDto,
} from '@/services/bible.service';
import type { StageTaskDto, TaskGridReviewItemDto, TaskGridStageDto } from '@/types';
import { TaskGridReviewCard, TaskLotWorkCard, type MyTaskLotViewItem } from './TaskGridWorkCards';
import { TranslationEditionCard } from './TranslationEditionCard';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';
import { errorMessage, isReviewerRole } from './collaborationRules';
import { PageContainer } from '@/shared/components/PageContainer';
import {
  ContinueCard,
  DesignStatus,
  DesignThumb,
  OverviewEmpty,
  OverviewLinkButton,
  OverviewList,
  OverviewMetrics,
  OverviewPanel,
  OverviewRow,
} from './WorkspaceOverview';
import { useTranslation } from '@/lib/i18n';
import { buildArtistTaskGridUrl, buildBibleUrl, buildScriptEditorUrl } from '@/app/routePaths';
import {
  isOpenEditionTask,
  isOpenTaskLot,
  isOpenWorkCell,
  writableChapters,
} from '@/shared/lib/personalWork';
import { lotHref } from '@/shared/views/myWorkItems';
import { todosFromBibleCells, type MyTodo } from '@/shared/lib/myTodos';
import { BibleArtistAssignments } from '@/shared/features/series-bible/BibleArtistAssignments';
import { formatWorkDeadline, workDeadlineBucket, workStageLabel } from '@/shared/lib/workDisplay';
import {
  formatChapterLabel,
  stageKindOf,
} from '@/shared/features/pipeline-board/productionBoard.utils';

interface MyWorkViewProps {
  currentUserId?: string | null;
  workspaceRole?: string | null;
  onShowToast?: (title: string, desc: string) => void;
}

type Tab = 'mine' | 'review' | 'all' | 'studio' | 'completed' | 'bible';
const deadlineBuckets = ['overdue', 'soon', 'later', 'undated'] as const;

/**
 * "Công việc của tôi" theo Series (CF2 + CF3): mọi vai trò làm nội dung vào đây để bắt đầu, tải artwork, nộp, xử lý yêu cầu sửa;
 * Editor/Producer thấy thêm hàng chờ duyệt. Danh sách lấy hoàn toàn từ Backend.
 */
export const MyWorkView: React.FC<MyWorkViewProps> = ({
  currentUserId,
  workspaceRole,
  onShowToast,
}) => {
  const { workspaceId, seriesId } = useParams();
  const { t, lang: locale } = useTranslation('collaboration');
  const [searchParams, setSearchParams] = useSearchParams();
  const reviewer = isReviewerRole(workspaceRole);
  const normalizedRole = String(workspaceRole || '').toUpperCase();
  const isWriter = normalizedRole === 'WRITER';
  const isArtist = normalizedRole === 'ARTIST';
  const isFeedbackView = searchParams.get('view') === 'feedback';

  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [stages, setStages] = useState<PipelineStageDto[]>([]);
  const [members, setMembers] = useState<WorkspaceMemberDto[]>([]);
  const [seriesTitle, setSeriesTitle] = useState('');
  const [writerBibleEntries, setWriterBibleEntries] = useState<BibleEntryDto[]>([]);
  const [writerDesignQueue, setWriterDesignQueue] = useState<BibleDesignQueueItemDto[]>([]);
  const [chapterId, setChapterId] = useState<string>(searchParams.get('chapterId') ?? '');
  const [tab, setTab] = useState<Tab>(() => (reviewer ? 'review' : 'mine'));
  const [deadlineFilter, setDeadlineFilter] = useState<(typeof deadlineBuckets)[number] | null>(
    null,
  );
  const [loadingChapters, setLoadingChapters] = useState(true);
  const [chapterReload, setChapterReload] = useState(0);
  const [loadingWork, setLoadingWork] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [studioLots, setStudioLots] = useState<MyTaskLotViewItem[]>([]);
  const [loadingStudio, setLoadingStudio] = useState(false);
  const [gridLots, setGridLots] = useState<MyTaskLotViewItem[]>([]);
  const [gridReviewItems, setGridReviewItems] = useState<TaskGridReviewItemDto[]>([]);
  const [artistDesignQueue, setArtistDesignQueue] = useState<BibleDesignQueueItemDto[]>([]);
  const [artistDesignError, setArtistDesignError] = useState(false);
  const [artistDesignLoading, setArtistDesignLoading] = useState(false);
  const [artistDesignReload, setArtistDesignReload] = useState(0);
  const [editionTasks, setEditionTasks] = useState<EditionTaskDto[]>([]);
  const [editorBibleTodos, setEditorBibleTodos] = useState<MyTodo[]>([]);
  const isEditor = normalizedRole === 'EDITOR';

  const highlightedId = searchParams.get('taskId') || searchParams.get('assignmentId');
  const chaptersRef = useRef<ChapterDto[]>([]);
  chaptersRef.current = chapters;

  useEffect(() => {
    if (!seriesId) return;
    seriesService
      .getSeriesById(seriesId)
      .then((s) => {
        setSeriesTitle(s?.title ?? '');
      })
      .catch(() => {
        setSeriesTitle('');
      });
  }, [seriesId]);

  useEffect(() => {
    if (!isArtist || !seriesId) {
      setArtistDesignQueue([]);
      return;
    }
    let cancelled = false;
    setArtistDesignQueue([]);
    setArtistDesignLoading(true);
    const load = async () => {
      try {
        const queue = await bibleService.getBibleDesignQueue(seriesId, {
          assignedToMe: true,
          includeCompleted: true,
        });
        if (!cancelled) {
          setArtistDesignQueue(
            (queue ?? []).filter(
              (item) =>
                item.assignedArtistUserId &&
                (!currentUserId || item.assignedArtistUserId === currentUserId),
            ),
          );
          setArtistDesignError(false);
        }
      } catch {
        if (!cancelled) setArtistDesignError(true);
      } finally {
        if (!cancelled) setArtistDesignLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(() => void load(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isArtist, seriesId, currentUserId, artistDesignReload]);

  // TASK-44.3: Editor thấy hàng "Chờ khoá Canon" của series, cùng nguồn ô việc Bible với /me/work.
  useEffect(() => {
    if (!isEditor || !seriesId || typeof bibleService.getBibleWorkCells !== 'function') {
      setEditorBibleTodos([]);
      return;
    }
    let cancelled = false;
    bibleService
      .getBibleWorkCells(seriesId, true)
      .then((cells) => {
        if (cancelled) return;
        setEditorBibleTodos(
          todosFromBibleCells('', cells ?? []).filter(
            (todo) => todo.bibleCell?.kind === 'EditorLock',
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setEditorBibleTodos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isEditor, seriesId]);

  useEffect(() => {
    if (!seriesId || !isWriter) return;
    let cancelled = false;
    void Promise.all([
      bibleService.getSeriesBible(seriesId).catch(() => null),
      bibleService.getBibleDesignQueue(seriesId).catch(() => []),
    ]).then(([bible, queue]) => {
      if (cancelled) return;
      setWriterBibleEntries(bible?.entries ?? []);
      setWriterDesignQueue(queue ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [isWriter, seriesId]);

  // Chương, pipeline và thành viên của Series
  useEffect(() => {
    if (!seriesId) return;
    let cancelled = false;
    (async () => {
      setLoadingChapters(true);
      setError(null);
      try {
        const [chapterPage, pipeline, memberList] = await Promise.all([
          chapterService.getChaptersBySeries(seriesId, 1, 50),
          pipelineService.getSeriesPipeline(seriesId).catch(() => null),
          // Tên người làm lấy từ thành viên Workspace (route /series/{id}/members không tồn tại ở Backend)
          workspaceId ? workspaceService.getMembers(workspaceId) : Promise.resolve([]),
        ]);
        if (cancelled) return;
        const extraPages =
          isWriter && chapterPage.totalPages > 1
            ? await Promise.all(
                Array.from({ length: chapterPage.totalPages - 1 }, (_, index) =>
                  chapterService.getChaptersBySeries(seriesId, index + 2, 50),
                ),
              )
            : [];
        if (cancelled) return;
        setChapters([...chapterPage.items, ...extraPages.flatMap((page) => page.items)]);
        if (pipeline?.stages) setStages(pipeline.stages);
        setMembers(memberList ?? []);
        setChapterId((current) => current || 'ALL_STUDIO');
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, t('myWork.loadChaptersError')));
      } finally {
        if (!cancelled) setLoadingChapters(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seriesId, workspaceId, chapterReload, isWriter, t]);

  const loadWork = useCallback(
    async (silent = false) => {
      if (!chapterId) return;
      if (!silent) setLoadingWork(true);
      try {
        if (chapterId === 'ALL_STUDIO') {
          if (!workspaceId) return;
          const [myLotsRes, reviewQueueRes] = await Promise.all([
            typeof assignmentService.getMyTaskLots === 'function'
              ? assignmentService
                  .getMyTaskLots(workspaceId, {
                    seriesId: seriesId || undefined,
                    includeCompleted: true,
                  })
                  .catch((err) => {
                    if (err?.status === 404 || err?.response?.status === 404) return [];
                    throw err;
                  })
              : Promise.resolve([]),
            reviewer && typeof assignmentService.getTaskGridReviewQueue === 'function'
              ? assignmentService
                  .getTaskGridReviewQueue(workspaceId, {
                    seriesId: seriesId || undefined,
                  })
                  .catch((err) => {
                    if (err?.status === 404 || err?.response?.status === 404) return [];
                    throw err;
                  })
              : Promise.resolve([]),
          ]);
          setGridLots(
            (myLotsRes || []).map((lot) => ({
              ...lot,
              assigneeUserId: currentUserId ?? undefined,
            })),
          );
          setGridReviewItems(reviewQueueRes || []);
        } else {
          const grid =
            typeof assignmentService.getTaskGrid === 'function'
              ? await assignmentService.getTaskGrid(chapterId).catch(() => null)
              : null;
          const activeGridTasks = (grid?.tasks ?? []).filter((t) => t.status !== 'Cancelled');

          if (grid && activeGridTasks.length > 0) {
            const chapMeta = chaptersRef.current.find((c) => c.id === chapterId);
            const pageMap = new Map<string, number>(
              (grid.pages ?? []).map((p) => [p.id, p.pageNumber] as const),
            );
            const stageMap = new Map<string, TaskGridStageDto>(
              (grid.stages ?? []).map((s) => [s.id, s] as [string, TaskGridStageDto]),
            );

            const lotsFromGrid: MyTaskLotViewItem[] = (grid.lots ?? [])
              .filter((l) => l.status !== 'Closed')
              .sort((a, b) => {
                if (a.status !== b.status) return a.status === 'Active' ? -1 : 1;
                const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
                const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
                return da - db;
              })
              .map((lot) => {
                const stg = stageMap.get(lot.pipelineStageId);
                const cells = activeGridTasks
                  .filter((t) => t.lotId === lot.id)
                  .map((t) => ({
                    id: t.id,
                    pageId: t.pageId,
                    pageNumber: t.pageId ? (pageMap.get(t.pageId) ?? null) : null,
                    status: t.status,
                    isStartable: t.isStartable,
                    isInputOutdated: t.isInputOutdated,
                    outdatedReason: t.outdatedReason,
                    lastDecisionComment: t.lastDecisionComment ?? null,
                    reopenReason: t.reopenReason ?? null,
                    attemptCount: t.attemptCount ?? 0,
                    flaggedPanelIds: t.flaggedPanelIds ?? [],
                  }))
                  .sort((a, b) => (a.pageNumber ?? -1) - (b.pageNumber ?? -1));

                return {
                  id: lot.id,
                  seriesId: seriesId || '',
                  seriesTitle: t('myWork.currentSeries'),
                  chapterId,
                  chapterNumber: chapMeta?.chapterNumber ?? 0,
                  chapterTitle: chapMeta?.title ?? null,
                  pipelineStageId: lot.pipelineStageId,
                  stageName: stg?.name || t('myWork.defaultStage'),
                  stageOrder: stg?.stageOrder ?? 0,
                  stageColorCode: null,
                  assignedRole: lot.assignedRole,
                  brief: lot.brief,
                  dueDate: lot.dueDate,
                  status: lot.status === 'Completed' ? 'Completed' : 'Active',
                  isOverdue: lot.isOverdue,
                  tasks: cells,
                  assigneeUserId: lot.assigneeUserId,
                };
              })
              .filter((lot) => lot.tasks.length > 0);

            const reviewsFromGrid: TaskGridReviewItemDto[] = activeGridTasks
              .filter((t) => {
                const stg = stageMap.get(t.pipelineStageId);
                return (
                  stg?.isEnabled !== false &&
                  (t.status === 'Submitted' || t.status === 'UnderReview')
                );
              })
              .map((t) => {
                const stg = stageMap.get(t.pipelineStageId);
                return {
                  taskId: t.id,
                  seriesId: seriesId || '',
                  seriesTitle: t('myWork.currentSeries'),
                  chapterId,
                  chapterNumber: chapMeta?.chapterNumber ?? 0,
                  chapterTitle: chapMeta?.title ?? null,
                  pipelineStageId: t.pipelineStageId,
                  stageName: stg?.name || t('myWork.defaultStage'),
                  pageId: t.pageId,
                  pageNumber: t.pageId ? (pageMap.get(t.pageId) ?? null) : null,
                  status: t.status === 'UnderReview' ? 'UnderReview' : 'Submitted',
                  assigneeUserId: t.assigneeUserId,
                  reviewerUserId: t.reviewerUserId,
                  reviewerName: null,
                  isInputOutdated: t.isInputOutdated,
                  attemptNumber: t.attemptCount && t.attemptCount > 0 ? t.attemptCount : null,
                  submittedAt: null,
                };
              });

            setGridLots(lotsFromGrid);
            setGridReviewItems(reviewsFromGrid);
          } else {
            setGridLots([]);
            setGridReviewItems([]);
          }
        }
      } catch (err) {
        setError(errorMessage(err, t('myWork.loadWorkError')));
      } finally {
        if (!silent) setLoadingWork(false);
      }
    },
    [chapterId, workspaceId, seriesId, reviewer, currentUserId, t],
  );

  useEffect(() => {
    void loadWork();
  }, [loadWork]);

  // Plan 16 LTD-12: việc Dịch là ấn bản ngôn ngữ (không phải lô việc) nên tải riêng.
  const loadEditionTasks = useCallback(async () => {
    if (!workspaceId || !chapterId || typeof chapterEditionService.getMyEditionTasks !== 'function')
      return;
    try {
      const all = await chapterEditionService.getMyEditionTasks();
      setEditionTasks(
        (all ?? []).filter(
          (task) =>
            task.workspaceId === workspaceId &&
            (!seriesId || task.seriesId === seriesId) &&
            (chapterId === 'ALL_STUDIO' || task.chapterId === chapterId),
        ),
      );
    } catch (err) {
      setError(errorMessage(err, t('myWork.loadWorkError')));
    }
  }, [workspaceId, seriesId, chapterId, t]);

  useEffect(() => {
    void loadEditionTasks();
  }, [loadEditionTasks]);

  // Việc cá nhân xuyên chương/series của cả Studio (CF2 Cross-Chapter Worklist - ưu tiên Lưới V3)
  const loadStudioWork = useCallback(
    async (silent = false) => {
      if (!workspaceId) return;
      if (!silent) setLoadingStudio(true);
      try {
        const lotsRes =
          typeof assignmentService.getMyTaskLots === 'function'
            ? await assignmentService
                .getMyTaskLots(workspaceId, { includeCompleted: true })
                .catch((err) => {
                  if (err?.status === 404 || err?.response?.status === 404) return [];
                  throw err;
                })
            : [];
        setStudioLots(
          (lotsRes || []).map((lot) => ({
            ...lot,
            assigneeUserId: currentUserId ?? undefined,
          })),
        );
      } catch (err) {
        setError(errorMessage(err, t('myWork.loadStudioError')));
      } finally {
        if (!silent) setLoadingStudio(false);
      }
    },
    [workspaceId, currentUserId, t],
  );

  useEffect(() => {
    if (tab === 'studio') void loadStudioWork();
  }, [tab, loadStudioWork]);

  const applyLotCellUpdates = useCallback(
    (targetChapterId: string, updates: Array<Partial<StageTaskDto> & { id: string }>) => {
      if (!updates.length) return;
      const byId = new Map(updates.map((u) => [u.id, u]));
      const patchLots = (lots: MyTaskLotViewItem[]): MyTaskLotViewItem[] =>
        lots.map((lot) =>
          lot.chapterId !== targetChapterId
            ? lot
            : {
                ...lot,
                tasks: lot.tasks.map((cell) => {
                  const patch = byId.get(cell.id);
                  if (!patch) return cell;
                  return {
                    ...cell,
                    status: patch.status ?? cell.status,
                    isStartable: patch.isStartable ?? cell.isStartable,
                    isInputOutdated: patch.isInputOutdated ?? cell.isInputOutdated,
                    outdatedReason:
                      patch.outdatedReason !== undefined
                        ? patch.outdatedReason
                        : cell.outdatedReason,
                    lastDecisionComment:
                      patch.lastDecisionComment !== undefined
                        ? patch.lastDecisionComment
                        : cell.lastDecisionComment,
                    reopenReason:
                      patch.reopenReason !== undefined ? patch.reopenReason : cell.reopenReason,
                    attemptCount:
                      patch.attemptCount !== undefined ? patch.attemptCount : cell.attemptCount,
                    flaggedPanelIds:
                      patch.flaggedPanelIds !== undefined
                        ? patch.flaggedPanelIds
                        : cell.flaggedPanelIds,
                  };
                }),
              },
        );
      setGridLots(patchLots);
      setStudioLots(patchLots);
      setGridReviewItems((prev) =>
        prev.filter((item) => {
          const patch = byId.get(item.taskId);
          if (!patch || !patch.status) return true;
          return patch.status === 'Submitted' || patch.status === 'UnderReview';
        }),
      );
    },
    [],
  );

  const memberName = (userId: string) => {
    const m = members.find((x) => x.userId === userId);
    return m
      ? m.fullName || m.email.split('@')[0]
      : userId === currentUserId
        ? t('myWork.you')
        : userId.slice(0, 8);
  };

  const mineGridLots = useMemo(
    () =>
      gridLots.filter(
        (lot) => !currentUserId || !lot.assigneeUserId || lot.assigneeUserId === currentUserId,
      ),
    [gridLots, currentUserId],
  );
  const openGridLots = useMemo(() => mineGridLots.filter(isOpenTaskLot), [mineGridLots]);
  const completedLots = useMemo(
    () => mineGridLots.filter((lot) => lot.status === 'Completed'),
    [mineGridLots],
  );
  const artistDeadlineGroups = deadlineBuckets.map((id) => ({
    id,
    lots: openGridLots.filter((lot) => workDeadlineBucket(lot.dueDate) === id),
  }));

  const visibleGridLots = useMemo(() => {
    if (tab === 'mine') {
      return deadlineFilter
        ? openGridLots.filter((lot) => workDeadlineBucket(lot.dueDate) === deadlineFilter)
        : openGridLots;
    }
    if (tab === 'completed') return completedLots;
    if (tab === 'all') return gridLots;
    return [];
  }, [tab, openGridLots, gridLots, deadlineFilter, completedLots]);

  const openEditionTasks = useMemo(() => editionTasks.filter(isOpenEditionTask), [editionTasks]);
  const visibleEditionTasks = useMemo(() => {
    if (tab === 'mine') {
      return deadlineFilter
        ? openEditionTasks.filter((task) => workDeadlineBucket(task.dueDate) === deadlineFilter)
        : openEditionTasks;
    }
    if (tab === 'completed') return editionTasks.filter((task) => !isOpenEditionTask(task));
    if (tab === 'all') return editionTasks;
    return [];
  }, [tab, editionTasks, openEditionTasks, deadlineFilter]);

  // Thẻ Dịch đứng ngay sau thẻ lô cuối cùng của cùng chương; chương không có lô thì xếp cuối.
  const lastLotIdByChapter = useMemo(
    () => new Map(visibleGridLots.map((lot) => [lot.chapterId, lot.id] as const)),
    [visibleGridLots],
  );
  const editionTasksOfLot = (lot: MyTaskLotViewItem) =>
    lastLotIdByChapter.get(lot.chapterId) === lot.id
      ? visibleEditionTasks.filter((task) => task.chapterId === lot.chapterId)
      : [];
  const looseEditionTasks = visibleEditionTasks.filter(
    (task) => !lastLotIdByChapter.has(task.chapterId),
  );
  const renderEditionTask = (task: EditionTaskDto) =>
    workspaceId ? (
      <TranslationEditionCard
        key={task.editionId}
        workspaceId={workspaceId}
        task={task}
        showSeriesHeader={chapterId === 'ALL_STUDIO'}
      />
    ) : null;

  const visibleGridReviews = useMemo(() => {
    if (tab === 'review') return gridReviewItems;
    if (tab === 'all' && chapterId === 'ALL_STUDIO') return gridReviewItems;
    return [];
  }, [tab, gridReviewItems, chapterId]);

  const counts = {
    mine: openGridLots.length + openEditionTasks.length,
    review: gridReviewItems.length,
    all:
      gridLots.length +
      editionTasks.length +
      (chapterId === 'ALL_STUDIO' ? gridReviewItems.length : 0),
    studio: studioLots.length,
    completed: completedLots.length + editionTasks.length - openEditionTasks.length,
    bible: artistDesignQueue.length,
  };

  const hasHighlightedInData = useMemo(() => {
    if (!highlightedId) return false;
    return (
      gridLots.some((l) => l.id === highlightedId || l.tasks.some((c) => c.id === highlightedId)) ||
      gridReviewItems.some((r) => r.taskId === highlightedId)
    );
  }, [highlightedId, gridLots, gridReviewItems]);

  // Với Reviewer (Editor / Producer):
  // 1. Tự động chuyển khỏi tab 'mine' nếu không có việc cá nhân (tránh màn hình trống 0 việc)
  // 2. Ưu tiên tab 'review' nếu có việc đang chờ duyệt; nếu không có việc chờ duyệt thì mở 'all'
  useEffect(() => {
    if (reviewer) {
      if (tab === 'mine' && counts.mine === 0) {
        setTab(counts.review > 0 ? 'review' : 'all');
      } else if (tab === 'review' && counts.review === 0 && counts.all > 0 && counts.mine === 0) {
        setTab('all');
      }
    }
  }, [reviewer, counts.mine, counts.review, counts.all, tab]);

  // Mở từ thông báo: cuộn tới đúng việc sau khi danh sách đã vẽ xong
  useEffect(() => {
    if (!highlightedId || loadingWork) return;
    const timer = setTimeout(() => {
      document
        .getElementById(`assignment-${highlightedId}`)
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }, 150);
    return () => clearTimeout(timer);
  }, [highlightedId, loadingWork]);

  const selectChapter = (id: string) => {
    setChapterId(id);
    setSearchParams(
      id && id !== 'ALL_STUDIO' ? { chapterId: id } : id === 'ALL_STUDIO' ? { view: 'all' } : {},
    );
  };

  type TabItem = {
    key: Tab;
    label: string;
    icon: React.ReactNode;
    tooltip: string;
    badgeAlert?: boolean;
  };

  const baseTabs: TabItem[] = reviewer
    ? [
        {
          key: 'review',
          label: t('myWork.tabs.review'),
          icon: <CheckCircle2 className='w-3.5 h-3.5 text-amber-600' />,
          tooltip: t('myWork.tabs.reviewTooltip'),
          badgeAlert: counts.review > 0,
        },
        {
          key: 'all',
          label: t('myWork.tabs.all'),
          icon: <Layers className='w-3.5 h-3.5' />,
          tooltip: t('myWork.tabs.allTooltip'),
        },
        {
          key: 'mine',
          label: t('myWork.tabs.mine'),
          icon: <User className='w-3.5 h-3.5' />,
          tooltip: t('myWork.tabs.mineTooltip'),
        },
      ]
    : [
        {
          key: 'mine',
          label: t('myWork.tabs.mine'),
          icon: <User className='w-3.5 h-3.5' />,
          tooltip: t('myWork.tabs.mineTooltip'),
        },
        {
          key: 'all',
          label: t('myWork.tabs.all'),
          icon: <Layers className='w-3.5 h-3.5' />,
          tooltip: t('myWork.tabs.allTooltip'),
        },
      ];
  const workTabs: TabItem[] = isArtist
    ? [
        ...baseTabs,
        {
          key: 'bible',
          label: t('bible.productionBoard.bibleTab'),
          tooltip: t('bible.productionBoard.bibleTab'),
          icon: <BookOpen className='w-3.5 h-3.5' />,
        },
        {
          key: 'completed',
          label: t('workLabels.completed'),
          tooltip: t('workLabels.completed'),
          icon: <CheckCircle2 className='w-3.5 h-3.5' />,
        },
      ]
    : baseTabs;
  const tabs: TabItem[] = workspaceId
    ? [
        ...workTabs,
        {
          key: 'studio' as Tab,
          label: t('myWork.tabs.studio'),
          icon: <Globe className='w-3.5 h-3.5' />,
          tooltip: t('myWork.tabs.studioTooltip'),
        },
      ]
    : workTabs;
  const isStudioTab = tab === 'studio';
  const currentMember = members.find((m) => m.userId === currentUserId);
  const currentMemberName =
    currentMember?.fullName ||
    (typeof window !== 'undefined' ? localStorage.getItem('userName') : null) ||
    '—';
  const artistCells = openGridLots.flatMap((lot) => lot.tasks.filter(isOpenWorkCell));
  const artistPrimaryLot =
    openGridLots.find((lot) =>
      lot.tasks.some((cell) => ['ReworkRequired', 'InProgress', 'Assigned'].includes(cell.status)),
    ) || openGridLots[0];
  const artistProductionReworks = openGridLots.flatMap((lot) =>
    lot.tasks.filter((cell) => cell.status === 'ReworkRequired').map((cell) => ({ lot, cell })),
  );
  const artistRevisionCells = artistProductionReworks.map(({ cell }) => cell);
  const artistDesignReworks = artistDesignQueue.filter(
    (item) => item.isPriorityRework || item.reviewStatus === 'ReworkRequired',
  );
  const artistSummary = {
    assigned: openGridLots.length,
    pendingReview: artistCells.filter((cell) => ['Submitted', 'UnderReview'].includes(cell.status))
      .length,
    revisions: artistRevisionCells.length + artistDesignReworks.length,
  };

  const scrollToSection = (id: string) => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById(id)
      ?.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  const writerOpenChapters = useMemo(() => writableChapters(chapters), [chapters]);
  const writerActiveChapter = writerOpenChapters.find(
    (chapter) => chapter.scriptStatus !== 'InReview',
  );
  const writerAssignedChapterCount = writerOpenChapters.length;

  const writerWritingCount = useMemo(
    () => writerOpenChapters.filter((chapter) => chapter.scriptStatus !== 'InReview').length,
    [writerOpenChapters],
  );

  const writerWaitingReviewCount = useMemo(
    () => writerOpenChapters.filter((chapter) => chapter.scriptStatus === 'InReview').length,
    [writerOpenChapters],
  );

  const writerCharactersMissingNotes = useMemo(
    () =>
      writerBibleEntries.filter((entry) => {
        const category = String(entry.category).toLowerCase();
        const isCharacter = category === 'character' || category === '0';
        const notes = entry.effectiveRevision?.artistNotes || entry.artistNotes;
        return isCharacter && entry.isActive !== false && (entry.isStub || !notes?.trim());
      }),
    [writerBibleEntries],
  );

  const writerReworkCells = useMemo(
    () =>
      gridLots.flatMap((lot) =>
        lot.tasks.filter((task) => task.status === 'ReworkRequired').map((task) => ({ lot, task })),
      ),
    [gridLots],
  );

  const writerBibleRework = useMemo(
    () => writerDesignQueue.filter((item) => item.reviewStatus === 'ReworkRequired'),
    [writerDesignQueue],
  );

  if (isWriter && (loadingChapters || error)) {
    return (
      <PageContainer className='py-6'>
        {error ? (
          <Alert
            tone='danger'
            title={error}
            action={
              <Button
                onClick={() => {
                  setChapterReload((attempt) => attempt + 1);
                  void loadWork();
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        ) : (
          <p role='status'>{t('common.loading')}</p>
        )}
      </PageContainer>
    );
  }

  if (isWriter) {
    const firstMissingNotes = writerCharactersMissingNotes[0];
    const activeChapterHref = writerActiveChapter
      ? `/workspaces/${workspaceId}/series/${seriesId}/script/editor?chapterId=${writerActiveChapter.id}`
      : `/workspaces/${workspaceId}/series/${seriesId}/script`;
    const bibleHref = firstMissingNotes
      ? buildBibleUrl(workspaceId, seriesId, { search: firstMissingNotes.name })
      : buildBibleUrl(workspaceId, seriesId);
    const feedbackCount = writerReworkCells.length + writerBibleRework.length;
    const deadline = writerActiveChapter?.targetReleaseDate;
    const due = workDeadlineBucket(deadline);
    const lastEdited = writerActiveChapter?.updatedAt || writerActiveChapter?.createdAt;

    const scriptListHref = `/workspaces/${workspaceId}/series/${seriesId}/script`;
    const writerFeedbackHref = `/workspaces/${workspaceId}/series/${seriesId}/my-work?view=feedback`;
    const writerPendingCount =
      Number(writerCharactersMissingNotes.length > 0) +
      Number(Boolean(writerActiveChapter)) +
      Math.min(writerBibleRework.length, 3) +
      Number(writerReworkCells.length > 0);

    if (isFeedbackView) {
      return (
        <PageContainer className='space-y-5 py-6'>
          <PageHeader
            icon={<MessageSquare aria-hidden='true' />}
            title={t('navigation.menu.writerRevisionRequests')}
          />
          <OverviewPanel
            id='writer-feedback'
            icon={<ClipboardList aria-hidden='true' />}
            title={t('writerStudio.feedbackNeedsAction')}
            count={feedbackCount}
          >
            {loadingWork ? (
              <p role='status'>{t('common.loading')}</p>
            ) : feedbackCount === 0 ? (
              <OverviewEmpty icon={<MessageSquare aria-hidden='true' />}>
                {t('writerStudio.noOpenRevisions')}
              </OverviewEmpty>
            ) : (
              <OverviewList>
                {writerReworkCells.map(({ lot, task }) => (
                  <OverviewRow
                    key={task.id}
                    leading={<MessageSquare aria-hidden='true' />}
                    to={`${scriptListHref}/editor?chapterId=${encodeURIComponent(lot.chapterId)}`}
                    title={`${t('navigation.header.chapter')} ${lot.chapterNumber}`}
                    meta={task.lastDecisionComment || t('writerStudio.feedbackNeedsAction')}
                    tone='danger'
                  />
                ))}
                {writerBibleRework.map((item) => (
                  <OverviewRow
                    key={item.revisionId}
                    leading={<MessageSquare aria-hidden='true' />}
                    to={buildBibleUrl(workspaceId, seriesId, { search: item.name })}
                    title={item.name}
                    meta={item.reworkFeedback || t('writerStudio.feedbackNeedsAction')}
                    tone='danger'
                  />
                ))}
              </OverviewList>
            )}
          </OverviewPanel>
        </PageContainer>
      );
    }

    return (
      <PageContainer
        className='space-y-5 py-6 text-studio-ink font-sans'
        data-testid='writer-workspace-overview'
      >
        <PageHeader
          icon={<PenLine aria-hidden='true' />}
          eyebrow={t('writerStudio.workspaceEyebrow', {
            series: seriesTitle || t('myWork.currentSeries'),
          })}
          title={t('myWork.title')}
          description={t('myWork.greeting', { name: currentMemberName })}
          actions={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => void loadWork()}
              loading={loadingWork}
              leadingIcon={<RefreshCw aria-hidden='true' />}
            >
              {t('myWork.reload')}
            </Button>
          }
        />

        <OverviewMetrics
          ariaLabel={t('writerStudio.summaryAria')}
          items={[
            {
              key: 'locked',
              value: chapters.length - writerAssignedChapterCount,
              label: t('writer.scriptEditor.status.Frozen'),
              icon: <ClipboardList />,
              to: scriptListHref,
              testId: 'writer-metric-assigned',
            },
            {
              key: 'writing',
              value: writerWritingCount,
              label: t('writerStudio.currentlyWriting'),
              icon: <PenLine />,
              to: activeChapterHref,
              testId: 'writer-metric-writing',
            },
            {
              key: 'feedback',
              value: feedbackCount,
              label: t('navigation.menu.writerRevisionRequests'),
              icon: <Palette />,
              tone: 'info',
              to: writerFeedbackHref,
              testId: 'writer-metric-collaborating',
            },
            {
              key: 'review',
              value: writerWaitingReviewCount,
              label: t('writer.scriptEditor.status.InReview'),
              icon: <CheckCircle2 />,
              tone: 'warning',
              attention: true,
              to: scriptListHref,
              testId: 'writer-metric-review',
            },
          ]}
        />

        <ContinueCard
          eyebrow={t('writerStudio.continueSection')}
          title={
            writerActiveChapter
              ? formatChapterLabel(writerActiveChapter.chapterNumber, writerActiveChapter.title)
              : t('writerStudio.noActiveChapter')
          }
          badge={
            writerActiveChapter && (
              <Badge tone='brand'>
                {t('writerStudio.writingVersion', {
                  version: writerActiveChapter.versionVector || 1,
                })}
              </Badge>
            )
          }
          action={
            <OverviewLinkButton
              to={activeChapterHref}
              trailingIcon={<ChevronRight aria-hidden='true' />}
            >
              {writerActiveChapter
                ? t('writerStudio.continueAction')
                : t('writerStudio.openScripts')}
            </OverviewLinkButton>
          }
        >
          {writerActiveChapter ? (
            <>
              <div className='flex flex-wrap items-center gap-2 text-sm'>
                <span>
                  {deadline
                    ? t('production.dueDate', { date: formatWorkDeadline(deadline, locale) })
                    : t('writer.scriptEditor.noDueDate')}
                </span>
                {(due === 'overdue' || due === 'soon') && (
                  <Badge tone={due === 'overdue' ? 'danger' : 'warning'}>
                    {t(`workLabels.${due}`)}
                  </Badge>
                )}
              </div>
              <p className='max-w-3xl text-sm leading-relaxed text-studio-ink-muted'>
                {writerActiveChapter.outline || t('myWork.noOutline')}
              </p>
              <dl className='flex flex-wrap gap-x-5 gap-y-2 text-xs text-studio-ink-muted'>
                <div className='flex items-center gap-1.5'>
                  <Film className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                  <dt className='sr-only'>{t('writerStudio.scenesMetric')}</dt>
                  <dd>
                    {t('writerStudio.scenesCount', {
                      count: writerActiveChapter.scenesCount || 0,
                    })}
                  </dd>
                </div>
                <div className='flex items-center gap-1.5'>
                  <BookOpen className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                  <dt className='sr-only'>{t('writerStudio.pagesMetric')}</dt>
                  <dd>{t('myWork.pagesCount', { count: writerActiveChapter.pagesCount || 0 })}</dd>
                </div>
                {lastEdited && (
                  <div className='flex items-center gap-1.5'>
                    <CalendarClock className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                    <dt>{t('writerStudio.lastEdited')}</dt>
                    <dd>
                      <time dateTime={lastEdited}>
                        {new Intl.DateTimeFormat(locale, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(lastEdited))}
                      </time>
                    </dd>
                  </div>
                )}
              </dl>
            </>
          ) : (
            <p className='text-sm text-studio-ink-muted'>{t('writerStudio.noActiveChapterDesc')}</p>
          )}
        </ContinueCard>

        {writerOpenChapters.length > 0 && workspaceId && seriesId && (
          <OverviewPanel
            id='writer-open-chapters'
            title={t('writerStudio.assignedChapters')}
            count={writerAssignedChapterCount}
            icon={<PenLine />}
          >
            <OverviewList>
              {writerOpenChapters.map((chapter) => (
                <OverviewRow
                  key={chapter.id}
                  to={buildScriptEditorUrl(workspaceId, seriesId, { chapterId: chapter.id })}
                  leading={<PenLine aria-hidden='true' />}
                  title={formatChapterLabel(chapter.chapterNumber, chapter.title)}
                  meta={
                    chapter.targetReleaseDate
                      ? t('production.dueDate', {
                          date: formatWorkDeadline(chapter.targetReleaseDate, locale),
                        })
                      : t('writer.scriptEditor.noDueDate')
                  }
                  status={t(`writer.scriptEditor.status.${chapter.scriptStatus ?? 'Draft'}`)}
                />
              ))}
            </OverviewList>
          </OverviewPanel>
        )}
        {chapters.length > writerAssignedChapterCount && workspaceId && seriesId && (
          <details className='rounded-xl border border-head-line px-4 py-3'>
            <summary className='cursor-pointer text-sm font-semibold'>
              {t('writer.scriptEditor.status.Frozen')} ·{' '}
              {chapters.length - writerAssignedChapterCount}
            </summary>
            <OverviewList>
              {chapters
                .filter((chapter) => chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen')
                .map((chapter) => (
                  <OverviewRow
                    key={chapter.id}
                    to={buildScriptEditorUrl(workspaceId, seriesId, { chapterId: chapter.id })}
                    leading={<BookOpen aria-hidden='true' />}
                    title={formatChapterLabel(chapter.chapterNumber, chapter.title)}
                    meta={t('writer.chapterSelectionView.viewScript')}
                  />
                ))}
            </OverviewList>
          </details>
        )}

        <div className='grid grid-cols-1 gap-5 xl:grid-cols-2'>
          <OverviewPanel
            id='writer-action-center'
            icon={<ClipboardList />}
            title={t('writerStudio.actionCenter')}
            count={writerPendingCount}
          >
            <OverviewList>
              {writerCharactersMissingNotes.length > 0 && (
                <OverviewRow
                  to={bibleHref}
                  leading={<PenLine className='text-accent-dark' aria-hidden='true' />}
                  title={t('writerStudio.completeCharacterNotes')}
                  meta={t('writerStudio.charactersNeedNotes', {
                    count: writerCharactersMissingNotes.length,
                  })}
                />
              )}
              {writerActiveChapter && (
                <OverviewRow
                  to={activeChapterHref}
                  leading={<BookOpen className='text-accent-dark' aria-hidden='true' />}
                  title={t('writerStudio.checkScriptReadiness')}
                  meta={t('writerStudio.scriptReadinessDesc', {
                    chapter: writerActiveChapter?.chapterNumber ?? '—',
                  })}
                />
              )}
              {writerBibleRework.slice(0, 3).map((item) => (
                <OverviewRow
                  key={item.revisionId}
                  tone='danger'
                  to={buildBibleUrl(workspaceId, seriesId, { search: item.name })}
                  leading={<MessageSquare className='text-rose-700' aria-hidden='true' />}
                  title={item.name}
                  meta={item.reworkFeedback || t('writerStudio.feedbackNeedsAction')}
                  status={
                    <span className='text-rose-700'>
                      {t('writerStudio.designStatus.ReworkRequired')}
                    </span>
                  }
                />
              ))}
              {writerReworkCells.length > 0 && (
                <OverviewRow
                  tone='danger'
                  to={activeChapterHref}
                  leading={<MessageSquare className='text-rose-700' aria-hidden='true' />}
                  title={t('writerStudio.feedbackNeedsAction')}
                  meta={t('writerStudio.feedbackNeedsActionDesc', {
                    count: writerReworkCells.length,
                  })}
                />
              )}
            </OverviewList>
          </OverviewPanel>

          <OverviewPanel
            id='writer-collaboration'
            icon={<Palette />}
            tone='info'
            title={t('writerStudio.artistCollaboration')}
            count={writerDesignQueue.length}
          >
            {writerDesignQueue.length > 0 ? (
              <OverviewList>
                {writerDesignQueue.slice(0, 5).map((item) => (
                  <OverviewRow
                    key={item.revisionId}
                    to={buildBibleUrl(workspaceId, seriesId, { search: item.name })}
                    leading={<DesignThumb item={item} />}
                    title={item.name}
                    meta={`${item.variantLabel || t('writerStudio.defaultVariant')} · v${item.versionNumber || 1}`}
                    status={<DesignStatus status={item.reviewStatus} />}
                  />
                ))}
              </OverviewList>
            ) : (
              <OverviewEmpty
                icon={<Palette className='h-5 w-5 text-studio-ink-faint' aria-hidden='true' />}
              >
                {t('writerStudio.noArtistCollaboration')}
              </OverviewEmpty>
            )}
          </OverviewPanel>
        </div>
      </PageContainer>
    );
  }

  const deskHref = `/workspaces/${workspaceId}/series/${seriesId}/artist`;
  const bibleListHref = buildBibleUrl(workspaceId, seriesId);
  const drawingStages = stages.filter((stage) =>
    ['pencil', 'ink', 'color'].includes(stageKindOf(stage.slug || stage.name)),
  );
  const artistActiveStageIndex = artistPrimaryLot
    ? drawingStages.findIndex((stage) => stage.id === artistPrimaryLot.pipelineStageId)
    : -1;
  const showTaskList = (nextTab: Tab, filter: (typeof deadlineBuckets)[number] | null = null) => {
    setDeadlineFilter(filter);
    setTab(nextTab);
    scrollToSection('my-work-list');
  };

  return (
    <PageContainer className='space-y-5 py-6 text-studio-ink font-sans' data-testid='my-work-view'>
      <PageHeader
        icon={isArtist ? <Palette aria-hidden='true' /> : <Layers aria-hidden='true' />}
        eyebrow={
          isArtist
            ? t('myWork.artistOverview.workspaceEyebrow', {
                series: seriesTitle || t('myWork.currentSeries'),
              })
            : seriesTitle || t('myWork.currentSeries')
        }
        title={isArtist ? t('myWork.artistOverview.title') : t('myWork.title')}
        description={
          isArtist ? t('myWork.greeting', { name: currentMemberName }) : t('myWork.desc')
        }
        actions={
          isArtist && workspaceId && seriesId ? (
            <div className='flex flex-wrap items-center gap-2'>
              <OverviewLinkButton
                to={bibleListHref}
                variant='secondary'
                icon={<BookOpen aria-hidden='true' />}
              >
                {t('myWork.artistOverview.openDesignRequests')}
              </OverviewLinkButton>
              <OverviewLinkButton to={deskHref} icon={<Palette aria-hidden='true' />}>
                {t('myWork.artistOverview.openDesk')}
              </OverviewLinkButton>
            </div>
          ) : undefined
        }
      />

      {isArtist && (
        <OverviewMetrics
          ariaLabel={t('myWork.artistOverview.summaryAria')}
          items={[
            {
              key: 'assigned',
              value: artistSummary.assigned,
              label: t('myWork.artistOverview.assigned'),
              icon: <ClipboardList />,
              onClick: () => showTaskList('mine'),
              testId: 'artist-metric-assigned',
            },
            ...artistDeadlineGroups.slice(0, 2).map(({ id, lots }) => ({
              key: id,
              value: lots.length,
              label: t(`workLabels.${id}`),
              icon: <CalendarClock />,
              onClick: () => showTaskList('mine', id),
              testId: `artist-metric-${id}`,
            })),
            {
              key: 'design',
              value: artistDesignQueue.length,
              label: t('myWork.artistOverview.designRequests'),
              icon: <Palette />,
              tone: 'info',
              onClick: () => scrollToSection('artist-design-requests'),
              testId: 'artist-metric-design',
            },
            {
              key: 'pending',
              value: artistSummary.pendingReview,
              label: t('myWork.artistOverview.pendingReview'),
              icon: <CheckCircle2 />,
              tone: 'warning',
              onClick: () => showTaskList('mine'),
              testId: 'artist-metric-pending',
            },
            {
              key: 'revisions',
              value: artistSummary.revisions,
              label: t('myWork.artistOverview.revisions'),
              icon: <RotateCcw />,
              tone: 'danger',
              attention: true,
              onClick: () => scrollToSection('artist-revisions'),
              testId: 'artist-metric-revisions',
            },
          ]}
        />
      )}

      <div
        className={
          isArtist && workspaceId && seriesId
            ? 'grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]'
            : undefined
        }
      >
        <section
          id='my-work-list'
          className='scroll-mt-6 space-y-3'
          aria-labelledby='my-work-list-title'
        >
          <div className='flex flex-col gap-3 border-b border-head-line pb-3 sm:flex-row sm:items-center sm:justify-between'>
            <h2 id='my-work-list-title' className='font-serif text-lg font-bold text-studio-ink'>
              {t('myWork.taskListTitle')}
            </h2>
            <div className='flex items-center gap-2'>
              <select
                value={chapterId}
                onChange={(e) => selectChapter(e.target.value)}
                aria-label={t('collaboration.myWork.selectChapterAria')}
                disabled={loadingChapters && chapters.length === 0}
                className='h-9 min-w-0 max-w-full cursor-pointer rounded-lg border border-studio-line bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-dark'
              >
                <option value='ALL_STUDIO'>{t('collaboration.myWork.allStudioOption')}</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {t('myWork.chapterOption', { number: c.chapterNumber })}
                    {c.title ? `: ${c.title}` : ''}
                  </option>
                ))}
              </select>
              <IconButton
                size='sm'
                variant='secondary'
                aria-label={t('collaboration.myWork.reload')}
                onClick={() =>
                  tab === 'bible'
                    ? setArtistDesignReload((value) => value + 1)
                    : void (isStudioTab
                        ? loadStudioWork()
                        : Promise.all([loadWork(), loadEditionTasks()]))
                }
                icon={
                  <RefreshCw
                    aria-hidden='true'
                    className={(isStudioTab ? loadingStudio : loadingWork) ? 'animate-spin' : ''}
                  />
                }
              />
            </div>
          </div>

          <nav className='flex flex-wrap gap-2' aria-label={t('myWork.filterAria')}>
            {tabs.map((tabItem) => (
              <button
                key={tabItem.key}
                type='button'
                onClick={() => {
                  setDeadlineFilter(null);
                  setTab(tabItem.key);
                }}
                title={tabItem.tooltip}
                aria-pressed={tab === tabItem.key}
                className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-dark ${
                  tab === tabItem.key
                    ? 'border-accent bg-accent-soft text-studio-ink'
                    : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-head-wash hover:text-studio-ink'
                }`}
              >
                <span
                  className={tab === tabItem.key ? 'text-accent-dark' : 'text-studio-ink-subtle'}
                >
                  {tabItem.icon}
                </span>
                <span>{tabItem.label}</span>
                <CountChip className='font-mono leading-none'>{counts[tabItem.key]}</CountChip>
              </button>
            ))}
          </nav>
        </section>

        {isArtist && workspaceId && seriesId && (
          <ContinueCard
            testId='artist-continue-production'
            eyebrow={t('myWork.artistOverview.continueProduction')}
            title={
              artistPrimaryLot
                ? formatChapterLabel(artistPrimaryLot.chapterNumber, artistPrimaryLot.chapterTitle)
                : t('myWork.artistOverview.noActiveProduction')
            }
            badge={
              artistPrimaryLot && (
                <Badge tone='brand'>{workStageLabel(artistPrimaryLot.stageName, locale)}</Badge>
              )
            }
            action={
              <OverviewLinkButton
                to={artistPrimaryLot ? lotHref(workspaceId, artistPrimaryLot) : deskHref}
                trailingIcon={<ChevronRight aria-hidden='true' />}
              >
                {t('myWork.artistOverview.openDesk')}
              </OverviewLinkButton>
            }
          >
            {artistPrimaryLot ? (
              <>
                {artistPrimaryLot.dueDate && (
                  <p className='text-sm text-studio-ink-muted'>
                    {t('production.dueDate', {
                      date: formatWorkDeadline(artistPrimaryLot.dueDate, locale),
                    })}
                  </p>
                )}
                {artistPrimaryLot.brief && (
                  <p className='text-sm text-studio-ink-muted'>{artistPrimaryLot.brief}</p>
                )}
                <dl className='flex flex-wrap gap-x-5 gap-y-2 text-xs text-studio-ink-muted'>
                  <div className='flex items-center gap-1.5'>
                    <BookOpen className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                    <dt className='sr-only'>{t('writerStudio.pagesMetric')}</dt>
                    <dd>
                      {t('myWork.artistOverview.productionScope', {
                        pages:
                          artistPrimaryLot.tasks
                            .map((task) => task.pageNumber)
                            .filter((page): page is number => page != null)
                            .join(', ') || '—',
                        stage: workStageLabel(artistPrimaryLot.stageName, locale),
                      })}
                    </dd>
                  </div>
                  <div className='flex items-center gap-1.5'>
                    <ClipboardList className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                    <dt className='sr-only'>{t('myWork.artistOverview.assigned')}</dt>
                    <dd>{t('myWork.tasksCount', { count: artistPrimaryLot.tasks.length })}</dd>
                  </div>
                </dl>
                {drawingStages.length > 0 && (
                  <ol
                    className='flex flex-wrap items-center gap-1.5'
                    aria-label={t('myWork.artistOverview.stageAria')}
                  >
                    {drawingStages.map((stage, index) => {
                      const state =
                        index === artistActiveStageIndex
                          ? 'active'
                          : artistActiveStageIndex >= 0 && index < artistActiveStageIndex
                            ? 'done'
                            : 'upcoming';
                      return (
                        <li key={stage.id} className='flex items-center gap-1.5'>
                          <span
                            aria-current={state === 'active' ? 'step' : undefined}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                              state === 'active'
                                ? 'border-accent bg-accent-soft text-accent-dark'
                                : state === 'done'
                                  ? 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted'
                                  : 'border-studio-line-soft bg-studio-paper-warm text-studio-ink-subtle'
                            }`}
                          >
                            {state === 'done' && (
                              <CheckCircle2
                                className='h-3 w-3 text-emerald-600'
                                aria-hidden='true'
                              />
                            )}
                            {workStageLabel(stage.name, locale)}
                          </span>
                          {index < drawingStages.length - 1 && (
                            <ChevronRight
                              className='h-3 w-3 text-studio-ink-faint'
                              aria-hidden='true'
                            />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </>
            ) : (
              <p className='text-sm text-studio-ink-muted'>
                {t('myWork.artistOverview.noActiveProductionDesc')}
              </p>
            )}
          </ContinueCard>
        )}
      </div>

      {error && (
        <Alert tone='danger' className='text-xs whitespace-pre-line'>
          {error}
        </Alert>
      )}

      {isEditor && editorBibleTodos.length > 0 && (
        <OverviewPanel
          id='editor-bible-lock'
          icon={<BookOpen />}
          tone='warning'
          title={t('myWork.editorBibleLock.title')}
          count={editorBibleTodos.length}
        >
          <OverviewList>
            {editorBibleTodos.map((todo) => {
              const cell = todo.bibleCell!;
              return (
                <OverviewRow
                  key={todo.key}
                  to={todo.href}
                  leading={<Palette aria-hidden='true' />}
                  title={`${cell.entryName ?? ''}${cell.stageName ? ` · ${cell.stageName}` : ''}`}
                  meta={
                    cell.waitingChapterNumbers.length > 0
                      ? t('myWork.editorBibleLock.waitingChapters', {
                          chapters: cell.waitingChapterNumbers.join(', '),
                        })
                      : t('myWork.editorBibleLock.noChapter')
                  }
                  status={
                    <Badge tone='ai' size='sm'>
                      {t('workspace.myTodos.bible.chip')}
                    </Badge>
                  }
                />
              );
            })}
          </OverviewList>
        </OverviewPanel>
      )}

      {highlightedId &&
        !loadingChapters &&
        !loadingWork &&
        chapterId &&
        chapterId !== 'ALL_STUDIO' &&
        !hasHighlightedInData &&
        workspaceId &&
        seriesId && (
          <div
            data-testid='grid-v3-redirect-hint'
            className='p-3 rounded-xl bg-studio-accent-soft border border-orange-200 text-orange-950 text-xs flex items-center justify-between gap-3'
          >
            <span>
              {t('myWork.gridV3RedirectPrefix')} <strong>{t('myWork.gridV3Name')}</strong>{' '}
              {t('myWork.gridV3RedirectSuffix')}
            </span>
            <Link
              to={buildArtistTaskGridUrl(workspaceId, seriesId, chapterId)}
              className='px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold shrink-0'
            >
              {t('myWork.openGridV3Arrow')}
            </Link>
          </div>
        )}

      {tab === 'bible' && workspaceId && seriesId ? (
        artistDesignLoading ? (
          <Spinner />
        ) : artistDesignError ? (
          <Alert tone='danger'>{t('production.scriptBible.bibleError')}</Alert>
        ) : (
          <BibleArtistAssignments
            assignments={artistDesignQueue.map((item) => ({
              item,
              workspaceId,
              seriesId,
              seriesTitle,
            }))}
            onChanged={() => setArtistDesignReload((value) => value + 1)}
          />
        )
      ) : isStudioTab ? (
        loadingStudio ? (
          <div className='py-12 text-center text-studio-ink-subtle text-xs'>
            <Spinner size='lg' tone='current' className='mx-auto mb-2 text-accent flex w-fit' />
            {t('myWork.loadingStudio')}
          </div>
        ) : studioLots.length === 0 ? (
          <div
            className='py-12 text-center border border-dashed border-studio-line-soft bg-studio-paper-pure rounded-xl text-xs text-studio-ink-muted'
            data-testid='studio-work-empty'
          >
            {t('myWork.studioEmpty')}
          </div>
        ) : (
          <div className='space-y-3' data-testid='studio-work-list'>
            {studioLots.map((lot) => (
              <TaskLotWorkCard
                key={lot.id}
                workspaceId={workspaceId}
                lot={lot}
                isOwner={true}
                highlightedId={highlightedId}
                showSeriesHeader={true}
                onChanged={() => void loadStudioWork(true)}
                onCellsUpdated={applyLotCellUpdates}
                onToast={onShowToast}
              />
            ))}
          </div>
        )
      ) : loadingChapters || loadingWork ? (
        <div className='py-12 text-center text-studio-ink-subtle text-xs'>
          <Spinner size='lg' tone='current' className='mx-auto mb-2 text-accent flex w-fit' />
          {t('myWork.loadingWork')}
        </div>
      ) : visibleGridLots.length === 0 &&
        visibleGridReviews.length === 0 &&
        visibleEditionTasks.length === 0 ? (
        <div
          className='py-12 text-center border border-dashed border-studio-line-soft bg-studio-paper-pure rounded-xl text-xs text-studio-ink-muted space-y-2'
          data-testid='my-work-empty'
        >
          <p>
            {chapterId === 'ALL_STUDIO'
              ? tab === 'review'
                ? t('myWork.emptyStudioReview')
                : tab === 'mine'
                  ? t('myWork.emptyStudioMine')
                  : t('myWork.emptyStudioAll')
              : tab === 'review'
                ? t('myWork.emptyChapterReview')
                : tab === 'mine'
                  ? t('myWork.emptyChapterMine')
                  : t('myWork.emptyChapterAll')}
          </p>
          {tab !== 'all' && counts.all > 0 && (
            <button
              type='button'
              onClick={() => setTab('all')}
              className='text-xs font-semibold text-accent-dark hover:underline cursor-pointer'
            >
              {t('myWork.viewAllChapterTasks', { count: counts.all })}
            </button>
          )}
        </div>
      ) : (
        <div className='space-y-4'>
          {visibleGridReviews.length > 0 && (
            <div className='space-y-3' data-testid='grid-review-queue-list'>
              {visibleGridReviews.map((item) => (
                <TaskGridReviewCard
                  key={item.taskId}
                  workspaceId={workspaceId}
                  item={item}
                  assigneeName={
                    item.assigneeUserId
                      ? memberName(item.assigneeUserId)
                      : t('myWork.unknownSubmitter')
                  }
                  reviewerName={
                    item.reviewerName ??
                    (item.reviewerUserId ? memberName(item.reviewerUserId) : null)
                  }
                  currentUserId={currentUserId}
                  isProducer={String(workspaceRole || '').toUpperCase() === 'PRODUCER'}
                  highlighted={item.taskId === highlightedId}
                  onChanged={() => void loadWork(true)}
                  onToast={onShowToast}
                />
              ))}
            </div>
          )}

          {visibleGridLots.length > 0 && (
            <div className='space-y-3' data-testid='grid-lots-list'>
              {(isArtist && tab === 'mine'
                ? deadlineBuckets.map((id) => ({
                    id,
                    lots: visibleGridLots.filter((lot) => workDeadlineBucket(lot.dueDate) === id),
                  }))
                : [{ id: null, lots: visibleGridLots }]
              )
                .filter(({ lots }) => lots.length > 0)
                .map(({ id, lots }) => (
                  <section className='space-y-3' key={id ?? 'all'}>
                    {id && (
                      <h3 className='text-sm font-semibold text-studio-ink'>
                        {t(`workLabels.${id}`)}
                      </h3>
                    )}
                    {lots.map((lot) => {
                      const isOwner =
                        !currentUserId ||
                        !lot.assigneeUserId ||
                        lot.assigneeUserId === currentUserId;
                      // Việc của chính mình thì không cần dòng "Người nhận".
                      const showAssignee =
                        Boolean(lot.assigneeUserId) && lot.assigneeUserId !== currentUserId;
                      return (
                        <React.Fragment key={lot.id}>
                          <TaskLotWorkCard
                            workspaceId={workspaceId}
                            lot={lot}
                            isOwner={isOwner}
                            assigneeName={
                              showAssignee && lot.assigneeUserId
                                ? memberName(lot.assigneeUserId)
                                : undefined
                            }
                            highlightedId={highlightedId}
                            hideCompletedCells={tab === 'mine'}
                            showSeriesHeader={chapterId === 'ALL_STUDIO'}
                            onChanged={() => void loadWork(true)}
                            onCellsUpdated={applyLotCellUpdates}
                            onToast={onShowToast}
                          />
                          {editionTasksOfLot(lot).map(renderEditionTask)}
                        </React.Fragment>
                      );
                    })}
                  </section>
                ))}
            </div>
          )}

          {looseEditionTasks.length > 0 && (
            <div className='space-y-3' data-testid='edition-tasks-list'>
              {looseEditionTasks.map(renderEditionTask)}
            </div>
          )}
        </div>
      )}

      {isArtist && workspaceId && seriesId && tab !== 'bible' && (
        <div className='grid grid-cols-1 gap-5 xl:grid-cols-2'>
          <OverviewPanel
            id='artist-revisions'
            icon={<RotateCcw />}
            tone={artistSummary.revisions > 0 ? 'danger' : 'brand'}
            title={t('myWork.artistOverview.revisionSectionTitle')}
            count={artistProductionReworks.length + artistDesignReworks.length}
            emphasized={isFeedbackView}
          >
            {artistProductionReworks.length + artistDesignReworks.length === 0 ? (
              <OverviewEmpty
                icon={<CheckCircle2 className='h-5 w-5 text-emerald-600' aria-hidden='true' />}
              >
                {t('myWork.artistOverview.noRevisions')}
              </OverviewEmpty>
            ) : (
              <OverviewList>
                {artistProductionReworks.map(({ lot, cell }) => (
                  <OverviewRow
                    key={cell.id}
                    tone='danger'
                    to={`${deskHref}?chapterId=${encodeURIComponent(lot.chapterId)}&taskId=${encodeURIComponent(cell.id)}`}
                    leading={<Film className='text-rose-700' aria-hidden='true' />}
                    title={t('myWork.artistOverview.revisionProductionTitle', {
                      chapter: lot.chapterNumber,
                      page: cell.pageNumber ?? '—',
                    })}
                    meta={cell.lastDecisionComment || workStageLabel(lot.stageName, locale)}
                  />
                ))}
                {artistDesignReworks.map((item) => (
                  <OverviewRow
                    key={item.revisionId || item.entryId}
                    tone='danger'
                    to={buildBibleUrl(workspaceId, seriesId, {
                      workbench: item.entryId,
                      revisionId: item.revisionId,
                    })}
                    leading={<DesignThumb item={item} />}
                    title={item.name}
                    meta={item.reworkFeedback || t('myWork.artistOverview.designRevisionFallback')}
                    status={<DesignStatus status={item.reviewStatus} />}
                  />
                ))}
              </OverviewList>
            )}
          </OverviewPanel>

          <OverviewPanel
            id='artist-design-requests'
            icon={<Palette />}
            tone='info'
            title={t('myWork.artistOverview.designSectionTitle')}
            count={artistDesignQueue.length}
            action={
              artistDesignQueue.length > 0 ? (
                <Link
                  to={bibleListHref}
                  className='text-xs font-semibold text-accent-dark hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-dark'
                >
                  {t('myWork.artistOverview.viewAllDesignRequests')}
                </Link>
              ) : undefined
            }
          >
            {artistDesignQueue.length > 0 ? (
              <OverviewList>
                {artistDesignQueue.slice(0, 5).map((item) => (
                  <OverviewRow
                    key={item.revisionId || item.entryId}
                    to={buildBibleUrl(workspaceId, seriesId, {
                      workbench: item.entryId,
                      revisionId: item.revisionId,
                    })}
                    leading={<DesignThumb item={item} />}
                    title={item.name}
                    meta={t('myWork.artistOverview.designRequestMeta', {
                      variant: item.variantLabel || t('myWork.artistOverview.defaultVariant'),
                      chapters: item.waitingChapterNumbers?.join(', ') || '—',
                    })}
                    status={<DesignStatus status={item.reviewStatus} />}
                  />
                ))}
              </OverviewList>
            ) : (
              <OverviewEmpty
                icon={<Palette className='h-5 w-5 text-studio-ink-faint' aria-hidden='true' />}
              >
                {t('myWork.artistOverview.noDesignRequests')}
              </OverviewEmpty>
            )}
          </OverviewPanel>
        </div>
      )}
    </PageContainer>
  );
};
