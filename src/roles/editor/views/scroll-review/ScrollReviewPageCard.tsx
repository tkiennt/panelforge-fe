import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  GitBranch,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  formatAiDownloadRefs,
  hasDeclinedAiDownload,
  isAiDownloadBasedArtwork,
  isAiOriginatedArtwork,
} from '@/services/aiImageDrafts.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { elementService } from '@/services/element.service';
import type { PipelineStageDto } from '@/services/pipeline.service';
import { AiVersionGraphModal } from '@/shared/features/ai-agents/AiVersionGraphModal';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';
import { loadPreviousStageArtworks } from '@/shared/utils/stageArtworks';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { Badge } from '@/shared/ui';
import { ArtworkCanvas } from '../artwork-review/ArtworkCanvas';
import { parseRegion, type Box, type CanvasRegion } from '../artwork-review/artworkModel';
import { useSubmissionArtworks } from '../artwork-review/useSubmissionArtworks';
import { PanelFrameOverlay } from '@/shared/components/PanelFrameOverlay';
import { crStatus } from '@/shared/features/script-review/reviewModel';
import type {
  ChangeRequestDto,
  PanelDto,
  StageTaskDto,
  StageTaskLotDto,
  SubmissionDto,
} from '@/types';
import {
  classifyScrollPageState,
  isLetteringStage,
  toSubmissionDtos,
  toSyntheticAssignment,
  type ScrollScriptPanelNode,
  type ScrollStageInfo,
} from './scrollReviewUtils';

export interface ScrollDraftItem {
  id: string;
  box: Box;
  text: string;
  assetReferenceId?: string;
  panelIds: string[];
  layer: 'Artwork' | 'Lettering';
}

export interface PageCardLoadedMeta {
  pageId: string;
  taskId: string;
  panels: PanelDto[];
  submissions: SubmissionDto[];
  currentAssetId: string | null;
}

export interface ScrollReviewPageCardProps {
  chapterId: string;
  seriesId: string;
  pageId: string;
  pageNumber: number;
  pageWidth?: number;
  pageHeight?: number;
  hasAiInFinal?: boolean;
  hasUneditedAi?: boolean;
  highlightedPanel?: { panelNumber: number; panelId: string | null } | null;
  scriptPanels?: ScrollScriptPanelNode[];
  activeStage: ScrollStageInfo | null;
  pipelineStages: PipelineStageDto[];
  pageTasks: StageTaskDto[];
  selectedTask: StageTaskDto | null;
  lotsById: Map<string, StageTaskLotDto>;
  memberNames: Map<string, string>;
  changeRequests: ChangeRequestDto[];
  drafts: ScrollDraftItem[];
  zoom: number;
  isActive: boolean;
  isCommenting: boolean;
  activeRegionId: string | null;
  canDraw: boolean;
  approveBlocker: string | null;
  approving: boolean;
  verifyBusyId: string | null;
  onActivate: () => void;
  onApprove: () => void;
  onApproveAndNext?: () => void;
  onStartComment: () => void;
  onSelectRegion: (regionId: string) => void;
  onDrawn: (box: Box, panels: PanelDto[], currentAssetId: string | null) => void;
  onVerifyCr: (cr: ChangeRequestDto) => Promise<void>;
  onReopenCr: (cr: ChangeRequestDto, reason: string) => Promise<void>;
  onLoadedMeta: (meta: PageCardLoadedMeta) => void;
  registerCardRef: (el: HTMLElement | null) => void;
  /** Slot nút So sánh lần nộp (TASK-386). */
  renderHeaderAction?: (ctx: {
    task: StageTaskDto;
    submissions: SubmissionDto[];
    assignment: ReturnType<typeof toSyntheticAssignment>;
  }) => React.ReactNode;
}

export const ScrollReviewPageCard: React.FC<ScrollReviewPageCardProps> = ({
  chapterId,
  seriesId,
  pageId,
  pageNumber,
  pageWidth = 1200,
  pageHeight = 1800,
  hasAiInFinal = false,
  hasUneditedAi = false,
  highlightedPanel = null,
  scriptPanels = [],
  activeStage,
  pipelineStages,
  pageTasks,
  selectedTask,
  lotsById,
  memberNames,
  changeRequests,
  drafts,
  zoom,
  isActive,
  isCommenting,
  activeRegionId,
  canDraw,
  approveBlocker,
  approving,
  verifyBusyId,
  onActivate,
  onApprove,
  onApproveAndNext,
  onStartComment,
  onSelectRegion,
  onDrawn,
  onVerifyCr,
  onReopenCr,
  onLoadedMeta,
  registerCardRef,
  renderHeaderAction,
}) => {
  const { t } = useTranslation('review');
  const cardRef = useRef<HTMLElement | null>(null);
  const visualState = classifyScrollPageState(selectedTask);
  const [activated, setActivated] = useState(isActive);
  const [submissions, setSubmissions] = useState<SubmissionDto[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [letterWithSubmittedArtUrl, setLetterWithSubmittedArtUrl] = useState<string | null>(null);

  // State cho popover xác minh tại chỗ (Ý 3)
  const [focusedVerifyId, setFocusedVerifyId] = useState<string | null>(null);
  const [dismissedVerify, setDismissedVerify] = useState(false);
  const [reopeningCrId, setReopeningCrId] = useState<string | null>(null);
  const [aiGraphPanelId, setAiGraphPanelId] = useState<string | null>(null);

  useEffect(() => {
    if (isActive) setActivated(true);
  }, [isActive]);

  useEffect(() => {
    const node = cardRef.current;
    if (!node || activated || visualState === 'not_submitted') return;
    if (typeof IntersectionObserver === 'undefined') {
      setActivated(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setActivated(true);
          io.disconnect();
        }
      },
      { rootMargin: '700px 0px' },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [activated, visualState]);

  const selectedLot = selectedTask?.lotId ? lotsById.get(selectedTask.lotId) : undefined;
  const pageLabel = t('scrollReview.page.pageNumber', { number: pageNumber });
  const shouldLoadSubmissions =
    activated && visualState !== 'not_submitted' && Boolean(selectedTask);

  const taskId = selectedTask?.id ?? null;
  const taskAttemptKey = `${taskId ?? ''}:${selectedTask?.attemptCount ?? 0}:${selectedTask?.status ?? ''}`;
  useEffect(() => {
    if (!shouldLoadSubmissions || !taskId) {
      setSubmissions([]);
      return;
    }
    let alive = true;
    setSubsLoading(true);
    assignmentService
      .getStageTaskSubmissions(chapterId, taskId)
      .then((raw) => {
        if (alive) setSubmissions(toSubmissionDtos(chapterId, taskId, raw));
      })
      .catch(() => {
        if (alive) setSubmissions([]);
      })
      .finally(() => {
        if (alive) setSubsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [shouldLoadSubmissions, chapterId, taskId, taskAttemptKey]);

  const syntheticAssignment = useMemo(
    () =>
      selectedTask
        ? toSyntheticAssignment(
            seriesId,
            chapterId,
            selectedTask,
            activeStage ?? undefined,
            selectedLot,
            pageLabel,
          )
        : null,
    [seriesId, chapterId, selectedTask, activeStage, selectedLot, pageLabel],
  );

  const arts = useSubmissionArtworks(
    chapterId,
    shouldLoadSubmissions ? syntheticAssignment : null,
    submissions,
  );

  const baseCurrentUrl = arts.currentId ? arts.urls[arts.currentId] : undefined;
  const currentAssetId =
    arts.currentId && !arts.currentId.startsWith('composite-sub-') ? arts.currentId : null;

  // Báo panels + submissions lên component cha
  const onLoadedMetaRef = useRef(onLoadedMeta);
  onLoadedMetaRef.current = onLoadedMeta;
  useEffect(() => {
    if (!taskId) return;
    onLoadedMetaRef.current({
      pageId,
      taskId,
      panels: arts.panels,
      submissions,
      currentAssetId,
    });
  }, [pageId, taskId, arts.panels, submissions, currentAssetId]);

  // Tab Letter: nếu chương cũ còn ô Ink/Color đang 'Submitted' hoặc 'UnderReview' (chưa auto-approve),
  // ghép ảnh Ink/Color mới nhất + lớp chữ để Editor xem đúng bản ghép cuối cùng.
  const hasSubmittedUpstreamArt = useMemo(() => {
    if (!activeStage || !isLetteringStage(activeStage)) return false;
    return pageTasks.some((tk) => {
      if (tk.pipelineStageId === activeStage.id || tk.status === 'Cancelled') return false;
      const st = String(tk.status);
      return st === 'Submitted' || st === 'UnderReview';
    });
  }, [activeStage, pageTasks]);

  useEffect(() => {
    if (!shouldLoadSubmissions || !activeStage || !hasSubmittedUpstreamArt) {
      setLetterWithSubmittedArtUrl(null);
      return;
    }
    let alive = true;
    const eligibleStageIds = pageTasks
      .filter((tk) => {
        const st = String(tk.status);
        return (
          tk.pipelineStageId !== activeStage.id &&
          (st === 'Approved' || st === 'Submitted' || st === 'UnderReview')
        );
      })
      .map((tk) => tk.pipelineStageId);

    (async () => {
      const [baseArts, snapshot] = await Promise.all([
        loadPreviousStageArtworks(chapterId, seriesId, pageId, activeStage.id, {
          stages: pipelineStages,
          approvedStageIds: eligibleStageIds,
        }).catch(() => []),
        elementService.getPageSnapshot(pageId, false).catch(() => null),
      ]);
      if (!alive || baseArts.length === 0) return;

      const latestSub = [...submissions].sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
      const layout =
        latestSub?.panelLayout && latestSub.panelLayout.length > 0
          ? latestSub.panelLayout.filter((p) => p.pageId === pageId)
          : arts.panels;

      const { dataUrl } = await buildPageComposite({
        panels: layout,
        artworks: baseArts,
        elements: snapshot?.elements ?? [],
        drawText: true,
        getAccessUrl: async (assetRefId) =>
          resolveArtworkUrl((await artworkService.getArtworkAccessLink(chapterId, assetRefId)).url),
      });
      if (alive) setLetterWithSubmittedArtUrl(dataUrl || null);
    })().catch(() => {
      if (alive) setLetterWithSubmittedArtUrl(null);
    });

    return () => {
      alive = false;
    };
  }, [
    shouldLoadSubmissions,
    activeStage,
    hasSubmittedUpstreamArt,
    pageTasks,
    chapterId,
    seriesId,
    pageId,
    pipelineStages,
    submissions,
    arts.panels,
  ]);

  const displayUrl = letterWithSubmittedArtUrl || baseCurrentUrl;

  const resolvedCrs = useMemo(
    () => changeRequests.filter((cr) => crStatus(cr.status) === 'Resolved'),
    [changeRequests],
  );
  const openCrs = useMemo(
    () => changeRequests.filter((cr) => crStatus(cr.status) === 'Open'),
    [changeRequests],
  );

  const balloonCheckCount = useMemo(
    () => arts.panels.filter((p) => Boolean(p.balloonCheckRequired)).length,
    [arts.panels],
  );

  const { canvasRegions, resolvedBoxById } = useMemo(() => {
    const list: CanvasRegion[] = [];
    const boxMap = new Map<string, { cr: ChangeRequestDto; box: Box; label: string }>();
    let rIdx = 0;
    let oIdx = 0;
    let vIdx = 0;

    for (const cr of changeRequests) {
      const box = parseRegion(cr.regionJson);
      if (!box) continue;
      const st = crStatus(cr.status);
      if (st === 'Rejected') continue;
      let label = '';
      if (st === 'Resolved') {
        rIdx += 1;
        label = `R${rIdx}`;
        boxMap.set(cr.id, { cr, box, label });
      } else if (st === 'Open') {
        oIdx += 1;
        label = `O${oIdx}`;
      } else {
        vIdx += 1;
        label = `V${vIdx}`;
      }
      list.push({ id: cr.id, box, label, kind: st });
    }

    drafts.forEach((d, i) => {
      list.push({ id: d.id, box: d.box, label: `M${i + 1}`, kind: 'draft' });
    });

    return { canvasRegions: list, resolvedBoxById: boxMap };
  }, [changeRequests, drafts]);

  const resolvedWithBox = useMemo(() => [...resolvedBoxById.values()], [resolvedBoxById]);
  const resolvedWithoutBox = useMemo(
    () => resolvedCrs.filter((cr) => !resolvedBoxById.has(cr.id)),
    [resolvedCrs, resolvedBoxById],
  );

  const activeVerifyTarget = useMemo(() => {
    if (dismissedVerify || resolvedWithBox.length === 0) return null;
    if (focusedVerifyId && resolvedBoxById.has(focusedVerifyId)) {
      return resolvedBoxById.get(focusedVerifyId) ?? null;
    }
    return resolvedWithBox[0] ?? null;
  }, [dismissedVerify, focusedVerifyId, resolvedBoxById, resolvedWithBox]);

  const handleRegionClick = (id: string) => {
    onActivate();
    onSelectRegion(id);
    if (resolvedBoxById.has(id)) {
      setFocusedVerifyId(id);
      setDismissedVerify(false);
      setReopeningCrId(null);
    }
  };

  const latestAttempt = useMemo(() => {
    if (submissions.length === 0) return selectedTask?.attemptCount ?? 0;
    return Math.max(...submissions.map((s) => s.attemptNumber));
  }, [submissions, selectedTask?.attemptCount]);

  const assigneeId = selectedTask?.assigneeUserId || selectedLot?.assigneeUserId || null;
  const assigneeName = assigneeId ? memberNames.get(assigneeId) || assigneeId.slice(0, 8) : null;

  const relevantStageArtworks = useMemo(() => {
    const raw = arts.rawArtworks ?? [];
    if (raw.length === 0) return raw;
    const latestSub = [...submissions].sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
    const subRefIds = new Set(latestSub?.artworkReferenceIds ?? []);
    if (subRefIds.size > 0) {
      const matched = raw.filter((a) => subRefIds.has(a.id));
      if (matched.length > 0) return matched;
    }
    return raw;
  }, [arts.rawArtworks, submissions]);

  const hasStageAiArtwork = useMemo(
    () =>
      Boolean(activeStage?.heldForAiReview) || relevantStageArtworks.some(isAiOriginatedArtwork),
    [activeStage?.heldForAiReview, relevantStageArtworks],
  );

  const aiDownloadBasedRefs = useMemo(
    () =>
      formatAiDownloadRefs(
        relevantStageArtworks
          .filter(isAiDownloadBasedArtwork)
          .flatMap((a) => a.aiDownloadDraftIds ?? []),
      ),
    [relevantStageArtworks],
  );

  const declinedAiDownloadRefs = useMemo(
    () =>
      formatAiDownloadRefs(
        relevantStageArtworks
          .filter(hasDeclinedAiDownload)
          .flatMap((a) => a.aiDownloadDraftIds ?? []),
      ),
    [relevantStageArtworks],
  );

  const memberNameRecord = useMemo(() => Object.fromEntries(memberNames.entries()), [memberNames]);
  const panelChoices = useMemo(
    () =>
      [...arts.panels]
        .sort((a, b) => a.panelNumber - b.panelNumber)
        .map((p) => ({ id: p.id, label: `${pageLabel} · #${p.panelNumber}` })),
    [arts.panels, pageLabel],
  );
  const showAiGraphBtn =
    panelChoices.length > 0 &&
    Boolean(
      hasStageAiArtwork ||
      Boolean(declinedAiDownloadRefs) ||
      hasAiInFinal ||
      hasUneditedAi ||
      (activeStage?.aiImageTool && activeStage.aiImageTool !== 'None'),
    );

  // Tái dùng PanelFrameOverlay (mode='highlight') để tô viền đúng panel khi bấm từ cột Kịch bản (TASK-394 B)
  const highlightedPanelDto = useMemo((): PanelDto | null => {
    if (!highlightedPanel) return null;
    const fromArts = arts.panels.find(
      (p) =>
        (highlightedPanel.panelId && p.id === highlightedPanel.panelId) ||
        p.panelNumber === highlightedPanel.panelNumber,
    );
    if (fromArts) return fromArts;
    const fromScript = scriptPanels.find(
      (sp) =>
        (highlightedPanel.panelId && sp.panelId === highlightedPanel.panelId) ||
        sp.panelNumber === highlightedPanel.panelNumber,
    );
    if (fromScript?.boundingBox) {
      return {
        id: fromScript.panelId ?? `script-panel-${pageId}-${fromScript.panelNumber}`,
        pageId,
        panelNumber: fromScript.panelNumber,
        readingOrder: fromScript.panelNumber,
        boundingBox: fromScript.boundingBox,
        createdAt: '',
      };
    }
    return null;
  }, [highlightedPanel, arts.panels, scriptPanels, pageId]);

  // Mục 5: Trang CHƯA NỘP ở công đoạn này → khung trống gọn có số trang + trạng thái, KHÔNG có nút
  if (visualState === 'not_submitted') {
    const isWorking = selectedTask && String(selectedTask.status) === 'InProgress';
    return (
      <section
        ref={(el) => {
          cardRef.current = el;
          registerCardRef(el);
        }}
        data-page-id={pageId}
        data-testid={`scroll-page-card-${pageNumber}`}
        data-page-state='not_submitted'
        onClick={onActivate}
        className={`rounded-xl border-2 border-dashed bg-[#FAF9F5] px-5 py-6 transition-colors ${
          isActive ? 'border-orange-400 bg-orange-50/30' : 'border-stone-300'
        }`}
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <h2 className='text-sm font-bold text-stone-900'>{pageLabel}</h2>
            {activeStage && <Badge tone='neutral'>{activeStage.name}</Badge>}
            <Badge tone={isWorking ? 'info' : 'neutral'}>
              {isWorking ? t('scrollReview.page.inProgress') : t('scrollReview.page.notStarted')}
            </Badge>
          </div>
          {assigneeName && (
            <span className='text-xs text-stone-500'>
              {t('scrollReview.page.assignee', { name: assigneeName })}
            </span>
          )}
        </div>
        <p className='mt-2 text-xs text-stone-500'>
          {t('scrollReview.page.stageNotAssigned', { stage: activeStage?.name ?? '' })}
        </p>
      </section>
    );
  }

  const caption = (() => {
    if (!displayUrl && (arts.loading || subsLoading)) return t('scrollReview.page.loadingArtwork');
    if (!displayUrl) return '';
    if (isLetteringStage(activeStage)) return t('scrollReview.page.finalCompositeCaption');
    return latestAttempt > 0
      ? `${activeStage?.name ?? ''} · ${t('scrollReview.page.attempt', { attempt: latestAttempt })}`
      : (activeStage?.name ?? '');
  })();

  const effectiveApproveBlocker =
    approveBlocker ?? (balloonCheckCount > 0 ? t('scrollReview.page.balloonCheckBlocker') : null);

  const panelHighlightOverlay = highlightedPanelDto ? (
    <PanelFrameOverlay
      mode='highlight'
      panels={[highlightedPanelDto]}
      selectedPanelId={highlightedPanelDto.id}
      pageWidth={pageWidth}
      pageHeight={pageHeight}
      artworks={{}}
      isLayoutSaved
    />
  ) : null;

  const verifyPopover =
    visualState === 'pending' && activeVerifyTarget ? (
      <div
        data-region='true'
        data-testid={`inline-verify-popover-${activeVerifyTarget.cr.id}`}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          left: `${Math.min(60, Math.max(2, (activeVerifyTarget.box.x + activeVerifyTarget.box.w > 0.62 ? Math.max(0.02, activeVerifyTarget.box.x - 0.36) : activeVerifyTarget.box.x + activeVerifyTarget.box.w + 0.015) * 100))}%`,
          top: `${Math.min(72, Math.max(2, activeVerifyTarget.box.y * 100))}%`,
        }}
        className='absolute z-20 w-72 max-w-[92%] rounded-xl border border-amber-300 bg-white p-3 text-left shadow-lg'
      >
        <div className='flex items-start justify-between gap-2'>
          <div className='flex items-center gap-1.5'>
            <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-600 px-1.5 font-mono text-xs font-bold text-white'>
              {activeVerifyTarget.label}
            </span>
            <span className='text-xs font-bold text-amber-900'>
              {t('scrollReview.verify.inlineTitle')}
            </span>
          </div>
          <button
            type='button'
            onClick={() => setDismissedVerify(true)}
            aria-label={t('scrollReview.verify.closePopover')}
            className='cursor-pointer rounded p-0.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800'
          >
            <X className='h-3.5 w-3.5' aria-hidden='true' />
          </button>
        </div>
        <p className='mt-1.5 text-xs leading-relaxed text-stone-800'>
          {activeVerifyTarget.cr.description}
        </p>
        {activeVerifyTarget.cr.resolutionNote && (
          <p className='mt-1 rounded bg-[#FAF9F5] px-2 py-1 text-xs text-stone-600'>
            <strong className='text-stone-800'>{t('scrollReview.verify.artistNote')}</strong>{' '}
            {activeVerifyTarget.cr.resolutionNote}
          </p>
        )}
        {reopeningCrId === activeVerifyTarget.cr.id ? (
          <ReasonForm
            label={t('scrollReview.verify.reopenReasonLabel')}
            confirmLabel={t('scrollReview.verify.reopenConfirm')}
            busy={verifyBusyId === activeVerifyTarget.cr.id}
            onCancel={() => setReopeningCrId(null)}
            onConfirm={(reason) => {
              void onReopenCr(activeVerifyTarget.cr, reason).then(() => setReopeningCrId(null));
            }}
          />
        ) : (
          <div className='mt-2.5 flex gap-2'>
            <button
              type='button'
              disabled={verifyBusyId === activeVerifyTarget.cr.id}
              onClick={() => void onVerifyCr(activeVerifyTarget.cr)}
              className='inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
            >
              {verifyBusyId === activeVerifyTarget.cr.id ? (
                <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
              )}
              <span>{t('scrollReview.verify.passBtn')}</span>
            </button>
            <button
              type='button'
              disabled={verifyBusyId === activeVerifyTarget.cr.id}
              onClick={() => setReopeningCrId(activeVerifyTarget.cr.id)}
              className='inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50'
            >
              <RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />
              <span>{t('scrollReview.verify.failBtn')}</span>
            </button>
          </div>
        )}
      </div>
    ) : null;

  const reworkSummaryComment =
    selectedTask?.reopenReason?.trim() || selectedTask?.lastDecisionComment?.trim() || null;

  return (
    <section
      ref={(el) => {
        cardRef.current = el;
        registerCardRef(el);
      }}
      data-page-id={pageId}
      data-testid={`scroll-page-card-${pageNumber}`}
      data-page-state={visualState}
      onClick={onActivate}
      className={`overflow-hidden rounded-xl border bg-white shadow-xs transition-colors ${
        isActive ? 'border-orange-400 ring-2 ring-orange-200/70' : 'border-stone-200/80'
      }`}
    >
      {/* Header thẻ trang theo DESIGN_RULES 4.8 */}
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-head-line bg-head-wash px-4 py-2.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='text-sm font-bold text-stone-900'>{pageLabel}</h2>
          {activeStage && <Badge tone='neutral'>{activeStage.name}</Badge>}
          {visualState === 'approved' && (
            <Badge tone='success' icon={<CheckCircle2 aria-hidden='true' />}>
              {t('scrollReview.page.approvedBadge')}
            </Badge>
          )}
          {visualState === 'rework' && (
            <Badge tone='danger'>{t('scrollReview.page.inRework')}</Badge>
          )}
          {visualState === 'pending' && <Badge tone='warning'>{t('desk.statusSubmitted')}</Badge>}
          {latestAttempt > 0 && (
            <span className='font-mono text-xs text-stone-600'>
              {t('scrollReview.page.attempt', { attempt: latestAttempt })}
            </span>
          )}
          {isLetteringStage(activeStage) && (
            <Badge tone='info' icon={<Type aria-hidden='true' />}>
              {t('scrollReview.toolbar.letteringOverlayOn')}
            </Badge>
          )}
          {selectedTask?.isInputOutdated && (
            <Badge tone='warning' icon={<AlertTriangle aria-hidden='true' />}>
              {t('scrollReview.page.inputOutdated')}
            </Badge>
          )}
          {(selectedTask?.reworkRound ?? 0) >= 3 && (
            <Badge tone='danger'>
              {t('scrollReview.page.reworkRound', { round: selectedTask?.reworkRound ?? 0 })}
            </Badge>
          )}
          {hasStageAiArtwork && (
            <span
              data-testid={`stage-ai-badge-${pageNumber}`}
              className='inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-800'
            >
              <Sparkles className='h-3 w-3' aria-hidden='true' />
              {t('scrollReview.page.stageHasAiBadge')}
            </span>
          )}
          {aiDownloadBasedRefs && (
            <span
              data-testid={`page-ai-download-based-badge-${pageNumber}`}
              className='inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800'
            >
              <Sparkles className='h-3 w-3' aria-hidden='true' />
              {t('scrollReview.page.basedOnAiBadge', { refs: aiDownloadBasedRefs })}
            </span>
          )}
          {declinedAiDownloadRefs && (
            <span
              data-testid={`page-ai-download-declined-badge-${pageNumber}`}
              title={t('scrollReview.page.previouslyDownloadedAiTitle')}
              className='inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800'
            >
              {t('scrollReview.page.previouslyDownloadedAiBadge', {
                refs: declinedAiDownloadRefs,
              })}
            </span>
          )}
          {hasAiInFinal && (
            <span
              data-testid={`page-ai-final-badge-${pageNumber}`}
              className='inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800'
            >
              <Sparkles className='h-3 w-3' aria-hidden='true' />
              {t('scrollReview.page.pageAiFinalBadge')}
            </span>
          )}
          {hasUneditedAi && (
            <span
              data-testid={`page-ai-unedited-badge-${pageNumber}`}
              title={t('scrollReview.page.pageUneditedAiTitle')}
              className='inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900'
            >
              <AlertTriangle className='h-3 w-3' aria-hidden='true' />
              {t('scrollReview.page.pageUneditedAiBadge')}
            </span>
          )}
        </div>

        {/* Hành động: chỉ hiện nút 'Duyệt' và 'Góp ý' cho trang đã nộp (pending); giữ nút So sánh nếu >= 2 lần nộp */}
        <div className='flex flex-wrap items-center gap-2' onClick={(e) => e.stopPropagation()}>
          {assigneeName && (
            <span className='hidden text-xs text-stone-600 sm:inline'>
              {t('scrollReview.page.assignee', { name: assigneeName })}
            </span>
          )}
          {showAiGraphBtn && (
            <button
              type='button'
              data-testid={`scroll-page-ai-graph-btn-${pageNumber}`}
              onClick={() =>
                setAiGraphPanelId(
                  (highlightedPanelDto && panelChoices.some((p) => p.id === highlightedPanelDto.id)
                    ? highlightedPanelDto.id
                    : panelChoices[0]?.id) ?? null,
                )
              }
              className='inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100'
            >
              <GitBranch className='h-3.5 w-3.5' aria-hidden='true' />
              <span>{t('scrollReview.page.openAiVersionGraphBtn')}</span>
            </button>
          )}
          {selectedTask &&
            syntheticAssignment &&
            renderHeaderAction?.({
              task: selectedTask,
              submissions,
              assignment: syntheticAssignment,
            })}
          {visualState === 'pending' && (
            <>
              <button
                type='button'
                data-testid={`scroll-page-comment-btn-${pageNumber}`}
                onClick={onStartComment}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  isCommenting
                    ? 'border-orange-300 bg-orange-50 text-orange-800'
                    : 'border-rose-300 bg-white text-rose-700 hover:bg-rose-50'
                }`}
              >
                <MessageSquarePlus className='h-3.5 w-3.5' aria-hidden='true' />
                <span>{t('scrollReview.page.commentBtn')}</span>
              </button>
              <button
                type='button'
                data-testid={`scroll-page-approve-btn-${pageNumber}`}
                disabled={Boolean(effectiveApproveBlocker) || approving}
                title={effectiveApproveBlocker ?? undefined}
                onClick={onApprove}
                className='inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-1 text-xs font-semibold text-white transition-all hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
              >
                {approving ? (
                  <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                ) : (
                  <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
                )}
                <span>{t('scrollReview.page.approveBtn')}</span>
              </button>
              {onApproveAndNext && (
                <button
                  type='button'
                  data-testid={`scroll-page-approve-next-btn-${pageNumber}`}
                  disabled={Boolean(effectiveApproveBlocker) || approving}
                  title={effectiveApproveBlocker ?? undefined}
                  onClick={onApproveAndNext}
                  className='inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-600 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 transition-all hover:bg-emerald-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
                >
                  <span>{t('scrollReview.page.approveAndNextBtn')}</span>
                  <ArrowDown className='h-3.5 w-3.5' aria-hidden='true' />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Cảnh báo Check Balloon Fit nếu trang có khung chờ kiểm tra bóng thoại */}
      {visualState === 'pending' && balloonCheckCount > 0 && (
        <div
          data-testid={`balloon-check-banner-${pageNumber}`}
          className='flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-950'
        >
          <AlertTriangle className='h-3.5 w-3.5 shrink-0 text-amber-700' aria-hidden='true' />
          <span>{t('scrollReview.page.balloonCheckWarning', { count: balloonCheckCount })}</span>
        </div>
      )}

      {/* Mục 6: Trang bị trả (Đang sửa) → hiện danh sách góp ý ngay trên thẻ trang */}
      {visualState === 'rework' && (openCrs.length > 0 || reworkSummaryComment) && (
        <div
          data-testid={`rework-feedback-list-${pageNumber}`}
          className='space-y-1.5 border-b border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-950'
        >
          <p className='font-bold text-rose-800'>{t('scrollReview.page.reworkFeedbackTitle')}</p>
          {reworkSummaryComment && <p className='text-stone-800'>{reworkSummaryComment}</p>}
          {openCrs.length > 0 && (
            <ul className='list-disc space-y-1 pl-4 text-stone-800'>
              {openCrs.map((cr) => (
                <li key={cr.id}>{cr.description}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Yêu cầu sửa Resolved không có vùng khoanh: hiện nút Đạt / Chưa đạt ngay đầu trang */}
      {visualState === 'pending' && resolvedWithoutBox.length > 0 && (
        <div
          className='space-y-2 border-b border-amber-200 bg-amber-50/70 px-4 py-2.5'
          onClick={(e) => e.stopPropagation()}
        >
          {resolvedWithoutBox.map((cr) => (
            <div key={cr.id} className='rounded-lg border border-amber-200 bg-white p-2.5 text-xs'>
              <div className='flex flex-wrap items-start justify-between gap-2'>
                <div className='min-w-0 flex-1'>
                  <span className='font-semibold text-amber-900'>
                    {t('scrollReview.verify.noRegionHint')}:
                  </span>{' '}
                  <span className='text-stone-800'>{cr.description}</span>
                  {cr.resolutionNote && (
                    <p className='mt-0.5 text-stone-600'>
                      <strong>{t('scrollReview.verify.artistNote')}</strong> {cr.resolutionNote}
                    </p>
                  )}
                </div>
                {reopeningCrId !== cr.id && (
                  <div className='flex shrink-0 gap-1.5'>
                    <button
                      type='button'
                      disabled={verifyBusyId === cr.id}
                      onClick={() => void onVerifyCr(cr)}
                      className='inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
                    >
                      <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
                      <span>{t('scrollReview.verify.passBtn')}</span>
                    </button>
                    <button
                      type='button'
                      disabled={verifyBusyId === cr.id}
                      onClick={() => setReopeningCrId(cr.id)}
                      className='inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50'
                    >
                      <RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />
                      <span>{t('scrollReview.verify.failBtn')}</span>
                    </button>
                  </div>
                )}
              </div>
              {reopeningCrId === cr.id && (
                <ReasonForm
                  label={t('scrollReview.verify.reopenReasonLabel')}
                  confirmLabel={t('scrollReview.verify.reopenConfirm')}
                  busy={verifyBusyId === cr.id}
                  onCancel={() => setReopeningCrId(null)}
                  onConfirm={(reason) => {
                    void onReopenCr(cr, reason).then(() => setReopeningCrId(null));
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Khung ảnh tái dùng ArtworkCanvas + khoanh vùng + popover xác minh tại chỗ */}
      <div className='overflow-x-auto bg-stone-100/70'>
        {!activated ? (
          <div className='flex h-72 items-center justify-center text-xs text-stone-500'>
            {t('scrollReview.page.loadingArtwork')}
          </div>
        ) : (
          <ArtworkCanvas
            currentUrl={displayUrl}
            currentCaption={caption}
            zoom={zoom}
            canDraw={visualState === 'pending' && canDraw && Boolean(displayUrl)}
            regions={canvasRegions}
            activeRegionId={activeRegionId}
            onSelectRegion={handleRegionClick}
            onDrawn={(box) => {
              onActivate();
              onDrawn(box, arts.panels, currentAssetId);
            }}
            emptyText={t('scrollReview.page.noArtwork')}
            overlay={
              <>
                {panelHighlightOverlay}
                {verifyPopover}
              </>
            }
          />
        )}
      </div>

      {visualState === 'pending' && canDraw && displayUrl && (
        <div className='border-t border-stone-100 bg-white px-4 py-1.5 text-xs text-stone-500'>
          {t('scrollReview.page.drawHint')}
        </div>
      )}

      {aiGraphPanelId && (
        <AiVersionGraphModal
          isOpen={true}
          onClose={() => setAiGraphPanelId(null)}
          seriesId={seriesId}
          chapterId={chapterId}
          panelId={aiGraphPanelId}
          panelLabel={panelChoices.find((p) => p.id === aiGraphPanelId)?.label ?? pageLabel}
          panels={panelChoices}
          onSelectPanel={setAiGraphPanelId}
          nameById={memberNameRecord}
          canClearAiMarks={true}
        />
      )}
    </section>
  );
};
