import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Paintbrush, RefreshCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { Alert, Button, Drawer, EmptyState, Skeleton, Spinner, Textarea } from '@/shared/ui';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { downloadBlob } from '@/services/admin.service';
import {
  AiImageApiError,
  aiImageDraftsService,
  isActiveDraftStatus,
  type AiImageDraftDto,
  type AiPageEstimateDto,
} from '@/services/aiImageDrafts.service';
import {
  formatAiTokenCount,
  mapApiErrorToMessages,
  mapEstimateBlock,
  sortPageDraftsNewestFirst,
  type AiPageCtaKind,
  type AiPageMessageContext,
  type MappedAiPageMessage,
} from './artistAiPageMessages';
import { AiPageMessageAlert, ArtistAiPageDraftCard } from './ArtistAiPageDraftCard';
import {
  ArtistAiPatchActionForm,
  ArtistAiPatchHeader,
  type ArtistAiPatchTarget,
} from './ArtistAiPatchPanelSection';

const DEFAULT_POLL_MS = 3000;
const INSTRUCTION_MAX_LENGTH = 500;
const DRAWER_LEVEL_CTAS = new Set<AiPageCtaKind>([
  'uploadManual',
  'drawManual',
  'editLayout',
  'editInstruction',
  'reloadChangeRequests',
]);

export interface ArtistAiPageDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  chapterId: string;
  pageId: string;
  pageNumber?: number | null;
  pageWidthPx?: number | null;
  pageHeightPx?: number | null;
  stageId: string;
  stageLabel: string;
  panels: readonly PanelDto[];
  pollIntervalMs?: number;
  hasUnsavedManualArtwork?: boolean;
  patchTarget?: ArtistAiPatchTarget | null;
  onSwitchToPageMode?: () => void;
  onReloadChangeRequests?: () => void;
  onSelectPanel: (panelId: string) => void;
  onUploadManualPage: () => void;
  onOpenLayoutEditor?: () => void;
  onPreviewImage: (preview: { imageUrl: string; title: string }) => void;
  onDraftUsed?: (pageId: string, asset: AssetReferenceDto) => Promise<void> | void;
}

export const ArtistAiPageDrawer: React.FC<ArtistAiPageDrawerProps> = ({
  isOpen,
  onClose,
  seriesId,
  chapterId,
  pageId,
  pageNumber,
  pageWidthPx,
  pageHeightPx,
  stageId,
  stageLabel,
  panels,
  pollIntervalMs = DEFAULT_POLL_MS,
  hasUnsavedManualArtwork = false,
  patchTarget = null,
  onSwitchToPageMode,
  onReloadChangeRequests,
  onSelectPanel,
  onUploadManualPage,
  onOpenLayoutEditor,
  onPreviewImage,
  onDraftUsed,
}) => {
  const { t, lang } = useTranslation('artist');
  const confirm = useConfirm();
  const instructionId = useId();
  const instructionRef = useRef<HTMLTextAreaElement | null>(null);

  const [estimate, setEstimate] = useState<AiPageEstimateDto | null>(null);
  const [drafts, setDrafts] = useState<AiImageDraftDto[]>([]);
  const [instruction, setInstruction] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitErrors, setSubmitErrors] = useState<MappedAiPageMessage[]>([]);
  const [useSuccessMessage, setUseSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [usingDraftId, setUsingDraftId] = useState<string | null>(null);
  const [downloadingDraftId, setDownloadingDraftId] = useState<string | null>(null);
  const [regeneratingDraftId, setRegeneratingDraftId] = useState<string | null>(null);
  const [discardingDraftId, setDiscardingDraftId] = useState<string | null>(null);

  const isPatchMode = Boolean(patchTarget);
  const patchChangeRequestId = patchTarget?.changeRequestId ?? null;
  const patchPanelId = patchTarget?.panelId ?? null;
  const patchPanelNumberHint = patchTarget?.panelNumber ?? null;

  const contextKey = `${chapterId}:${pageId}:${stageId}:${
    patchChangeRequestId && patchPanelId ? `patch:${patchChangeRequestId}:${patchPanelId}` : 'page'
  }`;
  const activeContextRef = useRef(contextKey);
  activeContextRef.current = contextKey;
  const loadSeqRef = useRef(0);
  const draftsRef = useRef<AiImageDraftDto[]>([]);
  const submittingRef = useRef(false);
  const usingIdRef = useRef<string | null>(null);
  const downloadingIdRef = useRef<string | null>(null);
  const regeneratingIdRef = useRef<string | null>(null);
  const discardingIdRef = useRef<string | null>(null);

  const isDraftBusy = (draftId: string) =>
    usingIdRef.current === draftId ||
    downloadingIdRef.current === draftId ||
    regeneratingIdRef.current === draftId ||
    discardingIdRef.current === draftId;

  const setDraftsSynced = useCallback((next: AiImageDraftDto[]) => {
    draftsRef.current = next;
    setDrafts(next);
  }, []);

  const panelNumberById = useMemo(() => {
    const map = new Map<string, number>();
    panels.forEach((panel, index) => {
      map.set(panel.id, panel.panelNumber || panel.readingOrder || index + 1);
    });
    if (patchPanelId && patchPanelNumberHint != null && !map.has(patchPanelId)) {
      map.set(patchPanelId, patchPanelNumberHint);
    }
    return map;
  }, [panels, patchPanelId, patchPanelNumberHint]);

  const messageContext = useMemo<AiPageMessageContext>(
    () => ({
      mode: isPatchMode ? 'patch' : 'page',
      pageNumber,
      stageLabel,
      triesUsed: estimate?.triesUsed ?? null,
      triesLimit: estimate?.triesLimit ?? null,
      reservedTokens: estimate?.reservedTokens ?? null,
      remainingTokens: estimate?.remainingTokens ?? null,
      panelNumberById,
      lang,
    }),
    [
      isPatchMode,
      pageNumber,
      stageLabel,
      estimate?.triesUsed,
      estimate?.triesLimit,
      estimate?.reservedTokens,
      estimate?.remainingTokens,
      panelNumberById,
      lang,
    ],
  );
  const messageContextRef = useRef(messageContext);
  messageContextRef.current = messageContext;

  const fetchEstimate = useCallback(() => {
    if (patchChangeRequestId && patchPanelId) {
      return aiImageDraftsService.getPatchEstimate(chapterId, pageId, {
        panelId: patchPanelId,
        changeRequestId: patchChangeRequestId,
      });
    }
    return aiImageDraftsService.getPageEstimate(chapterId, pageId, {
      stageId,
      kind: 'Page',
    });
  }, [chapterId, pageId, stageId, patchChangeRequestId, patchPanelId]);

  const refreshEstimate = useCallback(
    async (reqKey: string, seq: number) => {
      try {
        const nextEstimate = await fetchEstimate();
        if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
        setEstimate(nextEstimate);
      } catch {
        // Giữ ước tính hiện tại nếu làm mới nền thất bại
      }
    },
    [fetchEstimate],
  );

  const refreshDraftsAndEstimate = useCallback(
    async (reqKey: string, seq: number) => {
      const [estResult, listResult] = await Promise.allSettled([
        fetchEstimate(),
        aiImageDraftsService.listPageDrafts(chapterId, pageId, {
          stageId,
          includeDiscarded: false,
        }),
      ]);
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      if (estResult.status === 'fulfilled') {
        setEstimate(estResult.value);
      }
      if (listResult.status === 'fulfilled' && Array.isArray(listResult.value)) {
        setDraftsSynced(sortPageDraftsNewestFirst(listResult.value));
      }
    },
    [fetchEstimate, chapterId, pageId, stageId, setDraftsSynced],
  );

  const loadInitialData = useCallback(async () => {
    if (!chapterId || !pageId || !stageId) return;
    const reqKey = activeContextRef.current;
    const seq = ++loadSeqRef.current;

    submittingRef.current = false;
    usingIdRef.current = null;
    downloadingIdRef.current = null;
    regeneratingIdRef.current = null;
    discardingIdRef.current = null;
    setIsSubmitting(false);
    setUsingDraftId(null);
    setDownloadingDraftId(null);
    setRegeneratingDraftId(null);
    setDiscardingDraftId(null);
    setIsLoading(true);
    setLoadError(null);
    setSubmitErrors([]);
    setUseSuccessMessage(null);
    setInstruction('');
    setEstimate(null);
    setDraftsSynced([]);

    const [estResult, listResult] = await Promise.allSettled([
      fetchEstimate(),
      aiImageDraftsService.listPageDrafts(chapterId, pageId, { stageId, includeDiscarded: false }),
    ]);

    if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;

    if (estResult.status === 'fulfilled') {
      setEstimate(estResult.value);
    }
    if (listResult.status === 'fulfilled') {
      setDraftsSynced(sortPageDraftsNewestFirst(listResult.value));
    }

    if (estResult.status === 'rejected' || listResult.status === 'rejected') {
      const reason =
        estResult.status === 'rejected'
          ? estResult.reason
          : (listResult as PromiseRejectedResult).reason;
      const mapped = mapApiErrorToMessages(reason, messageContextRef.current);
      setLoadError(mapped[0]?.text || t('aiPage.loadErrorFallback'));
    }

    setIsLoading(false);
  }, [fetchEstimate, chapterId, pageId, stageId, setDraftsSynced, t]);

  useEffect(() => {
    if (!isOpen) {
      loadSeqRef.current += 1;
      return;
    }
    void loadInitialData();
  }, [isOpen, loadInitialData]);

  const hasActiveDrafts = useMemo(
    () => drafts.some((draft) => isActiveDraftStatus(draft.status)),
    [drafts],
  );

  useEffect(() => {
    if (!isOpen || !hasActiveDrafts || !chapterId || !pageId || !stageId) return;

    const reqKey = contextKey;
    const seq = loadSeqRef.current;
    let cancelled = false;
    let inFlight = false;

    const pollOnce = () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      const prevActiveIds = new Set(
        draftsRef.current.filter((d) => isActiveDraftStatus(d.status)).map((d) => d.id),
      );
      aiImageDraftsService
        .listPageDrafts(chapterId, pageId, { stageId, includeDiscarded: false })
        .then((fresh) => {
          if (cancelled || activeContextRef.current !== reqKey || loadSeqRef.current !== seq) {
            return;
          }
          const sorted = sortPageDraftsNewestFirst(fresh);
          const stillActiveIds = new Set(
            sorted.filter((d) => isActiveDraftStatus(d.status)).map((d) => d.id),
          );
          setDraftsSynced(sorted);
          const finishedAny = [...prevActiveIds].some((id) => !stillActiveIds.has(id));
          if (finishedAny) {
            void refreshEstimate(reqKey, seq);
          }
        })
        .catch(() => {
          // Bỏ qua lỗi tạm thời trong lúc hỏi lại định kỳ
        })
        .finally(() => {
          inFlight = false;
        });
    };

    const timerId = window.setInterval(pollOnce, pollIntervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [
    isOpen,
    hasActiveDrafts,
    contextKey,
    chapterId,
    pageId,
    stageId,
    pollIntervalMs,
    refreshEstimate,
    setDraftsSynced,
  ]);

  const visibleDrafts = useMemo(() => {
    if (!patchChangeRequestId) return drafts;
    return drafts.filter(
      (draft) => draft.kind === 'Patch' && draft.changeRequestId === patchChangeRequestId,
    );
  }, [drafts, patchChangeRequestId]);

  const activePatchDraft = useMemo(
    () =>
      drafts.find((draft) => draft.kind === 'Patch' && isActiveDraftStatus(draft.status)) ?? null,
    [drafts],
  );

  const activePatchNotice = useMemo(() => {
    if (!activePatchDraft) return null;
    const statusLabel = t(`aiPage.status.${activePatchDraft.status}`);
    const statusText =
      activePatchDraft.status === 'Queued' && activePatchDraft.queuePosition != null
        ? `${statusLabel} (${t('aiPage.queuePosition', { position: activePatchDraft.queuePosition })})`
        : statusLabel;
    const targetPanelId = activePatchDraft.patchPanelId ?? activePatchDraft.panelId ?? '';
    const activePanelNum =
      (targetPanelId ? panelNumberById.get(targetPanelId) : undefined) ??
      (activePatchDraft.changeRequestId === patchChangeRequestId ? patchPanelNumberHint : null);

    if (isPatchMode && activePatchDraft.changeRequestId !== patchChangeRequestId) {
      return activePanelNum != null
        ? t('aiPage.patch.activeLockOtherCrWithPanel', {
            panel: activePanelNum,
            status: statusText,
          })
        : t('aiPage.patch.activeLockOtherCrGeneric', { status: statusText });
    }

    const visibleIndex = visibleDrafts.findIndex((d) => d.id === activePatchDraft.id);
    const draftNum = visibleIndex >= 0 ? visibleDrafts.length - visibleIndex : null;
    if (draftNum != null && activePanelNum != null) {
      return t('aiPage.patch.activeLockWithPanel', {
        draft: draftNum,
        panel: activePanelNum,
        status: statusText,
      });
    }
    if (draftNum != null) {
      return t('aiPage.patch.activeLockGeneric', {
        draft: draftNum,
        status: statusText,
      });
    }
    return activePanelNum != null
      ? t('aiPage.patch.activeLockOtherCrWithPanel', {
          panel: activePanelNum,
          status: statusText,
        })
      : t('aiPage.patch.activeLockOtherCrGeneric', { status: statusText });
  }, [
    activePatchDraft,
    isPatchMode,
    panelNumberById,
    patchChangeRequestId,
    patchPanelNumberHint,
    t,
    visibleDrafts,
  ]);

  const focusMainInstruction = useCallback((prefill?: string) => {
    if (prefill !== undefined) {
      setInstruction(prefill.slice(0, INSTRUCTION_MAX_LENGTH));
    }
    instructionRef.current?.focus();
  }, []);

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || !estimate?.canGenerate || Boolean(activePatchDraft) || isLoading) {
      return;
    }
    const reqKey = activeContextRef.current;
    const seq = loadSeqRef.current;
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitErrors([]);
    setUseSuccessMessage(null);
    try {
      const created =
        patchChangeRequestId && patchPanelId
          ? await aiImageDraftsService.createPatchDraft(chapterId, pageId, {
              changeRequestId: patchChangeRequestId,
              panelId: patchPanelId,
            })
          : await aiImageDraftsService.createPageDraft(chapterId, pageId, {
              stageId,
              instruction: instruction.trim() || undefined,
            });
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      const merged = sortPageDraftsNewestFirst([
        created,
        ...draftsRef.current.filter((d) => d.id !== created.id),
      ]);
      setDraftsSynced(merged);
      setInstruction('');
      void refreshEstimate(reqKey, seq);
    } catch (err) {
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      setSubmitErrors(mapApiErrorToMessages(err, messageContextRef.current));
      void refreshEstimate(reqKey, seq);
    } finally {
      if (activeContextRef.current === reqKey && loadSeqRef.current === seq) {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  const handleRegenerate = async (draftId: string, nextInstruction: string): Promise<boolean> => {
    if (
      regeneratingIdRef.current ||
      isDraftBusy(draftId) ||
      !estimate?.canGenerate ||
      Boolean(activePatchDraft) ||
      isLoading
    ) {
      return false;
    }
    const reqKey = activeContextRef.current;
    const seq = loadSeqRef.current;
    regeneratingIdRef.current = draftId;
    setRegeneratingDraftId(draftId);
    setSubmitErrors([]);
    setUseSuccessMessage(null);
    try {
      // Bản vẽ cả trang luôn dựng lại trên toàn trang; không gửi editedPrompt hay useParentAsReference.
      // Truyền allowEmptyInstruction để khi Artist xoá trống lời dặn, Backend ghi đè thành rỗng thay vì giữ lại lời dặn cũ.
      const regenerated = await aiImageDraftsService.regenerateDraft(
        seriesId,
        draftId,
        nextInstruction,
        { allowEmptyInstruction: true },
      );
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return false;
      const merged = sortPageDraftsNewestFirst([
        regenerated,
        ...draftsRef.current.filter((d) => d.id !== regenerated.id),
      ]);
      setDraftsSynced(merged);
      void refreshEstimate(reqKey, seq);
      return true;
    } catch (err) {
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return false;
      setSubmitErrors(mapApiErrorToMessages(err, messageContext));
      void refreshEstimate(reqKey, seq);
      return false;
    } finally {
      if (activeContextRef.current === reqKey && loadSeqRef.current === seq) {
        regeneratingIdRef.current = null;
        setRegeneratingDraftId(null);
      }
    }
  };

  const handleDiscard = async (draftId: string) => {
    if (discardingIdRef.current || isDraftBusy(draftId)) return;
    const reqKey = activeContextRef.current;
    const seq = loadSeqRef.current;
    discardingIdRef.current = draftId;
    setDiscardingDraftId(draftId);
    setSubmitErrors([]);
    setUseSuccessMessage(null);
    try {
      await aiImageDraftsService.discardDraft(seriesId, draftId);
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      setDraftsSynced(draftsRef.current.filter((d) => d.id !== draftId));
      void refreshEstimate(reqKey, seq);
    } catch (err) {
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      setSubmitErrors(mapApiErrorToMessages(err, messageContextRef.current));
    } finally {
      if (activeContextRef.current === reqKey && loadSeqRef.current === seq) {
        discardingIdRef.current = null;
        setDiscardingDraftId(null);
      }
    }
  };

  const handleUse = async (draft: AiImageDraftDto) => {
    if (usingIdRef.current || isDraftBusy(draft.id)) return;
    if (
      draft.status !== 'Ready' ||
      (draft.checkResult?.blockingErrors?.length ?? 0) > 0 ||
      draft.inputIsCurrent === false
    ) {
      return;
    }

    const reqKey = activeContextRef.current;
    const seq = loadSeqRef.current;
    const reqPageId = pageId;
    const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const restoreTriggerFocus = () => {
      if (triggerEl && triggerEl.isConnected && !triggerEl.hasAttribute('disabled')) {
        triggerEl.focus();
      }
    };

    usingIdRef.current = draft.id;
    try {
      if (hasUnsavedManualArtwork) {
        const confirmedReplace = await confirm({
          title: t('aiPage.confirmReplaceUnsavedTitle'),
          description: t('aiPage.confirmReplaceUnsavedDesc'),
          confirmLabel: t('aiPage.confirmReplaceUnsavedConfirm'),
          cancelLabel: t('aiPage.cancelBtn'),
          variant: 'warning',
        });
        if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
        if (!confirmedReplace) {
          restoreTriggerFocus();
          return;
        }
      }

      let acceptOutdatedContent = false;
      if (draft.contentChanged === true) {
        const confirmedOutdated = await confirm({
          title: t('aiPage.confirmOutdatedContentTitle'),
          description: t('aiPage.confirmOutdatedContentDesc'),
          confirmLabel: t('aiPage.confirmOutdatedContentConfirm'),
          cancelLabel: t('aiPage.cancelBtn'),
          variant: 'warning',
        });
        if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
        if (!confirmedOutdated) {
          restoreTriggerFocus();
          return;
        }
        acceptOutdatedContent = true;
      }

      setUsingDraftId(draft.id);
      setSubmitErrors([]);
      setUseSuccessMessage(null);

      let createdAsset: AssetReferenceDto;
      try {
        createdAsset = await aiImageDraftsService.useDraft(
          seriesId,
          draft.id,
          acceptOutdatedContent ? { acceptOutdatedContent: true } : undefined,
        );
      } catch (innerErr) {
        if (
          innerErr instanceof AiImageApiError &&
          innerErr.status === 409 &&
          innerErr.code === 'AI_DRAFT_OUTDATED' &&
          !acceptOutdatedContent
        ) {
          if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
          setUsingDraftId(null);
          const confirmedStale = await confirm({
            title: t('aiPage.confirmOutdatedContentTitle'),
            description: innerErr.message || t('aiPage.confirmOutdatedContentDesc'),
            confirmLabel: t('aiPage.confirmOutdatedContentConfirm'),
            cancelLabel: t('aiPage.cancelBtn'),
            variant: 'warning',
          });
          if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
          if (!confirmedStale) {
            queueMicrotask(restoreTriggerFocus);
            window.setTimeout(restoreTriggerFocus, 0);
            return;
          }
          setUsingDraftId(draft.id);
          createdAsset = await aiImageDraftsService.useDraft(seriesId, draft.id, {
            acceptOutdatedContent: true,
          });
        } else {
          throw innerErr;
        }
      }

      const notifyDesk = () => {
        try {
          Promise.resolve(onDraftUsed?.(reqPageId, createdAsset)).catch(() => {});
        } catch {
          // Lỗi làm mới bàn vẽ không biến thao tác Dùng thành thất bại
        }
      };

      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) {
        notifyDesk();
        return;
      }

      setDraftsSynced(
        draftsRef.current.map((item) =>
          item.id === draft.id
            ? { ...item, status: 'Used', usedAssetReferenceId: createdAsset.id }
            : item,
        ),
      );
      const isPatchOutcome = isPatchMode || draft.kind === 'Patch';
      setUseSuccessMessage(
        createdAsset.versionNumber != null
          ? t(
              isPatchOutcome
                ? 'aiPage.patch.useSuccessWithVersion'
                : 'aiPage.useSuccessWithVersion',
              { version: createdAsset.versionNumber },
            )
          : t(isPatchOutcome ? 'aiPage.patch.useSuccess' : 'aiPage.useSuccess'),
      );
      notifyDesk();
      void refreshDraftsAndEstimate(reqKey, seq);
    } catch (err) {
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      setSubmitErrors(mapApiErrorToMessages(err, messageContextRef.current, draft));
      if (err instanceof AiImageApiError && err.status === 409) {
        void refreshDraftsAndEstimate(reqKey, seq);
      }
    } finally {
      if (activeContextRef.current === reqKey && loadSeqRef.current === seq) {
        usingIdRef.current = null;
        setUsingDraftId(null);
      }
    }
  };

  const handleDownload = async (draft: AiImageDraftDto, draftNumber: number) => {
    if (downloadingIdRef.current || isDraftBusy(draft.id)) return;
    if ((draft.status !== 'Ready' && draft.status !== 'Used') || draft.inputIsCurrent === false) {
      return;
    }

    const reqKey = activeContextRef.current;
    const seq = loadSeqRef.current;
    const reqPageNumber = pageNumber;
    const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const restoreTriggerFocus = () => {
      if (triggerEl && triggerEl.isConnected && !triggerEl.hasAttribute('disabled')) {
        triggerEl.focus();
      }
    };

    downloadingIdRef.current = draft.id;
    try {
      const confirmedDownload = await confirm({
        title: t('aiPage.confirmDownloadTitle'),
        description: t('aiPage.confirmDownloadDesc'),
        confirmLabel: t('aiPage.confirmDownloadConfirm'),
        cancelLabel: t('aiPage.cancelBtn'),
        variant: 'warning',
      });
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      if (!confirmedDownload) {
        restoreTriggerFocus();
        return;
      }

      setDownloadingDraftId(draft.id);
      setSubmitErrors([]);
      setUseSuccessMessage(null);

      const { blob, fileName } = await aiImageDraftsService.downloadDraft(seriesId, draft.id, {
        pageNumber: reqPageNumber,
        draftNumber,
      });
      // Đã xác nhận và Backend đã ghi lượt tải: luôn lưu file về máy dù người dùng đã đổi trang hoặc đóng ngăn.
      downloadBlob(blob, fileName);
    } catch (err) {
      if (activeContextRef.current !== reqKey || loadSeqRef.current !== seq) return;
      setSubmitErrors(mapApiErrorToMessages(err, messageContextRef.current, draft));
      if (err instanceof AiImageApiError && err.status === 409) {
        void refreshDraftsAndEstimate(reqKey, seq);
      }
    } finally {
      if (activeContextRef.current === reqKey && loadSeqRef.current === seq) {
        downloadingIdRef.current = null;
        setDownloadingDraftId(null);
      }
    }
  };

  const mappedEstimateReasons = useMemo(
    () => (estimate?.reasons ?? []).map((reason) => mapEstimateBlock(reason, messageContext)),
    [estimate?.reasons, messageContext],
  );

  const isGenerateBlocked = !estimate?.canGenerate || Boolean(activePatchDraft) || isLoading;
  const regenerateBlockedReason = useMemo(() => {
    if (!isGenerateBlocked || isLoading) return null;
    if (activePatchNotice) return activePatchNotice;
    if (mappedEstimateReasons.length === 1) return mappedEstimateReasons[0].text;
    return t(isPatchMode ? 'aiPage.patch.blockedGenerateHint' : 'aiPage.blockedGenerateHint');
  }, [isGenerateBlocked, isLoading, activePatchNotice, mappedEstimateReasons, isPatchMode, t]);

  const triggerMappedCta = (cta: AiPageCtaKind) => {
    if (cta === 'uploadManual' || cta === 'drawManual') {
      onUploadManualPage();
    } else if (cta === 'editLayout') {
      onOpenLayoutEditor?.();
    } else if (cta === 'editInstruction') {
      focusMainInstruction();
    } else if (cta === 'reloadChangeRequests') {
      onReloadChangeRequests?.();
    }
  };

  const renderMappedMessage = (item: MappedAiPageMessage, key: string, testId?: string) => (
    <AiPageMessageAlert
      key={key}
      mapped={item}
      availableCtas={item.ctas.filter(
        (cta) =>
          DRAWER_LEVEL_CTAS.has(cta) &&
          (cta !== 'editLayout' || Boolean(onOpenLayoutEditor)) &&
          (cta !== 'reloadChangeRequests' || Boolean(onReloadChangeRequests)),
      )}
      panelTestIdPrefix='ai-page-reason-panel'
      testId={testId}
      onSelectPanel={onSelectPanel}
      onTriggerCta={triggerMappedCta}
    />
  );

  const resolvedPatchPanelNumber = patchPanelId
    ? (panelNumberById.get(patchPanelId) ?? patchPanelNumberHint)
    : patchPanelNumberHint;

  const drawerTitle = isPatchMode
    ? resolvedPatchPanelNumber != null && pageNumber != null
      ? t('aiPage.patch.drawerTitle', { panel: resolvedPatchPanelNumber, page: pageNumber })
      : pageNumber != null
        ? t('aiPage.patch.drawerTitleNoPanel', { page: pageNumber })
        : resolvedPatchPanelNumber != null
          ? t('aiPage.patch.drawerTitleNoPage', { panel: resolvedPatchPanelNumber })
          : t('aiPage.patch.drawerTitleFallback')
    : pageNumber != null
      ? t('aiPage.drawerTitle', { page: pageNumber })
      : t('aiPage.drawerTitleFallback');

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      placement='right'
      size='lg'
      closeLabel={t('aiPage.closeDrawer')}
      title={drawerTitle}
      data-testid='artist-ai-page-drawer'
    >
      <div className='space-y-4 p-4 [&_button]:rounded-none max-md:[&_button]:min-h-10'>
        {patchTarget && (
          <ArtistAiPatchHeader patchTarget={patchTarget} onSwitchToPageMode={onSwitchToPageMode} />
        )}

        {isLoading && (
          <div className='space-y-3' data-testid='ai-page-loading'>
            <div className='flex items-center gap-2 text-xs text-studio-ink-muted'>
              <Spinner size='sm' />
              <span>{t('aiPage.loading')}</span>
            </div>
            <Skeleton className='h-20 w-full' />
            <Skeleton className='h-28 w-full' />
          </div>
        )}

        {!isLoading && loadError && (
          <Alert
            tone='danger'
            data-testid='ai-page-load-error'
            action={
              <Button
                size='sm'
                variant='secondary'
                onClick={() => void loadInitialData()}
                leadingIcon={<RefreshCw className='size-3.5' aria-hidden='true' />}
                className='rounded-none'
              >
                {t('aiPage.retryLoadBtn')}
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}

        {!isLoading && estimate && (
          <>
            <section
              aria-label={stageLabel}
              className='grid grid-cols-1 gap-2 border-b border-studio-line-soft pb-3 sm:grid-cols-3'
              data-testid='ai-page-estimate-summary'
            >
              <div>
                <p className='text-xs text-studio-ink-subtle'>{t('aiPage.estimatedTokensLabel')}</p>
                <p
                  className='mt-0.5 text-sm font-bold text-studio-ink'
                  data-testid='ai-page-estimated-tokens'
                >
                  {t('aiPage.tokenAmount', {
                    count: formatAiTokenCount(estimate.estimatedTokens, lang),
                  })}
                </p>
              </div>
              <div>
                <p className='text-xs text-studio-ink-subtle'>{t('aiPage.remainingTokensLabel')}</p>
                <p
                  className='mt-0.5 text-sm font-bold text-studio-ink'
                  data-testid='ai-page-remaining-tokens'
                >
                  {estimate.remainingTokens == null
                    ? t('aiPage.unlimitedTokens')
                    : t('aiPage.tokenAmount', {
                        count: formatAiTokenCount(estimate.remainingTokens, lang),
                      })}
                </p>
              </div>
              <div>
                <p className='text-xs text-studio-ink-subtle'>
                  {isPatchMode ? t('aiPage.patch.triesLabel') : t('aiPage.triesLabel')}
                </p>
                <p
                  className='mt-0.5 text-sm font-bold text-studio-ink'
                  data-testid='ai-page-tries-usage'
                >
                  {t('aiPage.triesCount', {
                    used: estimate.triesUsed,
                    limit: estimate.triesLimit,
                  })}
                </p>
              </div>
            </section>

            {mappedEstimateReasons.length > 0 && (
              <section
                aria-label={t('aiPage.blockedSummaryLabel')}
                className='divide-y divide-studio-line-soft'
                data-testid='ai-page-blocking-reasons'
              >
                <h3 className='pb-2 text-xs font-bold text-studio-ink'>
                  {t('aiPage.blockedSummaryLabel')}
                </h3>
                {mappedEstimateReasons.map((item, idx) =>
                  renderMappedMessage(
                    item,
                    `reason-${item.code}-${idx}`,
                    `ai-page-reason-item-${idx}`,
                  ),
                )}
              </section>
            )}

            {isPatchMode ? (
              <ArtistAiPatchActionForm
                canGenerate={estimate.canGenerate}
                isSubmitting={isSubmitting}
                isLoading={isLoading}
                activePatchNotice={activePatchNotice}
                onSubmit={(e) => void handleGenerate(e)}
              />
            ) : (
              <form
                onSubmit={(e) => void handleGenerate(e)}
                className='space-y-3 border-y border-studio-line-soft py-3'
              >
                <div className='space-y-1.5'>
                  <label
                    htmlFor={instructionId}
                    className='block text-xs font-semibold text-studio-ink-muted'
                  >
                    {t('aiPage.instructionLabel')}
                  </label>
                  <Textarea
                    ref={instructionRef}
                    id={instructionId}
                    rows={3}
                    maxLength={INSTRUCTION_MAX_LENGTH}
                    value={instruction}
                    onChange={(e) =>
                      setInstruction(e.target.value.slice(0, INSTRUCTION_MAX_LENGTH))
                    }
                    placeholder={t('aiPage.instructionPlaceholder')}
                    data-testid='ai-page-instruction-input'
                    className='text-xs'
                  />
                  <div
                    className='text-right text-xs text-studio-ink-subtle'
                    data-testid='ai-page-instruction-counter'
                  >
                    {t('aiPage.instructionCounter', {
                      count: instruction.length,
                      max: INSTRUCTION_MAX_LENGTH,
                    })}
                  </div>
                </div>

                {activePatchNotice && (
                  <Alert tone='info' data-testid='ai-patch-active-lock' className='text-xs'>
                    {activePatchNotice}
                  </Alert>
                )}

                {!estimate.canGenerate && (
                  <p
                    className={
                      mappedEstimateReasons.length
                        ? 'sr-only'
                        : 'text-xs font-medium text-studio-ink-muted'
                    }
                    data-testid='ai-page-blocked-hint'
                  >
                    {t('aiPage.blockedGenerateHint')}
                  </p>
                )}

                <div className='flex items-center justify-end gap-2'>
                  <Button
                    type='submit'
                    size='md'
                    variant='primary'
                    loading={isSubmitting}
                    disabled={
                      !estimate.canGenerate ||
                      Boolean(activePatchDraft) ||
                      isSubmitting ||
                      isLoading
                    }
                    leadingIcon={<Paintbrush className='size-4' aria-hidden='true' />}
                    data-testid='ai-page-generate-btn'
                    className='rounded-none'
                  >
                    {isSubmitting ? t('aiPage.generatingBtn') : t('aiPage.generateBtn')}
                  </Button>
                </div>
              </form>
            )}
          </>
        )}

        {useSuccessMessage && (
          <Alert
            tone='success'
            announce
            dismissLabel={t('aiPage.dismissAlert')}
            onDismiss={() => setUseSuccessMessage(null)}
            data-testid='ai-page-use-success'
            className='text-xs'
          >
            {useSuccessMessage}
          </Alert>
        )}

        {submitErrors.length > 0 && (
          <div className='space-y-2' data-testid='ai-page-submit-error'>
            {submitErrors.map((err, idx) =>
              renderMappedMessage(err, `submit-err-${err.code}-${idx}`),
            )}
          </div>
        )}

        {!isLoading && (
          <section
            aria-label={isPatchMode ? t('aiPage.patch.draftsLabel') : t('aiPage.draftsLabel')}
            className='space-y-2.5'
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              {visibleDrafts.length > 0 && (
                <h3 className='text-xs font-bold text-studio-ink'>
                  {isPatchMode ? t('aiPage.patch.draftsLabel') : t('aiPage.draftsLabel')} (
                  {visibleDrafts.length})
                </h3>
              )}
              {hasActiveDrafts && (
                <span
                  className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted'
                  data-testid='ai-page-polling-indicator'
                >
                  <Spinner size='sm' />
                  <span>{t('aiPage.pollingActive')}</span>
                </span>
              )}
            </div>

            {visibleDrafts.length === 0 ? (
              <EmptyState
                title={isPatchMode ? t('aiPage.patch.draftsEmpty') : t('aiPage.draftsEmpty')}
                size='sm'
                data-testid='ai-page-drafts-empty'
              />
            ) : (
              <div className='space-y-3' data-testid='ai-page-drafts-list'>
                {visibleDrafts.map((draft, index) => (
                  <ArtistAiPageDraftCard
                    key={draft.id}
                    draft={draft}
                    draftNumber={visibleDrafts.length - index}
                    pageNumber={pageNumber}
                    pageWidthPx={pageWidthPx}
                    pageHeightPx={pageHeightPx}
                    seriesId={seriesId}
                    messageContext={messageContext}
                    isUsing={usingDraftId === draft.id}
                    isDownloading={downloadingDraftId === draft.id}
                    isRegenerating={regeneratingDraftId === draft.id}
                    isDiscarding={discardingDraftId === draft.id}
                    regenerateDisabled={isGenerateBlocked}
                    regenerateBlockedReason={regenerateBlockedReason}
                    onSelectPanel={onSelectPanel}
                    onUploadManualPage={onUploadManualPage}
                    onOpenLayoutEditor={onOpenLayoutEditor}
                    onFocusInstruction={focusMainInstruction}
                    onPreviewImage={onPreviewImage}
                    onUse={(item) => void handleUse(item)}
                    onDownload={(item, num) => void handleDownload(item, num)}
                    onRegenerate={handleRegenerate}
                    onDiscard={(id) => void handleDiscard(id)}
                    onReloadChangeRequests={onReloadChangeRequests}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
};
