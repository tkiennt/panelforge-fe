import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useChapterLiveUpdates } from '@/shared/features/production-workspace/useChapterLiveUpdates';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Move,
  Square,
  Sparkles,
  Play,
  MinusCircle,
  HelpCircle,
  Send,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Eye,
  Clock,
  History,
  BookOpen,
  CheckSquare,
  FileText,
  Layers,
  X,
  AlertOctagon,
  Maximize2,
  Trash2,
  Lock,
  Flag,
  Lightbulb,
  MessageSquare,
} from 'lucide-react';
import { pageService, type PageDto } from '@/services/page.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { assignmentService, extractError } from '@/services/assignment.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { bibleService } from '@/services/bible.service';
import { elementService, type ElementSnapshotDto } from '@/services/element.service';
import { panelService } from '@/services/panel.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { chapterService } from '@/services/chapter.service';
import type {
  StageTaskChangeItemRequest,
  ChangeRequestLayer,
  VisualDeviationDto,
} from '@/types/pipeline';
import { ImageViewerLightbox } from '@/shared/components/image-viewer/ImageViewerLightbox';
import { VisionFindingImages } from '@/shared/features/visual-consistency/VisionFindingImages';
import {
  toDesignSheets,
  withDesignSheets,
} from '@/shared/features/visual-consistency/designSheets';
import { useTranslation } from '@/lib/i18n';
import {
  getActivePipelineStages,
  computePageProgressSummary,
  computePageStageStatus,
  computeUnfinishedPagesWarning,
  formatUnfinishedWarningText,
  STAGE_STATUS_CONFIG,
  type PageStageStatus,
} from '@/shared/features/collaboration/chapterReviewStatus';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';
import { loadPreviousStageArtworks } from '@/shared/utils/stageArtworks';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { CanvasChangedConfirmModal } from './review-shared/CanvasChangedConfirmModal';
import {
  extractSubmissionChangedPages,
  isSubmissionCanvasChangedError,
  type SubmissionChangedPage,
} from '@/lib/api-error';
import { SubmissionHistory } from '@/shared/features/collaboration/SubmissionHistory';
import {
  ReopenStageTaskForm,
  isReopenConflictError,
} from '@/shared/features/collaboration/ReopenStageTaskForm';
import {
  Alert,
  Badge,
  StatusBadge,
  Button,
  CountChip,
  Drawer,
  EmptyState,
  PageHeader,
  Spinner,
} from '@/shared/ui';
import { ReworkDueField } from '@/shared/features/task-board/ReworkDueField';
import { PanelChangeItemsPicker } from '@/shared/features/collaboration/PanelChangeItemsPicker';
import {
  buildPanelChangeItems,
  getPanelChangeItemsIssue,
  type PanelCommentDraft,
} from '@/shared/features/collaboration/panelChangeItems';
import { getStatusTone } from '@/shared/lib/statusTone';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { suggestReworkDue } from '@/shared/lib/handover';
import { dueInputToIso } from '@/shared/lib/taskGridSelection';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { buildChapterProductionUrl } from '@/app/routePaths';
import {
  OPEN_FINDING_STATUSES,
  isConflictError,
  isVisualFinding,
} from '@/shared/features/script-review/reviewModel';
import {
  Box,
  CHECKLIST_ITEMS,
  ChecklistId,
  normalizeRegionBox,
  parseRegionBox,
  findIntersectingPanelIds,
  isRegionOverlappingText,
  suggestTargetTask,
  toReviewTask,
  roundCoord,
  compositeSessionCache,
  type CachedPageComposite,
} from './chapterReviewViewUtils';
import {
  resolveReworkDecisionComments,
  resolveReworkReasonDisplay,
  toReviewSubmissions,
  type ChangeRequestDto,
  type ConsistencyFindingDto,
  type PanelDto,
  type ReviewSubmission,
  type ReviewTask,
  type StageTaskDto,
  type TaskGridDto,
  type TaskGridReviewItemDto,
  type VisualConsistencyReportDto,
} from '@/types';

export interface ChapterReviewViewProps {
  assignment: ReviewTask;
  chapterId: string;
  seriesId: string;
  effectiveWsId?: string | null;
  effectiveRole?: string | null;
  currentUserId?: string | null;
  onShowToast?: (title: string, desc: string) => void;
  onDecisionMade?: () => void;
  onCloseWithoutDecision?: () => Promise<void> | void;
}

type ReviewTab = 'changes' | 'checklist' | 'consistency';

const SEVERITY_STYLE: Record<string, string> = {
  Blocking: 'bg-studio-danger-soft text-studio-danger border-studio-danger/40',
  Warning: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
  Info: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
};

const ChapterStaleVisualDeviationItem: React.FC<{
  finding: VisualDeviationDto;
  panelLabel: string | null;
  targetPageId: string | null;
  onSelectTarget: (pageId: string, panelId?: string | null) => void;
  onPreview: (preview: { imageUrl: string; title: string }) => void;
}> = ({ finding: d, panelLabel, targetPageId, onSelectTarget, onPreview }) => {
  const { t } = useTranslation('review');
  const [isOpen, setIsOpen] = useState(false);

  return (
    <li
      data-testid={`visual-deviation-${d.findingId}`}
      data-panel-id={d.panelId ?? undefined}
      data-status={String(d.status)}
      className='border-b border-studio-line-soft py-2.5'
    >
      <details
        open={isOpen}
        onToggle={(event) => setIsOpen(event.currentTarget.open)}
        className='group space-y-2'
      >
        <summary className='focus-ring flex cursor-pointer list-none items-start justify-between gap-2 max-lg:min-h-10 [&::-webkit-details-marker]:hidden'>
          <div className='flex min-w-0 items-start gap-1.5'>
            <ChevronRight
              className='mt-0.5 size-3.5 shrink-0 text-studio-ink-subtle transition-transform group-open:rotate-90'
              aria-hidden='true'
            />
            <span className='min-w-0'>
              <span className='font-semibold text-studio-ink'>{d.characterName}</span>
              {panelLabel && (
                <span
                  data-testid={`visual-deviation-panel-${d.findingId}`}
                  data-panel-id={d.panelId ?? undefined}
                  className='ml-1.5 font-mono text-xs text-studio-ink-subtle'
                >
                  {panelLabel}
                </span>
              )}
            </span>
          </div>
          <span
            data-testid={`visual-deviation-stale-${d.findingId}`}
            className='inline-flex shrink-0 items-center gap-1.5 text-xs text-studio-ink-muted'
          >
            <span aria-hidden='true' className='size-2 bg-studio-ink-subtle' />
            {t('chapterReview.staleVisualBadge')}
          </span>
        </summary>
        <div className='space-y-2 pl-5'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p className='font-mono text-xs text-studio-ink-subtle'>
              {t('artworkReview.checks.similarity', {
                score: Math.round(d.similarityScore * 100),
                threshold: Math.round(d.threshold * 100),
              })}
            </p>
            {panelLabel && targetPageId && (
              <button
                type='button'
                onClick={() => onSelectTarget(targetPageId, d.panelId)}
                className='font-mono text-xs font-semibold text-studio-ink-muted underline hover:text-studio-ink cursor-pointer'
              >
                {panelLabel}
              </button>
            )}
          </div>
          <VisionFindingImages
            finding={d}
            enabled={isOpen}
            sheetLabel={t('artworkReview.checks.sheet')}
            artworkLabel={t('artworkReview.checks.oldArtwork')}
            onPreview={onPreview}
          />
          <p className='text-xs leading-relaxed text-studio-ink-muted'>{d.message}</p>
        </div>
      </details>
    </li>
  );
};

export const ChapterReviewView: React.FC<ChapterReviewViewProps> = ({
  assignment,
  chapterId,
  seriesId,
  effectiveWsId,
  effectiveRole,
  currentUserId,
  onShowToast,
  onDecisionMade,
  onCloseWithoutDecision,
}) => {
  const { t } = useTranslation('review');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Core Data States
  const [loading, setLoading] = useState(true);
  const [pages, setPages] = useState<PageDto[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string>('');
  const [stages, setStages] = useState<PipelineStageDto[]>([]);
  const [chapterTasks, setChapterTasks] = useState<ReviewTask[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestDto[]>([]);
  const [submissions, setSubmissions] = useState<ReviewSubmission[]>([]);
  const [members, setMembers] = useState<WorkspaceMemberDto[]>([]);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [leftSidebarTab, setLeftSidebarTab] = useState<'pages' | 'script'>('pages');
  const [chapterTitle, setChapterTitle] = useState<string>('');
  const [chapterNumber, setChapterNumber] = useState<number>(1);
  const [taskGrid, setTaskGrid] = useState<TaskGridDto | null>(null);
  const [gridCommentsByTask, setGridCommentsByTask] = useState<Record<string, string>>({});
  const [gridReviewerNames, setGridReviewerNames] = useState<Record<string, string>>({});
  const [gridCellBusyId, setGridCellBusyId] = useState<string | null>(null);
  const [rejectingGridCellId, setRejectingGridCellId] = useState<string | null>(null);
  const [rejectGridCellComment, setRejectGridCellComment] = useState<string>('');
  const [rejectGridCellItems, setRejectGridCellItems] = useState<PanelCommentDraft[]>([]);
  const [canvasChangedState, setCanvasChangedState] = useState<{
    kind: 'cell' | 'chapter';
    cell?: StageTaskDto;
    changedPages: SubmissionChangedPage[];
  } | null>(null);

  // Consistency & Visual report
  const [findings, setFindings] = useState<ConsistencyFindingDto[]>([]);
  const [visualReport, setVisualReport] = useState<VisualConsistencyReportDto | null>(null);
  const [visualThreshold, setVisualThreshold] = useState<number>(0.75);
  const [visualPreview, setVisualPreview] = useState<{ imageUrl: string; title: string } | null>(
    null,
  );
  const [chapterSeriesId, setChapterSeriesId] = useState<string>('');
  const [reopenPromptCrId, setReopenPromptCrId] = useState<string | null>(null);
  const [triagePrompt, setTriagePrompt] = useState<{
    finding: ConsistencyFindingDto;
    decision: 'Rejected' | 'Ignored' | 'NeedsClarification';
  } | null>(null);
  const [triageConflict, setTriageConflict] = useState<string | null>(null);

  // Active Page Details (panels, elements, composite)
  const [activePanels, setActivePanels] = useState<PanelDto[]>([]);
  const [pagePanelsMap, setPagePanelsMap] = useState<Record<string, PanelDto[]>>({});
  const [activeElements, setActiveElements] = useState<ElementSnapshotDto[]>([]);
  const [activeComposite, setActiveComposite] = useState<CachedPageComposite | null>(null);
  const [loadingComposite, setLoadingComposite] = useState(false);

  // Tab State
  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<ReviewTab>(
    initialTabParam === 'consistency' || initialTabParam === 'checks'
      ? 'consistency'
      : initialTabParam === 'checklist'
        ? 'checklist'
        : 'changes',
  );
  const [crFilter, setCrFilter] = useState<'All' | 'Open' | 'Resolved' | 'Verified'>('All');

  // Viewer State (Zoom & Pan)
  const [zoomTransform, setZoomTransform] = useState({ scale: 1, x: 0, y: 0 });
  const [isDrawTool, setIsDrawTool] = useState(true);
  const [isPanning, setIsPanning] = useState(false);
  const [drawingHint, setDrawingHint] = useState<string | null>(null);
  const [highlightedCrId, setHighlightedCrId] = useState<string | null>(null);

  // Interactive Drawing Region State
  const [drawing, setDrawing] = useState<{ start: { x: number; y: number }; box: Box } | null>(
    null,
  );
  const [draftRegion, setDraftRegion] = useState<{ box: Box; panelId?: string } | null>(null);

  // Return Work Form State
  const [targetAssignmentId, setTargetAssignmentId] = useState<string>('');
  const [returnDescription, setReturnDescription] = useState<string>('');
  const [returnItems, setReturnItems] = useState<PanelCommentDraft[]>([]);
  // C2: hạn sửa do người trả sửa chọn, gợi ý +2 ngày
  const [returnDueDate, setReturnDueDate] = useState<string>(() => suggestReworkDue(new Date()));
  const [rejectGridCellDue, setRejectGridCellDue] = useState<string>(() =>
    suggestReworkDue(new Date()),
  );
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Checklist State (persisted in localStorage)
  const checklistStorageKey = `pf_review_checklist_${chapterId}_${assignment.id}`;
  const [checklist, setChecklist] = useState<Record<ChecklistId, boolean>>(() => {
    try {
      const saved = localStorage.getItem(checklistStorageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      /* ignore */
    }
    return {
      script: false,
      bible: false,
      readingOrder: false,
      artQuality: false,
      spelling: false,
    };
  });

  const effectiveSeriesId = seriesId || chapterSeriesId;
  const visibleVisualDeviations = useMemo(
    () =>
      (visualReport?.deviations ?? []).filter(
        (d) =>
          d.isDeviation &&
          (OPEN_FINDING_STATUSES.includes(String(d.status)) || String(d.status) === 'Stale'),
      ),
    [visualReport],
  );
  const visualBibleQuery = useQuery({
    queryKey: ['series', effectiveSeriesId, 'bible'],
    queryFn: () => bibleService.getSeriesBible(effectiveSeriesId),
    enabled: Boolean(
      activeTab === 'consistency' && effectiveSeriesId && visibleVisualDeviations.length > 0,
    ),
    retry: false,
  });
  const visualDeviationsWithSheets = useMemo(() => {
    const designs = toDesignSheets(visualBibleQuery.data?.entries);
    if (designs.length === 0) return visibleVisualDeviations;
    return withDesignSheets(visibleVisualDeviations, designs);
  }, [visibleVisualDeviations, visualBibleQuery.data?.entries]);

  // Action status / Global 409
  const [actionBusy, setActionBusy] = useState(false);
  const [backendBlockError, setBackendBlockError] = useState<string | null>(null);
  const [pageApprovalSuggestion, setPageApprovalSuggestion] = useState<{
    pageId: string;
    taskId: string;
  } | null>(null);
  const [reopeningGridCellId, setReopeningGridCellId] = useState<string | null>(null);
  const [reopenGridCellError, setReopenGridCellError] = useState<string | null>(null);
  const [reopenGridCellGate3Conflict, setReopenGridCellGate3Conflict] = useState(false);

  // Modals
  const [isProvenanceOpen, setIsProvenanceOpen] = useState(false);
  const [isSubmissionsOpen, setIsSubmissionsOpen] = useState(false);

  // Refs
  const imageWrapperRef = useRef<HTMLDivElement | null>(null);
  const drawingRef = useRef<typeof drawing>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; x: number; y: number } | null>(
    null,
  );
  const drawingHintTimerRef = useRef<NodeJS.Timeout | null>(null);

  const toast = useCallback(
    (title: string, desc: string) => {
      onShowToast?.(title, desc);
    },
    [onShowToast],
  );

  // Load Main Data
  const loadChapterData = useCallback(
    async (background = false) => {
      if (!background) {
        setLoading(true);
        setBackendBlockError(null);
      }
      try {
        const gridPromise: Promise<TaskGridDto | null> =
          typeof assignmentService.getTaskGrid === 'function'
            ? assignmentService.getTaskGrid(chapterId).catch(() => null)
            : Promise.resolve(null);

        const [
          pagesRes,
          pipelineRes,
          changeRequestsRes,
          membersRes,
          reviewQueueRes,
          findingsRes,
          visualRes,
        ] = await Promise.all([
          pageService.getPagesByChapter(chapterId).catch(() => [] as PageDto[]),
          seriesId
            ? pipelineService.getSeriesPipeline(seriesId).catch(() => null)
            : Promise.resolve(null),
          assignmentService.getChangeRequests(chapterId).catch(() => [] as ChangeRequestDto[]),
          effectiveWsId
            ? workspaceService.getMembers(effectiveWsId).catch(() => [] as WorkspaceMemberDto[])
            : Promise.resolve([]),
          effectiveWsId && typeof assignmentService.getTaskGridReviewQueue === 'function'
            ? assignmentService
                .getTaskGridReviewQueue(effectiveWsId, seriesId ? { seriesId } : undefined)
                .catch(() => [] as TaskGridReviewItemDto[])
            : Promise.resolve([] as TaskGridReviewItemDto[]),
          assignmentService
            .getConsistencyFindings(chapterId)
            .catch(() => [] as ConsistencyFindingDto[]),
          assignmentService
            .getVisualConsistencyReport(chapterId, visualThreshold)
            .catch(() => null),
        ]);
        const gridRes = await gridPromise;
        const reviewerNamesMap: Record<string, string> = {};
        for (const item of reviewQueueRes || []) {
          if (item.taskId && item.reviewerName) {
            reviewerNamesMap[item.taskId] = item.reviewerName;
          }
        }
        setGridReviewerNames(reviewerNamesMap);

        const sortedPages = [...pagesRes].sort((a, b) => a.pageNumber - b.pageNumber);
        setPages(sortedPages);
        setSelectedPageId((prev) =>
          sortedPages.some((page) => page.id === prev) ? prev : (sortedPages[0]?.id ?? ''),
        );

        // Load panels for all pages to support progress summary and unfinished warning
        const panelsResults = await Promise.all(
          sortedPages.map((p) => panelService.getPanelsByPage(p.id).catch(() => [] as PanelDto[])),
        );
        const panelMap: Record<string, PanelDto[]> = {};
        sortedPages.forEach((p, idx) => {
          panelMap[p.id] = panelsResults[idx];
        });
        setPagePanelsMap(panelMap);

        const nonCancelledGridTasks = (gridRes?.tasks ?? []).filter(
          (item) => item.status !== 'Cancelled',
        );
        const hasGrid = Boolean(gridRes && nonCancelledGridTasks.length > 0);
        let activeStages: PipelineStageDto[];
        if ((gridRes?.stages ?? []).length > 0) {
          const pipeById = new Map<string, PipelineStageDto>(
            ((pipelineRes?.stages ?? []) as PipelineStageDto[]).map((s) => [s.id, s]),
          );
          activeStages = (gridRes?.stages ?? [])
            .filter((s) => s.isEnabled !== false && pipeById.get(s.id)?.isEnabled !== false)
            .sort((a, b) => a.stageOrder - b.stageOrder)
            .map((s) => {
              const base = pipeById.get(s.id);
              return {
                id: s.id,
                name: s.name,
                slug: base?.slug ?? s.name.toLowerCase(),
                stageOrder: s.stageOrder,
                allowedRole: s.allowedRole ?? base?.allowedRole,
                isApprovalGate: s.isApprovalGate,
                isInitial: base?.isInitial ?? false,
                isTerminal: base?.isTerminal ?? false,
                isEnabled: s.isEnabled,
              } as PipelineStageDto;
            });
        } else {
          activeStages = getActivePipelineStages(pipelineRes?.stages ?? []);
        }
        setStages(activeStages);

        if (hasGrid && gridRes) {
          const enabledIds = new Set(activeStages.map((s) => s.id));
          const gridStagesById = new Map((gridRes.stages ?? []).map((s) => [s.id, s]));
          const gridLotsById = new Map((gridRes.lots ?? []).map((l) => [l.id, l]));
          const enabledGridTasks = nonCancelledGridTasks.filter((item) =>
            enabledIds.has(item.pipelineStageId),
          );
          const reworkComments = await resolveReworkDecisionComments(
            chapterId,
            enabledGridTasks,
            typeof assignmentService.getStageTaskSubmissions === 'function'
              ? (cId, tId) => assignmentService.getStageTaskSubmissions(cId, tId)
              : undefined,
          );
          setTaskGrid(gridRes);
          setGridCommentsByTask(reworkComments);

          setChapterTasks(
            enabledGridTasks.map((cell) => {
              const stage = gridStagesById.get(cell.pipelineStageId);
              return toReviewTask({
                seriesId,
                chapterId,
                task: cell,
                stage,
                lot: cell.lotId ? gridLotsById.get(cell.lotId) : undefined,
                fallbackBrief: stage?.name ?? 'Stage',
              });
            }),
          );

          const reviewCell =
            enabledGridTasks.find((item) => item.id === assignment.id) ??
            enabledGridTasks.find(
              (item) => !item.pageId && item.pipelineStageId === assignment.pipelineStageId,
            );
          if (reviewCell && typeof assignmentService.getStageTaskSubmissions === 'function') {
            const v3Subs = await assignmentService
              .getStageTaskSubmissions(chapterId, reviewCell.id)
              .catch(() => []);
            setSubmissions(toReviewSubmissions(reviewCell.id, v3Subs));
          } else {
            setSubmissions([]);
          }
        } else {
          setTaskGrid(null);
          setGridCommentsByTask({});
          setChapterTasks([]);
          setSubmissions([]);
        }

        setChangeRequests(changeRequestsRes);
        setMembers(membersRes);
        setFindings(findingsRes);
        setVisualReport(visualRes);

        // Chapter info from chapterService
        chapterService
          .getChapterById(chapterId)
          .then((ch) => {
            if (ch) {
              if (ch.seriesId) setChapterSeriesId(ch.seriesId);
              setChapterTitle(
                ch.title || t('scriptReview.header.title', { number: ch.chapterNumber }),
              );
              setChapterNumber(ch.chapterNumber);
            }
          })
          .catch(() => {
            /* ignore */
          });
      } catch (err: any) {
        toast(
          t('chapterReview.toast.loadErrorTitle'),
          extractError(err, t('chapterReview.toast.loadErrorDesc')),
        );
      } finally {
        if (!background) setLoading(false);
      }
    },
    [
      chapterId,
      seriesId,
      assignment.id,
      assignment.pipelineStageId,
      effectiveWsId,
      visualThreshold,
      toast,
      t,
    ],
  );

  useChapterLiveUpdates(chapterId, () => {
    compositeSessionCache.clear();
    void loadChapterData(true);
  });

  useEffect(() => {
    // Clear in-memory composite cache on initial review mount to ensure fresh render
    compositeSessionCache.clear();
    void loadChapterData();
  }, [loadChapterData]);

  // Save checklist state
  useEffect(() => {
    try {
      localStorage.setItem(checklistStorageKey, JSON.stringify(checklist));
    } catch {
      /* ignore */
    }
  }, [checklist, checklistStorageKey]);

  // Selected Page Object
  const selectedPageIndex = useMemo(() => {
    return pages.findIndex((p) => p.id === selectedPageId);
  }, [pages, selectedPageId]);

  const currentPage = useMemo(() => {
    return pages[selectedPageIndex] || pages[0] || null;
  }, [pages, selectedPageIndex]);

  const currentPageTasks = useMemo(
    () => (currentPage ? chapterTasks.filter((a) => a.pageId === currentPage.id) : []),
    [currentPage, chapterTasks],
  );

  // Member map for quick name resolution
  const memberMap = useMemo(() => {
    return new Map(members.map((m) => [m.userId, m]));
  }, [members]);

  const stageMap = useMemo(() => {
    return new Map(stages.map((s) => [s.id, s]));
  }, [stages]);

  // Load Composite and Details for Selected Page
  const loadActivePageComposite = useCallback(
    async (page: PageDto) => {
      if (stages.length === 0) return;
      setLoadingComposite(true);
      try {
        const [panels, snapshot] = await Promise.all([
          panelService.getPanelsByPage(page.id).catch(() => [] as PanelDto[]),
          elementService
            .getPageSnapshot(page.id)
            .catch(() => ({ elements: [] as ElementSnapshotDto[] })),
        ]);

        setActivePanels(panels);
        setActiveElements(snapshot.elements || []);

        // Check session cache - only if valid artwork/text composite exists
        const cached = compositeSessionCache.get(page.id);
        if (cached && (cached.hasArtwork || cached.hasText) && cached.dataUrl) {
          setActiveComposite(cached);
          setLoadingComposite(false);
          return;
        }

        // Load base artwork from closest preceding active stage
        const baseArts = await loadPreviousStageArtworks(
          chapterId,
          seriesId || '',
          page.id,
          assignment.pipelineStageId,
          { stages },
        );

        const hasArtwork = baseArts.length > 0;
        const textElements = (snapshot.elements || []).filter((el) => {
          const t = String(el.elementType || '').toUpperCase();
          return (
            t === 'SPEECH_BALLOON' ||
            t === 'THOUGHT_BALLOON' ||
            t === 'SHOUT_BALLOON' ||
            t === 'NARRATION_BOX' ||
            t === 'SFX' ||
            t === 'TEXT'
          );
        });
        const hasText = textElements.length > 0;

        let dataUrl = '';
        let baseStageName: string | undefined;
        let baseVersion: number | undefined;

        if (hasArtwork || hasText) {
          const firstArt = baseArts[0];
          const st = firstArt ? stages.find((s) => s.id === firstArt.pipelineStageId) : undefined;
          baseStageName = st?.name;
          baseVersion = firstArt?.versionNumber;

          const rendered = await buildPageComposite({
            panels,
            artworks: baseArts,
            elements: snapshot.elements || [],
            drawText: true,
            getAccessUrl: async (assetRefId) => {
              const link = await artworkService.getArtworkAccessLink(chapterId, assetRefId);
              return resolveArtworkUrl(link.url);
            },
          });
          dataUrl = rendered.dataUrl;
        }

        const compositeData: CachedPageComposite = {
          dataUrl,
          hasArtwork,
          hasText,
          baseStageName,
          baseVersion,
        };

        if (hasArtwork || hasText) {
          compositeSessionCache.set(page.id, compositeData);
        }
        setActiveComposite(compositeData);
      } catch (err) {
        console.warn('Could not build page composite:', err);
        setActiveComposite({
          dataUrl: '',
          hasArtwork: false,
          hasText: false,
        });
      } finally {
        setLoadingComposite(false);
      }
    },
    [chapterId, seriesId, stages, assignment.pipelineStageId],
  );

  useEffect(() => {
    if (currentPage && stages.length > 0) {
      setDraftRegion(null);
      setFormError(null);
      void loadActivePageComposite(currentPage);
    }
  }, [currentPage, stages, loadActivePageComposite]);

  // Keyboard navigation for Prev/Next pages
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is inside an input, textarea, or contentEditable
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        if (selectedPageIndex > 0) {
          setSelectedPageId(pages[selectedPageIndex - 1].id);
        }
      } else if (e.key === 'ArrowRight') {
        if (selectedPageIndex < pages.length - 1) {
          setSelectedPageId(pages[selectedPageIndex + 1].id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pages, selectedPageIndex]);

  // Unfinished pages warning
  const unfinishedWarning = useMemo(() => {
    if (pages.length === 0 || stages.length === 0) return null;
    return computeUnfinishedPagesWarning(pages, stages, chapterTasks);
  }, [pages, stages, chapterTasks]);

  // Zoom handlers
  const currentPagePanels = useMemo(
    () => (selectedPageId ? pagePanelsMap[selectedPageId] || [] : []),
    [selectedPageId, pagePanelsMap],
  );
  const panelLookupById = useMemo(() => {
    const map = new Map<string, { pageId: string; pageNumber: number; panelNumber: number }>();
    const pageNumById = new Map(pages.map((pg) => [pg.id, pg.pageNumber]));
    for (const [pgId, list] of Object.entries(pagePanelsMap)) {
      list.forEach((p, idx) => {
        const ownerPageId = p.pageId || pgId;
        const pgNum = pageNumById.get(ownerPageId) ?? pageNumById.get(pgId) ?? 0;
        map.set(p.id, {
          pageId: ownerPageId,
          pageNumber: pgNum,
          panelNumber: p.panelNumber || p.readingOrder || idx + 1,
        });
      });
    }
    if (selectedPageId) {
      activePanels.forEach((p, idx) => {
        if (!map.has(p.id)) {
          const ownerPageId = p.pageId || selectedPageId;
          const pgNum = pageNumById.get(ownerPageId) ?? pageNumById.get(selectedPageId) ?? 0;
          map.set(p.id, {
            pageId: ownerPageId,
            pageNumber: pgNum,
            panelNumber: p.panelNumber || p.readingOrder || idx + 1,
          });
        }
      });
    }
    return map;
  }, [pages, pagePanelsMap, selectedPageId, activePanels]);
  const selectedPanel = useMemo(
    () => currentPagePanels.find((p) => p.id === selectedPanelId) || currentPagePanels[0],
    [currentPagePanels, selectedPanelId],
  );
  const selectedPanelNumber = selectedPanel?.panelNumber || 1;
  const totalOpenCrs = useMemo(
    () => changeRequests.filter((cr) => String(cr.status) === 'Open').length,
    [changeRequests],
  );

  const handleZoom = (delta: number) => {
    setZoomTransform((prev) => {
      const nextScale = Math.min(3.0, Math.max(0.4, Math.round((prev.scale + delta) * 10) / 10));
      return { ...prev, scale: nextScale };
    });
  };

  const resetZoom = () => {
    setZoomTransform({ scale: 1, x: 0, y: 0 });
  };

  // Drawing and Mouse event handlers
  const onMouseDownViewer = (e: React.MouseEvent<HTMLDivElement>) => {
    // If clicked on an existing change request box on the image, do not start drawing
    if ((e.target as HTMLElement).closest('[data-cr-box]')) {
      return;
    }

    if (!imageWrapperRef.current) return;
    const rect = imageWrapperRef.current.getBoundingClientRect();
    const p = {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };

    if (isDrawTool || e.shiftKey) {
      const initial = { start: p, box: { x: p.x, y: p.y, w: 0, h: 0 } };
      drawingRef.current = initial;
      setDrawing(initial);
      setDrawingHint(null);
      return;
    }

    // Pan mode
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      x: zoomTransform.x,
      y: zoomTransform.y,
    };
    setIsPanning(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // 1. Drawing Region
      if (drawingRef.current && imageWrapperRef.current) {
        const rect = imageWrapperRef.current.getBoundingClientRect();
        const curX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        const curY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
        const start = drawingRef.current.start;

        const box: Box = {
          x: roundCoord(Math.min(curX, start.x)),
          y: roundCoord(Math.min(curY, start.y)),
          w: roundCoord(Math.abs(curX - start.x)),
          h: roundCoord(Math.abs(curY - start.y)),
        };

        const next = { start, box };
        drawingRef.current = next;
        setDrawing(next);
        return;
      }

      // 2. Panning
      if (panStartRef.current) {
        const dx = e.clientX - panStartRef.current.clientX;
        const dy = e.clientY - panStartRef.current.clientY;
        setZoomTransform((prev) => ({
          ...prev,
          x: panStartRef.current!.x + dx,
          y: panStartRef.current!.y + dy,
        }));
      }
    };

    const handleMouseUp = () => {
      // Stop pan
      if (panStartRef.current) {
        panStartRef.current = null;
        setIsPanning(false);
      }

      // Complete drawing
      if (drawingRef.current) {
        const active = drawingRef.current;
        drawingRef.current = null;
        setDrawing(null);

        const { box } = active;
        if (box.w < 0.01 || box.h < 0.01) {
          setDrawingHint(t('chapterReview.drawingHint'));
          if (drawingHintTimerRef.current) clearTimeout(drawingHintTimerRef.current);
          drawingHintTimerRef.current = setTimeout(() => setDrawingHint(null), 3000);
          return;
        }

        // Valid box drawn: identify panel & smart target assignment
        const matchedPanelId = findIntersectingPanelIds(box, activePanels)[0];
        const suggestedTarget = suggestTargetTask(
          box,
          currentPageTasks,
          activeElements,
          stages,
          currentPage?.widthPx || 1200,
          currentPage?.heightPx || 1800,
        );

        setDraftRegion({ box, panelId: matchedPanelId });
        if (suggestedTarget) {
          setTargetAssignmentId(suggestedTarget);
        }
        setActiveTab('changes');
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [activePanels, activeElements, currentPageTasks, stages, currentPage, t]);

  const isGridMode = Boolean(
    taskGrid && taskGrid.tasks.some((item) => item.status !== 'Cancelled'),
  );

  const gridReviewTask = useMemo(() => {
    if (!taskGrid) return null;
    return (
      taskGrid.tasks.find((item) => item.id === assignment.id && item.status !== 'Cancelled') ??
      taskGrid.tasks.find(
        (item) =>
          !item.pageId &&
          item.status !== 'Cancelled' &&
          item.pipelineStageId === assignment.pipelineStageId,
      ) ??
      null
    );
  }, [taskGrid, assignment.id, assignment.pipelineStageId]);

  const currentPageGridCells = useMemo(() => {
    if (!isGridMode || !taskGrid || !currentPage) return [];
    const enabledIds = new Set(stages.map((s) => s.id));
    return taskGrid.tasks
      .filter(
        (item) =>
          item.pageId === currentPage.id &&
          item.status !== 'Cancelled' &&
          enabledIds.has(item.pipelineStageId),
      )
      .sort(
        (a, b) =>
          (stageMap.get(a.pipelineStageId)?.stageOrder ?? 99) -
          (stageMap.get(b.pipelineStageId)?.stageOrder ?? 99),
      );
  }, [isGridMode, taskGrid, currentPage, stages, stageMap]);

  const getChangeRequestPageId = useCallback(
    (changeRequest: ChangeRequestDto) => {
      const gridPageId = taskGrid?.tasks.find(
        (item) => item.id === changeRequest.stageTaskId,
      )?.pageId;
      if (gridPageId) return gridPageId;

      if (changeRequest.panelId) {
        for (const [pageId, panels] of Object.entries(pagePanelsMap)) {
          if (panels.some((panel) => panel.id === changeRequest.panelId)) return pageId;
        }
      }

      return null;
    },
    [taskGrid, pagePanelsMap],
  );

  const applyUpdatedGridCell = useCallback(
    (cellId: string, updated?: Partial<StageTaskDto> | null) => {
      if (!updated) return;
      setTaskGrid((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === cellId ? { ...t, ...updated, id: t.id } : t)),
        };
      });
      if (updated.status) {
        const status = updated.status;
        setChapterTasks((prev) => prev.map((a) => (a.id === cellId ? { ...a, status } : a)));
      }
      const inlineComment = updated.lastDecisionComment?.trim();
      if (inlineComment) {
        setGridCommentsByTask((prev) => ({ ...prev, [cellId]: inlineComment }));
      }
      if (updated.reviewerUserId === null) {
        setGridReviewerNames((prev) => {
          if (!(cellId in prev)) return prev;
          const next = { ...prev };
          delete next[cellId];
          return next;
        });
      }
    },
    [],
  );

  const handleApproveGridCell = async (cell: StageTaskDto, acceptCurrentCanvas?: boolean) => {
    if (!cell.currentSubmissionId) {
      const missingMsg = t('chapterReview.missingSubmissionId');
      setBackendBlockError(missingMsg);
      toast(t('chapterReview.toast.cellApproveErrorTitle'), missingMsg);
      return;
    }
    setGridCellBusyId(`approve:${cell.id}`);
    setBackendBlockError(null);
    try {
      await assignmentService.approveStageTask(
        chapterId,
        cell.id,
        cell.currentSubmissionId,
        acceptCurrentCanvas,
      );
      setCanvasChangedState(null);
      const st = stageMap.get(cell.pipelineStageId);
      toast(
        t('chapterReview.toast.cellApprovedTitle'),
        t('chapterReview.toast.cellPageSummary', {
          stage: workStageLabel(st?.name || 'Stage'),
          page: currentPage?.pageNumber ?? '',
        }),
      );
      await loadChapterData();
      setPageApprovalSuggestion((current) => (current?.taskId === cell.id ? null : current));
    } catch (err: any) {
      if (isSubmissionCanvasChangedError(err)) {
        setCanvasChangedState({
          kind: 'cell',
          cell,
          changedPages: extractSubmissionChangedPages(err),
        });
        return;
      }
      const msg = extractError(err, t('chapterReview.toast.cellApproveErrorDesc'));
      setBackendBlockError(msg);
      toast(t('chapterReview.toast.cellApproveErrorTitle'), msg);
      await loadChapterData();
    } finally {
      setGridCellBusyId(null);
    }
  };

  const handleRequestChangesGridCell = async (cell: StageTaskDto) => {
    if (getPanelChangeItemsIssue(rejectGridCellItems)) return;
    const trimmed = rejectGridCellComment.trim();
    setGridCellBusyId(`reject:${cell.id}`);
    setBackendBlockError(null);
    try {
      const st = stageMap.get(cell.pipelineStageId);
      const isLettering =
        st?.allowedRole === 'Letterer' || st?.slug === 'letter' || st?.slug === 'lettering';
      const layer: ChangeRequestLayer = isLettering ? 'Lettering' : 'Artwork';
      const items = buildPanelChangeItems(rejectGridCellItems, layer);
      const updated = await assignmentService.requestStageTaskChanges(chapterId, cell.id, {
        items,
        comment: trimmed || null,
        reworkDueDate: dueInputToIso(rejectGridCellDue),
      });
      setRejectingGridCellId(null);
      setRejectGridCellComment('');
      setRejectGridCellItems([]);
      setRejectGridCellDue(suggestReworkDue(new Date()));
      applyUpdatedGridCell(cell.id, {
        ...updated,
        status: updated?.status ?? 'ReworkRequired',
        lastDecisionComment:
          updated?.lastDecisionComment ?? (trimmed || items.map((i) => i.comment).join('; ')),
        reviewerUserId: updated?.reviewerUserId ?? null,
      });
      toast(
        t('chapterReview.toast.cellChangesRequestedTitle'),
        t('chapterReview.toast.cellPageSummary', {
          stage: workStageLabel(st?.name || 'Stage'),
          page: currentPage?.pageNumber ?? '',
        }),
      );
    } catch (err: any) {
      const msg = extractError(err, t('chapterReview.toast.cellRejectErrorDesc'));
      setBackendBlockError(msg);
      toast(t('chapterReview.toast.cellRejectErrorTitle'), msg);
      if (err?.status === 409) await loadChapterData();
    } finally {
      setGridCellBusyId(null);
    }
  };

  const handleReleaseGridCellReview = async (cell: StageTaskDto) => {
    setGridCellBusyId(`release:${cell.id}`);
    setBackendBlockError(null);
    try {
      const updated = await assignmentService.releaseStageTaskReview(chapterId, cell.id);
      applyUpdatedGridCell(cell.id, {
        ...updated,
        status: updated?.status ?? 'Submitted',
        reviewerUserId: updated?.reviewerUserId ?? null,
      });
      const st = stageMap.get(cell.pipelineStageId);
      toast(
        t('chapterReview.releaseReviewToast'),
        currentPage
          ? t('chapterReview.toast.cellPageSummary', {
              stage: workStageLabel(st?.name || 'Stage'),
              page: currentPage.pageNumber,
            })
          : workStageLabel(st?.name || 'Stage'),
      );
    } catch (err: any) {
      const msg = extractError(err, t('chapterReview.toast.cellReleaseErrorDesc'));
      setBackendBlockError(msg);
      toast(t('chapterReview.toast.cellReleaseErrorTitle'), msg);
      if (err?.status === 409) await loadChapterData();
    } finally {
      setGridCellBusyId(null);
    }
  };

  const handleReopenGridCell = async (cell: StageTaskDto, reason: string, panelIds: string[]) => {
    setGridCellBusyId(`reopen:${cell.id}`);
    setReopenGridCellError(null);
    setReopenGridCellGate3Conflict(false);
    setBackendBlockError(null);
    try {
      if (panelIds.length > 0) {
        await assignmentService.reopenStageTask(chapterId, cell.id, reason, panelIds);
      } else {
        await assignmentService.reopenStageTask(chapterId, cell.id, reason);
      }
      setReopeningGridCellId(null);
      toast(t('chapterReview.toast.cellReopenedTitle'), t('chapterReview.toast.cellReopenedDesc'));
      await loadChapterData();
    } catch (err: any) {
      const isConflict = isReopenConflictError(err);
      const msg = extractError(err, t('chapterReview.toast.returnErrorDesc'));
      setReopenGridCellError(msg);
      setReopenGridCellGate3Conflict(isConflict);
      const fullMsg =
        isConflict && !/producer/i.test(msg) ? `${msg} — ${t('reopenForm.gate3Conflict')}` : msg;
      setBackendBlockError(fullMsg);
      toast(t('chapterReview.toast.returnErrorTitle'), fullMsg);
    } finally {
      setGridCellBusyId(null);
    }
  };

  const returnTargetCell = taskGrid?.tasks.find((item) => item.id === targetAssignmentId);
  const returnRoleUpper = String(effectiveRole || '').toUpperCase();
  // Ô đã duyệt thì mở lại (lý do bắt buộc); ô đang chờ duyệt thì trả sửa theo khung (Q35 / BR-39).
  const isReopenReturnTarget =
    returnTargetCell?.status === 'Approved' &&
    (returnRoleUpper === 'PRODUCER' || returnRoleUpper === 'EDITOR' || !returnRoleUpper) &&
    typeof assignmentService.reopenStageTask === 'function';
  const returnItemsIssue = getPanelChangeItemsIssue(returnItems);
  const returnTargetPageId = returnTargetCell ? returnTargetCell.pageId : null;
  const returnBlocked =
    !targetAssignmentId ||
    (isReopenReturnTarget ? !returnDescription.trim() : returnItemsIssue !== null);

  // Handle Submit Return Work
  const handleSubmitReturnWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (returnBlocked) {
      setFormError(t('chapterReview.form.missingFields'));
      return;
    }

    if (!isGridMode) return;

    setSubmittingReturn(true);
    setFormError(null);
    try {
      const targetCell = returnTargetCell;
      const trimmed = returnDescription.trim();
      const reopened = isReopenReturnTarget;
      const st = targetCell ? stageMap.get(targetCell.pipelineStageId) : undefined;
      const isLettering =
        st?.allowedRole === 'Letterer' || st?.slug === 'letter' || st?.slug === 'lettering';
      const layer: ChangeRequestLayer = isLettering ? 'Lettering' : 'Artwork';
      if (reopened) {
        if (draftRegion?.panelId) {
          // TASK-16.13: vùng khoanh đi cùng yêu cầu sửa để người làm thấy lại khi ô được mở lại
          await assignmentService.reopenStageTask(
            chapterId,
            targetAssignmentId,
            trimmed,
            [draftRegion.panelId],
            [{ panelId: draftRegion.panelId, layer, comment: trimmed, region: draftRegion.box }],
          );
        } else {
          await assignmentService.reopenStageTask(chapterId, targetAssignmentId, trimmed);
        }
        toast(
          t('chapterReview.toast.cellReopenedTitle'),
          t('chapterReview.toast.cellReopenedDesc'),
        );
      } else {
        // Vùng khoanh trên khung đã chọn đi kèm mục sửa của khung đó
        const items = buildPanelChangeItems(returnItems, layer).map((item) =>
          draftRegion?.panelId === item.panelId ? { ...item, region: draftRegion.box } : item,
        );
        const updated = await assignmentService.requestStageTaskChanges(
          chapterId,
          targetAssignmentId,
          {
            items,
            comment: trimmed || null,
            reworkDueDate: dueInputToIso(returnDueDate),
          },
        );
        applyUpdatedGridCell(targetAssignmentId, {
          ...updated,
          status: updated?.status ?? 'ReworkRequired',
          lastDecisionComment:
            updated?.lastDecisionComment ?? (trimmed || items.map((i) => i.comment).join('; ')),
          reviewerUserId: updated?.reviewerUserId ?? null,
        });
        toast(
          t('chapterReview.toast.returnSuccessTitle'),
          t('chapterReview.toast.returnGridSuccessDesc'),
        );
      }
      setReturnDescription('');
      setReturnItems([]);
      setReturnDueDate(suggestReworkDue(new Date()));
      setDraftRegion(null);
      if (reopened) {
        await loadChapterData();
      }
    } catch (err: any) {
      const isConflict = isReopenConflictError(err);
      const rawMsg = extractError(err, t('chapterReview.toast.returnErrorDesc'));
      const msg =
        isConflict && !/producer/i.test(rawMsg)
          ? `${rawMsg} — ${t('reopenForm.gate3Conflict')}`
          : rawMsg;
      setFormError(msg);
      toast(t('chapterReview.toast.returnErrorTitle'), msg);
      if (isConflict) await loadChapterData();
    } finally {
      setSubmittingReturn(false);
    }
  };

  // Handle Verify Change Request
  const handleVerifyChangeRequest = async (crId: string) => {
    try {
      const verifiedRequest = changeRequests.find((request) => request.id === crId);
      await assignmentService.verifyChangeRequest(
        chapterId,
        crId,
        t('chapterReview.toast.verifyDefaultNote'),
      );
      toast(t('chapterReview.toast.verifiedTitle'), t('chapterReview.toast.verifiedDesc'));
      const crs = await assignmentService.getChangeRequests(chapterId);
      setChangeRequests(crs);

      const pageId = verifiedRequest ? getChangeRequestPageId(verifiedRequest) : null;
      const taskId = verifiedRequest?.stageTaskId;
      const pageTask = taskGrid?.tasks.find((item) => item.id === taskId);
      const pageRequests = pageId
        ? crs.filter((request) => getChangeRequestPageId(request) === pageId)
        : [];
      const allRequestsVerified =
        pageRequests.some((request) => String(request.status) === 'Verified') &&
        !pageRequests.some((request) => ['Open', 'Resolved'].includes(String(request.status)));

      setPageApprovalSuggestion(
        pageId && pageTask && pageTask.status !== 'Approved' && allRequestsVerified
          ? { pageId, taskId: pageTask.id }
          : null,
      );
    } catch (err: any) {
      toast(t('chapterReview.toast.verifyErrorDesc'), extractError(err, ''));
    }
  };

  // Handle Reopen Change Request
  const handleReopenChangeRequest = async (crId: string, reason: string) => {
    if (!reason || !reason.trim()) return;
    try {
      setActionBusy(true);
      await assignmentService.reopenChangeRequest(chapterId, crId, reason.trim());
      toast(t('chapterReview.toast.reopenedCrTitle'), t('chapterReview.toast.reopenedCrDesc'));
      const crs = await assignmentService.getChangeRequests(chapterId);
      setChangeRequests(crs);
      setReopenPromptCrId(null);
    } catch (err: any) {
      toast(t('chapterReview.toast.reopenErrorDesc'), extractError(err, ''));
    } finally {
      setActionBusy(false);
    }
  };

  // Handle Start Assignment (if Assigned)
  const handleStartReview = async () => {
    setActionBusy(true);
    setBackendBlockError(null);
    try {
      if (isGridMode && gridReviewTask) {
        const updated = await assignmentService.startStageTask(chapterId, gridReviewTask.id);
        applyUpdatedGridCell(gridReviewTask.id, {
          ...updated,
          status: updated?.status ?? 'InProgress',
        });
      } else {
        return;
      }
      toast(t('chapterReview.toast.startedTitle'), t('chapterReview.toast.startedDesc'));
    } catch (err: any) {
      const msg = extractError(err, t('chapterReview.toast.startErrorDesc'));
      setBackendBlockError(msg);
      toast(t('chapterReview.toast.blockedTitle'), msg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitGate2GridReview = async () => {
    if (!gridReviewTask) return;
    setActionBusy(true);
    setBackendBlockError(null);
    try {
      const updatedList = await assignmentService.submitStageTasks(chapterId, [gridReviewTask.id]);
      toast(
        t('chapterReview.toast.submittedGate2Title'),
        t('chapterReview.toast.submittedGate2Desc'),
      );
      if (
        Array.isArray(updatedList) &&
        updatedList.length > 0 &&
        !updatedList.some((u) => u.status === 'Approved')
      ) {
        applyUpdatedGridCell(gridReviewTask.id, updatedList[0]);
      } else {
        await loadChapterData();
      }
    } catch (err: any) {
      const msg = extractError(err, t('chapterReview.toast.submitGate2ErrorDesc'));
      setBackendBlockError(msg);
      toast(t('chapterReview.toast.blockedTitle'), msg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleApproveChapter = async (acceptCurrentCanvas?: boolean) => {
    if (!isGridMode || !gridReviewTask || !gridReviewTask.currentSubmissionId) return;
    setActionBusy(true);
    setBackendBlockError(null);
    try {
      await assignmentService.approveStageTask(
        chapterId,
        gridReviewTask.id,
        gridReviewTask.currentSubmissionId,
        acceptCurrentCanvas,
      );
      setCanvasChangedState(null);
      onDecisionMade?.();
      toast(
        t('chapterReview.toast.approvedGate2Title'),
        t('chapterReview.toast.approvedGate2Desc'),
      );
      await loadChapterData();
    } catch (err: any) {
      if (isSubmissionCanvasChangedError(err)) {
        setCanvasChangedState({
          kind: 'chapter',
          cell: gridReviewTask,
          changedPages: extractSubmissionChangedPages(err),
        });
        return;
      }
      const msg = extractError(err, t('chapterReview.toast.approveErrorDesc'));
      setBackendBlockError(msg);
      toast(t('chapterReview.toast.approveBlockedTitle'), msg);
    } finally {
      setActionBusy(false);
    }
  };

  // Triage Consistency Finding
  const handleTriageFinding = async (
    f: ConsistencyFindingDto,
    decision: 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification',
    note?: string,
  ) => {
    if (
      (decision === 'Rejected' || decision === 'Ignored' || decision === 'NeedsClarification') &&
      !note?.trim()
    ) {
      return;
    }
    setTriageConflict(null);
    try {
      setActionBusy(true);
      await assignmentService.triageConsistencyFinding(chapterId, f.id, decision, note?.trim());
      toast(t('chapterReview.toast.triagedTitle'), `Finding ${f.ruleCode} -> ${decision}`);
      const [updated, refreshedVisual] = await Promise.all([
        assignmentService.getConsistencyFindings(chapterId),
        isVisualFinding(f.ruleCode) || visualReport
          ? assignmentService
              .getVisualConsistencyReport(chapterId, visualThreshold)
              .catch(() => visualReport)
          : Promise.resolve(visualReport),
      ]);
      setFindings(updated);
      setTriagePrompt(null);
      if (refreshedVisual !== undefined) setVisualReport(refreshedVisual);
    } catch (err: any) {
      if (isConflictError(err)) {
        const msg = extractError(err, t('scriptReview.checks.triageConflict'));
        setTriageConflict(msg);
        toast(t('scriptReview.toast.triageConflictTitle'), msg);
      } else {
        toast(t('chapterReview.toast.triageErrorDesc'), extractError(err, ''));
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleReloadFindings = async () => {
    setActionBusy(true);
    try {
      const [updated, refreshedVisual] = await Promise.all([
        assignmentService.getConsistencyFindings(chapterId),
        assignmentService.getVisualConsistencyReport(chapterId, visualThreshold).catch(() => null),
      ]);
      setFindings(updated);
      if (refreshedVisual) setVisualReport(refreshedVisual);
      setTriageConflict(null);
    } catch (err: any) {
      toast(t('chapterReview.toast.consistencyErrorDesc'), extractError(err, ''));
    } finally {
      setActionBusy(false);
    }
  };

  // Run Consistency Check
  const handleRunConsistency = async () => {
    setActionBusy(true);
    setTriageConflict(null);
    try {
      const res = await assignmentService.runConsistencyCheck(chapterId);
      toast(
        t('chapterReview.toast.consistencyDoneTitle'),
        t('chapterReview.toast.consistencyDoneDesc', {
          newCount: res.newCount,
          openCount: res.openCount,
        }),
      );
      const updated = await assignmentService.getConsistencyFindings(chapterId);
      setFindings(updated);
    } catch (err: any) {
      toast(t('chapterReview.toast.consistencyErrorDesc'), extractError(err, ''));
    } finally {
      setActionBusy(false);
    }
  };

  // Run Visual Consistency Check
  const handleRunVisual = async () => {
    setActionBusy(true);
    setTriageConflict(null);
    try {
      const res = await assignmentService.runVisualConsistencyCheck(chapterId, visualThreshold);
      setVisualReport(res);
      toast(
        t('chapterReview.toast.visualDoneTitle'),
        t('chapterReview.toast.visualDoneDesc', { threshold: Math.round(res.threshold * 100) }),
      );
    } catch (err: any) {
      toast(t('chapterReview.toast.visualErrorDesc'), extractError(err, ''));
    } finally {
      setActionBusy(false);
    }
  };

  // Filtered change requests
  const filteredChangeRequests = useMemo(() => {
    if (crFilter === 'All') return changeRequests;
    return changeRequests.filter((cr) => String(cr.status) === crFilter);
  }, [changeRequests, crFilter]);

  // Group change requests by page
  const changeRequestsByPage = useMemo(() => {
    const map = new Map<string, ChangeRequestDto[]>();
    for (const page of pages) {
      map.set(page.id, []);
    }
    for (const cr of filteredChangeRequests) {
      const pageId = getChangeRequestPageId(cr);

      if (pageId && map.has(pageId)) {
        map.get(pageId)!.push(cr);
      } else if (pages.length > 0) {
        // Fallback to first page
        map.get(pages[0].id)!.push(cr);
      }
    }
    return map;
  }, [filteredChangeRequests, pages, getChangeRequestPageId]);

  // Active page change requests for bounding box overlay
  const activePageChangeRequests = useMemo(() => {
    if (!currentPage) return [];
    return changeRequestsByPage.get(currentPage.id) || [];
  }, [currentPage, changeRequestsByPage]);

  // Target assignment options for the active page
  const targetOptions = useMemo(() => {
    const statusLabel = (status: string) =>
      t(`common.${getStatusTone('assignment', status).labelKey}`, status);
    return currentPageTasks.map((as) => {
      const st = stageMap.get(as.pipelineStageId);
      const member = memberMap.get(as.assigneeUserId);
      const stName = workStageLabel(st?.name || as.assignedRole || 'Stage');
      const assigneeName = member?.fullName || member?.email || t('chapterReview.unassigned');
      const stOrder = st?.stageOrder || '';
      return {
        id: as.id,
        label: `${stOrder ? stOrder + '. ' : ''}${stName} · ${assigneeName} · ${statusLabel(as.status)}`,
      };
    });
  }, [currentPageTasks, stageMap, memberMap, t]);

  useEffect(() => {
    if (targetOptions.length > 0) {
      if (!targetAssignmentId || !targetOptions.some((o) => o.id === targetAssignmentId)) {
        setTargetAssignmentId(targetOptions[0].id);
      }
    } else {
      setTargetAssignmentId('');
    }
  }, [targetOptions, targetAssignmentId]);

  if (loading) {
    return (
      <div className='w-full h-full flex flex-col items-center justify-center bg-studio-canvas gap-3'>
        <Spinner size='xl' tone='current' className='mx-auto flex w-fit text-studio-ink' />
        <span className='text-xs font-semibold text-studio-ink-muted'>
          {t('chapterReview.loadingGate2')}
        </span>
      </div>
    );
  }

  const effectiveReviewStatus = gridReviewTask ? gridReviewTask.status : assignment.status;
  const isApproved = String(effectiveReviewStatus) === 'Approved';

  const getStatusLabel = (status: unknown): string => {
    const raw = String(status ?? '').trim();
    if (!raw) return '';
    const map: Record<string, string> = {
      unassigned: 'chapterReview.status.unassigned',
      assigned: 'chapterReview.status.assigned',
      inprogress: 'chapterReview.status.inProgress',
      submitted: 'chapterReview.status.submitted',
      underreview: 'chapterReview.status.underReview',
      approved: 'chapterReview.status.approved',
      reworkrequired: 'chapterReview.status.reworkRequired',
      blocked: 'chapterReview.status.blocked',
    };
    const mappedKey = map[raw.toLowerCase()];
    if (mappedKey) {
      const translated = t(mappedKey);
      if (translated && translated !== mappedKey) return translated;
    }
    const camel = raw.charAt(0).toLowerCase() + raw.slice(1);
    const directKey = `chapterReview.status.${camel}`;
    const translated = t(directKey);
    return translated !== directKey ? translated : raw;
  };
  const isSelfGate2Review = Boolean(
    isGridMode &&
    gridReviewTask &&
    currentUserId &&
    gridReviewTask.assigneeUserId === currentUserId,
  );
  const canSubmitGate2Grid = Boolean(
    isGridMode &&
    gridReviewTask &&
    String(effectiveReviewStatus) === 'InProgress' &&
    isSelfGate2Review,
  );
  const canApprove =
    isGridMode &&
    !isApproved &&
    !isSelfGate2Review &&
    (String(effectiveReviewStatus) === 'Submitted' ||
      String(effectiveReviewStatus) === 'UnderReview') &&
    (effectiveRole === 'EDITOR' || effectiveRole === 'PRODUCER' || !effectiveRole);

  return (
    <div
      className='w-full h-full flex flex-col bg-studio-canvas overflow-hidden select-none font-sans'
      data-testid='chapter-review-view'
    >
      {/* 1. TOP BAR / HEADER */}
      <PageHeader variant='toolbar' className='shrink-0 px-6 gap-4 z-20'>
        <div className='flex items-center gap-3 min-w-0 flex-1'>
          <button
            type='button'
            onClick={() => {
              if (onCloseWithoutDecision) {
                void onCloseWithoutDecision();
              } else if (effectiveWsId && seriesId) {
                navigate(
                  buildChapterProductionUrl(effectiveWsId, seriesId, {
                    chapterId,
                    tab: String(effectiveRole || '').toUpperCase() === 'EDITOR' ? 'review' : 'read',
                  }),
                );
              } else {
                navigate(-1);
              }
            }}
            aria-label={t('chapterReview.backToDeskAria')}
            className='w-8 h-8 flex items-center justify-center rounded-lg hover:bg-studio-paper text-studio-ink-muted hover:text-studio-ink cursor-pointer transition-colors shadow-2xs border border-head-line shrink-0'
          >
            <ArrowLeft className='w-4 h-4' />
          </button>

          <div className='min-w-0 flex-1'>
            <div className='flex flex-nowrap items-center gap-2 min-w-0'>
              <span className='px-2 py-0.5 rounded text-xs font-bold bg-studio-accent-soft text-studio-accent-text border border-studio-accent/30 uppercase tracking-wide shrink-0'>
                {t('chapterReview.gate2Badge')}
              </span>
              <h2
                className='text-base font-bold text-studio-ink truncate min-w-0 min-w-[12rem]'
                title={
                  chapterTitle
                    ? `${chapterTitle} · ${t('chapterReview.gate2Subtitle')}`
                    : t('chapterReview.gate2Subtitle')
                }
              >
                {chapterTitle ? `${chapterTitle} · ` : ''}
                {t('chapterReview.gate2Subtitle')}
              </h2>
              <Badge tone={isApproved ? 'success' : 'warning'} size='sm'>
                {getStatusLabel(effectiveReviewStatus)}
              </Badge>
              {gridReviewTask?.isInputOutdated && (
                <Badge
                  tone='warning'
                  size='sm'
                  icon={<AlertTriangle />}
                  data-testid='chapter-review-input-outdated-badge'
                >
                  <span>{t('chapterReview.inputOutdatedBadge')}</span>
                </Badge>
              )}
            </div>
            <p className='text-xs text-studio-ink-muted font-medium truncate'>
              {t('chapterReview.finishedPagesCount', { count: pages.length })}
            </p>
          </div>
        </div>

        {/* Right side (stepper + buttons) */}
        <div className='flex items-center gap-3 shrink-0'>
          {/* 3-Step Stepper in Header */}
          <div className='hidden 2xl:flex items-center gap-1.5 px-3 py-1 bg-head-wash border border-head-line rounded-full text-xs font-semibold shrink-0'>
            <span className='inline-flex items-center gap-1 text-studio-ink'>
              <span className='w-5 h-5 rounded-full bg-studio-ink text-studio-paper-pure inline-flex items-center justify-center text-xs'>
                1
              </span>
              <span>{t('chapterReview.stepper.editor')}</span>
            </span>
            <span className='text-studio-ink-subtle'>→</span>
            <span className='px-2 py-0.5 rounded-full text-studio-ink-subtle flex items-center gap-1'>
              <span>2</span>
              <span>{t('chapterReview.stepper.producer')}</span>
            </span>
            <span className='text-studio-ink-subtle'>→</span>
            <span className='px-2 py-0.5 rounded-full text-studio-ink-subtle flex items-center gap-1'>
              <span>3</span>
              <span>{t('chapterReview.stepper.publisher')}</span>
            </span>
          </div>

          {/* Action Buttons */}
          <div className='flex items-center gap-2 shrink-0'>
            {/* Button Yêu cầu vẽ lại (Stitch id="btn-rework-count") */}
            <button
              id='btn-rework-count'
              type='button'
              onClick={() => setActiveTab('changes')}
              aria-label={t('chapterReview.redrawRequestsBtn', { count: totalOpenCrs })}
              title={t('chapterReview.redrawRequestsBtn', { count: totalOpenCrs })}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs shrink-0 ${
                totalOpenCrs > 0
                  ? 'bg-studio-danger-soft text-studio-danger border-studio-danger/30 hover:bg-studio-danger-soft'
                  : 'bg-studio-paper-pure text-studio-ink-muted border-head-line hover:bg-studio-hover'
              }`}
            >
              <AlertTriangle className='w-3.5 h-3.5 text-studio-danger shrink-0' />
              <span className='hidden xl:inline'>
                {t('chapterReview.redrawRequestsBtn', { count: totalOpenCrs })}
              </span>
              <CountChip className='xl:hidden leading-none'>{totalOpenCrs}</CountChip>
            </button>

            {effectiveWsId && seriesId && chapterId && (
              <Link
                to={buildChapterProductionUrl(effectiveWsId, seriesId, {
                  chapterId,
                  tab: String(effectiveRole || '').toUpperCase() === 'EDITOR' ? 'review' : 'read',
                })}
                data-testid='open-chapter-scroll-review'
                className='px-3 py-1.5 flex items-center gap-1.5 border border-studio-accent-border bg-studio-accent-soft hover:bg-studio-accent-soft text-studio-accent-text text-xs font-semibold rounded-full shadow-xs transition-colors shrink-0'
              >
                <span>{t('scrollReview.openPrototypeBtn')}</span>
              </Link>
            )}

            <button
              type='button'
              onClick={() => setIsProvenanceOpen(true)}
              aria-label={t('chapterReview.provenance')}
              title={t('chapterReview.provenanceTitle')}
              data-testid='btn-provenance-modal'
              className='px-3 py-1.5 flex items-center gap-1.5 border border-head-line bg-studio-paper-pure hover:bg-studio-hover text-studio-ink text-xs font-semibold rounded-full cursor-pointer shadow-xs transition-colors shrink-0'
            >
              <History className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' />
              <span className='hidden xl:inline'>{t('chapterReview.provenance')}</span>
            </button>

            <button
              type='button'
              onClick={() => setIsSubmissionsOpen(true)}
              aria-label={t('chapterReview.historyCount', { count: submissions.length })}
              title={t('chapterReview.submissionsTitle')}
              data-testid='btn-submissions-history'
              className='px-3 py-1.5 flex items-center gap-1.5 border border-head-line bg-studio-paper-pure hover:bg-studio-hover text-studio-ink text-xs font-semibold rounded-full cursor-pointer shadow-xs transition-colors shrink-0'
            >
              <Clock className='w-3.5 h-3.5 text-studio-ink-subtle shrink-0' />
              <span className='hidden xl:inline'>
                {t('chapterReview.historyCount', { count: submissions.length })}
              </span>
              <CountChip className='xl:hidden leading-none'>{submissions.length}</CountChip>
            </button>

            {isGridMode &&
              (String(effectiveReviewStatus) === 'Assigned' ||
                String(effectiveReviewStatus) === 'ReworkRequired') && (
                <button
                  type='button'
                  disabled={actionBusy}
                  onClick={() => void handleStartReview()}
                  className='px-4 py-1.5 flex items-center gap-1.5 bg-studio-info hover:opacity-90 text-studio-paper-pure text-xs font-bold rounded-full disabled:opacity-50 cursor-pointer shadow-xs transition-colors'
                >
                  <Eye className='w-3.5 h-3.5' />
                  <span>{t('chapterReview.startReviewBtn')}</span>
                </button>
              )}

            {canSubmitGate2Grid && (
              <button
                type='button'
                disabled={actionBusy || !!unfinishedWarning}
                onClick={() => void handleSubmitGate2GridReview()}
                data-testid='btn-submit-chapter-review'
                className='px-4 py-1.5 flex items-center gap-1.5 bg-studio-success hover:opacity-90 text-studio-paper-pure text-xs font-bold rounded-full disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs transition-colors'
              >
                <Send className='w-3.5 h-3.5' />
                <span>{t('chapterReview.gate2GridSubmitChapterReview')}</span>
              </button>
            )}

            {canApprove && (
              <button
                type='button'
                disabled={
                  actionBusy ||
                  isApproved ||
                  !!unfinishedWarning ||
                  !gridReviewTask?.currentSubmissionId
                }
                onClick={() => void handleApproveChapter()}
                title={
                  !gridReviewTask?.currentSubmissionId
                    ? t('chapterReview.missingSubmissionId')
                    : unfinishedWarning
                      ? t('chapterReview.approveBlockedTitle')
                      : t('chapterReview.approveTooltip')
                }
                className='px-5 py-2 flex items-center gap-1.5 bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-bold rounded-full disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs transition-all active:scale-98'
                data-testid='btn-approve-chapter-review'
              >
                <CheckCircle2 className='w-4 h-4' />
                <span>{t('chapterReview.approveGate2Btn')}</span>
              </button>
            )}

            {isApproved && (
              <Badge tone='success' icon={<CheckCircle2 />}>
                <span>{t('chapterReview.approvedChapterBadge')}</span>
              </Badge>
            )}
          </div>
        </div>
      </PageHeader>

      {/* WARNING BANNERS */}
      {unfinishedWarning && unfinishedWarning.length > 0 && (
        <div
          className='shrink-0 px-6 py-2.5 bg-studio-danger-soft border-b border-studio-danger/40 text-studio-danger text-xs font-semibold flex items-center gap-2'
          data-testid='chapter-unfinished-warning-banner'
        >
          <AlertOctagon className='w-4 h-4 text-studio-danger shrink-0' />
          <div>
            <span>{t('chapterReview.unfinishedBannerPrefix')} </span>
            <span className='font-bold text-studio-danger'>
              {unfinishedWarning.map(formatUnfinishedWarningText).join(' · ')}
            </span>
          </div>
        </div>
      )}

      {backendBlockError && (
        <div
          className='shrink-0 px-6 py-2.5 bg-studio-danger-soft border-b border-studio-danger/40 text-studio-danger text-xs font-bold flex items-center justify-between gap-2'
          data-testid='backend-block-error-banner'
        >
          <div className='flex items-center gap-2'>
            <AlertTriangle className='w-4 h-4 text-studio-danger shrink-0' />
            <span className='whitespace-pre-line break-words'>{backendBlockError}</span>
          </div>
          <button
            type='button'
            onClick={() => setBackendBlockError(null)}
            className='text-studio-danger hover:text-studio-danger font-bold p-1 cursor-pointer'
          >
            <X className='w-3.5 h-3.5' />
          </button>
        </div>
      )}

      {/* 2. THREE-COLUMN MAIN LAYOUT */}
      <div className='flex-1 flex overflow-hidden'>
        {/* COLUMN 1: LEFT SIDEBAR - PAGE LIST */}
        <div className='w-72 md:w-80 shrink-0 border-r border-head-line bg-studio-canvas flex flex-col h-full overflow-hidden'>
          <div className='p-2.5 border-b border-head-line bg-head-wash flex items-center justify-between gap-1'>
            <div className='inline-flex p-0.5 rounded-lg bg-studio-track/70 text-xs font-semibold'>
              <button
                type='button'
                onClick={() => setLeftSidebarTab('pages')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  leftSidebarTab === 'pages'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-2xs font-bold'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                {t('chapterReview.pagesTab', { count: pages.length })}
              </button>
              <button
                type='button'
                onClick={() => setLeftSidebarTab('script')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                  leftSidebarTab === 'script'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-2xs font-bold'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                <BookOpen className='w-3 h-3 text-studio-accent-text' />
                <span>{t('chapterReview.scriptTab')}</span>
              </button>
            </div>
            <span className='text-xs text-studio-ink-muted font-medium'>
              {t('chapterReview.selectedPageLabel', { page: currentPage?.pageNumber || 1 })}
            </span>
          </div>

          {leftSidebarTab === 'script' ? (
            <div className='p-3.5 space-y-3 flex-1 overflow-y-auto'>
              <div className='pb-2 border-b border-studio-line-soft'>
                <div className='flex items-center justify-between'>
                  <span className='text-xs font-bold text-studio-ink uppercase tracking-wider flex items-center gap-1.5'>
                    <BookOpen className='w-3.5 h-3.5 text-studio-accent-text' />
                    {t('chapterReview.scriptReferenceTitle')}
                  </span>
                  <span className='text-xs font-mono px-1.5 py-0.5 bg-studio-track text-studio-ink-muted rounded'>
                    {t('chapterReview.pageBadge', { page: currentPage?.pageNumber || 1 })}
                  </span>
                </div>
                <p className='text-xs text-studio-ink-subtle mt-0.5'>
                  {t('chapterReview.scriptReferenceHint')}
                </p>
              </div>

              <div className='space-y-2'>
                {currentPagePanels.length === 0 ? (
                  <p className='text-xs text-studio-ink-subtle py-4 text-center'>
                    {t('chapterReview.noPanelsOnPage')}
                  </p>
                ) : (
                  currentPagePanels.map((p, idx) => {
                    const pNum = p.panelNumber || idx + 1;
                    const pCrs = (changeRequestsByPage.get(selectedPageId) || []).filter(
                      (cr) => cr.panelId === p.id && String(cr.status) === 'Open',
                    );
                    const isSelected = selectedPanelId === p.id;
                    return (
                      <div
                        key={p.id}
                        id={`script-card-${pNum}`}
                        onClick={() => setSelectedPanelId(p.id)}
                        className={`border-b border-studio-line-soft px-2 py-3 cursor-pointer transition-all space-y-1.5 ${
                          isSelected
                            ? 'bg-studio-accent-soft/70 border-studio-accent'
                            : 'border-studio-line-soft hover:border-studio-line-control'
                        }`}
                      >
                        <div className='flex items-center justify-between'>
                          <span className='text-xs font-bold text-studio-ink'>
                            {t('chapterReview.panelLabel', {
                              page: currentPage?.pageNumber || 1,
                              panel: pNum,
                            })}
                          </span>
                          {pCrs.length > 0 && (
                            <Badge tone='danger' size='sm' icon={<Flag aria-hidden='true' />}>
                              {t('chapterReview.panelOpenCrs', { count: pCrs.length })}
                            </Badge>
                          )}
                        </div>
                        <p className='text-xs text-studio-ink-muted italic leading-relaxed'>
                          {p.direction || t('chapterReview.panelDirectionFallback')}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className='flex-1 overflow-y-auto p-3 space-y-2.5'>
              {/* Synchronized script-card elements in DOM for tests / Stitch selectors */}
              <div className='hidden' aria-hidden='true'>
                {currentPagePanels.map((p, idx) => {
                  const pNum = p.panelNumber || idx + 1;
                  return (
                    <div
                      key={`synced-card-${p.id}`}
                      id={`script-card-${pNum}`}
                      onClick={() => setSelectedPanelId(p.id)}
                    >
                      Khung {pNum}
                    </div>
                  );
                })}
              </div>
              {pages.map((page, idx) => {
                const isSelected = page.id === selectedPageId;
                const cached = compositeSessionCache.get(page.id);
                const panelCount = activePanels.filter((p) => p.pageId === page.id).length;
                const pageCrCount = (changeRequestsByPage.get(page.id) || []).filter(
                  (cr) => String(cr.status) === 'Open',
                ).length;

                // Compute stages status for this page
                const summary = computePageProgressSummary(
                  page.id,
                  activePanels.filter((p) => p.pageId === page.id).map((p) => p.id),
                  stages,
                  chapterTasks,
                );

                const isPageIncomplete = summary.approvedStageCount < summary.totalActiveStages;

                return (
                  <div
                    key={page.id}
                    onClick={() => setSelectedPageId(page.id)}
                    data-testid={`page-item-${page.id}`}
                    className={`border-b border-studio-line-soft px-2 py-3 transition-all cursor-pointer flex gap-3 ${
                      isSelected
                        ? 'bg-studio-accent-soft border-studio-accent-dark '
                        : 'border-studio-line hover:border-studio-accent/50 hover:bg-studio-paper'
                    }`}
                  >
                    {/* Thumbnail */}
                    <div className='w-16 h-24 shrink-0 rounded-lg border border-studio-line-soft bg-studio-hover overflow-hidden flex items-center justify-center relative'>
                      {cached?.dataUrl ? (
                        <img
                          src={cached.dataUrl}
                          alt={t('artworkReview.header.page', { number: page.pageNumber })}
                          className='w-full h-full object-contain'
                        />
                      ) : (
                        <span className='text-xs text-studio-ink-subtle font-medium text-center px-1'>
                          {cached
                            ? cached.hasArtwork
                              ? t('chapterReview.thumbImage')
                              : t('chapterReview.thumbNoImage')
                            : t('chapterReview.thumbLoading')}
                        </span>
                      )}

                      {cached?.hasArtwork && !cached.hasText && (
                        <span className='absolute top-0.5 left-0.5 px-1 py-0.5 rounded text-xs font-bold bg-studio-warning whitespace-nowrap text-studio-paper-pure'>
                          {t('chapterReview.noTextShort')}
                        </span>
                      )}
                      {cached?.baseStageName && (
                        <span className='absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-xs font-bold bg-black/75 text-white font-mono'>
                          {workStageLabel(cached.baseStageName)}
                        </span>
                      )}
                    </div>

                    {/* Info */}
                    <div className='flex-1 min-w-0 flex flex-col justify-between py-0.5'>
                      <div>
                        <div className='flex items-center justify-between gap-1'>
                          <h4 className='text-xs font-bold text-studio-ink truncate'>
                            {t('artworkReview.header.page', { number: page.pageNumber })}
                          </h4>
                          {pageCrCount > 0 ? (
                            <span className='px-1.5 py-0.5 rounded text-xs font-bold bg-studio-danger-soft text-studio-danger border border-studio-danger/40'>
                              {t('chapterReview.issuesCount', { count: pageCrCount })}
                            </span>
                          ) : isPageIncomplete ? (
                            <span className='px-1.5 py-0.5 rounded text-xs font-bold bg-studio-warning-soft text-studio-warning border border-studio-warning-line'>
                              {t('chapterReview.pageIncomplete')}
                            </span>
                          ) : (
                            <span className='px-1.5 py-0.5 rounded text-xs font-bold bg-studio-mint-soft text-studio-success'>
                              {t('chapterReview.pagePassed')}
                            </span>
                          )}
                        </div>
                        <p className='text-xs text-studio-ink-subtle'>
                          {panelCount > 0
                            ? t('chapterReview.panelsCount', { count: panelCount })
                            : t('chapterReview.singlePage')}{' '}
                          ·{' '}
                          {t('chapterReview.stagesProgress', {
                            done: summary.approvedStageCount,
                            total: summary.totalActiveStages,
                          })}
                        </p>
                      </div>

                      {/* Mini 1->7 stage progress bar */}
                      <div className='pt-1.5 border-t border-studio-line-soft flex items-center gap-1 flex-wrap'>
                        {stages.map((st) => {
                          const status = summary.stageStatuses[st.id] || 'NotStarted';
                          const cfg = STAGE_STATUS_CONFIG[status];
                          return (
                            <span
                              key={st.id}
                              title={`${st.stageOrder}. ${workStageLabel(st.name)}: ${cfg.label}`}
                              className={`w-2.5 h-2.5 rounded-full ${cfg.dotColor} border border-black/10`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* COLUMN 2: CENTER - MAIN COMPOSITE VIEWER */}
        <div className='flex-1 flex flex-col h-full overflow-hidden bg-studio-paper relative'>
          {/* Top Viewer Toolbar */}
          <div className='h-11 shrink-0 bg-head-wash border-b border-head-line px-4 flex items-center justify-between text-studio-ink z-10'>
            {/* Page navigation */}
            <div className='flex items-center gap-2'>
              <button
                type='button'
                disabled={selectedPageIndex <= 0}
                onClick={() => setSelectedPageId(pages[selectedPageIndex - 1].id)}
                className='p-1 rounded-lg hover:bg-studio-paper text-studio-ink-muted hover:text-studio-ink disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors'
                title={t('chapterReview.prevPageTitle')}
                data-testid='btn-prev-page'
              >
                <ChevronLeft className='w-4 h-4' />
              </button>
              <span className='text-xs font-semibold font-mono whitespace-nowrap text-studio-ink'>
                {t('chapterReview.pageCounter', {
                  current: currentPage?.pageNumber || 1,
                  total: pages.length,
                })}
              </span>
              <button
                type='button'
                disabled={selectedPageIndex >= pages.length - 1}
                onClick={() => setSelectedPageId(pages[selectedPageIndex + 1].id)}
                className='p-1 rounded-lg hover:bg-studio-paper text-studio-ink-muted hover:text-studio-ink disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors'
                title={t('chapterReview.nextPageTitle')}
                data-testid='btn-next-page'
              >
                <ChevronRight className='w-4 h-4' />
              </button>
            </div>

            {/* Mode: Khoanh vùng vs Di chuyển */}
            <div className='flex items-center gap-2'>
              <div className='flex items-center bg-studio-paper border border-head-line rounded-lg p-0.5'>
                <button
                  type='button'
                  onClick={() => setIsDrawTool(true)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isDrawTool
                      ? 'bg-studio-accent-soft text-studio-ink border border-studio-accent-dark shadow-xs'
                      : 'text-studio-ink-muted hover:text-studio-ink'
                  }`}
                  title={t('chapterReview.toolDraw')}
                  data-testid='btn-tool-draw'
                >
                  <Square className='w-3.5 h-3.5 text-studio-accent-text' />
                  <span className='sr-only 2xl:not-sr-only'>{t('chapterReview.toolDraw')}</span>
                </button>
                <button
                  type='button'
                  onClick={() => setIsDrawTool(false)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    !isDrawTool
                      ? 'bg-studio-accent-soft text-studio-ink border border-studio-accent-dark shadow-xs'
                      : 'text-studio-ink-muted hover:text-studio-ink'
                  }`}
                  title={t('chapterReview.toolPan')}
                  data-testid='btn-tool-pan'
                >
                  <Move className='w-3.5 h-3.5 text-studio-accent-text' />
                  <span className='sr-only 2xl:not-sr-only'>{t('chapterReview.toolPan')}</span>
                </button>
              </div>

              {drawingHint && (
                <span className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-studio-warning text-studio-paper-pure text-xs font-bold animate-pulse shadow-md'>
                  <Lightbulb className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
                  <span>{drawingHint}</span>
                </span>
              )}
            </div>

            {/* Zoom Controls */}
            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                onClick={() => handleZoom(0.2)}
                className='p-1.5 rounded hover:bg-studio-hover text-studio-ink-muted hover:text-studio-ink cursor-pointer'
                title={t('artworkReview.toolbar.zoomIn')}
              >
                <ZoomIn className='w-3.5 h-3.5' />
              </button>
              <span className='text-xs font-mono text-studio-ink-muted w-12 text-center'>
                {Math.round(zoomTransform.scale * 100)}%
              </span>
              <button
                type='button'
                onClick={() => handleZoom(-0.2)}
                className='p-1.5 rounded hover:bg-studio-hover text-studio-ink-muted hover:text-studio-ink cursor-pointer'
                title={t('artworkReview.toolbar.zoomOut')}
              >
                <ZoomOut className='w-3.5 h-3.5' />
              </button>
              <button
                type='button'
                onClick={resetZoom}
                className='px-2 py-1 rounded border border-studio-line-soft hover:bg-studio-hover text-xs font-semibold text-studio-ink-muted hover:text-studio-ink cursor-pointer'
                title={t('chapterReview.resetZoomTitle')}
              >
                {t('chapterReview.fit')}
              </button>
            </div>
          </div>

          {/* Main Viewport Container */}
          <div
            className='flex-1 overflow-hidden flex items-center justify-center p-4 relative'
            onMouseDown={onMouseDownViewer}
          >
            {loadingComposite ? (
              <div className='flex flex-col items-center justify-center gap-2 text-studio-ink-subtle'>
                <Spinner
                  size='xl'
                  tone='current'
                  className='mx-auto flex w-fit text-studio-warning'
                />
                <span className='text-xs font-semibold'>
                  {t('chapterReview.buildingComposite')}
                </span>
              </div>
            ) : !activeComposite?.dataUrl ? (
              <EmptyState
                className='h-[32rem] w-96'
                icon={<AlertTriangle />}
                title={t('chapterReview.noArtworkTitle')}
                description={t('chapterReview.noArtworkDesc')}
              />
            ) : (
              <div
                ref={imageWrapperRef}
                style={{
                  transform: `translate(${zoomTransform.x}px, ${zoomTransform.y}px) scale(${zoomTransform.scale})`,
                  transformOrigin: 'center center',
                  transition: isPanning ? 'none' : 'transform 0.1s ease-out',
                }}
                className={`relative inline-block select-none shadow-2xl rounded border border-studio-line-soft max-h-[85vh] ${
                  isDrawTool ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                }`}
                data-testid='composite-page-canvas'
              >
                <img
                  src={activeComposite.dataUrl}
                  alt={t('chapterReview.finishedPageAlt', { page: currentPage?.pageNumber ?? '' })}
                  draggable={false}
                  className='max-h-[85vh] w-auto object-contain block'
                />

                {/* Stitch view-reader: Panel frames */}
                {currentPagePanels.map((p, idx) => {
                  const pNum = p.panelNumber || idx + 1;
                  const isSelected = selectedPanelId === p.id;
                  return (
                    <div
                      key={p.id}
                      id={`panel-frame-${pNum}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPanelId(p.id);
                      }}
                      className={`panel-frame absolute pointer-events-auto cursor-pointer ${
                        isSelected ? 'ring-2 ring-studio-accent' : ''
                      }`}
                    />
                  );
                })}

                {/* Badge if artwork exists but no text */}
                {!activeComposite.hasText && (
                  <span className='absolute top-3 left-3 px-2 py-1 rounded bg-studio-warning text-studio-paper-pure text-xs font-bold shadow-md'>
                    {t('chapterReview.noTextBadge')}
                  </span>
                )}

                {/* Current Active Drawing Box */}
                {drawing && (
                  <div
                    style={{
                      left: `${drawing.box.x * 100}%`,
                      top: `${drawing.box.y * 100}%`,
                      width: `${drawing.box.w * 100}%`,
                      height: `${drawing.box.h * 100}%`,
                    }}
                    className='absolute border-2 border-dashed border-studio-warning-line bg-studio-warning/20 pointer-events-none z-30'
                  />
                )}

                {/* Saved Draft Region Box */}
                {draftRegion && (
                  <div
                    style={{
                      left: `${draftRegion.box.x * 100}%`,
                      top: `${draftRegion.box.y * 100}%`,
                      width: `${draftRegion.box.w * 100}%`,
                      height: `${draftRegion.box.h * 100}%`,
                    }}
                    className='absolute border-2 border-studio-warning bg-studio-warning/25 pointer-events-none z-30 flex items-start p-1'
                  >
                    <span className='px-1.5 py-0.5 rounded text-xs font-bold bg-studio-warning text-studio-paper-pure shadow-xs'>
                      {t('chapterReview.draftRegionBadge')}
                      {draftRegion.panelId ? ` (${t('chapterReview.panelTag')})` : ''}
                    </span>
                  </div>
                )}

                {/* Existing Change Request Boxes of this page */}
                {activePageChangeRequests.map((cr, idx) => {
                  const b = parseRegionBox(cr.regionJson);
                  if (!b) return null;
                  const isOp = String(cr.status) === 'Open';
                  const isVer = String(cr.status) === 'Verified';
                  const isHigh = highlightedCrId === cr.id;

                  return (
                    <div
                      key={cr.id}
                      data-cr-box='true'
                      onClick={(e) => {
                        e.stopPropagation();
                        setHighlightedCrId(cr.id);
                        setActiveTab('changes');
                      }}
                      style={{
                        left: `${b.x * 100}%`,
                        top: `${b.y * 100}%`,
                        width: `${b.w * 100}%`,
                        height: `${b.h * 100}%`,
                      }}
                      title={`#${idx + 1}: ${cr.description} (${t(`common.${getStatusTone('changeRequest', cr.status).labelKey}`)})`}
                      className={`absolute border-2 transition-all cursor-pointer z-20 flex items-start justify-between p-0.5 ${
                        isOp
                          ? 'border-studio-danger bg-studio-danger/20'
                          : isVer
                            ? 'border-studio-success/40 bg-studio-success/20'
                            : 'border-studio-warning bg-studio-warning/20'
                      } ${isHigh ? 'ring-4 ring-yellow-400 animate-pulse' : ''}`}
                    >
                      <span
                        className={`px-1.5 py-0.5 rounded text-xs font-extrabold text-white ${
                          isOp
                            ? 'bg-studio-danger'
                            : isVer
                              ? 'bg-studio-success'
                              : 'bg-studio-warning'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      {cr.panelId && (
                        <span className='px-1.5 py-0.5 rounded text-xs font-bold bg-black/60 text-white'>
                          {t('chapterReview.panelTag')}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* COLUMN 3: RIGHT TAB PANEL */}
        <div className='w-96 shrink-0 border-l border-head-line bg-studio-canvas flex flex-col h-full overflow-hidden'>
          {/* Tab Navigation */}
          <div className='flex border-b border-head-line bg-head-wash shrink-0 text-xs font-bold'>
            <button
              type='button'
              onClick={() => setActiveTab('changes')}
              className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'changes'
                  ? 'border-studio-accent-dark text-studio-ink bg-studio-accent-soft/60'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
              }`}
            >
              <span>{t('chapterReview.changeRequests', 'Yêu cầu sửa')}</span>
              {changeRequests.filter((c) => String(c.status) === 'Open').length > 0 && (
                <CountChip>
                  {changeRequests.filter((c) => String(c.status) === 'Open').length}
                </CountChip>
              )}
            </button>
            <button
              type='button'
              onClick={() => setActiveTab('checklist')}
              className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'checklist'
                  ? 'border-studio-accent-dark text-studio-ink bg-studio-accent-soft/60'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
              }`}
            >
              <CheckSquare className='w-3.5 h-3.5 text-studio-accent-text' />
              <span>{t('chapterReview.checklist', 'Checklist')}</span>
              <span className='text-xs font-mono font-semibold text-studio-ink-muted'>
                {Object.values(checklist).filter(Boolean).length}/5
              </span>
            </button>
            <button
              type='button'
              onClick={() => setActiveTab('consistency')}
              className={`flex-1 py-3 px-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'consistency'
                  ? 'border-studio-accent-dark text-studio-ink bg-studio-accent-soft/60'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink hover:bg-studio-paper'
              }`}
            >
              <Sparkles className='w-3.5 h-3.5 text-studio-accent-text' />
              <span>{t('chapterReview.consistency', 'Nhất quán')}</span>
              {findings.length > 0 && (
                <CountChip className='font-mono'>{findings.length}</CountChip>
              )}
            </button>
          </div>

          {/* TAB 1: YÊU CẦU SỬA (CHANGE REQUESTS) */}
          {activeTab === 'changes' && (
            <div className='flex-1 overflow-y-auto p-4 space-y-4'>
              {/* Lưới V3: Duyệt trực tiếp từng ô của Trang đang chọn qua API task-grid */}
              {isGridMode && currentPage && currentPageGridCells.length > 0 && (
                <div
                  data-testid='gate2-grid-cells-panel'
                  className='border-l border-studio-line py-1 pl-3 space-y-2.5'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-xs font-bold text-studio-ink flex items-center gap-1.5'>
                      <Layers className='w-3.5 h-3.5 text-studio-accent-text' />
                      <span>
                        {t('chapterReview.gate2GridTitle', {
                          page: currentPage.pageNumber,
                        })}
                      </span>
                    </span>
                  </div>

                  <div className='space-y-2'>
                    {currentPageGridCells.map((cell) => {
                      const st = stageMap.get(cell.pipelineStageId);
                      const member = cell.assigneeUserId
                        ? memberMap.get(cell.assigneeUserId)
                        : undefined;
                      const assigneeLabel =
                        member?.fullName ||
                        member?.email ||
                        cell.assigneeUserId ||
                        t('chapterReview.unassigned');
                      const isReviewable =
                        cell.status === 'Submitted' || cell.status === 'UnderReview';
                      const isSelfCell = Boolean(
                        currentUserId && cell.assigneeUserId === currentUserId,
                      );
                      const isCellLockedByOther = Boolean(
                        cell.status === 'UnderReview' &&
                        cell.reviewerUserId &&
                        cell.reviewerUserId !== currentUserId,
                      );
                      const reviewerLabel = gridReviewerNames[cell.id] || cell.reviewerUserId || '';
                      const isProducerViewer =
                        String(effectiveRole || '').toUpperCase() === 'PRODUCER';
                      const canReopenApprovedCell =
                        (isProducerViewer ||
                          String(effectiveRole || '').toUpperCase() === 'EDITOR' ||
                          !effectiveRole) &&
                        cell.status === 'Approved' &&
                        !cell.isInputOutdated;
                      const reworkDisplay = resolveReworkReasonDisplay(
                        cell,
                        gridCommentsByTask[cell.id],
                      );

                      return (
                        <div
                          key={cell.id}
                          data-testid={`gate2-grid-cell-${cell.id}`}
                          className='border-l border-studio-line py-1 pl-3 space-y-2 text-xs'
                        >
                          <div className='flex items-center justify-between gap-2 flex-wrap'>
                            <div className='min-w-0'>
                              <div className='font-bold text-studio-ink'>
                                {st?.stageOrder ? `${st.stageOrder}. ` : ''}
                                {workStageLabel(st?.name || 'Stage')}
                              </div>
                              <div className='text-xs text-studio-ink-subtle truncate'>
                                {assigneeLabel}
                              </div>
                            </div>
                            <div className='flex items-center gap-1.5 flex-wrap'>
                              {cell.isInputOutdated && (
                                <span
                                  data-testid={`gate2-cell-input-outdated-${cell.id}`}
                                  className='inline-flex items-center gap-1 px-2 py-0.5 rounded border border-studio-warning-line bg-studio-warning-soft text-xs font-semibold text-studio-warning'
                                >
                                  <AlertTriangle className='w-3 h-3 text-studio-warning shrink-0' />
                                  <span>
                                    {t('chapterReview.inputOutdatedBadge', 'Đầu vào đã đổi')}
                                  </span>
                                </span>
                              )}
                              <StatusBadge kind='assignment' status={cell.status} size='sm' />
                            </div>
                          </div>

                          {reworkDisplay && (
                            <div
                              data-testid={
                                reworkDisplay.kind === 'reopen'
                                  ? `gate2-cell-reopen-reason-${cell.id}`
                                  : `gate2-cell-last-comment-${cell.id}`
                              }
                              title={
                                reworkDisplay.kind === 'reopen'
                                  ? `${t('chapterReview.reopenReasonPrefix', 'Producer mở lại:')} ${reworkDisplay.text}`
                                  : `${t('chapterReview.gate2GridLastComment', 'Nhận xét lần duyệt gần nhất')}: ${reworkDisplay.text}`
                              }
                              className='rounded border border-studio-danger/30 bg-studio-danger-soft px-2 py-1 text-xs text-studio-danger'
                            >
                              {reworkDisplay.kind === 'reopen' ? (
                                <>
                                  <RotateCcw
                                    className='w-3.5 h-3.5 inline shrink-0 mr-1'
                                    aria-hidden='true'
                                  />
                                  <span className='font-semibold'>
                                    {t('chapterReview.reopenReasonPrefix', 'Producer mở lại:')}
                                  </span>{' '}
                                  {reworkDisplay.text}
                                </>
                              ) : (
                                <>
                                  <MessageSquare
                                    className='w-3.5 h-3.5 inline shrink-0 mr-1'
                                    aria-hidden='true'
                                  />
                                  <span className='font-semibold'>
                                    {t('chapterReview.gate2GridLastComment')}:
                                  </span>{' '}
                                  {reworkDisplay.text}
                                </>
                              )}
                            </div>
                          )}

                          {isCellLockedByOther && (
                            <div
                              data-testid={`gate2-cell-locked-by-other-${cell.id}`}
                              className='rounded border border-studio-warning-line bg-studio-warning-soft px-2 py-1 text-xs font-medium text-studio-warning flex items-center justify-between gap-1.5 flex-wrap'
                            >
                              <span className='inline-flex items-center gap-1'>
                                <Lock className='w-3 h-3 text-studio-warning shrink-0' />
                                {t('chapterReview.underReviewBy', {
                                  name: reviewerLabel,
                                })}
                              </span>
                              {isProducerViewer && (
                                <button
                                  type='button'
                                  data-testid={`gate2-force-release-cell-${cell.id}`}
                                  disabled={gridCellBusyId !== null}
                                  onClick={() => void handleReleaseGridCellReview(cell)}
                                  className='inline-flex items-center gap-1 rounded border border-studio-warning-line bg-studio-warning-soft hover:opacity-80 px-2 py-0.5 text-xs font-semibold text-studio-warning cursor-pointer disabled:opacity-50'
                                >
                                  <RotateCcw className='w-3 h-3' />
                                  <span>{t('chapterReview.forceReleaseReviewBtn')}</span>
                                </button>
                              )}
                            </div>
                          )}

                          {isReviewable && (
                            <div className='flex flex-wrap items-center gap-1.5 pt-0.5'>
                              {isSelfCell ? (
                                <span
                                  data-testid={`gate2-cell-self-locked-${cell.id}`}
                                  className='inline-flex items-center gap-1 rounded border border-studio-warning-line bg-studio-warning-soft px-2 py-1 text-xs font-semibold text-studio-warning'
                                >
                                  <Lock className='w-3 h-3 text-studio-warning' />
                                  <span>{t('chapterReview.gate2GridSelfReviewLocked')}</span>
                                </span>
                              ) : (
                                <>
                                  <button
                                    type='button'
                                    data-testid={`gate2-approve-cell-${cell.id}`}
                                    disabled={
                                      gridCellBusyId !== null ||
                                      cell.isInputOutdated ||
                                      isCellLockedByOther ||
                                      !cell.currentSubmissionId
                                    }
                                    title={
                                      !cell.currentSubmissionId
                                        ? t('chapterReview.missingSubmissionId')
                                        : undefined
                                    }
                                    onClick={() => void handleApproveGridCell(cell)}
                                    className='inline-flex items-center gap-1 rounded-lg bg-studio-success hover:opacity-90 text-studio-paper-pure px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                                  >
                                    {gridCellBusyId === `approve:${cell.id}` ? (
                                      <Spinner size='xs' tone='current' />
                                    ) : (
                                      <CheckCircle2 className='w-3 h-3' />
                                    )}
                                    <span>{t('chapterReview.gate2GridApproveCell')}</span>
                                  </button>
                                  <button
                                    type='button'
                                    data-testid={`gate2-request-changes-toggle-${cell.id}`}
                                    disabled={gridCellBusyId !== null || isCellLockedByOther}
                                    onClick={() => {
                                      setRejectingGridCellId((prev) =>
                                        prev === cell.id ? null : cell.id,
                                      );
                                      setRejectGridCellComment('');
                                      setRejectGridCellItems([]);
                                    }}
                                    className='inline-flex items-center gap-1 rounded-lg border border-studio-danger/30 bg-studio-danger-soft hover:bg-studio-danger-soft text-studio-danger px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                                  >
                                    <XCircle className='w-3 h-3' />
                                    <span>{t('chapterReview.gate2GridRequestChanges')}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}

                          {rejectingGridCellId === cell.id && !isSelfCell && (
                            <div className='rounded-lg border border-studio-danger/30 bg-studio-danger-soft p-2 space-y-1.5'>
                              <PanelChangeItemsPicker
                                pageId={cell.pageId}
                                panels={
                                  !cell.pageId
                                    ? []
                                    : pagePanelsMap[cell.pageId]?.length
                                      ? pagePanelsMap[cell.pageId]
                                      : undefined
                                }
                                value={rejectGridCellItems}
                                onChange={setRejectGridCellItems}
                                disabled={gridCellBusyId !== null}
                                testIdPrefix={`gate2-change-items-${cell.id}`}
                              />
                              <textarea
                                rows={2}
                                data-testid={`gate2-request-changes-input-${cell.id}`}
                                value={rejectGridCellComment}
                                onChange={(e) => setRejectGridCellComment(e.target.value)}
                                placeholder={t('changeItemsPicker.summaryPlaceholder')}
                                aria-label={t('changeItemsPicker.summaryLabel')}
                                className='w-full rounded border border-studio-danger/30 bg-studio-paper-pure px-2 py-1.5 text-xs text-studio-ink'
                              />
                              <ReworkDueField
                                value={rejectGridCellDue}
                                onChange={setRejectGridCellDue}
                                disabled={gridCellBusyId !== null}
                                testId={`gate2-rework-due-${cell.id}`}
                              />
                              <div className='flex items-center justify-end gap-1.5'>
                                <button
                                  type='button'
                                  onClick={() => {
                                    setRejectingGridCellId(null);
                                    setRejectGridCellComment('');
                                    setRejectGridCellItems([]);
                                  }}
                                  className='px-2 py-1 rounded border border-studio-line bg-studio-paper-pure text-xs font-semibold text-studio-ink-muted cursor-pointer'
                                >
                                  {t('desk.cancel')}
                                </button>
                                <button
                                  type='button'
                                  data-testid={`gate2-confirm-request-changes-${cell.id}`}
                                  disabled={
                                    gridCellBusyId !== null ||
                                    getPanelChangeItemsIssue(rejectGridCellItems) !== null
                                  }
                                  onClick={() => void handleRequestChangesGridCell(cell)}
                                  className='px-2.5 py-1 rounded bg-studio-danger hover:opacity-90 text-studio-paper-pure text-xs font-semibold cursor-pointer disabled:opacity-50'
                                >
                                  {t('chapterReview.gate2GridConfirmReturn')}
                                </button>
                              </div>
                            </div>
                          )}

                          {canReopenApprovedCell && reopeningGridCellId !== cell.id && (
                            <div className='flex flex-wrap items-center gap-1.5 pt-0.5'>
                              <button
                                type='button'
                                data-testid={`gate2-reopen-cell-toggle-${cell.id}`}
                                disabled={gridCellBusyId !== null}
                                onClick={() => {
                                  setReopeningGridCellId(cell.id);
                                  setReopenGridCellError(null);
                                  setReopenGridCellGate3Conflict(false);
                                }}
                                className='inline-flex items-center gap-1 rounded-lg border border-studio-warning-line bg-studio-warning-soft hover:bg-studio-warning-soft text-studio-warning px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                              >
                                <RotateCcw className='w-3 h-3' />
                                <span>{t('reopenForm.openBtn')}</span>
                              </button>
                            </div>
                          )}

                          {canReopenApprovedCell && reopeningGridCellId === cell.id && (
                            <ReopenStageTaskForm
                              panels={currentPagePanels}
                              busy={gridCellBusyId === `reopen:${cell.id}`}
                              errorMessage={reopenGridCellError}
                              isGate3Conflict={reopenGridCellGate3Conflict}
                              testIdPrefix={`gate2-reopen-${cell.id}`}
                              onCancel={() => {
                                setReopeningGridCellId(null);
                                setReopenGridCellError(null);
                                setReopenGridCellGate3Conflict(false);
                              }}
                              onConfirm={(reason, panelIds) =>
                                void handleReopenGridCell(cell, reason, panelIds)
                              }
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Form tạo yêu cầu sửa mới cho trang đang chọn */}
              <div className='space-y-3'>
                <div className='flex items-center justify-between'>
                  <span className='text-xs font-bold text-studio-ink flex items-center gap-1.5'>
                    <Send className='w-3.5 h-3.5 text-studio-warning' />
                    {t('chapterReview.form.title', { page: currentPage?.pageNumber ?? '' })}
                  </span>
                  {draftRegion && (
                    <button
                      type='button'
                      onClick={() => setDraftRegion(null)}
                      className='text-xs font-semibold text-studio-ink-subtle hover:text-studio-danger flex items-center gap-1 cursor-pointer'
                    >
                      <Trash2 className='w-3 h-3' /> {t('chapterReview.form.clearRegion')}
                    </button>
                  )}
                </div>

                {/* Draft region info */}
                {draftRegion && (
                  <Alert
                    tone='info'
                    action={
                      draftRegion.panelId ? (
                        <Badge tone='info'>{t('chapterReview.panelTag')}</Badge>
                      ) : undefined
                    }
                  >
                    {t('chapterReview.form.regionLabel')}: x {Math.round(draftRegion.box.x * 100)}
                    %, y {Math.round(draftRegion.box.y * 100)}%, w{' '}
                    {Math.round(draftRegion.box.w * 100)}%, h {Math.round(draftRegion.box.h * 100)}%
                  </Alert>
                )}

                {/* Form fields */}
                <form onSubmit={handleSubmitReturnWork} className='space-y-2.5'>
                  <div>
                    <label className='block text-xs font-bold text-studio-ink-muted mb-1'>
                      {t('chapterReview.form.stageLabel')}{' '}
                      <span className='text-studio-danger'>*</span>
                    </label>
                    <select
                      value={targetAssignmentId}
                      onChange={(e) => {
                        setTargetAssignmentId(e.target.value);
                        setReturnItems([]);
                      }}
                      className='w-full px-2.5 py-2 text-xs border border-studio-line rounded-lg bg-studio-paper-pure text-studio-ink font-medium focus:outline-hidden focus:ring-2 focus:ring-studio-warning'
                      data-testid='select-target-assignment'
                    >
                      <option value=''>{t('chapterReview.form.stagePlaceholder')}</option>
                      {targetOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {targetAssignmentId && !isReopenReturnTarget && (
                    <PanelChangeItemsPicker
                      key={targetAssignmentId}
                      pageId={returnTargetPageId}
                      panels={
                        !returnTargetPageId
                          ? []
                          : pagePanelsMap[returnTargetPageId]?.length
                            ? pagePanelsMap[returnTargetPageId]
                            : undefined
                      }
                      value={returnItems}
                      onChange={setReturnItems}
                      disabled={submittingReturn}
                      testIdPrefix='return-change-items'
                    />
                  )}

                  <div>
                    <div className='flex items-center justify-between mb-1'>
                      <label className='block text-xs font-bold text-studio-ink-muted'>
                        {isReopenReturnTarget ? (
                          <>
                            {t('chapterReview.form.descLabel')}{' '}
                            <span className='text-studio-danger'>*</span>
                          </>
                        ) : (
                          t('changeItemsPicker.summaryLabel')
                        )}
                      </label>
                      <span
                        id='selected-panel-badge'
                        className='font-bold text-studio-accent-text bg-studio-accent-soft px-2 py-0.5 rounded border border-studio-accent-border text-xs'
                      >
                        {t('readerView.selectedPanelBadge', { number: selectedPanelNumber })}
                      </span>
                    </div>
                    <textarea
                      id='panel-comment-input'
                      rows={3}
                      value={returnDescription}
                      onChange={(e) => setReturnDescription(e.target.value)}
                      placeholder={t('chapterReview.form.descPlaceholder')}
                      className='w-full px-2.5 py-2 text-xs border border-studio-line rounded-lg bg-studio-paper-pure text-studio-ink focus:outline-hidden focus:ring-2 focus:ring-studio-warning'
                      data-testid='input-return-description'
                    />
                  </div>

                  <div>
                    <label className='block text-xs font-bold text-studio-ink-muted mb-1'>
                      {t('chapterReview.form.dueDateLabel')}
                    </label>
                    <input
                      type='date'
                      value={returnDueDate}
                      min={suggestReworkDue(new Date(), 0)}
                      onChange={(e) => setReturnDueDate(e.target.value)}
                      data-testid='input-return-due'
                      className='w-full px-2.5 py-1.5 text-xs border border-studio-line rounded-lg bg-studio-paper-pure text-studio-ink focus:outline-hidden focus:ring-2 focus:ring-studio-warning'
                    />
                  </div>

                  {formError && <Alert tone='danger'>{formError}</Alert>}

                  <button
                    type='submit'
                    disabled={submittingReturn || returnBlocked}
                    className='w-full py-2 px-3 bg-studio-warning hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed text-studio-paper-pure font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors'
                    data-testid='btn-submit-return-work'
                  >
                    {submittingReturn ? (
                      <Spinner size='sm' tone='current' />
                    ) : (
                      <Send className='w-3.5 h-3.5' />
                    )}
                    <span>{t('chapterReview.returnWork')}</span>
                  </button>
                </form>
              </div>

              {/* Danh sách yêu cầu sửa của cả chương nhóm theo trang */}
              <div className='space-y-3 pt-2'>
                <div className='flex items-center justify-between'>
                  <span className='text-xs font-bold text-studio-ink'>
                    {t('chapterReview.crListTitle', { count: changeRequests.length })}
                  </span>
                  <div className='flex items-center gap-1 text-xs'>
                    {(['All', 'Open', 'Resolved', 'Verified'] as const).map((st) => (
                      <button
                        key={st}
                        type='button'
                        onClick={() => setCrFilter(st)}
                        className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer ${
                          crFilter === st
                            ? 'bg-stone-800 text-white'
                            : 'text-studio-ink-subtle hover:bg-studio-hover'
                        }`}
                      >
                        {st === 'All'
                          ? t('chapterReview.filterAll')
                          : t(`common.${getStatusTone('changeRequest', st).labelKey}`)}
                      </button>
                    ))}
                  </div>
                </div>

                <div id='panel-comments-list' className='space-y-3'>
                  {filteredChangeRequests.length === 0 && !pageApprovalSuggestion ? (
                    <p className='text-center text-xs text-studio-ink-subtle py-6'>
                      {t('chapterReview.crListEmpty')}
                    </p>
                  ) : (
                    pages.map((page) => {
                      const pageCrs = changeRequestsByPage.get(page.id) || [];
                      const suggestedTask =
                        pageApprovalSuggestion?.pageId === page.id
                          ? taskGrid?.tasks.find(
                              (item) => item.id === pageApprovalSuggestion.taskId,
                            )
                          : undefined;
                      if (pageCrs.length === 0 && !suggestedTask) return null;

                      return (
                        <div key={page.id} className='space-y-2'>
                          <div className='text-xs font-bold text-studio-ink-subtle bg-studio-hover px-2 py-1 rounded flex items-center justify-between'>
                            <span>
                              {t('artworkReview.header.page', { number: page.pageNumber })}
                            </span>
                            <span>{t('chapterReview.crPageCount', { count: pageCrs.length })}</span>
                          </div>

                          <div className='space-y-2'>
                            {pageCrs.map((cr, idx) => {
                              const isOp = String(cr.status) === 'Open';
                              const isRes = String(cr.status) === 'Resolved';
                              const isVer = String(cr.status) === 'Verified';
                              const as = chapterTasks.find((a) => a.id === cr.stageTaskId);
                              const st = as ? stageMap.get(as.pipelineStageId) : null;
                              const member = memberMap.get(cr.responsibleUserId);

                              return (
                                <div
                                  key={cr.id}
                                  className={`border-l border-studio-line py-1 pl-3 space-y-2 text-xs transition-all ${
                                    isOp ? 'border-t-[3px] border-t-studio-danger ' : ''
                                  } ${highlightedCrId === cr.id ? 'bg-studio-warning-soft' : ''}`}
                                >
                                  <div className='flex items-center justify-between gap-1'>
                                    <div className='flex items-center gap-1.5'>
                                      <StatusBadge
                                        kind='changeRequest'
                                        status={cr.status}
                                        size='sm'
                                      />
                                      <span className='font-bold text-studio-ink'>
                                        {st?.name
                                          ? workStageLabel(st.name)
                                          : t('chapterReview.defaultStageName')}
                                      </span>
                                    </div>
                                    <span className='text-xs text-studio-ink-subtle'>
                                      {member?.fullName ||
                                        member?.email ||
                                        t('chapterReview.defaultAssignee')}
                                    </span>
                                  </div>

                                  <p className='text-studio-ink'>{cr.description}</p>

                                  {cr.regionJson && (
                                    <div className='flex items-center gap-2'>
                                      <button
                                        type='button'
                                        onClick={() => {
                                          setSelectedPageId(page.id);
                                          setHighlightedCrId(cr.id);
                                        }}
                                        className='text-xs font-bold text-studio-info hover:text-studio-info flex items-center gap-1 cursor-pointer'
                                      >
                                        <Square className='w-3 h-3' />{' '}
                                        {t('chapterReview.viewOnImage')}
                                      </button>
                                    </div>
                                  )}

                                  {/* Action Buttons for Editor */}
                                  {isRes && (
                                    <div className='pt-2 border-t border-studio-line-soft flex items-center justify-end gap-2'>
                                      <button
                                        type='button'
                                        onClick={() => setReopenPromptCrId(cr.id)}
                                        className='px-2 py-1 rounded bg-studio-hover hover:bg-studio-track text-studio-ink-muted text-xs font-bold cursor-pointer'
                                      >
                                        {t('chapterReview.reopenBtn')}
                                      </button>
                                      <button
                                        type='button'
                                        onClick={() => void handleVerifyChangeRequest(cr.id)}
                                        className='px-2.5 py-1 rounded bg-studio-success hover:opacity-90 text-studio-paper-pure text-xs font-bold cursor-pointer flex items-center gap-1'
                                      >
                                        <CheckCircle2 className='w-3 h-3' />{' '}
                                        {t('chapterReview.verifyBtn')}
                                      </button>
                                    </div>
                                  )}
                                  {reopenPromptCrId === cr.id && (
                                    <ReasonForm
                                      label={t('chapterReview.prompts.reopenReason')}
                                      confirmLabel={t('chapterReview.reopenBtn')}
                                      busy={actionBusy}
                                      tone='danger'
                                      onCancel={() => setReopenPromptCrId(null)}
                                      onConfirm={(reason) =>
                                        void handleReopenChangeRequest(cr.id, reason)
                                      }
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {suggestedTask && (
                            <Alert
                              tone='success'
                              announce
                              data-testid={`page-approval-suggestion-${page.id}`}
                              action={
                                <Button
                                  variant='success'
                                  size='sm'
                                  className='mt-2'
                                  loading={gridCellBusyId === `approve:${suggestedTask.id}`}
                                  disabled={gridCellBusyId !== null}
                                  onClick={() => void handleApproveGridCell(suggestedTask)}
                                >
                                  {t('chapterReview.pageApprovalSuggestion.approveButton')}
                                </Button>
                              }
                            >
                              {t('chapterReview.pageApprovalSuggestion.message', {
                                page: page.pageNumber,
                              })}
                            </Alert>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CHECKLIST DUYỆT TRUYỆN */}
          {activeTab === 'checklist' && (
            <div className='flex-1 overflow-y-auto p-4 space-y-4'>
              <div className='p-3 rounded-xl border border-studio-line-soft bg-studio-hover space-y-1.5'>
                <h4 className='text-xs font-bold text-studio-ink flex items-center gap-1.5'>
                  <CheckSquare className='w-4 h-4 text-studio-ink-muted' />
                  {t('chapterReview.checklistTitle')}
                </h4>
                <p className='text-xs text-studio-ink-muted'>{t('chapterReview.checklistHint')}</p>
              </div>

              <div className='space-y-3' data-testid='checklist-container'>
                {CHECKLIST_ITEMS.map((item) => {
                  const isChecked = !!checklist[item.id];
                  return (
                    <label
                      key={item.id}
                      className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                        isChecked
                          ? 'bg-studio-mint-soft border-studio-success/40'
                          : 'bg-studio-paper-pure border-studio-line-soft hover:border-studio-line'
                      }`}
                    >
                      <input
                        type='checkbox'
                        checked={isChecked}
                        onChange={(e) =>
                          setChecklist((prev) => ({
                            ...prev,
                            [item.id]: e.target.checked,
                          }))
                        }
                        className='mt-0.5 rounded border-studio-line text-studio-success accent-studio-success w-4 h-4 cursor-pointer'
                      />
                      <div className='flex-1'>
                        <span
                          className={`text-xs font-semibold ${isChecked ? 'text-studio-success' : 'text-studio-ink'}`}
                        >
                          {t(item.labelKey)}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: NHẤT QUÁN (CONSISTENCY & VISUAL) */}
          {activeTab === 'consistency' && (
            <div className='flex-1 overflow-y-auto p-4 space-y-4'>
              {/* Script Consistency */}
              <div className='space-y-2.5'>
                <button
                  type='button'
                  disabled={actionBusy}
                  onClick={() => void handleRunConsistency()}
                  className='w-full py-2.5 flex items-center justify-center gap-2 border border-studio-line-control bg-studio-paper-pure hover:bg-studio-hover text-studio-ink text-xs font-bold rounded-xl cursor-pointer'
                >
                  {actionBusy ? <Spinner size='sm' tone='current' /> : <Play className='w-4 h-4' />}
                  <span>{t('chapterReview.runScriptConsistency')}</span>
                </button>

                {triageConflict && (
                  <Alert
                    tone='warning'
                    data-testid='chapter-triage-conflict'
                    action={
                      <Button
                        size='sm'
                        variant='warning'
                        data-testid='chapter-triage-reload-btn'
                        disabled={actionBusy}
                        onClick={() => void handleReloadFindings()}
                      >
                        {t('scriptReview.common.retry')}
                      </Button>
                    }
                  >
                    {triageConflict}
                  </Alert>
                )}

                {findings.length === 0 ? (
                  <p className='text-center text-xs text-studio-ink-subtle py-4'>
                    {t('chapterReview.noScriptFindings')}
                  </p>
                ) : (
                  <div className='space-y-2'>
                    {findings.map((f) => {
                      const panelLoc = f.panelId ? panelLookupById.get(f.panelId) : undefined;
                      const panelBadge = panelLoc
                        ? t('chapterReview.panelLabel', {
                            page: panelLoc.pageNumber,
                            panel: panelLoc.panelNumber,
                          })
                        : f.panelId
                          ? t('artworkReview.checks.panel', { number: `#${f.panelId.slice(0, 8)}` })
                          : null;
                      return (
                        <div
                          key={f.id}
                          data-panel-id={f.panelId ?? undefined}
                          className={`border-l border-studio-line py-1 pl-3 space-y-2 text-xs ${
                            String(f.status) === 'Open' && String(f.severity) === 'Blocking'
                              ? 'border-t-[3px] border-t-studio-danger'
                              : String(f.status) === 'Open' && String(f.severity) === 'Warning'
                                ? 'border-t-[3px] border-t-studio-warning'
                                : ''
                          }`}
                        >
                          <div className='flex items-center justify-between gap-2'>
                            <span
                              className={`px-1.5 py-0.5 rounded text-xs font-bold ${
                                SEVERITY_STYLE[String(f.severity)] ||
                                'bg-studio-hover text-studio-ink-muted'
                              }`}
                            >
                              {f.severity} · {f.ruleCode}
                            </span>
                            {String(f.status) === 'Stale' && isVisualFinding(f.ruleCode) ? (
                              <Badge tone='warning' size='sm'>
                                {t('chapterReview.staleVisualBadge')}
                              </Badge>
                            ) : (
                              <span className='text-xs font-bold text-studio-ink-subtle'>
                                {t(
                                  `chapterReview.findingStatus.${String(f.status)}`,
                                  String(f.status),
                                )}
                              </span>
                            )}
                          </div>
                          {panelBadge && (
                            <div>
                              {panelLoc ? (
                                <button
                                  type='button'
                                  data-testid={`finding-panel-${f.id}`}
                                  data-panel-id={f.panelId ?? undefined}
                                  onClick={() => {
                                    setSelectedPageId(panelLoc.pageId);
                                    setSelectedPanelId(f.panelId ?? null);
                                  }}
                                  className='font-mono text-xs font-semibold text-violet-700 hover:underline cursor-pointer'
                                >
                                  {panelBadge}
                                </button>
                              ) : (
                                <span
                                  data-testid={`finding-panel-${f.id}`}
                                  data-panel-id={f.panelId ?? undefined}
                                  className='font-mono text-xs text-studio-ink-muted'
                                >
                                  {panelBadge}
                                </span>
                              )}
                            </div>
                          )}
                          <p className='text-studio-ink'>{f.message}</p>
                          {f.evidence && (
                            <blockquote className='text-xs text-studio-ink-subtle border-l-2 border-studio-line pl-2 italic'>
                              {f.evidence}
                            </blockquote>
                          )}
                          {OPEN_FINDING_STATUSES.includes(String(f.status)) &&
                            triagePrompt?.finding.id !== f.id && (
                              <div className='flex items-center gap-1.5 pt-1 border-t border-studio-line-soft'>
                                <button
                                  type='button'
                                  onClick={() => void handleTriageFinding(f, 'Confirmed')}
                                  className='p-1 rounded text-studio-success hover:bg-studio-mint-soft cursor-pointer'
                                  title={t('chapterReview.triageConfirmTitle')}
                                >
                                  <CheckCircle2 className='w-4 h-4' />
                                </button>
                                <button
                                  type='button'
                                  onClick={() =>
                                    setTriagePrompt({ finding: f, decision: 'Rejected' })
                                  }
                                  className='p-1 rounded text-studio-danger hover:bg-studio-danger-soft cursor-pointer'
                                  title={t('chapterReview.triageRejectTitle')}
                                >
                                  <XCircle className='w-4 h-4' />
                                </button>
                                <button
                                  type='button'
                                  onClick={() =>
                                    setTriagePrompt({ finding: f, decision: 'Ignored' })
                                  }
                                  className='p-1 rounded text-studio-ink-muted hover:bg-studio-hover cursor-pointer'
                                  title={t('chapterReview.triageIgnoreTitle')}
                                >
                                  <MinusCircle className='w-4 h-4' />
                                </button>
                                <button
                                  type='button'
                                  onClick={() =>
                                    setTriagePrompt({ finding: f, decision: 'NeedsClarification' })
                                  }
                                  className='p-1 rounded text-studio-warning hover:bg-studio-warning-soft cursor-pointer'
                                  title={t('chapterReview.triageClarifyTitle')}
                                >
                                  <HelpCircle className='w-4 h-4' />
                                </button>
                              </div>
                            )}
                          {triagePrompt?.finding.id === f.id && (
                            <ReasonForm
                              tone='neutral'
                              label={
                                triagePrompt.decision === 'Ignored'
                                  ? t('scriptReview.checks.ignoreReason')
                                  : triagePrompt.decision === 'Rejected'
                                    ? t('scriptReview.checks.rejectReason')
                                    : t('scriptReview.checks.clarifyQuestion')
                              }
                              confirmLabel={
                                triagePrompt.decision === 'Ignored'
                                  ? t('scriptReview.checks.ignore')
                                  : triagePrompt.decision === 'Rejected'
                                    ? t('scriptReview.checks.notAnIssue')
                                    : t('scriptReview.checks.clarify')
                              }
                              onCancel={() => setTriagePrompt(null)}
                              busy={actionBusy}
                              onConfirm={(note) =>
                                void handleTriageFinding(f, triagePrompt.decision, note)
                              }
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Visual Consistency Section */}
              <div className='pt-4 border-t border-studio-line-soft space-y-3'>
                <div className='p-3 bg-violet-50/60 border border-violet-200 rounded-xl space-y-2.5'>
                  <div className='flex items-center justify-between text-xs font-bold text-violet-900'>
                    <span>{t('chapterReview.aiThresholdLabel')}</span>
                    <span className='font-mono bg-studio-paper-pure px-2 py-0.5 rounded border border-violet-200'>
                      {Math.round(visualThreshold * 100)}%
                    </span>
                  </div>
                  <input
                    type='range'
                    min='0.5'
                    max='0.95'
                    step='0.05'
                    value={visualThreshold}
                    onChange={(e) => setVisualThreshold(parseFloat(e.target.value))}
                    className='w-full accent-violet-600 cursor-pointer'
                  />
                  <button
                    type='button'
                    disabled={actionBusy}
                    onClick={() => void handleRunVisual()}
                    className='w-full py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-lg cursor-pointer flex items-center justify-center gap-1.5'
                  >
                    <Sparkles className='w-3.5 h-3.5' />
                    <span>{t('chapterReview.runVisualCheckBtn')}</span>
                  </button>
                </div>

                {visualReport && (
                  <div className='border-l border-studio-line py-1 pl-3 space-y-2.5 text-xs'>
                    <div className='grid grid-cols-3 gap-2 text-center'>
                      <div className='p-2 bg-studio-hover rounded-lg'>
                        <span className='text-xs text-studio-ink-subtle'>
                          {t('chapterReview.visualTotalPanels')}
                        </span>
                        <p className='font-bold text-studio-ink'>{visualReport.totalEvaluated}</p>
                      </div>
                      <div className='p-2 bg-studio-mint-soft rounded-lg'>
                        <span className='text-xs text-studio-success'>
                          {t('chapterReview.visualPassed')}
                        </span>
                        <p className='font-bold text-studio-success'>{visualReport.passedCount}</p>
                      </div>
                      <div className='p-2 bg-studio-warning-soft rounded-lg'>
                        <span className='text-xs text-studio-warning'>
                          {t('chapterReview.visualDeviations')}
                        </span>
                        <p className='font-bold text-studio-warning'>
                          {visualReport.deviationCount}
                        </p>
                      </div>
                    </div>
                    {(() => {
                      if (visualDeviationsWithSheets.length === 0) return null;
                      return (
                        <ul className='border-t border-studio-line-soft pt-2'>
                          {visualDeviationsWithSheets.map((d) => {
                            const isStale = String(d.status) === 'Stale';
                            const panelLoc = d.panelId ? panelLookupById.get(d.panelId) : undefined;
                            const panelLabel = panelLoc
                              ? t('chapterReview.panelLabel', {
                                  page: panelLoc.pageNumber,
                                  panel: panelLoc.panelNumber,
                                })
                              : d.pageNumber && d.panelNumber
                                ? t('chapterReview.panelLabel', {
                                    page: d.pageNumber,
                                    panel: d.panelNumber,
                                  })
                                : d.panelNumber != null
                                  ? t('artworkReview.checks.panel', { number: d.panelNumber })
                                  : d.panelId
                                    ? t('artworkReview.checks.panel', {
                                        number: `#${d.panelId.slice(0, 8)}`,
                                      })
                                    : null;
                            const targetPageId = panelLoc?.pageId ?? d.pageId ?? null;
                            if (isStale) {
                              return (
                                <ChapterStaleVisualDeviationItem
                                  key={d.findingId}
                                  finding={d}
                                  panelLabel={panelLabel}
                                  targetPageId={targetPageId}
                                  onSelectTarget={(pageId, panelId) => {
                                    setSelectedPageId(pageId);
                                    if (panelId) setSelectedPanelId(panelId);
                                  }}
                                  onPreview={setVisualPreview}
                                />
                              );
                            }
                            return (
                              <li
                                key={d.findingId}
                                data-testid={`visual-deviation-${d.findingId}`}
                                data-panel-id={d.panelId ?? undefined}
                                data-status={String(d.status)}
                                className='border-b border-l-2 border-studio-line-soft border-l-violet-500 px-2 py-3 space-y-1'
                              >
                                <div className='flex items-center justify-between gap-2'>
                                  <div className='flex items-center gap-1.5 flex-wrap'>
                                    <span className='font-semibold text-studio-ink'>
                                      {d.characterName}
                                    </span>
                                  </div>
                                  {panelLabel &&
                                    (targetPageId ? (
                                      <button
                                        type='button'
                                        data-testid={`visual-deviation-panel-${d.findingId}`}
                                        data-panel-id={d.panelId ?? undefined}
                                        onClick={() => {
                                          setSelectedPageId(targetPageId);
                                          if (d.panelId) setSelectedPanelId(d.panelId);
                                        }}
                                        className='font-mono text-xs font-semibold text-violet-700 hover:underline cursor-pointer'
                                      >
                                        {panelLabel}
                                      </button>
                                    ) : (
                                      <span
                                        data-testid={`visual-deviation-panel-${d.findingId}`}
                                        data-panel-id={d.panelId ?? undefined}
                                        className='font-mono text-xs text-studio-ink-muted'
                                      >
                                        {panelLabel}
                                      </span>
                                    ))}
                                </div>
                                <p className='font-mono text-xs text-studio-ink-subtle'>
                                  {t('artworkReview.checks.similarity', {
                                    score: Math.round(d.similarityScore * 100),
                                    threshold: Math.round(d.threshold * 100),
                                  })}
                                </p>
                                {(d.characterSheetImageUrl ||
                                  d.artworkUrl ||
                                  d.assetReferenceId) && (
                                  <div className='mt-2'>
                                    <VisionFindingImages
                                      finding={d}
                                      sheetLabel={t('artworkReview.checks.sheet')}
                                      artworkLabel={t('artworkReview.checks.artwork')}
                                      onPreview={setVisualPreview}
                                    />
                                  </div>
                                )}
                                <p className='text-studio-ink'>{d.message}</p>
                              </li>
                            );
                          })}
                        </ul>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODALS */}
      {isProvenanceOpen && (
        <ChapterProvenanceModal
          onClose={() => setIsProvenanceOpen(false)}
          chapterId={chapterId}
          seriesId={seriesId}
          chapterNumber={chapterNumber}
          viewerRole={effectiveRole}
        />
      )}

      <Drawer
        isOpen={isSubmissionsOpen}
        onClose={() => setIsSubmissionsOpen(false)}
        size='lg'
        title={
          <span className='text-sm font-bold flex items-center gap-2'>
            <Clock className='w-4 h-4 text-studio-ink-muted' />
            {t('chapterReview.submissionsModalTitle')}
          </span>
        }
        closeLabel={t('chapterReview.closeBtn')}
      >
        <SubmissionHistory submissions={submissions} />
      </Drawer>

      <ImageViewerLightbox
        isOpen={visualPreview !== null}
        onClose={() => setVisualPreview(null)}
        showCaptions
        slides={
          visualPreview
            ? [
                {
                  src: visualPreview.imageUrl,
                  title: visualPreview.title,
                  alt: visualPreview.title,
                },
              ]
            : []
        }
      />

      {canvasChangedState && (
        <CanvasChangedConfirmModal
          isOpen
          mode='single'
          changedPages={canvasChangedState.changedPages}
          busy={
            canvasChangedState.kind === 'chapter'
              ? actionBusy
              : gridCellBusyId === `approve:${canvasChangedState.cell?.id}`
          }
          onClose={() => setCanvasChangedState(null)}
          onAcceptCurrentCanvas={() => {
            if (canvasChangedState.kind === 'chapter') {
              void handleApproveChapter(true);
            } else if (canvasChangedState.cell) {
              void handleApproveGridCell(canvasChangedState.cell, true);
            }
          }}
          onReturnForChanges={() => {
            const targetCell = canvasChangedState.cell;
            setCanvasChangedState(null);
            if (targetCell) {
              setRejectingGridCellId(targetCell.id);
              setRejectGridCellComment('');
              setRejectGridCellItems([]);
            } else {
              setActiveTab('changes');
            }
          }}
        />
      )}
    </div>
  );
};
