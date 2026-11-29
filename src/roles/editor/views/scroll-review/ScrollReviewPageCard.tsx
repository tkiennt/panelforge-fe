import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RotateCcw,
  Type,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { elementService } from '@/services/element.service';
import { buildPageComposite, selectTextElements } from '@/shared/utils/compositePageRenderer';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { Badge, StatusBadge } from '@/shared/ui';
import { ArtworkCanvas } from '../artwork-review/ArtworkCanvas';
import { parseRegion, type Box, type CanvasRegion } from '../artwork-review/artworkModel';
import { useSubmissionArtworks } from '../artwork-review/useSubmissionArtworks';
import { crStatus } from '@/shared/features/script-review/reviewModel';
import type {
  ChangeRequestDto,
  PanelDto,
  StageTaskDto,
  StageTaskLotDto,
  SubmissionDto,
} from '@/types';
import {
  isLetteringStage,
  toSubmissionDtos,
  toSyntheticAssignment,
  type ScrollReviewMode,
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

const STAGE_DOT_CLASS: Record<string, string> = {
  Submitted: 'bg-amber-500',
  UnderReview: 'bg-amber-600',
  Approved: 'bg-emerald-500',
  ReworkRequired: 'bg-rose-500',
  InProgress: 'bg-blue-500',
  Assigned: 'bg-sky-500',
};

export interface ScrollReviewPageCardProps {
  chapterId: string;
  seriesId: string;
  pageId: string;
  pageNumber: number;
  mode: ScrollReviewMode;
  stages: ScrollStageInfo[];
  modeStages: ScrollStageInfo[];
  pageTasks: StageTaskDto[];
  selectedTask: StageTaskDto | null;
  lotsById: Map<string, StageTaskLotDto>;
  memberNames: Map<string, string>;
  changeRequests: ChangeRequestDto[];
  drafts: ScrollDraftItem[];
  zoom: number;
  isActive: boolean;
  activeRegionId: string | null;
  canDraw: boolean;
  verifyBusyId: string | null;
  classicReviewUrl: string | null;
  onActivate: () => void;
  onSelectStage: (stageId: string) => void;
  onSelectRegion: (regionId: string) => void;
  onDrawn: (box: Box, panels: PanelDto[], currentAssetId: string | null) => void;
  onVerifyCr: (cr: ChangeRequestDto) => Promise<void>;
  onReopenCr: (cr: ChangeRequestDto, reason: string) => Promise<void>;
  onLoadedMeta: (meta: PageCardLoadedMeta) => void;
  registerCardRef: (el: HTMLElement | null) => void;
  /** Slot bổ sung trên header thẻ trang (dùng cho TASK-386: nút So sánh lần nộp). */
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
  mode,
  stages,
  modeStages,
  pageTasks,
  selectedTask,
  lotsById,
  memberNames,
  changeRequests,
  drafts,
  zoom,
  isActive,
  activeRegionId,
  canDraw,
  verifyBusyId,
  classicReviewUrl,
  onActivate,
  onSelectStage,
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
  const [activated, setActivated] = useState(isActive);
  const [submissions, setSubmissions] = useState<SubmissionDto[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [finalOverlayUrl, setFinalOverlayUrl] = useState<string | null>(null);
  const [hasLetteringOverlay, setHasLetteringOverlay] = useState(false);

  // State cho popover xác minh tại chỗ (Ý 3)
  const [focusedVerifyId, setFocusedVerifyId] = useState<string | null>(null);
  const [dismissedVerify, setDismissedVerify] = useState(false);
  const [reopeningCrId, setReopeningCrId] = useState<string | null>(null);

  useEffect(() => {
    if (isActive) setActivated(true);
  }, [isActive]);

  useEffect(() => {
    const node = cardRef.current;
    if (!node || activated) return;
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
  }, [activated]);

  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);
  const selectedStage = selectedTask ? stageById.get(selectedTask.pipelineStageId) : undefined;
  const selectedLot = selectedTask?.lotId ? lotsById.get(selectedTask.lotId) : undefined;
  const pageLabel = t('scrollReview.page.pageNumber', { number: pageNumber });

  // Nạp submissions cho ô đang chọn khi thẻ trang gần khung nhìn
  const taskId = selectedTask?.id ?? null;
  const taskAttemptKey = `${taskId ?? ''}:${selectedTask?.attemptCount ?? 0}:${selectedTask?.status ?? ''}`;
  useEffect(() => {
    if (!activated || !taskId) {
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
  }, [activated, chapterId, taskId, taskAttemptKey]);

  const syntheticAssignment = useMemo(
    () =>
      selectedTask
        ? toSyntheticAssignment(
            seriesId,
            chapterId,
            selectedTask,
            selectedStage,
            selectedLot,
            pageLabel,
          )
        : null,
    [seriesId, chapterId, selectedTask, selectedStage, selectedLot, pageLabel],
  );

  const arts = useSubmissionArtworks(
    chapterId,
    activated ? syntheticAssignment : null,
    submissions,
  );

  const baseCurrentUrl = arts.currentId ? arts.urls[arts.currentId] : undefined;
  const currentAssetId =
    arts.currentId && !arts.currentId.startsWith('composite-sub-') ? arts.currentId : null;

  // Báo panels + submissions lên component cha để tính giao cắt panel & mở so sánh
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

  // Chế độ 'Duyệt sau cùng': nếu đang xem ô vẽ (Track A) và trang có lớp chữ Lettering, ghép lớp chữ lên ảnh cuối
  useEffect(() => {
    if (!activated || mode !== 'final' || !baseCurrentUrl || isLetteringStage(selectedStage)) {
      setFinalOverlayUrl(null);
      setHasLetteringOverlay(false);
      return;
    }
    let alive = true;
    elementService
      .getPageSnapshot(pageId, false)
      .then(async (snapshot) => {
        if (!alive) return;
        const textEls = selectTextElements(snapshot?.elements ?? []);
        if (textEls.length === 0) {
          setFinalOverlayUrl(null);
          setHasLetteringOverlay(false);
          return;
        }
        const syntheticWholeRef = {
          id: '__final_base__',
          assetId: '__final_base__',
          chapterId,
          pageId,
          pipelineStageId: selectedStage?.id ?? '',
          versionNumber: 1,
          fileName: 'final.png',
          contentType: 'image/png',
          sizeBytes: 0,
          sha256: '',
          reused: false,
          uploadedByUserId: '',
          createdAt: new Date().toISOString(),
        };
        const { dataUrl } = await buildPageComposite({
          panels: arts.panels,
          artworks: [syntheticWholeRef],
          elements: textEls,
          drawText: true,
          getAccessUrl: async () => baseCurrentUrl,
        });
        if (!alive) return;
        if (dataUrl) {
          setFinalOverlayUrl(dataUrl);
          setHasLetteringOverlay(true);
        } else {
          setFinalOverlayUrl(null);
          setHasLetteringOverlay(false);
        }
      })
      .catch(() => {
        if (alive) {
          setFinalOverlayUrl(null);
          setHasLetteringOverlay(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [activated, mode, baseCurrentUrl, selectedStage, pageId, chapterId, arts.panels]);

  const displayUrl = finalOverlayUrl || baseCurrentUrl;

  const resolvedCrs = useMemo(
    () => changeRequests.filter((cr) => crStatus(cr.status) === 'Resolved'),
    [changeRequests],
  );

  // Vẽ mọi vùng CR (Resolved nổi bật đè lên ảnh mới để xác minh tại chỗ, kèm Open/Verified) + vùng nháp mới khoanh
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

  // Chọn vùng Resolved đang mở popover tại chỗ
  const activeVerifyTarget = useMemo(() => {
    if (dismissedVerify || resolvedWithBox.length === 0) return null;
    if (focusedVerifyId && resolvedBoxById.has(focusedVerifyId)) {
      return resolvedBoxById.get(focusedVerifyId) ?? null;
    }
    return resolvedWithBox[0] ?? null;
  }, [dismissedVerify, focusedVerifyId, resolvedBoxById, resolvedWithBox]);

  useEffect(() => {
    if (resolvedWithBox.length > 0 && dismissedVerify && focusedVerifyId) {
      if (resolvedBoxById.has(focusedVerifyId)) setDismissedVerify(false);
    }
  }, [resolvedWithBox.length, dismissedVerify, focusedVerifyId, resolvedBoxById]);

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

  const caption = useMemo(() => {
    if (!displayUrl && (arts.loading || subsLoading)) return t('scrollReview.page.loadingArtwork');
    if (!displayUrl) return '';
    if (mode === 'final' && (hasLetteringOverlay || isLetteringStage(selectedStage))) {
      return t('scrollReview.page.finalCompositeCaption');
    }
    if (mode === 'pencil' && latestAttempt > 0) {
      return t('scrollReview.page.pencilCaption', { attempt: latestAttempt });
    }
    return latestAttempt > 0
      ? `${selectedStage?.name ?? ''} · ${t('scrollReview.page.attempt', { attempt: latestAttempt })}`
      : (selectedStage?.name ?? '');
  }, [
    displayUrl,
    arts.loading,
    subsLoading,
    mode,
    hasLetteringOverlay,
    selectedStage,
    latestAttempt,
    t,
  ]);

  const verifyPopover = activeVerifyTarget ? (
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

  return (
    <section
      ref={(el) => {
        cardRef.current = el;
        registerCardRef(el);
      }}
      data-page-id={pageId}
      data-testid={`scroll-page-card-${pageNumber}`}
      onClick={onActivate}
      className={`overflow-hidden rounded-xl border bg-white shadow-xs transition-colors ${
        isActive ? 'border-orange-400 ring-2 ring-orange-200/70' : 'border-stone-200/80'
      }`}
    >
      {/* Header thẻ trang theo DESIGN_RULES 4.8 (head-wash + head-line) */}
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-head-line bg-head-wash px-4 py-2.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='text-sm font-bold text-stone-900'>{pageLabel}</h2>
          {selectedStage && <Badge tone='neutral'>{selectedStage.name}</Badge>}
          {selectedTask ? (
            <StatusBadge kind='stageTask' status={selectedTask.status} />
          ) : (
            <Badge tone='neutral'>{t('scrollReview.page.noSubmission')}</Badge>
          )}
          {latestAttempt > 0 && (
            <span className='font-mono text-xs text-stone-600'>
              {t('scrollReview.page.attempt', { attempt: latestAttempt })}
            </span>
          )}
          {hasLetteringOverlay && (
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
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          {assigneeName && (
            <span className='text-xs text-stone-600'>
              {t('scrollReview.page.assignee', { name: assigneeName })}
            </span>
          )}
          {selectedTask &&
            syntheticAssignment &&
            renderHeaderAction?.({
              task: selectedTask,
              submissions,
              assignment: syntheticAssignment,
            })}
          {classicReviewUrl && (
            <Link
              to={classicReviewUrl}
              onClick={(e) => e.stopPropagation()}
              className='inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100'
            >
              <span>{t('scrollReview.page.openClassicReview')}</span>
              <ExternalLink className='h-3 w-3' aria-hidden='true' />
            </Link>
          )}
        </div>
      </div>

      {/* Bộ chọn công đoạn riêng của trang ở chế độ 'Duyệt sau cùng' (không gộp duyệt) */}
      {mode === 'final' && modeStages.length > 1 && (
        <div
          className='flex flex-wrap items-center gap-1.5 border-b border-stone-100 bg-white px-4 py-2'
          onClick={(e) => e.stopPropagation()}
        >
          <span className='text-xs font-semibold text-stone-500'>
            {t('scrollReview.page.stageLabel')}:
          </span>
          {modeStages.map((stg) => {
            const task = pageTasks.find(
              (item) => item.pipelineStageId === stg.id && item.status !== 'Cancelled',
            );
            const active = selectedTask?.pipelineStageId === stg.id;
            const dotClass = task
              ? (STAGE_DOT_CLASS[String(task.status)] ?? 'bg-stone-400')
              : 'bg-stone-300';
            return (
              <button
                key={stg.id}
                type='button'
                disabled={!task}
                onClick={() => {
                  onActivate();
                  onSelectStage(stg.id);
                }}
                aria-pressed={active}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? 'border-orange-300 bg-orange-50 text-orange-800'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden='true' />
                <span>{stg.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Yêu cầu sửa Resolved không có vùng khoanh: hiện nút Đạt / Chưa đạt ngay đầu trang */}
      {resolvedWithoutBox.length > 0 && (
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
            canDraw={canDraw && Boolean(displayUrl)}
            regions={canvasRegions}
            activeRegionId={activeRegionId}
            onSelectRegion={handleRegionClick}
            onDrawn={(box) => {
              onActivate();
              onDrawn(box, arts.panels, currentAssetId);
            }}
            emptyText={t('scrollReview.page.noArtwork')}
            overlay={verifyPopover}
          />
        )}
      </div>

      {canDraw && displayUrl && (
        <div className='border-t border-stone-100 bg-white px-4 py-1.5 text-xs text-stone-500'>
          {t('scrollReview.page.drawHint')}
        </div>
      )}
    </section>
  );
};
