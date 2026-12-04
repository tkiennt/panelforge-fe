import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  GitCompare,
  Minus,
  PanelRight,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService, type AiMarkDto } from '@/services/assignment.service';
import { bibleService, type BibleEntryDto } from '@/services/bible.service';
import { chapterService, type ChapterDto, type ScriptVersionRow } from '@/services/chapter.service';
import { pageService, type PageDto } from '@/services/page.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { buildEditorDeskUrl } from '@/app/routePaths';
import {
  Alert,
  Button,
  Drawer,
  PageHeader,
  Skeleton,
  StatusBadge,
  Tabs,
  type TabItem,
} from '@/shared/ui';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { errorMessage } from '@/shared/features/collaboration/collaborationRules';
import { crStatus } from '@/shared/features/script-review/reviewModel';
import { DecisionBar } from '../review-shared/DecisionBar';
import { ChapterAiMarksModal, isAiMarksBlockingConflict } from './ChapterAiMarksModal';
import { findIntersectingPanelIds } from '../chapterReviewViewUtils';
import type { Box } from '../artwork-review/artworkModel';
import type {
  AssignmentDto,
  ChangeRequestDto,
  PanelDto,
  StageTaskChangeItemRequest,
  StageTaskDto,
  StageTaskLotDto,
  SubmissionDto,
  TaskGridDto,
  TaskGridReviewItemDto,
} from '@/types';
import {
  ScrollReviewPageCard,
  type PageCardLoadedMeta,
  type ScrollDraftItem,
} from './ScrollReviewPageCard';
import { ScrollBiblePanel } from './ScrollBiblePanel';
import { ScrollScriptSidebar, type ScriptRailPageMeta } from './ScrollScriptSidebar';
import { SubmissionCompareModal } from './SubmissionCompareModal';
import { canCompareSubmissions } from './submissionCompareUtils';
import {
  classifyScrollPageState,
  filterBibleEntriesForPage,
  filterChangeRequestsForTask,
  groupScriptRowsByPage,
  isLetteringStage,
  resolveApprovalGateStages,
  toSyntheticAssignment,
  type ScrollStageInfo,
} from './scrollReviewUtils';

export interface ChapterScrollReviewViewProps {
  currentUserId?: string | null;
  onShowToast?: (title: string, desc: string) => void;
}

const ZOOM_STEPS = [0.65, 0.85, 1, 1.25];

const newDraftId = () => `scroll-draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const isPendingStatus = (status: string) => status === 'Submitted' || status === 'UnderReview';

const RAIL_DOT_CLASS: Record<string, string> = {
  Submitted: 'bg-amber-500',
  UnderReview: 'bg-amber-600',
  Approved: 'bg-emerald-500',
  ReworkRequired: 'bg-rose-500',
  InProgress: 'bg-blue-500',
  Assigned: 'bg-sky-500',
};

/**
 * Màn duyệt tranh cả chương dạng cuộn dọc (TASK-385 / TASK-386 / TASK-387):
 * - Các tab lọc công đoạn lấy động từ các stage `isApprovalGate && isEnabled` của Series (mặc định: Duyệt Pencil / Duyệt Letter (cuối)).
 * - Mọi trang của chương xếp dọc như đọc truyện:
 *   + Đã nộp: ảnh + 2 nút Duyệt / Góp ý (+ So sánh lần nộp nếu >= 2 lần, + xác minh Resolved tại chỗ).
 *   + Chưa nộp: khung trống có số trang + trạng thái, không có nút.
 *   + Đã duyệt: nhãn Đã duyệt; Bị trả: Đang sửa + danh sách góp ý.
 */
export const ChapterScrollReviewView: React.FC<ChapterScrollReviewViewProps> = ({
  currentUserId,
  onShowToast,
}) => {
  const {
    workspaceId = '',
    seriesId = '',
    chapterId = '',
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramStageId = searchParams.get('stageId') || undefined;
  const paramPageId = searchParams.get('pageId') || undefined;
  const { t } = useTranslation('review');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chapter, setChapter] = useState<ChapterDto | null>(null);
  const [taskGrid, setTaskGrid] = useState<TaskGridDto | null>(null);
  const [pipelineStages, setPipelineStages] = useState<PipelineStageDto[]>([]);
  const [pages, setPages] = useState<
    Array<{
      id: string;
      pageNumber: number;
      widthPx: number;
      heightPx: number;
      hasAiInFinal?: boolean;
      hasUneditedAi?: boolean;
    }>
  >([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestDto[]>([]);
  const [members, setMembers] = useState<WorkspaceMemberDto[]>([]);
  const [queueByTaskId, setQueueByTaskId] = useState<Map<string, TaskGridReviewItemDto>>(
    () => new Map(),
  );

  // Kịch bản bản sản xuất + Series Bible tại chương (TASK-394 B)
  const [scriptRows, setScriptRows] = useState<ScriptVersionRow[]>([]);
  const [scriptVersionNumber, setScriptVersionNumber] = useState<number | null>(null);
  const [bibleAtChapter, setBibleAtChapter] = useState<BibleEntryDto[]>([]);
  const [bibleLoading, setBibleLoading] = useState(false);

  // Trang, panel & tab cột phải đang chọn + ngăn kéo responsive (<1280px, <768px)
  const [activePageId, setActivePageId] = useState<string>('');
  const [highlightedPanel, setHighlightedPanel] = useState<{
    pageId: string;
    panelNumber: number;
    panelId: string | null;
  } | null>(null);
  const [rightTab, setRightTab] = useState<'bible' | 'notes'>('notes');
  const [scriptDrawerOpen, setScriptDrawerOpen] = useState(false);
  const [inspectorDrawerOpen, setInspectorDrawerOpen] = useState(false);
  const [commentingPageId, setCommentingPageId] = useState<string | null>(null);
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);
  const [zoomIndex, setZoomIndex] = useState(1);

  // Góp ý nháp & nhận xét chung giữ riêng theo từng ô (page × stage)
  const [draftsByTask, setDraftsByTask] = useState<Record<string, ScrollDraftItem[]>>({});
  const [summaryByTask, setSummaryByTask] = useState<Record<string, string>>({});
  const [panelsByPage, setPanelsByPage] = useState<Record<string, PanelDto[]>>({});
  const [submissionsByTask, setSubmissionsByTask] = useState<Record<string, SubmissionDto[]>>({});

  // Trạng thái thao tác
  const [decisionBusy, setDecisionBusy] = useState<'return' | 'approve' | null>(null);
  const [approvingTaskId, setApprovingTaskId] = useState<string | null>(null);
  const [verifyBusyId, setVerifyBusyId] = useState<string | null>(null);
  const [inspectorReopenId, setInspectorReopenId] = useState<string | null>(null);
  const [showClosedCrs, setShowClosedCrs] = useState(false);
  const [aiMarks, setAiMarks] = useState<AiMarkDto[]>([]);
  const [aiMarksModalOpen, setAiMarksModalOpen] = useState(false);
  const [aiMarksConflictMsg, setAiMarksConflictMsg] = useState<string | null>(null);
  const [bulkApprovingAi, setBulkApprovingAi] = useState(false);
  // TASK-425.38 (BE 425.36): Lý do trả về "Lệch so với bước trước" cho bước Artwork có AI
  const [aiDeviatesByTask, setAiDeviatesByTask] = useState<Record<string, boolean>>({});
  const [compareTarget, setCompareTarget] = useState<{
    pageLabel: string;
    stageName: string;
    assignment: AssignmentDto;
    submissions: SubmissionDto[];
    changeRequests: ChangeRequestDto[];
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const programmaticScrollUntilRef = useRef<number>(0);
  const didInitialPageScrollRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!chapterId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [
        chapterRes,
        readinessRes,
        gridRes,
        pipelineRes,
        pagesRes,
        crsRes,
        membersRes,
        queueRes,
        aiMarksRes,
      ] = await Promise.all([
        chapterService.getChapterById(chapterId).catch(() => null),
        typeof chapterService.getChapterReadiness === 'function'
          ? chapterService.getChapterReadiness(chapterId).catch(() => null)
          : Promise.resolve(null),
        assignmentService.getTaskGrid(chapterId).catch(() => null),
        seriesId
          ? pipelineService.getSeriesPipeline(seriesId).catch(() => null)
          : Promise.resolve(null),
        pageService.getPagesByChapter(chapterId).catch(() => [] as PageDto[]),
        assignmentService.getChangeRequests(chapterId).catch(() => [] as ChangeRequestDto[]),
        workspaceId
          ? workspaceService.getMembers(workspaceId).catch(() => [] as WorkspaceMemberDto[])
          : Promise.resolve([] as WorkspaceMemberDto[]),
        workspaceId
          ? assignmentService
              .getTaskGridReviewQueue(workspaceId, seriesId ? { seriesId } : undefined)
              .catch(() => [] as TaskGridReviewItemDto[])
          : Promise.resolve([] as TaskGridReviewItemDto[]),
        typeof assignmentService.getChapterAiMarks === 'function'
          ? assignmentService.getChapterAiMarks(chapterId).catch(() => [] as AiMarkDto[])
          : Promise.resolve([] as AiMarkDto[]),
      ]);

      const resolvedPages =
        pagesRes.length > 0
          ? [...pagesRes]
              .sort((a, b) => a.pageNumber - b.pageNumber)
              .map((p) => ({
                id: p.id,
                pageNumber: p.pageNumber,
                widthPx: p.widthPx || 1200,
                heightPx: p.heightPx || 1800,
                hasAiInFinal: p.hasAiInFinal,
                hasUneditedAi: p.hasUneditedAi,
              }))
          : [...(gridRes?.pages ?? [])]
              .sort((a, b) => a.pageNumber - b.pageNumber)
              .map((p) => ({
                id: p.id,
                pageNumber: p.pageNumber,
                widthPx: 1200,
                heightPx: 1800,
              }));

      setChapter(chapterRes);
      setTaskGrid(gridRes);
      setPipelineStages(pipelineRes?.stages ?? []);
      setPages(resolvedPages);
      setChangeRequests(crsRes);
      setMembers(membersRes);
      setQueueByTaskId(new Map(queueRes.map((q) => [q.taskId, q])));
      setAiMarks(aiMarksRes);
      if (aiMarksRes.length === 0) {
        setAiMarksConflictMsg(null);
      }

      if (resolvedPages.length > 0) {
        setActivePageId((prev) => {
          if (prev && resolvedPages.some((p) => p.id === prev)) return prev;
          if (paramPageId && resolvedPages.some((p) => p.id === paramPageId)) return paramPageId;
          return resolvedPages[0].id;
        });
      }

      // Nạp song song kịch bản bản sản xuất (readiness.script.productionVersionId) và Series Bible tại chương
      const targetScriptVersionId =
        readinessRes?.script?.productionVersionId ??
        chapterRes?.frozenScriptVersionId ??
        readinessRes?.script?.approvedVersionId ??
        chapterRes?.lastSubmittedVersionId ??
        readinessRes?.script?.latestVersionId ??
        null;
      const resolvedChapterNumber =
        readinessRes?.chapterNumber ?? chapterRes?.chapterNumber ?? null;

      setBibleLoading(true);
      const [scriptResult, bibleResult] = await Promise.all([
        (async () => {
          if (targetScriptVersionId && typeof chapterService.getScriptVersion === 'function') {
            const detail = await chapterService
              .getScriptVersion(chapterId, targetScriptVersionId)
              .catch(() => null);
            if (detail?.rows) {
              return {
                rows: detail.rows,
                versionNumber:
                  detail.version?.versionNumber ??
                  readinessRes?.script?.productionVersionNumber ??
                  null,
              };
            }
          }
          if (typeof chapterService.getScriptWorkingCopy === 'function') {
            const wc = await chapterService.getScriptWorkingCopy(chapterId).catch(() => null);
            if (wc?.rows) return { rows: wc.rows, versionNumber: null };
          }
          return { rows: [] as ScriptVersionRow[], versionNumber: null };
        })(),
        seriesId &&
        resolvedChapterNumber != null &&
        typeof bibleService.getBibleAtChapter === 'function'
          ? bibleService.getBibleAtChapter(seriesId, resolvedChapterNumber).catch(() => [])
          : Promise.resolve([] as BibleEntryDto[]),
      ]);

      setScriptRows(scriptResult.rows);
      setScriptVersionNumber(scriptResult.versionNumber);
      setBibleAtChapter(bibleResult);
      setBibleLoading(false);
    } catch (err) {
      setBibleLoading(false);
      setLoadError(errorMessage(err, t('scrollReview.inspector.loadError')));
    } finally {
      setLoading(false);
    }
  }, [chapterId, seriesId, workspaceId, paramPageId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Danh sách cổng duyệt động (isApprovalGate=true & isEnabled)
  const gateStages: ScrollStageInfo[] = useMemo(
    () => resolveApprovalGateStages(pipelineStages, [taskGrid]),
    [pipelineStages, taskGrid],
  );

  // Chọn tab công đoạn hiện tại từ ?stageId= hoặc tự chọn cổng có bài chờ duyệt
  const activeStage: ScrollStageInfo | null = useMemo(() => {
    if (gateStages.length === 0) return null;
    if (paramStageId) {
      const found = gateStages.find((s) => s.id === paramStageId);
      if (found) return found;
    }
    const pendingGate = gateStages.find((s) =>
      (taskGrid?.tasks ?? []).some(
        (tk) => tk.pageId && tk.pipelineStageId === s.id && isPendingStatus(String(tk.status)),
      ),
    );
    return pendingGate ?? gateStages[0];
  }, [gateStages, paramStageId, taskGrid]);

  const handleSelectGateStage = (stageId: string) => {
    setCommentingPageId(null);
    setActiveRegionId(null);
    setHighlightedPanel(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('stageId', stageId);
        return next;
      },
      { replace: true },
    );
  };

  const lotsById = useMemo(
    () => new Map<string, StageTaskLotDto>((taskGrid?.lots ?? []).map((l) => [l.id, l])),
    [taskGrid],
  );
  const memberNames = useMemo(
    () =>
      new Map(
        members.map((m) => [m.userId, m.fullName?.trim() || m.email.split('@')[0] || m.userId]),
      ),
    [members],
  );

  const tasksByPage = useMemo(() => {
    const map = new Map<string, StageTaskDto[]>();
    for (const tk of taskGrid?.tasks ?? []) {
      if (!tk.pageId || tk.status === 'Cancelled') continue;
      const list = map.get(tk.pageId) ?? [];
      list.push(tk);
      map.set(tk.pageId, list);
    }
    return map;
  }, [taskGrid]);

  const selectedTaskByPage = useMemo(() => {
    const map = new Map<string, StageTaskDto | null>();
    for (const p of pages) {
      const pageTasks = tasksByPage.get(p.id) ?? [];
      const match = activeStage
        ? (pageTasks.find((tk) => tk.pipelineStageId === activeStage.id) ?? null)
        : null;
      map.set(p.id, match);
    }
    return map;
  }, [pages, tasksByPage, activeStage]);

  // Theo dõi trang đang ở giữa khung nhìn khi cuộn dọc
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || pages.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const io = new IntersectionObserver(
      (entries) => {
        if (Date.now() < programmaticScrollUntilRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const topEntry = visible[0];
        const pid = topEntry?.target.getAttribute('data-page-id');
        if (pid) setActivePageId(pid);
      },
      { root, threshold: [0.35, 0.65], rootMargin: '-10% 0px -35% 0px' },
    );

    for (const el of cardRefs.current.values()) {
      io.observe(el);
    }
    return () => io.disconnect();
  }, [pages, activeStage?.id]);

  const scrollToPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
    programmaticScrollUntilRef.current = Date.now() + 700;
    const node = cardRefs.current.get(pageId);
    node?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, []);

  // Nhảy tới đúng trang khi mở từ thông báo (?pageId=...)
  useEffect(() => {
    if (!paramPageId || didInitialPageScrollRef.current || pages.length === 0) return;
    if (!pages.some((p) => p.id === paramPageId)) return;
    didInitialPageScrollRef.current = true;
    scrollToPage(paramPageId);
  }, [paramPageId, pages, scrollToPage]);

  const handleLoadedMeta = useCallback((meta: PageCardLoadedMeta) => {
    setPanelsByPage((prev) => {
      const cur = prev[meta.pageId];
      if (
        cur &&
        cur.length === meta.panels.length &&
        cur.every(
          (p, i) =>
            p.id === meta.panels[i]?.id &&
            Boolean(p.balloonCheckRequired) === Boolean(meta.panels[i]?.balloonCheckRequired),
        )
      ) {
        return prev;
      }
      return { ...prev, [meta.pageId]: meta.panels };
    });
    setSubmissionsByTask((prev) => {
      const cur = prev[meta.taskId];
      if (
        cur &&
        cur.length === meta.submissions.length &&
        cur.every(
          (s, i) => s.id === meta.submissions[i]?.id && s.status === meta.submissions[i]?.status,
        )
      ) {
        return prev;
      }
      return { ...prev, [meta.taskId]: meta.submissions };
    });
  }, []);

  const canReviewCell = useCallback(
    (task: StageTaskDto | null): { ok: boolean; blocker: string | null } => {
      if (!task) {
        return { ok: false, blocker: t('scrollReview.page.noSubmission') };
      }
      const status = String(task.status);
      const lot = task.lotId ? lotsById.get(task.lotId) : undefined;
      const assigneeId = task.assigneeUserId || lot?.assigneeUserId || null;
      const subs = submissionsByTask[task.id] ?? [];
      const latestSub = [...subs].sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
      const isSelf = Boolean(
        currentUserId &&
        (assigneeId === currentUserId || latestSub?.submittedByUserId === currentUserId),
      );
      if (isSelf) {
        return { ok: false, blocker: t('scrollReview.inspector.selfReviewBlocker') };
      }
      const queueItem = queueByTaskId.get(task.id);
      if (
        status === 'UnderReview' &&
        task.reviewerUserId &&
        currentUserId &&
        task.reviewerUserId !== currentUserId
      ) {
        const name =
          queueItem?.reviewerName ||
          memberNames.get(task.reviewerUserId) ||
          task.reviewerUserId.slice(0, 8);
        return { ok: false, blocker: t('scrollReview.inspector.lockedByOther', { name }) };
      }
      if (!isPendingStatus(status)) {
        return {
          ok: false,
          blocker: t('scrollReview.inspector.notReviewableStatus', { status }),
        };
      }
      if (queueItem?.awaitingStageName) {
        return {
          ok: false,
          blocker: t('chapterReview.awaitingStageBadge', {
            stage: queueItem.awaitingStageName,
            defaultValue: `Chờ bước ${queueItem.awaitingStageName}`,
          }),
        };
      }
      return { ok: true, blocker: null };
    },
    [currentUserId, lotsById, memberNames, queueByTaskId, submissionsByTask, t],
  );

  const approveBlockerForPage = useCallback(
    (pageId: string, task: StageTaskDto | null): string | null => {
      const check = canReviewCell(task);
      if (!check.ok) return check.blocker;
      if (!task) return t('scrollReview.page.noSubmission');
      const drafts = draftsByTask[task.id] ?? [];
      if (drafts.length > 0) {
        return t('scrollReview.inspector.draftsBlockApprove', { count: drafts.length });
      }
      const pageCrs = filterChangeRequestsForTask(changeRequests, pageId, task);
      const openCount = pageCrs.filter((c) => crStatus(c.status) === 'Open').length;
      if (openCount > 0) {
        return t('scrollReview.inspector.openCrsBlocker', { count: openCount });
      }
      const pagePanels = panelsByPage[pageId] ?? [];
      if (pagePanels.some((pnl) => Boolean(pnl.balloonCheckRequired))) {
        return t('scrollReview.page.balloonCheckBlocker');
      }
      return null;
    },
    [canReviewCell, draftsByTask, changeRequests, panelsByPage, t],
  );

  // Thống kê tiến độ của cổng duyệt đang xem
  const stageSummary = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let total = 0;
    const pendingPageIds: string[] = [];
    for (const p of pages) {
      const tk = selectedTaskByPage.get(p.id) ?? null;
      if (!tk) continue;
      total += 1;
      const st = String(tk.status);
      if (st === 'Approved') approved += 1;
      if (isPendingStatus(st)) {
        pending += 1;
        pendingPageIds.push(p.id);
      }
    }
    return { pending, approved, total, pendingPageIds };
  }, [pages, selectedTaskByPage]);

  const jumpToNextPending = () => {
    const ids = stageSummary.pendingPageIds;
    if (ids.length === 0) return;
    const curIdx = ids.indexOf(activePageId);
    const nextId = curIdx >= 0 ? ids[(curIdx + 1) % ids.length] : ids[0];
    scrollToPage(nextId);
  };

  // Dữ liệu của trang & ô đang chọn ở cột phải
  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;
  const activeTask = activePage ? (selectedTaskByPage.get(activePage.id) ?? null) : null;
  const activeVisualState = classifyScrollPageState(activeTask);
  const activeCrs = useMemo(
    () =>
      activePage ? filterChangeRequestsForTask(changeRequests, activePage.id, activeTask) : [],
    [changeRequests, activePage, activeTask],
  );
  const activeResolvedCrs = useMemo(
    () => activeCrs.filter((c) => crStatus(c.status) === 'Resolved'),
    [activeCrs],
  );
  const activeOpenCrs = useMemo(
    () => activeCrs.filter((c) => crStatus(c.status) === 'Open'),
    [activeCrs],
  );
  const activeClosedCrs = useMemo(
    () => activeCrs.filter((c) => ['Verified', 'Rejected'].includes(crStatus(c.status))),
    [activeCrs],
  );

  const activeDrafts = activeTask ? (draftsByTask[activeTask.id] ?? []) : [];
  const activeSummary = activeTask ? (summaryByTask[activeTask.id] ?? '') : '';
  const activePanels = activePage ? (panelsByPage[activePage.id] ?? []) : [];
  const reviewCheck = canReviewCell(activeTask);
  const isLetterTab = isLetteringStage(activeStage);

  const scriptPages = useMemo(() => groupScriptRowsByPage(scriptRows), [scriptRows]);
  const scriptPanelsByPageNumber = useMemo(
    () => new Map(scriptPages.map((sp) => [sp.pageNumber, sp.panels])),
    [scriptPages],
  );
  const activePageBibleEntries = useMemo(
    () => filterBibleEntriesForPage(bibleAtChapter, scriptRows, activePage?.pageNumber),
    [bibleAtChapter, scriptRows, activePage?.pageNumber],
  );
  const activeNotesCount = activeResolvedCrs.length + activeDrafts.length + activeOpenCrs.length;

  const scriptRailPages: ScriptRailPageMeta[] = useMemo(
    () =>
      pages.map((p) => {
        const tk = selectedTaskByPage.get(p.id) ?? null;
        const pageCrs = filterChangeRequestsForTask(changeRequests, p.id, tk);
        const resolvedCount = pageCrs.filter((c) => crStatus(c.status) === 'Resolved').length;
        const draftCount = tk ? (draftsByTask[tk.id]?.length ?? 0) : 0;
        const dotClass = tk
          ? (RAIL_DOT_CLASS[String(tk.status)] ?? 'bg-stone-400')
          : 'bg-stone-300';
        return { id: p.id, pageNumber: p.pageNumber, dotClass, resolvedCount, draftCount };
      }),
    [pages, selectedTaskByPage, changeRequests, draftsByTask],
  );

  const rightTabItems: TabItem[] = useMemo(
    () => [
      {
        id: 'bible',
        label: t('scrollReview.rightTabs.bible'),
        count: activePageBibleEntries.length,
        testId: 'scroll-right-tab-bible',
      },
      {
        id: 'notes',
        label: t('scrollReview.rightTabs.notes'),
        count: activeNotesCount,
        testId: 'scroll-right-tab-notes',
      },
    ],
    [t, activePageBibleEntries.length, activeNotesCount],
  );

  const handleSelectScriptPage = useCallback(
    (pageId: string) => {
      scrollToPage(pageId);
      setScriptDrawerOpen(false);
    },
    [scrollToPage],
  );

  const handleSelectScriptPanel = useCallback(
    (pageId: string, panelNumber: number, panelId: string | null) => {
      setHighlightedPanel({ pageId, panelNumber, panelId });
      scrollToPage(pageId);
      setScriptDrawerOpen(false);
    },
    [scrollToPage],
  );

  const handleDrawnOnPage = (
    pageId: string,
    task: StageTaskDto | null,
    box: Box,
    panels: PanelDto[],
    currentAssetId: string | null,
  ) => {
    if (!task) return;
    const panelIds = findIntersectingPanelIds(box, panels);
    const draft: ScrollDraftItem = {
      id: newDraftId(),
      box,
      text: '',
      assetReferenceId: currentAssetId ?? undefined,
      panelIds,
      layer: isLetteringStage(activeStage) ? 'Lettering' : 'Artwork',
    };
    setActivePageId(pageId);
    setCommentingPageId(pageId);
    setActiveRegionId(draft.id);
    setRightTab('notes');
    setDraftsByTask((prev) => ({
      ...prev,
      [task.id]: [...(prev[task.id] ?? []), draft],
    }));
  };

  const handleStartCommentOnPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
    setCommentingPageId(pageId);
    setRightTab('notes');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setInspectorDrawerOpen(true);
    }
    window.setTimeout(() => {
      const textarea = inspectorRef.current?.querySelector('textarea');
      if (textarea instanceof HTMLTextAreaElement) textarea.focus();
    }, 0);
  }, []);

  const updateDraft = (taskId: string, draftId: string, patch: Partial<ScrollDraftItem>) => {
    setDraftsByTask((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] ?? []).map((d) => (d.id === draftId ? { ...d, ...patch } : d)),
    }));
  };

  const removeDraft = (taskId: string, draftId: string) => {
    setDraftsByTask((prev) => ({
      ...prev,
      [taskId]: (prev[taskId] ?? []).filter((d) => d.id !== draftId),
    }));
  };

  const handleVerifyCr = useCallback(
    async (cr: ChangeRequestDto) => {
      setVerifyBusyId(cr.id);
      try {
        const updated = await assignmentService.verifyChangeRequest(chapterId, cr.id);
        setChangeRequests((list) => list.map((c) => (c.id === updated.id ? updated : c)));
        onShowToast?.(t('scrollReview.verify.verifiedToast'), cr.description);
      } catch (err) {
        onShowToast?.(
          t('scrollReview.verify.actionFailed'),
          errorMessage(err, t('scrollReview.verify.actionFailed')),
        );
      } finally {
        setVerifyBusyId(null);
      }
    },
    [chapterId, onShowToast, t],
  );

  const handleReopenCr = useCallback(
    async (cr: ChangeRequestDto, reason: string) => {
      setVerifyBusyId(cr.id);
      try {
        const updated = await assignmentService.reopenChangeRequest(chapterId, cr.id, reason);
        setChangeRequests((list) => list.map((c) => (c.id === updated.id ? updated : c)));
        onShowToast?.(t('scrollReview.verify.reopenedToast'), cr.description);
      } catch (err) {
        onShowToast?.(
          t('scrollReview.verify.actionFailed'),
          errorMessage(err, t('scrollReview.verify.actionFailed')),
        );
      } finally {
        setVerifyBusyId(null);
      }
    },
    [chapterId, onShowToast, t],
  );

  const handleApproveTask = useCallback(
    async (
      pageId: string,
      pageNumber: number,
      task: StageTaskDto,
      advanceToNextPending = false,
    ) => {
      let nextPendingPageId: string | null = null;
      if (advanceToNextPending) {
        const remaining = stageSummary.pendingPageIds.filter((id) => id !== pageId);
        if (remaining.length > 0) {
          const curIdx = pages.findIndex((p) => p.id === pageId);
          const after = remaining.find((id) => pages.findIndex((p) => p.id === id) > curIdx);
          nextPendingPageId = after ?? remaining[0];
        }
      }

      setDecisionBusy('approve');
      setApprovingTaskId(task.id);
      setAiMarksConflictMsg(null);
      try {
        await assignmentService.approveStageTask(chapterId, task.id);
        onShowToast?.(
          t('scrollReview.inspector.approvedToast'),
          `${t('scrollReview.page.pageNumber', { number: pageNumber })} · ${activeStage?.name ?? ''}`,
        );
        await loadData();
        if (nextPendingPageId) {
          scrollToPage(nextPendingPageId);
        }
      } catch (err) {
        const msg = errorMessage(err, t('scrollReview.inspector.approveFailed'));
        if (isAiMarksBlockingConflict(err)) {
          setAiMarksConflictMsg(msg);
        }
        onShowToast?.(t('scrollReview.inspector.approveFailed'), msg);
      } finally {
        setDecisionBusy(null);
        setApprovingTaskId(null);
      }
    },
    [
      stageSummary.pendingPageIds,
      pages,
      chapterId,
      onShowToast,
      t,
      activeStage?.name,
      loadData,
      scrollToPage,
    ],
  );

  // TASK-425.40 (HoldForReview): danh sách ô bị giữ duyệt do ảnh AI ở bước không cổng trong chương
  const heldAiPendingTaskIds = useMemo(() => {
    const heldStageIds = new Set(gateStages.filter((s) => s.heldForAiReview).map((s) => s.id));
    if (heldStageIds.size === 0 || !taskGrid?.tasks) return [];
    return taskGrid.tasks
      .filter(
        (tk) =>
          heldStageIds.has(tk.pipelineStageId) &&
          (String(tk.status) === 'Submitted' || String(tk.status) === 'UnderReview'),
      )
      .map((tk) => tk.id);
  }, [gateStages, taskGrid?.tasks]);

  const handleBulkApproveAi = useCallback(async () => {
    if (!chapterId || heldAiPendingTaskIds.length === 0) return;
    setBulkApprovingAi(true);
    setAiMarksConflictMsg(null);
    try {
      await assignmentService.approveStageTasks(chapterId, heldAiPendingTaskIds);
      onShowToast?.(
        t('scrollReview.aiMarks.bulkApproveAiSuccess', { count: heldAiPendingTaskIds.length }),
        chapter ? t('scriptReview.header.title', { number: chapter.chapterNumber }) : undefined,
      );
      await loadData();
    } catch (err) {
      const msg = errorMessage(err, t('scrollReview.inspector.approveFailed'));
      if (isAiMarksBlockingConflict(err)) {
        setAiMarksConflictMsg(msg);
      }
      onShowToast?.(t('scrollReview.inspector.approveFailed'), msg);
    } finally {
      setBulkApprovingAi(false);
    }
  }, [chapterId, heldAiPendingTaskIds, onShowToast, t, chapter, loadData]);

  const handleReturnActive = async () => {
    if (!activeTask || !activePage) return;
    setDecisionBusy('return');
    try {
      const isAiDeviates = Boolean(aiDeviatesByTask[activeTask.id]);
      const items: StageTaskChangeItemRequest[] = activeDrafts.flatMap((d) => {
        const targetPanels =
          d.panelIds.length > 0 ? d.panelIds : activePanels.length > 0 ? [activePanels[0].id] : [];
        return targetPanels.map((panelId) => ({
          panelId,
          layer: d.layer,
          comment: d.text.trim() || activeSummary.trim(),
          ...(isAiDeviates && d.layer === 'Artwork'
            ? { reason: 'AiDeviatesFromPreviousStage' as const }
            : {}),
          region: {
            x: Math.round(d.box.x * 100) / 100,
            y: Math.round(d.box.y * 100) / 100,
            w: Math.round(d.box.w * 100) / 100,
            h: Math.round(d.box.h * 100) / 100,
          },
        }));
      });

      if (items.length === 0 && isAiDeviates && activePanels.length > 0) {
        for (const p of activePanels) {
          items.push({
            panelId: p.id,
            layer: 'Artwork',
            comment: activeSummary.trim(),
            reason: 'AiDeviatesFromPreviousStage',
          });
        }
      }

      if (items.length > 0) {
        await assignmentService.requestStageTaskChanges(chapterId, activeTask.id, {
          items,
          comment: activeSummary.trim() || undefined,
        });
      } else {
        await assignmentService.requestStageTaskChanges(
          chapterId,
          activeTask.id,
          activeSummary.trim(),
        );
      }

      setDraftsByTask((prev) => ({ ...prev, [activeTask.id]: [] }));
      setSummaryByTask((prev) => ({ ...prev, [activeTask.id]: '' }));
      setAiDeviatesByTask((prev) => ({ ...prev, [activeTask.id]: false }));
      setCommentingPageId(null);
      onShowToast?.(
        t('scrollReview.inspector.returnedToast'),
        `${t('scrollReview.page.pageNumber', { number: activePage.pageNumber })} · ${activeStage?.name ?? ''}`,
      );
      await loadData();
    } catch (err) {
      onShowToast?.(
        t('scrollReview.inspector.returnFailed'),
        errorMessage(err, t('scrollReview.inspector.returnFailed')),
      );
    } finally {
      setDecisionBusy(null);
    }
  };

  const emptyDraftsCount = activeDrafts.filter((d) => !d.text.trim()).length;
  const returnBlocker = !reviewCheck.ok
    ? reviewCheck.blocker
    : emptyDraftsCount > 0
      ? t('scrollReview.inspector.emptyDraftsBlocker', { count: emptyDraftsCount })
      : null;

  const approveBlocker = activePage ? approveBlockerForPage(activePage.id, activeTask) : null;
  const zoom = ZOOM_STEPS[zoomIndex];

  // TASK-390 (B): Phím tắt J/K (trang sau/trước), A (duyệt), C (bật góp ý)
  // Bỏ qua khi đang gõ trong input/textarea/contenteditable hoặc đang gõ IME tiếng Việt (isComposing).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (compareTarget || scriptDrawerOpen) return;

      const target = e.target instanceof HTMLElement ? e.target : null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('input, textarea, select, [contenteditable="true"]')))
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        if (pages.length === 0) return;
        const curIdx = pages.findIndex((p) => p.id === activePage?.id);
        const baseIdx = curIdx >= 0 ? curIdx : 0;
        const targetIdx =
          key === 'j' ? Math.min(pages.length - 1, baseIdx + 1) : Math.max(0, baseIdx - 1);
        const targetPage = pages[targetIdx];
        if (targetPage && targetPage.id !== activePage?.id) {
          e.preventDefault();
          scrollToPage(targetPage.id);
        }
        return;
      }

      if (key === 'a') {
        if (
          activePage &&
          activeTask &&
          activeVisualState === 'pending' &&
          !approveBlocker &&
          decisionBusy === null
        ) {
          e.preventDefault();
          void handleApproveTask(activePage.id, activePage.pageNumber, activeTask, false);
        }
        return;
      }

      if (key === 'c') {
        if (activePage && activeTask && activeVisualState === 'pending') {
          e.preventDefault();
          handleStartCommentOnPage(activePage.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    compareTarget,
    scriptDrawerOpen,
    pages,
    activePage,
    activeTask,
    activeVisualState,
    approveBlocker,
    decisionBusy,
    scrollToPage,
    handleApproveTask,
    handleStartCommentOnPage,
  ]);

  const getTabLabel = (stage: ScrollStageInfo, idx: number) =>
    gateStages.length >= 2 && idx === gateStages.length - 1
      ? t('scrollReview.gateTab.finalLabel', { stage: stage.name })
      : t('scrollReview.gateTab.label', { stage: stage.name });

  if (loading && pages.length === 0) {
    return (
      <div className='flex h-[calc(100vh-4rem)] gap-4 bg-[#FAF9F5] p-6' aria-busy='true'>
        <Skeleton className='hidden w-52 rounded-xl lg:block' />
        <Skeleton className='flex-1 rounded-xl' />
        <Skeleton className='hidden w-96 rounded-xl lg:block' />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className='flex flex-1 items-center justify-center bg-[#FAF9F5] p-6'>
        <div className='w-full max-w-md space-y-3'>
          <Alert
            tone='danger'
            action={
              <Button variant='secondary' size='sm' onClick={() => void loadData()}>
                {t('scrollReview.inspector.retry')}
              </Button>
            }
          >
            {loadError}
          </Alert>
        </div>
      </div>
    );
  }

  const scriptSidebarContent = (
    <ScrollScriptSidebar
      pages={scriptRailPages}
      scriptPages={scriptPages}
      scriptVersionNumber={scriptVersionNumber}
      activePageId={activePage?.id ?? null}
      highlightedPanel={highlightedPanel}
      onSelectPage={handleSelectScriptPage}
      onSelectPanel={handleSelectScriptPanel}
      shortcutsHint={t('scrollReview.toolbar.shortcutsHint')}
    />
  );

  const inspectorBodyContent = (
    <div className='flex h-full min-h-0 flex-col bg-white'>
      <div className='border-b border-head-line bg-head-wash px-4 py-3'>
        <div className='flex items-center justify-between gap-2'>
          <h2 className='text-sm font-bold text-stone-900'>
            {activePage
              ? `${t('scrollReview.page.pageNumber', { number: activePage.pageNumber })}${activeStage ? ` · ${activeStage.name}` : ''}`
              : t('scrollReview.inspector.title')}
          </h2>
          {activeTask && <StatusBadge kind='stageTask' status={activeTask.status} />}
        </div>
        {activePage &&
          activeTask &&
          canCompareSubmissions(submissionsByTask[activeTask.id] ?? []) && (
            <button
              type='button'
              data-testid='inspector-compare-submissions-btn'
              onClick={() => {
                const subs = submissionsByTask[activeTask.id] ?? [];
                const pageLabel = t('scrollReview.page.pageNumber', {
                  number: activePage.pageNumber,
                });
                const lot = activeTask.lotId ? lotsById.get(activeTask.lotId) : undefined;
                setCompareTarget({
                  pageLabel,
                  stageName: activeStage?.name ?? '',
                  assignment: toSyntheticAssignment(
                    seriesId,
                    chapterId,
                    activeTask,
                    activeStage ?? undefined,
                    lot,
                    pageLabel,
                  ),
                  submissions: subs,
                  changeRequests: activeCrs,
                });
              }}
              className='mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-800 hover:bg-orange-100'
            >
              <GitCompare className='h-3.5 w-3.5' aria-hidden='true' />
              <span>
                {t('scrollReview.compare.openBtn', {
                  count: (submissionsByTask[activeTask.id] ?? []).length,
                })}
              </span>
            </button>
          )}
      </div>

      {/* 2 tab cột phải: Series Bible (thực thể trang đang xem) | Nhận xét */}
      <Tabs
        aria-label={t('scrollReview.rightTabs.ariaLabel')}
        items={rightTabItems}
        value={rightTab}
        onChange={(id) => {
          if (id === 'bible' || id === 'notes') setRightTab(id);
        }}
        className='shrink-0 bg-white px-2'
      />

      <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
        {!activePage ? (
          <p className='text-xs text-stone-500'>{t('scrollReview.inspector.noActivePage')}</p>
        ) : rightTab === 'bible' ? (
          <ScrollBiblePanel
            entries={activePageBibleEntries}
            pageNumber={activePage.pageNumber}
            loading={bibleLoading}
          />
        ) : (
          <>
            {/* 1. Yêu cầu sửa chờ xác minh (Resolved) */}
            {activeResolvedCrs.length > 0 && (
              <section className='space-y-2'>
                <h3 className='text-xs font-bold uppercase tracking-wide text-amber-800'>
                  {t('scrollReview.verify.sectionTitle', { count: activeResolvedCrs.length })}
                </h3>
                <ul className='space-y-2'>
                  {activeResolvedCrs.map((cr, idx) => (
                    <li
                      key={cr.id}
                      className={`rounded-lg border bg-amber-50/50 p-3 text-xs ${
                        activeRegionId === cr.id ? 'border-orange-400' : 'border-amber-200'
                      }`}
                    >
                      <button
                        type='button'
                        onClick={() => setActiveRegionId(cr.id)}
                        className='cursor-pointer text-left font-mono text-xs font-bold text-amber-900 hover:underline'
                      >
                        R{idx + 1}
                      </button>
                      <p className='mt-1 text-sm text-stone-800'>{cr.description}</p>
                      {cr.resolutionNote && (
                        <p className='mt-1 text-xs text-stone-600'>
                          <strong>{t('scrollReview.verify.artistNote')}</strong> {cr.resolutionNote}
                        </p>
                      )}
                      {inspectorReopenId === cr.id ? (
                        <ReasonForm
                          label={t('scrollReview.verify.reopenReasonLabel')}
                          confirmLabel={t('scrollReview.verify.reopenConfirm')}
                          busy={verifyBusyId === cr.id}
                          onCancel={() => setInspectorReopenId(null)}
                          onConfirm={(reason) => {
                            void handleReopenCr(cr, reason).then(() => setInspectorReopenId(null));
                          }}
                        />
                      ) : (
                        <div className='mt-2 flex gap-2'>
                          <button
                            type='button'
                            disabled={verifyBusyId === cr.id}
                            onClick={() => void handleVerifyCr(cr)}
                            className='inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
                          >
                            <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
                            <span>{t('scrollReview.verify.passBtn')}</span>
                          </button>
                          <button
                            type='button'
                            disabled={verifyBusyId === cr.id}
                            onClick={() => setInspectorReopenId(cr.id)}
                            className='inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50'
                          >
                            <RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />
                            <span>{t('scrollReview.verify.failBtn')}</span>
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 2. Góp ý nháp vừa khoanh trên trang */}
            {activeTask && activeDrafts.length > 0 && (
              <section className='space-y-2'>
                <h3 className='text-xs font-bold uppercase tracking-wide text-stone-700'>
                  {t('scrollReview.inspector.draftsTitle', { count: activeDrafts.length })}
                </h3>
                <ul className='space-y-2'>
                  {activeDrafts.map((d, idx) => {
                    const panelNums = d.panelIds
                      .map((pid) => activePanels.find((pnl) => pnl.id === pid)?.panelNumber)
                      .filter((n): n is number => n != null);
                    return (
                      <li
                        key={d.id}
                        className={`rounded-lg border border-l-2 border-l-orange-500 bg-white p-3 ${
                          activeRegionId === d.id ? 'border-orange-300' : 'border-stone-200'
                        }`}
                      >
                        <div className='flex items-center justify-between gap-2'>
                          <button
                            type='button'
                            onClick={() => setActiveRegionId(d.id)}
                            className='cursor-pointer font-mono text-xs font-bold text-orange-700 hover:underline'
                          >
                            M{idx + 1}
                            {panelNums.length > 0
                              ? ` · ${panelNums
                                  .map((n) => t('scrollReview.inspector.panelTag', { number: n }))
                                  .join(', ')}`
                              : ''}
                          </button>
                          <button
                            type='button'
                            onClick={() => removeDraft(activeTask.id, d.id)}
                            aria-label={t('scrollReview.inspector.deleteDraft')}
                            className='cursor-pointer rounded p-1 text-stone-500 hover:bg-rose-50 hover:text-rose-700'
                          >
                            <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
                          </button>
                        </div>
                        <textarea
                          value={d.text}
                          onChange={(e) =>
                            updateDraft(activeTask.id, d.id, { text: e.target.value })
                          }
                          rows={2}
                          placeholder={t('scrollReview.inspector.draftPlaceholder')}
                          className='mt-1.5 w-full resize-y rounded-md border border-stone-200 bg-[#FAF9F5] px-2 py-1.5 text-sm text-stone-800 focus:border-orange-500 focus:outline-none'
                        />
                        {/* Tab Letter cho chọn lớp Tranh / Chữ; tab Pencil mặc định lớp Tranh */}
                        {isLetterTab && (
                          <div className='mt-2 flex gap-3 text-xs text-stone-700'>
                            {(['Artwork', 'Lettering'] as const).map((layer) => (
                              <label key={layer} className='inline-flex items-center gap-1.5'>
                                <input
                                  type='radio'
                                  name={`scroll-draft-layer-${d.id}`}
                                  checked={d.layer === layer}
                                  onChange={() => updateDraft(activeTask.id, d.id, { layer })}
                                />
                                <span>
                                  {layer === 'Artwork'
                                    ? t('scrollReview.inspector.layerArtwork')
                                    : t('scrollReview.inspector.layerLettering')}
                                </span>
                              </label>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* 3. Yêu cầu sửa đang mở (Open) */}
            {activeOpenCrs.length > 0 && (
              <section className='space-y-2'>
                <h3 className='text-xs font-bold uppercase tracking-wide text-rose-700'>
                  {t('scrollReview.inspector.openCrsTitle', { count: activeOpenCrs.length })}
                </h3>
                <ul className='space-y-2'>
                  {activeOpenCrs.map((cr, idx) => (
                    <li
                      key={cr.id}
                      className='rounded-lg border border-rose-200 bg-rose-50/40 p-2.5 text-xs'
                    >
                      <button
                        type='button'
                        onClick={() => setActiveRegionId(cr.id)}
                        className='cursor-pointer font-mono text-xs font-bold text-rose-700 hover:underline'
                      >
                        O{idx + 1}
                      </button>
                      <p className='mt-0.5 text-sm text-stone-800'>{cr.description}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 4. Yêu cầu đã đóng (Verified / Rejected) */}
            {activeClosedCrs.length > 0 && (
              <section>
                <button
                  type='button'
                  onClick={() => setShowClosedCrs((v) => !v)}
                  aria-expanded={showClosedCrs}
                  className='inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-stone-600 hover:text-stone-900'
                >
                  {showClosedCrs ? (
                    <ChevronDown className='h-3.5 w-3.5' aria-hidden='true' />
                  ) : (
                    <ChevronRight className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  <span>
                    {t('scrollReview.inspector.closedCrsTitle', {
                      count: activeClosedCrs.length,
                    })}
                  </span>
                </button>
                {showClosedCrs && (
                  <ul className='mt-2 space-y-1.5'>
                    {activeClosedCrs.map((cr) => (
                      <li
                        key={cr.id}
                        className='rounded-lg border border-stone-200 bg-[#FAF9F5] p-2.5 text-xs text-stone-700'
                      >
                        <div className='flex items-center justify-between gap-2'>
                          <StatusBadge kind='changeRequest' status={cr.status} />
                        </div>
                        <p className='mt-1'>{cr.description}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {activeResolvedCrs.length === 0 &&
              activeDrafts.length === 0 &&
              activeOpenCrs.length === 0 &&
              activeClosedCrs.length === 0 && (
                <p className='rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500'>
                  {t('scrollReview.inspector.emptyNotes')}
                </p>
              )}
          </>
        )}
      </div>

      {/* Chỉ hiện DecisionBar khi trang đang ở trạng thái đã nộp chờ duyệt */}
      {activeTask && activePage && activeVisualState === 'pending' && (
        <>
          {!activeStage?.name?.toLowerCase().includes('letter') && (
            <label className='flex items-center gap-2 border-t border-stone-200 bg-rose-50/50 px-3 py-2 text-xs text-stone-700 cursor-pointer'>
              <input
                type='checkbox'
                checked={Boolean(aiDeviatesByTask[activeTask.id])}
                onChange={(e) =>
                  setAiDeviatesByTask((prev) => ({ ...prev, [activeTask.id]: e.target.checked }))
                }
                data-testid='scroll-review-ai-deviates-checkbox'
                className='h-3.5 w-3.5 rounded border-stone-300 text-rose-600'
              />
              <span>Lệch so với bước trước (AI)</span>
            </label>
          )}
          <DecisionBar
            summary={activeSummary}
            onSummaryChange={(v) => setSummaryByTask((prev) => ({ ...prev, [activeTask.id]: v }))}
            labels={{
              summary: t('artworkReview.decision.summaryLabel'),
              summaryPlaceholder: t('scriptReview.decision.summaryPlaceholder'),
              summaryRequired: t('scriptReview.decision.summaryRequired'),
              returnAction:
                activeDrafts.length > 0
                  ? t('scriptReview.decision.returnWithNotes', { count: activeDrafts.length })
                  : t('artworkReview.decision.return'),
              approve: t('artworkReview.decision.approve'),
              approveAndNext: t('scrollReview.page.approveAndNextBtn'),
            }}
            warning={
              activeResolvedCrs.length > 0 && !approveBlocker
                ? t('scrollReview.inspector.verifyWarning', { count: activeResolvedCrs.length })
                : null
            }
            returnBlocker={returnBlocker}
            approveBlocker={approveBlocker}
            busy={decisionBusy}
            onReturn={() => void handleReturnActive()}
            onApprove={() =>
              void handleApproveTask(activePage.id, activePage.pageNumber, activeTask)
            }
            onApproveAndNext={() =>
              void handleApproveTask(activePage.id, activePage.pageNumber, activeTask, true)
            }
          />
        </>
      )}
    </div>
  );

  return (
    <div className='flex h-[calc(100vh-4rem)] flex-col overflow-hidden bg-[#FAF9F5] font-sans text-stone-900'>
      {/* Thanh công cụ dính đầu trang (DESIGN_RULES 4.8.2 toolbar) */}
      <PageHeader variant='toolbar' className='shrink-0 flex-wrap gap-3'>
        <div className='flex min-w-0 items-center gap-3'>
          <Link
            to={buildEditorDeskUrl(workspaceId, seriesId, {
              phase: 'production',
              stageId: activeStage?.id,
            })}
            aria-label={t('scrollReview.toolbar.backToChapters')}
            className='inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 hover:text-stone-900'
          >
            <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
            <span className='hidden sm:inline'>{t('scrollReview.toolbar.backToChapters')}</span>
          </Link>
          <div className='min-w-0'>
            <h1 className='truncate font-serif text-base font-bold text-stone-900'>
              {chapter
                ? `${t('scriptReview.header.title', { number: chapter.chapterNumber })}${chapter.title ? ` · ${chapter.title}` : ''}`
                : t('desk.title')}
            </h1>
            <p className='text-xs text-stone-500'>
              {t('scrollReview.toolbar.pendingSummary', {
                pending: stageSummary.pending,
                approved: stageSummary.approved,
                total: stageSummary.total,
              })}
            </p>
          </div>
        </div>

        {/* Bộ chuyển tab cổng duyệt động theo Series (mặc định: Duyệt Pencil / Duyệt Letter (cuối)) */}
        {gateStages.length > 0 && (
          <div
            role='tablist'
            aria-label={t('scrollReview.gateTab.tablistAria')}
            className='inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-100 p-1'
          >
            {gateStages.map((stg, idx) => {
              const selected = activeStage?.id === stg.id;
              return (
                <button
                  key={stg.id}
                  type='button'
                  role='tab'
                  data-testid={`scroll-stage-tab-${stg.slug || stg.id}`}
                  aria-selected={selected}
                  onClick={() => handleSelectGateStage(stg.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[#EA580C] text-white shadow-xs'
                      : 'text-stone-700 hover:text-stone-900'
                  }`}
                >
                  <span>{getTabLabel(stg, idx)}</span>
                  {stg.heldForAiReview && (
                    <span
                      data-testid={`scroll-stage-ai-held-${stg.slug || stg.id}`}
                      className={`rounded-full px-1.5 py-0.25 text-[10px] font-bold leading-tight ${
                        selected ? 'bg-white/25 text-white' : 'bg-violet-100 text-violet-800'
                      }`}
                    >
                      {t('scrollReview.gateTab.aiHeldSuffix')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Nút mở ngăn kéo (<1280px: Kịch bản; <768px: Bible/Nhận xét) + Nhảy trang chờ tiếp + Zoom */}
        <div className='flex flex-wrap items-center gap-2'>
          {aiMarks.length > 0 && (
            <button
              type='button'
              data-testid='open-chapter-ai-marks-btn'
              onClick={() => setAiMarksModalOpen(true)}
              className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-900 hover:bg-violet-100'
            >
              <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
              <span>{t('scrollReview.aiMarks.btnLabel', { count: aiMarks.length })}</span>
            </button>
          )}
          {heldAiPendingTaskIds.length > 0 && (
            <button
              type='button'
              data-testid='bulk-approve-chapter-ai-btn'
              disabled={bulkApprovingAi}
              onClick={() => void handleBulkApproveAi()}
              className='inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
            >
              <CheckCheck className='h-3.5 w-3.5' aria-hidden='true' />
              <span>
                {t('scrollReview.aiMarks.bulkApproveAiBtn', { count: heldAiPendingTaskIds.length })}
              </span>
            </button>
          )}
          <button
            type='button'
            data-testid='open-script-drawer-btn'
            onClick={() => setScriptDrawerOpen(true)}
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 xl:hidden'
          >
            <FileText className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
            <span>{t('scrollReview.script.title')}</span>
          </button>

          <button
            type='button'
            data-testid='open-inspector-drawer-btn'
            onClick={() => setInspectorDrawerOpen(true)}
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 md:hidden'
          >
            <PanelRight className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
            <span>{t('scrollReview.toolbar.openInspectorDrawer')}</span>
          </button>

          <button
            type='button'
            disabled={stageSummary.pending === 0}
            onClick={jumpToNextPending}
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50'
          >
            <ArrowDown className='h-3.5 w-3.5' aria-hidden='true' />
            <span>
              {stageSummary.pending > 0
                ? t('scrollReview.toolbar.nextPending', { count: stageSummary.pending })
                : t('scrollReview.toolbar.allReviewed')}
            </span>
          </button>

          <div className='flex items-center rounded-full border border-stone-200 bg-white'>
            <button
              type='button'
              onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
              disabled={zoomIndex === 0}
              aria-label={t('artworkReview.toolbar.zoomOut')}
              className='cursor-pointer rounded-l-full p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-40'
            >
              <Minus className='h-3.5 w-3.5' aria-hidden='true' />
            </button>
            <button
              type='button'
              onClick={() => setZoomIndex(1)}
              className='min-w-11 cursor-pointer px-1 font-mono text-xs text-stone-700'
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type='button'
              onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
              disabled={zoomIndex === ZOOM_STEPS.length - 1}
              aria-label={t('artworkReview.toolbar.zoomIn')}
              className='cursor-pointer rounded-r-full p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-40'
            >
              <Plus className='h-3.5 w-3.5' aria-hidden='true' />
            </button>
          </div>
        </div>
      </PageHeader>

      {/* Bố cục 3 cột chuẩn Studio Workbench (TASK-394 B): Kịch bản | Bản vẽ | Series Bible & Nhận xét */}
      <div className='flex min-h-0 flex-1 overflow-hidden'>
        {/* Cột trái (>=1280px inline; <1280px mở bằng ngăn kéo) */}
        <aside
          data-testid='scroll-script-column'
          className='hidden w-72 shrink-0 flex-col border-r border-stone-200 bg-white xl:flex'
        >
          {scriptSidebarContent}
        </aside>

        {/* Cột giữa: mọi trang xếp dọc cuộn liền mạch như đọc truyện */}
        <main
          ref={scrollContainerRef}
          data-testid='scroll-artwork-column'
          className='min-w-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6'
        >
          <div className='mx-auto max-w-4xl space-y-6'>
            {aiMarksConflictMsg && (
              <div
                role='alert'
                data-testid='scroll-ai-marks-409-banner'
                className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950'
              >
                <div className='space-y-0.5'>
                  <p className='font-bold'>{t('scrollReview.aiMarks.conflictBannerTitle')}</p>
                  <p className='text-amber-900'>{aiMarksConflictMsg}</p>
                </div>
                <button
                  type='button'
                  data-testid='scroll-ai-marks-409-link'
                  onClick={() => setAiMarksModalOpen(true)}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700'
                >
                  <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
                  <span>{t('scrollReview.aiMarks.openListLink')}</span>
                </button>
              </div>
            )}
            {pages.map((p) => {
              const pageTasks = tasksByPage.get(p.id) ?? [];
              const selectedTask = selectedTaskByPage.get(p.id) ?? null;
              const pageCrs = filterChangeRequestsForTask(changeRequests, p.id, selectedTask);
              const pageDrafts = selectedTask ? (draftsByTask[selectedTask.id] ?? []) : [];
              const cellCheck = canReviewCell(selectedTask);
              const pageApproveBlocker = approveBlockerForPage(p.id, selectedTask);
              const pageHighlight =
                highlightedPanel && highlightedPanel.pageId === p.id
                  ? {
                      panelNumber: highlightedPanel.panelNumber,
                      panelId: highlightedPanel.panelId,
                    }
                  : null;

              return (
                <ScrollReviewPageCard
                  key={`${p.id}-${activeStage?.id ?? 'none'}`}
                  chapterId={chapterId}
                  seriesId={seriesId}
                  pageId={p.id}
                  pageNumber={p.pageNumber}
                  pageWidth={p.widthPx}
                  pageHeight={p.heightPx}
                  hasAiInFinal={p.hasAiInFinal}
                  hasUneditedAi={p.hasUneditedAi}
                  highlightedPanel={pageHighlight}
                  scriptPanels={scriptPanelsByPageNumber.get(p.pageNumber) ?? []}
                  activeStage={activeStage}
                  pipelineStages={pipelineStages}
                  pageTasks={pageTasks}
                  selectedTask={selectedTask}
                  lotsById={lotsById}
                  memberNames={memberNames}
                  changeRequests={pageCrs}
                  drafts={pageDrafts}
                  zoom={zoom}
                  isActive={activePage?.id === p.id}
                  isCommenting={commentingPageId === p.id}
                  activeRegionId={activeRegionId}
                  canDraw={cellCheck.ok}
                  approveBlocker={pageApproveBlocker}
                  approving={Boolean(selectedTask && approvingTaskId === selectedTask.id)}
                  verifyBusyId={verifyBusyId}
                  onActivate={() => setActivePageId(p.id)}
                  onApprove={() => {
                    if (selectedTask) void handleApproveTask(p.id, p.pageNumber, selectedTask);
                  }}
                  onApproveAndNext={() => {
                    if (selectedTask)
                      void handleApproveTask(p.id, p.pageNumber, selectedTask, true);
                  }}
                  onStartComment={() => handleStartCommentOnPage(p.id)}
                  onSelectRegion={setActiveRegionId}
                  onDrawn={(box, pagePanels, currentAssetId) =>
                    handleDrawnOnPage(p.id, selectedTask, box, pagePanels, currentAssetId)
                  }
                  onVerifyCr={handleVerifyCr}
                  onReopenCr={handleReopenCr}
                  onLoadedMeta={handleLoadedMeta}
                  registerCardRef={(el) => {
                    if (el) cardRefs.current.set(p.id, el);
                    else cardRefs.current.delete(p.id);
                  }}
                  renderHeaderAction={({ submissions: cellSubs, assignment: synthAssign }) =>
                    canCompareSubmissions(cellSubs) ? (
                      <button
                        type='button'
                        data-testid={`compare-submissions-btn-${p.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompareTarget({
                            pageLabel: t('scrollReview.page.pageNumber', { number: p.pageNumber }),
                            stageName: synthAssign.stageName ?? '',
                            assignment: synthAssign,
                            submissions: cellSubs,
                            changeRequests: pageCrs,
                          });
                        }}
                        className='inline-flex cursor-pointer items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-800 hover:bg-orange-100'
                      >
                        <GitCompare className='h-3.5 w-3.5' aria-hidden='true' />
                        <span>{t('scrollReview.compare.openBtn', { count: cellSubs.length })}</span>
                      </button>
                    ) : null
                  }
                />
              );
            })}
          </div>
        </main>

        {/* Cột phải (>=768px inline; <768px mở bằng ngăn kéo) */}
        <aside
          ref={inspectorRef}
          data-testid='scroll-inspector-column'
          className='hidden w-80 shrink-0 flex-col border-l border-stone-200 bg-white md:flex xl:w-96'
        >
          {inspectorBodyContent}
        </aside>
      </div>

      {/* Ngăn kéo Kịch bản khi màn hình < 1280px */}
      <Drawer
        isOpen={scriptDrawerOpen}
        onClose={() => setScriptDrawerOpen(false)}
        placement='left'
        size='sm'
        title={t('scrollReview.script.title')}
        closeLabel={t('scrollReview.verify.closePopover')}
        data-testid='scroll-script-drawer'
      >
        {scriptSidebarContent}
      </Drawer>

      {/* Ngăn kéo Series Bible / Nhận xét khi màn hình < 768px */}
      <Drawer
        isOpen={inspectorDrawerOpen}
        onClose={() => setInspectorDrawerOpen(false)}
        placement='right'
        size='md'
        title={t('scrollReview.toolbar.openInspectorDrawer')}
        closeLabel={t('scrollReview.verify.closePopover')}
        data-testid='scroll-inspector-drawer'
      >
        {inspectorBodyContent}
      </Drawer>

      {compareTarget && (
        <SubmissionCompareModal
          isOpen={true}
          onClose={() => setCompareTarget(null)}
          chapterId={chapterId}
          pageLabel={compareTarget.pageLabel}
          stageName={compareTarget.stageName}
          assignment={compareTarget.assignment}
          submissions={compareTarget.submissions}
          changeRequests={compareTarget.changeRequests}
        />
      )}

      {aiMarksModalOpen && (
        <ChapterAiMarksModal
          isOpen={aiMarksModalOpen}
          onClose={() => setAiMarksModalOpen(false)}
          chapterId={chapterId}
          chapterLabel={
            chapter ? t('scriptReview.header.title', { number: chapter.chapterNumber }) : undefined
          }
          memberNames={memberNames}
          onChanged={async () => {
            setAiMarksConflictMsg(null);
            await loadData();
          }}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
};
