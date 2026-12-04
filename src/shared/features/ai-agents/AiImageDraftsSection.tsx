// src/shared/features/ai-agents/AiImageDraftsSection.tsx
/**
 * TASK-425.10 + TASK-425.20 (Đợt 1a + Đợt 2):
 * - Thẻ nháp chờ duyệt với Dùng / Bỏ / Sinh lại kèm yêu cầu / Tải PNG (chỉ mức DraftPerStep)
 * - Màn hai cột Thủ công | Nháp AI (KE_HOACH_AI_SINH_ANH mục 7)
 * - Xem/sửa prompt (khoá phần ràng buộc), tham chiếu khung liền trước, sinh nhiều khung một lượt (1–6)
 * - Mở Đồ thị version AI & So sánh / Lớp chồng bước trước (AiVersionGraphModal)
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Edit3,
  Eye,
  GitBranch,
  GitCompare,
  Grid2x2Plus,
  Image as ImageIcon,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AiImageLevel } from '@/services/series.service';
import type { AiImageTool } from '@/services/pipeline.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import {
  aiImageDraftsService,
  AiImageApiError,
  formatAiDownloadRefs,
  hasDeclinedAiDownload,
  isActiveDraftStatus,
  isAiDownloadBasedArtwork,
  isAiOriginatedArtwork,
  recordPendingAiDownload,
  type AiImageDraftBatchItemDto,
  type AiImageDraftDto,
  type AiImageDraftPurpose,
} from '@/services/aiImageDrafts.service';
import { AiVersionGraphModal, type CompareNodeRef } from './AiVersionGraphModal';

export interface AiImageDraftsSectionProps {
  seriesId: string;
  chapterId: string;
  panelId: string;
  panelLabel?: string;
  aiImageLevel: AiImageLevel;
  currentStageId?: string | null;
  currentStageName?: string | null;
  currentStageTool?: AiImageTool;
  manualVersions: AssetReferenceDto[];
  pagePanels?: PanelDto[];
  canRestoreArtwork?: boolean;
  nameById?: Record<string, string>;
  /** TASK-429: chế độ 1 cột gọn trong Inspector bên phải (menu Thêm Popover API, Tuỳ chọn thu gọn, ẩn cột Thủ công trùng lặp). */
  singleColumn?: boolean;
  onReload: () => void | Promise<void>;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string }) => void;
}

const POLL_INTERVAL_MS = 2500;
const MAX_EDITED_PROMPT_LEN = 3000;
const MAX_BATCH_PANELS = 6;

function toolDisplayName(tool: AiImageTool | undefined, t: (k: string) => string): string {
  if (tool === 'TextToImage') return t('aiAgents.aiImage.toolTextToImage');
  if (tool === 'LineArt') return t('aiAgents.aiImage.toolLineArt');
  if (tool === 'FlatColor') return t('aiAgents.aiImage.toolFlatColor');
  return t('aiAgents.aiImage.toolNone');
}

export const AiImageDraftsSection: React.FC<AiImageDraftsSectionProps> = ({
  seriesId,
  chapterId,
  panelId,
  panelLabel = 'Panel',
  aiImageLevel,
  currentStageId = null,
  currentStageTool = 'None',
  manualVersions,
  pagePanels = [],
  canRestoreArtwork = false,
  nameById = {},
  singleColumn = false,
  onReload,
  onPreviewArtwork,
}) => {
  const { t, lang } = useTranslation('features');
  const moreMenuId = useId();
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const closeMoreMenu = () => {
    const el = moreMenuRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (el && typeof el.hidePopover === 'function') {
      try {
        el.hidePopover();
      } catch {
        // popover chưa mở
      }
    }
  };

  const [drafts, setDrafts] = useState<AiImageDraftDto[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  const [includeDiscarded, setIncludeDiscarded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tuỳ chọn sinh ảnh
  const [instruction, setInstruction] = useState('');
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  const [usePreviousPanel, setUsePreviousPanel] = useState(false);
  // Ảnh tham khảo màu hoàn chỉnh: bỏ qua các bước sản xuất nên chỉ để xem (server chặn dùng/nộp)
  const [finishedRef, setFinishedRef] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Xem/sửa prompt (TASK-425.15)
  const [promptEditor, setPromptEditor] = useState<{
    purpose: AiImageDraftPurpose;
    editablePrompt: string;
    lockedConstraints: string;
  } | null>(null);

  // Sinh lại kèm yêu cầu theo từng nháp
  const [regenDraftId, setRegenDraftId] = useState<string | null>(null);
  const [regenNote, setRegenNote] = useState('');

  // Sinh nhiều khung một lượt (TASK-425.15)
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [batchResults, setBatchResults] = useState<AiImageDraftBatchItemDto[] | null>(null);

  // Xác nhận bỏ bản cũ nhất khi đạt giới hạn 3 nháp (TASK-425.30)
  const [draftLimitConfirm, setDraftLimitConfirm] = useState<{
    mode: 'create' | 'regenerate';
    purpose?: AiImageDraftPurpose;
    editedPrompt?: string | null;
    draft?: AiImageDraftDto;
    message: string;
    discardDraftIds?: string[];
  } | null>(null);

  // Xác nhận dùng nháp dựa trên nội dung cũ (TASK-425.31)
  const [outdatedUseConfirm, setOutdatedUseConfirm] = useState<{
    draft: AiImageDraftDto;
    message: string;
  } | null>(null);

  // Tải cả trang ZIP (TASK-425.35)
  const [pageZipOpen, setPageZipOpen] = useState(false);
  const [pageZipLoading, setPageZipLoading] = useState(false);
  const [pageZipDraftsByPanel, setPageZipDraftsByPanel] = useState<
    Record<string, AiImageDraftDto[]>
  >({});
  const [pageZipSelectedByPanel, setPageZipSelectedByPanel] = useState<Record<string, string>>({});
  const [pageZipFailedDraftId, setPageZipFailedDraftId] = useState<string | null>(null);

  // Đồ thị version & So sánh (TASK-425.20)
  const [graphModal, setGraphModal] = useState<{
    open: boolean;
    compareA?: CompareNodeRef | null;
    compareB?: CompareNodeRef | null;
  }>({ open: false });

  const isOff = aiImageLevel === 'Off';
  const canGenerateStepDraft = aiImageLevel === 'DraftPerStep' && currentStageTool !== 'None';

  const loadDrafts = useCallback(async () => {
    if (isOff || !seriesId || !panelId) return;
    setLoadingDrafts(true);
    try {
      const list = await aiImageDraftsService.listPanelDrafts(seriesId, panelId, includeDiscarded);
      setDrafts(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('aiAgents.aiImage.draftsEmpty'));
    } finally {
      setLoadingDrafts(false);
    }
  }, [isOff, seriesId, panelId, includeDiscarded, t]);

  useEffect(() => {
    setError(null);
    setPromptEditor(null);
    setRegenDraftId(null);
    setBatchResults(null);
    void loadDrafts();
  }, [loadDrafts]);

  // Tự động hỏi trạng thái job đang chạy/xếp hàng (không mất ảnh khi tải lại trang)
  const activeDraftIdsKey = useMemo(
    () =>
      drafts
        .filter((d) => isActiveDraftStatus(d.status))
        .map((d) => d.id)
        .sort()
        .join(','),
    [drafts],
  );

  useEffect(() => {
    if (isOff || !activeDraftIdsKey) return;
    const ids = activeDraftIdsKey.split(',').filter(Boolean);
    let alive = true;
    const timer = window.setInterval(() => {
      Promise.all(ids.map((id) => aiImageDraftsService.getDraft(seriesId, id).catch(() => null)))
        .then((results) => {
          if (!alive) return;
          const byId = new Map<string, AiImageDraftDto>();
          for (const item of results) {
            if (item) byId.set(item.id, item);
          }
          if (byId.size > 0) {
            setDrafts((prev) => prev.map((d) => byId.get(d.id) ?? d));
          }
        })
        .catch(() => {});
    }, POLL_INTERVAL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [isOff, activeDraftIdsKey, seriesId]);

  const panelManualVersions = useMemo(
    () =>
      manualVersions
        .filter((v) => v.panelId === panelId)
        .sort((a, b) => b.versionNumber - a.versionNumber),
    [manualVersions, panelId],
  );

  // Số thứ tự AI #1, #2... theo thứ tự tạo tăng dần để khớp với đồ thị version AI
  const draftIndexById = useMemo(() => {
    const ordered = [...drafts]
      .filter((d) => d.purpose === 'Draft')
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    const map = new Map<string, number>();
    ordered.forEach((d, idx) => map.set(d.id, idx + 1));
    return map;
  }, [drafts]);

  const latestManualVersion = panelManualVersions[0] ?? null;

  if (isOff) return null;

  const handleCreate = async (
    purpose: AiImageDraftPurpose,
    editedPrompt?: string | null,
    discardOldest = false,
  ) => {
    setBusyAction(`create-${purpose}`);
    setError(null);
    setDraftLimitConfirm(null);
    try {
      const reqBody = {
        purpose,
        backgroundOnly:
          purpose === 'Reference' || currentStageTool === 'TextToImage' ? backgroundOnly : false,
        instruction: instruction.trim() || null,
        editedPrompt: editedPrompt?.trim() ? editedPrompt.trim() : null,
        usePreviousPanel,
        ...(purpose === 'Reference' && finishedRef ? { finished: true } : {}),
        ...(discardOldest ? { discardOldest: true } : {}),
      };
      const created = await aiImageDraftsService.createDraft(seriesId, panelId, reqBody);
      setDrafts((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
      setPromptEditor(null);
    } catch (e) {
      if (e instanceof AiImageApiError && e.status === 409 && e.code === 'AI_DRAFT_LIMIT') {
        setDraftLimitConfirm({
          mode: 'create',
          purpose,
          editedPrompt,
          message: e.message || 'Sinh tiếp sẽ bỏ bản chờ duyệt cũ nhất.',
          discardDraftIds: Array.isArray(e.details?.discardDraftIds)
            ? e.details.discardDraftIds
            : undefined,
        });
      } else {
        setError(e instanceof Error ? e.message : '');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenPreview = async () => {
    const purpose: AiImageDraftPurpose = canGenerateStepDraft ? 'Draft' : 'Reference';
    setBusyAction('preview');
    setError(null);
    try {
      const preview = await aiImageDraftsService.previewPrompt(seriesId, panelId, {
        purpose,
        backgroundOnly:
          purpose === 'Reference' || currentStageTool === 'TextToImage' ? backgroundOnly : false,
        instruction: instruction.trim() || null,
        usePreviousPanel,
      });
      setPromptEditor({
        purpose,
        editablePrompt: preview.editablePrompt || preview.prompt || '',
        lockedConstraints: preview.lockedConstraints || '',
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUseDraft = async (draft: AiImageDraftDto, acceptOutdatedContent = false) => {
    setBusyAction(`use-${draft.id}`);
    setError(null);
    setOutdatedUseConfirm(null);
    try {
      const createdRef = acceptOutdatedContent
        ? await aiImageDraftsService.useDraft(seriesId, draft.id, { acceptOutdatedContent: true })
        : await aiImageDraftsService.useDraft(seriesId, draft.id);
      setDrafts((prev) =>
        prev.map((d) =>
          d.id === draft.id ? { ...d, status: 'Used', usedAssetReferenceId: createdRef.id } : d,
        ),
      );
      await onReload();
    } catch (e) {
      if (e instanceof AiImageApiError && e.status === 409 && e.code === 'AI_DRAFT_OUTDATED') {
        setOutdatedUseConfirm({
          draft,
          message:
            e.message ||
            'Nháp này được sinh từ nội dung kịch bản/nhân vật cũ. Bạn vẫn muốn dùng ảnh này?',
        });
      } else {
        setError(e instanceof Error ? e.message : '');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscardDraft = async (draft: AiImageDraftDto) => {
    setBusyAction(`discard-${draft.id}`);
    setError(null);
    try {
      const updated = await aiImageDraftsService.discardDraft(seriesId, draft.id);
      setDrafts((prev) =>
        includeDiscarded
          ? prev.map((d) => (d.id === draft.id ? updated : d))
          : prev.filter((d) => d.id !== draft.id),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerate = async (draft: AiImageDraftDto, discardOldest = false) => {
    setBusyAction(`regen-${draft.id}`);
    setError(null);
    setDraftLimitConfirm(null);
    try {
      const created = discardOldest
        ? await aiImageDraftsService.regenerateDraft(seriesId, draft.id, regenNote.trim() || null, {
            discardOldest: true,
          })
        : await aiImageDraftsService.regenerateDraft(seriesId, draft.id, regenNote.trim() || null);
      setDrafts((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
      setRegenDraftId(null);
      setRegenNote('');
    } catch (e) {
      if (e instanceof AiImageApiError && e.status === 409 && e.code === 'AI_DRAFT_LIMIT') {
        setDraftLimitConfirm({
          mode: 'regenerate',
          draft,
          message: e.message || 'Sinh tiếp sẽ bỏ bản chờ duyệt cũ nhất.',
          discardDraftIds: Array.isArray(e.details?.discardDraftIds)
            ? e.details.discardDraftIds
            : undefined,
        });
      } else {
        setError(e instanceof Error ? e.message : '');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenPageZip = async () => {
    const nextOpen = !pageZipOpen;
    setPageZipOpen(nextOpen);
    setPageZipFailedDraftId(null);
    if (!nextOpen || pagePanels.length === 0) return;
    setPageZipLoading(true);
    setError(null);
    try {
      const lists = await Promise.all(
        pagePanels.map((p) =>
          aiImageDraftsService
            .listPanelDrafts(seriesId, p.id, false)
            .then((items) => ({
              panelId: p.id,
              ready: items.filter((d) => d.purpose === 'Draft' && d.status === 'Ready'),
            }))
            .catch(() => ({ panelId: p.id, ready: [] as AiImageDraftDto[] })),
        ),
      );
      const byPanel: Record<string, AiImageDraftDto[]> = {};
      const initialSel: Record<string, string> = {};
      for (const item of lists) {
        byPanel[item.panelId] = item.ready;
        if (item.ready.length > 0) initialSel[item.panelId] = item.ready[0].id;
      }
      setPageZipDraftsByPanel(byPanel);
      setPageZipSelectedByPanel(initialSel);
    } finally {
      setPageZipLoading(false);
    }
  };

  const handleDownloadPageZip = async () => {
    const selectedIds = Object.values(pageZipSelectedByPanel).filter(Boolean);
    const pageId = pagePanels[0]?.pageId || drafts[0]?.pageId;
    if (!pageId || selectedIds.length === 0) return;
    setBusyAction('download-page-zip');
    setError(null);
    setPageZipFailedDraftId(null);
    try {
      await aiImageDraftsService.downloadPageDraftsZip(seriesId, pageId, selectedIds);
      for (const [pid, did] of Object.entries(pageZipSelectedByPanel)) {
        if (!did) continue;
        const found = (pageZipDraftsByPanel[pid] ?? []).find((d) => d.id === did);
        recordPendingAiDownload({
          draftId: did,
          pageId,
          panelId: pid,
          stageId: found?.pipelineStageId ?? currentStageId,
        });
      }
      setPageZipOpen(false);
    } catch (e) {
      if (e instanceof AiImageApiError && typeof e.details?.draftId === 'string') {
        setPageZipFailedDraftId(e.details.draftId);
      }
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPng = async (draft: AiImageDraftDto) => {
    setBusyAction(`download-${draft.id}`);
    setError(null);
    try {
      await aiImageDraftsService.downloadDraftImage(seriesId, draft.id);
      recordPendingAiDownload({
        draftId: draft.id,
        pageId: draft.pageId,
        panelId: draft.panelId,
        stageId: draft.pipelineStageId ?? currentStageId,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewManual = async (ver: AssetReferenceDto) => {
    if (!onPreviewArtwork) return;
    setBusyAction(`preview-ver-${ver.id}`);
    try {
      const link = await artworkService.getArtworkAccessLink(chapterId, ver.id);
      if (link?.url) {
        onPreviewArtwork({
          imageUrl: resolveArtworkUrl(link.url),
          title: `${panelLabel} · v${ver.versionNumber}`,
        });
      }
    } catch {
      // bỏ qua lỗi preview
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewDraft = async (d: AiImageDraftDto) => {
    if (!onPreviewArtwork) return;
    setBusyAction(`preview-draft-${d.id}`);
    try {
      const blobUrl = await aiImageDraftsService.fetchDraftImageBlobUrl(seriesId, d.id);
      onPreviewArtwork({
        imageUrl: blobUrl,
        title: `${panelLabel} · ${d.purpose === 'Reference' ? t('aiAgents.aiImage.purposeReference') : t('aiAgents.aiImage.purposeDraft')}`,
      });
    } catch {
      // bỏ qua lỗi preview
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreManual = async (ver: AssetReferenceDto) => {
    setBusyAction(`restore-${ver.id}`);
    setError(null);
    try {
      await artworkService.restoreArtworkVersion(chapterId, ver.id);
      await onReload();
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleBatchPanel = (pid: string) => {
    setBatchSelectedIds((prev) => {
      if (prev.includes(pid)) return prev.filter((id) => id !== pid);
      if (prev.length >= MAX_BATCH_PANELS) return prev;
      return [...prev, pid];
    });
  };

  const handleRunBatch = async () => {
    if (batchSelectedIds.length === 0) return;
    const purpose: AiImageDraftPurpose = canGenerateStepDraft ? 'Draft' : 'Reference';
    setBusyAction('batch');
    setError(null);
    try {
      const items = await aiImageDraftsService.createBatch(seriesId, {
        panelIds: batchSelectedIds,
        purpose,
        backgroundOnly:
          purpose === 'Reference' || currentStageTool === 'TextToImage' ? backgroundOnly : false,
        instruction: instruction.trim() || null,
        usePreviousPanel,
      });
      setBatchResults(items);
      const forCurrent = items.find((i) => i.panelId === panelId)?.draft;
      if (forCurrent) {
        setDrafts((prev) => [forCurrent, ...prev.filter((d) => d.id !== forCurrent.id)]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusyAction(null);
    }
  };

  const formatTime = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toLocaleString(lang === 'en' ? 'en-GB' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const statusBadge = (d: AiImageDraftDto) => {
    switch (d.status) {
      case 'Queued':
        return {
          cls: 'border-amber-200 bg-amber-50 text-amber-800',
          label:
            d.queuePosition != null
              ? t('aiAgents.aiImage.statusQueued', { pos: d.queuePosition })
              : t('aiAgents.aiImage.statusQueuedNoPos'),
        };
      case 'Running':
        return {
          cls: 'border-sky-200 bg-sky-50 text-sky-800',
          label: t('aiAgents.aiImage.statusRunning'),
        };
      case 'Ready':
        return {
          cls: 'border-violet-200 bg-violet-50 text-violet-800',
          label: t('aiAgents.aiImage.statusReady'),
        };
      case 'Used':
        return {
          cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
          label: t('aiAgents.aiImage.statusUsed'),
        };
      case 'Failed':
        return {
          cls: 'border-rose-200 bg-rose-50 text-rose-800',
          label: t('aiAgents.aiImage.statusFailed'),
        };
      default:
        return {
          cls: 'border-stone-200 bg-stone-100 text-stone-600',
          label: t('aiAgents.aiImage.statusDiscarded'),
        };
    }
  };

  return (
    <div
      data-testid='ai-image-drafts-section'
      className='mt-2 space-y-2.5 rounded-xl border border-violet-200/80 bg-white p-3 text-xs'
    >
      {/* Thanh tiêu đề + mức AI + công cụ của bước */}
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-1.5'>
          <Sparkles className='h-3.5 w-3.5 text-violet-600' aria-hidden='true' />
          <span className='font-bold text-stone-900'>{t('aiAgents.aiImage.sectionTitle')}</span>
          <span className='rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800'>
            {aiImageLevel === 'SuggestOnly'
              ? t('aiAgents.aiImage.levelSuggestOnly')
              : t('aiAgents.aiImage.levelDraftPerStep')}
          </span>
          <span className='rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs font-medium text-stone-700'>
            {toolDisplayName(currentStageTool, t)}
          </span>
        </div>

        {!singleColumn && (
          <button
            type='button'
            data-testid='open-ai-version-graph-btn'
            onClick={() => setGraphModal({ open: true })}
            className='inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100'
          >
            <GitBranch className='h-3.5 w-3.5 text-violet-600' aria-hidden='true' />
            <span>{t('aiAgents.aiImage.versionGraphBtn')}</span>
          </button>
        )}
      </div>

      {aiImageLevel === 'SuggestOnly' && (
        <p className='text-xs text-stone-600'>{t('aiAgents.aiImage.suggestOnlyHint')}</p>
      )}
      {aiImageLevel === 'DraftPerStep' && currentStageTool === 'LineArt' && (
        <p className='text-xs text-amber-800'>{t('aiAgents.aiImage.lineArtHint')}</p>
      )}

      {/* Điều khiển sinh ảnh */}
      <div className='space-y-2 rounded-lg border border-stone-200 bg-[#FAF9F5] p-2.5'>
        {singleColumn ? (
          <>
            <input
              type='text'
              data-testid='ai-draft-instruction-input'
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={t('aiAgents.aiImage.instructionPlaceholder')}
              className='w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-violet-500'
            />

            <div className='flex items-center gap-2'>
              {canGenerateStepDraft ? (
                <button
                  type='button'
                  data-testid='ai-generate-draft-btn'
                  disabled={busyAction !== null}
                  onClick={() => void handleCreate('Draft')}
                  className='inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                >
                  {busyAction === 'create-Draft' ? (
                    <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  <span className='truncate'>
                    {t('aiAgents.aiImage.generateDraftBtn', {
                      tool: toolDisplayName(currentStageTool, t),
                    })}
                  </span>
                </button>
              ) : (
                <button
                  type='button'
                  data-testid='ai-generate-ref-btn'
                  disabled={busyAction !== null}
                  onClick={() => void handleCreate('Reference')}
                  className='inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                >
                  {busyAction === 'create-Reference' ? (
                    <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <ImageIcon className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  <span>{t('aiAgents.aiImage.generateRefBtn')}</span>
                </button>
              )}

              <button
                type='button'
                data-testid='ai-more-actions-btn'
                popoverTarget={moreMenuId}
                aria-haspopup='menu'
                className='inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50'
              >
                <span>{t('aiAgents.aiImage.moreActionsBtn')}</span>
                <ChevronDown className='h-3.5 w-3.5' aria-hidden='true' />
              </button>
            </div>

            {/* Menu Thêm dùng Popover API gốc */}
            <div
              id={moreMenuId}
              ref={moreMenuRef}
              popover='auto'
              data-testid='ai-more-actions-menu'
              className='m-auto w-72 rounded-xl border border-stone-200 bg-white p-2 text-xs text-stone-800 shadow-xl backdrop:bg-stone-900/20'
            >
              <div className='space-y-1'>
                {canGenerateStepDraft && (
                  <button
                    type='button'
                    data-testid='ai-generate-ref-btn'
                    disabled={busyAction !== null}
                    onClick={() => {
                      closeMoreMenu();
                      void handleCreate('Reference');
                    }}
                    className='flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50'
                  >
                    <ImageIcon className='h-4 w-4 text-violet-600 shrink-0' aria-hidden='true' />
                    <span>{t('aiAgents.aiImage.generateRefBtn')}</span>
                  </button>
                )}

                <label
                  title={t('aiAgents.aiImage.finishedRefHint')}
                  className='flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-stone-700 hover:bg-stone-50'
                >
                  <input
                    type='checkbox'
                    data-testid='ai-ref-finished'
                    checked={finishedRef}
                    onChange={(e) => setFinishedRef(e.target.checked)}
                    className='h-3.5 w-3.5 accent-violet-600'
                  />
                  <span>{t('aiAgents.aiImage.finishedRefLabel')}</span>
                </label>

                <hr className='my-1 border-stone-200' />

                <button
                  type='button'
                  data-testid='ai-preview-prompt-btn'
                  disabled={busyAction !== null}
                  onClick={() => {
                    closeMoreMenu();
                    void handleOpenPreview();
                  }}
                  className='flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50'
                >
                  <Edit3 className='h-4 w-4 text-stone-600 shrink-0' aria-hidden='true' />
                  <span>{t('aiAgents.aiImage.previewPromptBtn')}</span>
                </button>

                {pagePanels.length > 1 && (
                  <button
                    type='button'
                    data-testid='ai-batch-toggle-btn'
                    disabled={busyAction !== null}
                    onClick={() => {
                      closeMoreMenu();
                      setBatchOpen((v) => !v);
                      if (!batchOpen && batchSelectedIds.length === 0) {
                        setBatchSelectedIds(pagePanels.slice(0, MAX_BATCH_PANELS).map((p) => p.id));
                      }
                    }}
                    className='flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50'
                  >
                    <Grid2x2Plus className='h-4 w-4 text-stone-600 shrink-0' aria-hidden='true' />
                    <span>{t('aiAgents.aiImage.batchBtn')}</span>
                  </button>
                )}

                {aiImageLevel === 'DraftPerStep' && pagePanels.length > 0 && (
                  <button
                    type='button'
                    data-testid='ai-download-page-zip-toggle-btn'
                    disabled={busyAction !== null}
                    onClick={() => {
                      closeMoreMenu();
                      void handleOpenPageZip();
                    }}
                    className='flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50'
                  >
                    <Download className='h-4 w-4 text-stone-600 shrink-0' aria-hidden='true' />
                    <span>{t('aiAgents.aiImage.downloadPageZipBtn')}</span>
                  </button>
                )}

                <button
                  type='button'
                  data-testid='open-ai-version-graph-btn'
                  onClick={() => {
                    closeMoreMenu();
                    setGraphModal({ open: true });
                  }}
                  className='flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-100'
                >
                  <GitBranch className='h-4 w-4 text-violet-600 shrink-0' aria-hidden='true' />
                  <span>{t('aiAgents.aiImage.versionGraphBtn')}</span>
                </button>
              </div>
            </div>

            {/* Tuỳ chọn thu gọn: Chỉ nền + Tham chiếu khung liền trước */}
            <details
              data-testid='ai-options-disclosure'
              className='rounded-lg border border-stone-200 bg-white px-2.5 py-1.5'
            >
              <summary className='cursor-pointer select-none text-xs font-semibold text-stone-700'>
                {t('aiAgents.aiImage.optionsSummary')}
              </summary>
              <div className='mt-2 space-y-1.5 border-t border-stone-100 pt-2'>
                {(currentStageTool === 'TextToImage' || !canGenerateStepDraft) && (
                  <label className='flex cursor-pointer items-center gap-2 text-xs text-stone-700'>
                    <input
                      type='checkbox'
                      data-testid='ai-draft-background-only'
                      checked={backgroundOnly}
                      onChange={(e) => setBackgroundOnly(e.target.checked)}
                      className='h-3.5 w-3.5 accent-violet-600'
                    />
                    <span>{t('aiAgents.aiImage.backgroundOnlyLabel')}</span>
                  </label>
                )}
                <label className='flex cursor-pointer items-center gap-2 text-xs text-stone-700'>
                  <input
                    type='checkbox'
                    data-testid='ai-draft-use-previous-panel'
                    checked={usePreviousPanel}
                    onChange={(e) => setUsePreviousPanel(e.target.checked)}
                    className='h-3.5 w-3.5 accent-violet-600'
                  />
                  <span>{t('aiAgents.aiImage.usePreviousPanelLabel')}</span>
                </label>
              </div>
            </details>
          </>
        ) : (
          <>
            <div className='flex flex-wrap items-center gap-2'>
              <input
                type='text'
                data-testid='ai-draft-instruction-input'
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder={t('aiAgents.aiImage.instructionPlaceholder')}
                className='min-w-[200px] flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-violet-500'
              />
              {(currentStageTool === 'TextToImage' || !canGenerateStepDraft) && (
                <label className='inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-700'>
                  <input
                    type='checkbox'
                    data-testid='ai-draft-background-only'
                    checked={backgroundOnly}
                    onChange={(e) => setBackgroundOnly(e.target.checked)}
                    className='h-3.5 w-3.5 accent-violet-600'
                  />
                  <span>{t('aiAgents.aiImage.backgroundOnlyLabel')}</span>
                </label>
              )}
              <label className='inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-700'>
                <input
                  type='checkbox'
                  data-testid='ai-draft-use-previous-panel'
                  checked={usePreviousPanel}
                  onChange={(e) => setUsePreviousPanel(e.target.checked)}
                  className='h-3.5 w-3.5 accent-violet-600'
                />
                <span>{t('aiAgents.aiImage.usePreviousPanelLabel')}</span>
              </label>
            </div>

            <div className='flex flex-wrap items-center gap-2'>
              {canGenerateStepDraft && (
                <button
                  type='button'
                  data-testid='ai-generate-draft-btn'
                  disabled={busyAction !== null}
                  onClick={() => void handleCreate('Draft')}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                >
                  {busyAction === 'create-Draft' ? (
                    <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  <span>
                    {t('aiAgents.aiImage.generateDraftBtn', {
                      tool: toolDisplayName(currentStageTool, t),
                    })}
                  </span>
                </button>
              )}

              <button
                type='button'
                data-testid='ai-generate-ref-btn'
                disabled={busyAction !== null}
                onClick={() => void handleCreate('Reference')}
                className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50'
              >
                {busyAction === 'create-Reference' ? (
                  <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                ) : (
                  <ImageIcon className='h-3.5 w-3.5 text-violet-600' aria-hidden='true' />
                )}
                <span>{t('aiAgents.aiImage.generateRefBtn')}</span>
              </button>
              <label
                title={t('aiAgents.aiImage.finishedRefHint')}
                className='inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-700'
              >
                <input
                  type='checkbox'
                  data-testid='ai-ref-finished'
                  checked={finishedRef}
                  onChange={(e) => setFinishedRef(e.target.checked)}
                  className='h-3.5 w-3.5 accent-violet-600'
                />
                <span>{t('aiAgents.aiImage.finishedRefLabel')}</span>
              </label>

              <button
                type='button'
                data-testid='ai-preview-prompt-btn'
                disabled={busyAction !== null}
                onClick={() => void handleOpenPreview()}
                className='inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50'
              >
                {busyAction === 'preview' ? (
                  <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                ) : (
                  <Edit3 className='h-3.5 w-3.5' aria-hidden='true' />
                )}
                <span>{t('aiAgents.aiImage.previewPromptBtn')}</span>
              </button>

              {pagePanels.length > 1 && (
                <button
                  type='button'
                  data-testid='ai-batch-toggle-btn'
                  disabled={busyAction !== null}
                  onClick={() => {
                    setBatchOpen((v) => !v);
                    if (!batchOpen && batchSelectedIds.length === 0) {
                      setBatchSelectedIds(pagePanels.slice(0, MAX_BATCH_PANELS).map((p) => p.id));
                    }
                  }}
                  className='inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50'
                >
                  <Grid2x2Plus className='h-3.5 w-3.5' aria-hidden='true' />
                  <span>{t('aiAgents.aiImage.batchBtn')}</span>
                </button>
              )}

              {aiImageLevel === 'DraftPerStep' && pagePanels.length > 0 && (
                <button
                  type='button'
                  data-testid='ai-download-page-zip-toggle-btn'
                  disabled={busyAction !== null}
                  onClick={() => void handleOpenPageZip()}
                  className='inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50'
                >
                  <Download className='h-3.5 w-3.5' aria-hidden='true' />
                  <span>{t('aiAgents.aiImage.downloadPageZipBtn')}</span>
                </button>
              )}
            </div>
          </>
        )}

        {/* Xem / sửa prompt (khoá phần ràng buộc — TASK-425.15) */}
        {promptEditor && (
          <div
            data-testid='ai-prompt-editor'
            className='space-y-2 rounded-lg border border-violet-300 bg-white p-3'
          >
            <div className='font-bold text-stone-900'>
              {t('aiAgents.aiImage.promptEditorTitle')}
            </div>
            <label className='block space-y-1'>
              <div className='flex items-center justify-between text-[11px] font-semibold text-stone-700'>
                <span>{t('aiAgents.aiImage.editablePromptLabel')}</span>
                <span className='font-mono text-stone-400'>
                  {promptEditor.editablePrompt.length}/{MAX_EDITED_PROMPT_LEN}
                </span>
              </div>
              <textarea
                data-testid='ai-editable-prompt-textarea'
                rows={4}
                maxLength={MAX_EDITED_PROMPT_LEN}
                value={promptEditor.editablePrompt}
                onChange={(e) =>
                  setPromptEditor((prev) =>
                    prev ? { ...prev, editablePrompt: e.target.value } : prev,
                  )
                }
                className='w-full rounded-lg border border-stone-300 p-2 font-mono text-xs outline-none focus:border-violet-500'
              />
            </label>

            {promptEditor.lockedConstraints && (
              <div
                data-testid='ai-locked-constraints-box'
                className='space-y-1 rounded-lg border border-stone-200 bg-stone-100 p-2.5'
              >
                <div className='flex items-center gap-1 text-[11px] font-bold text-stone-700'>
                  <Lock className='h-3 w-3 text-stone-500' aria-hidden='true' />
                  <span>{t('aiAgents.aiImage.lockedConstraintsLabel')}</span>
                </div>
                <pre className='whitespace-pre-wrap font-mono text-[11px] text-stone-600'>
                  {promptEditor.lockedConstraints}
                </pre>
              </div>
            )}

            <div className='flex items-center justify-end gap-2'>
              <button
                type='button'
                onClick={() => setPromptEditor(null)}
                className='cursor-pointer rounded-lg border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-50'
              >
                {t('aiAgents.aiImage.cancel')}
              </button>
              <button
                type='button'
                data-testid='ai-submit-edited-prompt-btn'
                disabled={busyAction !== null}
                onClick={() => void handleCreate(promptEditor.purpose, promptEditor.editablePrompt)}
                className='inline-flex cursor-pointer items-center gap-1 rounded-lg bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
              >
                <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
                <span>{t('aiAgents.aiImage.generateWithEditedBtn')}</span>
              </button>
            </div>
          </div>
        )}

        {/* Sinh nhiều khung một lượt (1–6 panel — TASK-425.15) */}
        {batchOpen && pagePanels.length > 1 && (
          <div
            data-testid='ai-batch-panel'
            className='space-y-2 rounded-lg border border-stone-300 bg-white p-3'
          >
            <div className='font-bold text-stone-900'>{t('aiAgents.aiImage.batchTitle')}</div>
            <p className='text-[11px] text-stone-500'>{t('aiAgents.aiImage.batchSelectHint')}</p>
            <div className='flex flex-wrap gap-2'>
              {pagePanels.map((p, idx) => {
                const checked = batchSelectedIds.includes(p.id);
                const disabled = !checked && batchSelectedIds.length >= MAX_BATCH_PANELS;
                const num = p.panelNumber || p.readingOrder || idx + 1;
                return (
                  <label
                    key={p.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      checked
                        ? 'border-violet-400 bg-violet-50 text-violet-900'
                        : 'border-stone-200 bg-stone-50 text-stone-700'
                    } ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
                  >
                    <input
                      type='checkbox'
                      checked={checked}
                      disabled={disabled}
                      onChange={() => handleToggleBatchPanel(p.id)}
                      className='h-3.5 w-3.5 accent-violet-600'
                    />
                    <span>{t('aiAgents.aiImage.batchPanelLabel', { num })}</span>
                  </label>
                );
              })}
            </div>
            <div className='flex items-center justify-end gap-2'>
              <button
                type='button'
                onClick={() => setBatchOpen(false)}
                className='cursor-pointer rounded-lg border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-700'
              >
                {t('aiAgents.aiImage.cancel')}
              </button>
              <button
                type='button'
                data-testid='ai-batch-submit-btn'
                disabled={batchSelectedIds.length === 0 || busyAction !== null}
                onClick={() => void handleRunBatch()}
                className='inline-flex cursor-pointer items-center gap-1 rounded-lg bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
              >
                {busyAction === 'batch' && (
                  <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                )}
                <span>
                  {t('aiAgents.aiImage.batchSubmitBtn', { count: batchSelectedIds.length })}
                </span>
              </button>
            </div>
            {batchResults && (
              <ul
                className='space-y-1 border-t border-stone-200 pt-2'
                data-testid='ai-batch-results'
              >
                {batchResults.map((item) => {
                  const p = pagePanels.find((x) => x.id === item.panelId);
                  const num = p?.panelNumber ?? item.panelId.slice(0, 6);
                  return (
                    <li
                      key={item.panelId}
                      className={`flex items-center justify-between rounded px-2 py-1 text-[11px] ${
                        item.draft ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-800'
                      }`}
                    >
                      <span className='font-semibold'>
                        {t('aiAgents.aiImage.batchPanelLabel', { num })}
                      </span>
                      <span>
                        {item.draft
                          ? item.draft.queuePosition != null
                            ? t('aiAgents.aiImage.batchResultQueued', {
                                pos: item.draft.queuePosition,
                              })
                            : t('aiAgents.aiImage.batchResultOk')
                          : item.error || item.errorCode || 'Error'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Tải cả trang ZIP (TASK-425.35) */}
      {pageZipOpen && aiImageLevel === 'DraftPerStep' && (
        <div
          data-testid='ai-download-page-zip-panel'
          className='space-y-2 rounded-lg border border-violet-200 bg-white p-3'
        >
          <div className='flex items-center justify-between gap-2'>
            <span className='font-bold text-stone-900'>
              Tải cả trang (ZIP) — chọn nháp Ready mỗi khung
            </span>
            <button
              type='button'
              onClick={() => setPageZipOpen(false)}
              className='cursor-pointer text-[11px] font-semibold text-stone-500 hover:text-stone-900'
            >
              {t('aiAgents.aiImage.cancel')}
            </button>
          </div>
          <p className='text-[11px] text-stone-600'>
            Lần tải lên kế tiếp cho các khung/trang đã tải sẽ mặc định ghi nguồn AI (bạn có thể đánh
            dấu &ldquo;Tôi không dùng ảnh AI đã tải&rdquo; nếu không dùng).
          </p>
          {pageZipLoading ? (
            <div className='flex items-center gap-1.5 py-3 text-stone-500'>
              <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
              <span>Đang nạp nháp Ready của các khung...</span>
            </div>
          ) : (
            <div className='space-y-1.5'>
              {pagePanels.map((p, idx) => {
                const readyList = pageZipDraftsByPanel[p.id] ?? [];
                const selectedId = pageZipSelectedByPanel[p.id] ?? '';
                const isOffending = Boolean(
                  pageZipFailedDraftId && selectedId === pageZipFailedDraftId,
                );
                const num = p.panelNumber || p.readingOrder || idx + 1;
                return (
                  <div
                    key={p.id}
                    data-testid={`page-zip-panel-${p.id}`}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                      isOffending ? 'border-rose-400 bg-rose-50' : 'border-stone-200 bg-[#FAF9F5]'
                    }`}
                  >
                    <span className='font-semibold text-stone-800'>
                      Khung #{num}
                      {isOffending && (
                        <span className='ml-1.5 rounded bg-rose-200 px-1.5 py-0.2 text-[10px] font-bold text-rose-900'>
                          Nháp gây lỗi
                        </span>
                      )}
                    </span>
                    {readyList.length === 0 ? (
                      <span className='text-[11px] text-stone-400 italic'>Không có nháp Ready</span>
                    ) : (
                      <select
                        data-testid={`page-zip-select-${p.id}`}
                        value={selectedId}
                        onChange={(e) =>
                          setPageZipSelectedByPanel((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        className='rounded border border-stone-300 bg-white px-2 py-1 text-xs'
                      >
                        <option value=''>Không tải khung này</option>
                        {readyList.map((d, di) => (
                          <option key={d.id} value={d.id}>
                            Nháp #{di + 1} · {formatTime(d.createdAt)} ({d.id.slice(0, 6)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
              <div className='flex justify-end pt-1'>
                <button
                  type='button'
                  data-testid='ai-download-page-zip-submit-btn'
                  disabled={
                    busyAction !== null ||
                    Object.values(pageZipSelectedByPanel).filter(Boolean).length === 0
                  }
                  onClick={() => void handleDownloadPageZip()}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                >
                  <Download className='h-3.5 w-3.5' aria-hidden='true' />
                  <span>
                    Tải ZIP ({Object.values(pageZipSelectedByPanel).filter(Boolean).length} khung)
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Xác nhận bỏ bản cũ nhất khi đạt giới hạn 3 nháp (TASK-425.30) */}
      {draftLimitConfirm && (
        <div
          role='alert'
          data-testid='ai-draft-limit-confirm'
          className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950'
        >
          <div>
            <p className='font-bold'>Sinh tiếp sẽ bỏ bản cũ nhất</p>
            <p className='text-amber-900'>{draftLimitConfirm.message}</p>
          </div>
          <div className='flex items-center gap-1.5'>
            <button
              type='button'
              onClick={() => setDraftLimitConfirm(null)}
              className='cursor-pointer rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700'
            >
              {t('aiAgents.aiImage.cancel')}
            </button>
            <button
              type='button'
              data-testid='ai-draft-limit-confirm-btn'
              disabled={busyAction !== null}
              onClick={() => {
                if (draftLimitConfirm.mode === 'create' && draftLimitConfirm.purpose) {
                  void handleCreate(
                    draftLimitConfirm.purpose,
                    draftLimitConfirm.editedPrompt,
                    true,
                  );
                } else if (draftLimitConfirm.mode === 'regenerate' && draftLimitConfirm.draft) {
                  void handleRegenerate(draftLimitConfirm.draft, true);
                }
              }}
              className='cursor-pointer rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50'
            >
              Bỏ bản cũ nhất & sinh tiếp
            </button>
          </div>
        </div>
      )}

      {/* Xác nhận dùng nháp dựa trên nội dung cũ (TASK-425.31) */}
      {outdatedUseConfirm && (
        <div
          role='alert'
          data-testid='ai-draft-outdated-confirm'
          className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950'
        >
          <div>
            <p className='font-bold'>Ảnh dựa trên nội dung cũ</p>
            <p className='text-amber-900'>{outdatedUseConfirm.message}</p>
          </div>
          <div className='flex items-center gap-1.5'>
            <button
              type='button'
              onClick={() => setOutdatedUseConfirm(null)}
              className='cursor-pointer rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700'
            >
              {t('aiAgents.aiImage.cancel')}
            </button>
            <button
              type='button'
              data-testid='ai-draft-outdated-confirm-btn'
              disabled={busyAction !== null}
              onClick={() => void handleUseDraft(outdatedUseConfirm.draft, true)}
              className='cursor-pointer rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
            >
              Vẫn dùng ảnh này
            </button>
          </div>
        </div>
      )}

      {error && (
        <p
          role='alert'
          data-testid='ai-drafts-error'
          className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800'
        >
          {error}
        </p>
      )}

      {/* Màn hai cột (mặc định) hoặc 1 cột (trong Inspector: phiên bản đã gom vào tab Phiên bản) */}
      <div
        data-testid='ai-two-column-view'
        className={
          singleColumn
            ? 'grid grid-cols-1 gap-3'
            : 'grid grid-cols-1 gap-3 lg:grid-cols-2 items-start'
        }
      >
        {/* Cột 1: Thủ công & Bản chính (chỉ hiện ở chế độ 2 cột độc lập) */}
        {!singleColumn && (
          <div
            data-testid='manual-versions-column'
            className='space-y-2 rounded-lg border border-stone-200 bg-[#FAF9F5] p-2.5'
          >
            <div className='flex items-center justify-between'>
              <span className='font-bold text-stone-800'>
                {t('aiAgents.aiImage.twoColManualTitle')} ({panelManualVersions.length})
              </span>
            </div>
            {panelManualVersions.length === 0 ? (
              <p className='py-4 text-center text-stone-400 italic'>
                {t('aiAgents.aiImage.manualEmpty')}
              </p>
            ) : (
              <ul className='space-y-1.5'>
                {panelManualVersions.map((ver, idx) => {
                  const isLatest = idx === 0;
                  const isAi = isAiOriginatedArtwork(ver);
                  const isAiDownloadBased = isAiDownloadBasedArtwork(ver);
                  const isDeclinedDownload = hasDeclinedAiDownload(ver);
                  const downloadRefs = formatAiDownloadRefs(ver.aiDownloadDraftIds, draftIndexById);
                  return (
                    <li
                      key={ver.id}
                      data-testid={`manual-col-version-${ver.id}`}
                      className={`flex items-center justify-between gap-2 rounded-lg border bg-white px-2.5 py-2 ${
                        isLatest ? 'border-orange-400' : 'border-stone-200'
                      }`}
                    >
                      <div className='min-w-0 space-y-0.5'>
                        <div className='flex flex-wrap items-center gap-1.5'>
                          <span className='font-mono font-bold text-stone-900'>
                            v{ver.versionNumber}
                          </span>
                          {isLatest && (
                            <span className='rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800'>
                              {t('aiAgents.aiImage.manualLatest')}
                            </span>
                          )}
                          {isAi && (
                            <span
                              data-testid={`manual-col-ai-badge-${ver.id}`}
                              className='rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.2 text-[10px] font-bold text-violet-800'
                            >
                              {ver.sourceAiImageDraftId
                                ? t('aiAgents.aiImage.sourceAiDraft')
                                : ver.sourceAiSuggestionId
                                  ? t('aiAgents.aiImage.sourceAiThumbnail')
                                  : isAiDownloadBased && downloadRefs
                                    ? t('aiAgents.aiImage.basedOnAiBadge', { refs: downloadRefs })
                                    : t('aiAgents.aiImage.basedOnAiFallback')}
                            </span>
                          )}
                          {isDeclinedDownload && (
                            <span
                              data-testid={`manual-col-ai-declined-badge-${ver.id}`}
                              title={t('aiAgents.aiImage.previouslyDownloadedAiTitle')}
                              className='rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-medium text-amber-800'
                            >
                              {downloadRefs
                                ? t('aiAgents.aiImage.previouslyDownloadedAiBadge', {
                                    refs: downloadRefs,
                                  })
                                : t('aiAgents.aiImage.previouslyDownloadedAiFallback')}
                            </span>
                          )}
                        </div>
                        <div className='truncate text-[11px] text-stone-500'>
                          {formatTime(ver.createdAt)} · {ver.fileName}
                        </div>
                      </div>

                      <div className='flex shrink-0 items-center gap-1'>
                        {onPreviewArtwork && (
                          <button
                            type='button'
                            title={t('aiAgents.aiImage.zoomBtn')}
                            onClick={() => void handlePreviewManual(ver)}
                            className='cursor-pointer rounded border border-stone-200 p-1 text-stone-600 hover:bg-stone-100'
                          >
                            <Eye className='h-3.5 w-3.5' aria-hidden='true' />
                          </button>
                        )}
                        <button
                          type='button'
                          title={t('aiAgents.aiImage.compareBtn')}
                          onClick={() =>
                            setGraphModal({
                              open: true,
                              compareA: { kind: 'Version', id: ver.id },
                              compareB: drafts[0] ? { kind: 'Draft', id: drafts[0].id } : null,
                            })
                          }
                          className='cursor-pointer rounded border border-stone-200 p-1 text-stone-600 hover:bg-stone-100'
                        >
                          <GitCompare className='h-3.5 w-3.5' aria-hidden='true' />
                        </button>
                        {!isLatest && canRestoreArtwork && (
                          <button
                            type='button'
                            disabled={busyAction !== null}
                            onClick={() => void handleRestoreManual(ver)}
                            className='inline-flex cursor-pointer items-center gap-1 rounded border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-900 hover:bg-orange-100 disabled:opacity-50'
                          >
                            <RotateCcw className='h-3 w-3' aria-hidden='true' />
                            <span>{t('aiAgents.aiImage.restoreBtn')}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Cột 2: Nháp AI · chờ duyệt */}
        <div
          data-testid='ai-drafts-column'
          className='space-y-2 rounded-lg border border-violet-200/80 bg-violet-50/20 p-2.5'
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <span className='font-bold text-violet-950'>
              {t('aiAgents.aiImage.twoColDraftsTitle')} ({drafts.length})
            </span>
            <label className='inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-600'>
              <input
                type='checkbox'
                data-testid='ai-drafts-include-discarded'
                checked={includeDiscarded}
                onChange={(e) => setIncludeDiscarded(e.target.checked)}
                className='h-3.5 w-3.5 accent-violet-600'
              />
              <span>{t('aiAgents.aiImage.showDiscarded')}</span>
            </label>
          </div>

          {loadingDrafts && drafts.length === 0 ? (
            <div className='flex items-center justify-center gap-1.5 py-6 text-stone-500'>
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            </div>
          ) : drafts.length === 0 ? (
            <p className='py-4 text-center text-stone-400 italic'>
              {t('aiAgents.aiImage.draftsEmpty')}
            </p>
          ) : (
            <ul className='space-y-2'>
              {drafts.map((d) => {
                const badge = statusBadge(d);
                const canUse =
                  d.status === 'Ready' && aiImageLevel === 'DraftPerStep' && d.purpose === 'Draft';
                const canDownloadPng =
                  (d.status === 'Ready' || d.status === 'Used') &&
                  aiImageLevel === 'DraftPerStep' &&
                  d.purpose === 'Draft';
                const canDiscard = d.status === 'Ready' || d.status === 'Queued';
                const hasImage = d.status === 'Ready' || d.status === 'Used';
                return (
                  <li
                    key={d.id}
                    data-testid={`ai-draft-card-${d.id}`}
                    className='rounded-lg border border-stone-200 bg-white p-2.5 space-y-2 shadow-2xs'
                  >
                    <div className='flex flex-wrap items-center justify-between gap-1.5'>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {isActiveDraftStatus(d.status) && (
                            <Loader2 className='h-3 w-3 animate-spin' aria-hidden='true' />
                          )}
                          {badge.label}
                        </span>
                        <span className='rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-700'>
                          {d.purpose === 'Reference'
                            ? t('aiAgents.aiImage.purposeReference')
                            : `${t('aiAgents.aiImage.purposeDraft')} · ${toolDisplayName(d.tool, t)}`}
                        </span>
                        {d.backgroundOnly && (
                          <span className='rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium text-teal-800'>
                            {t('aiAgents.aiImage.backgroundOnlyBadge')}
                          </span>
                        )}
                        {d.previousPanelAssetReferenceId && (
                          <span className='rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800'>
                            {t('aiAgents.aiImage.previousPanelBadge')}
                          </span>
                        )}
                        {d.status === 'Discarded' && !d.decidedByUserId && (
                          <span
                            data-testid={`draft-auto-discarded-${d.id}`}
                            className='rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600'
                          >
                            Hệ thống tự bỏ sau 30 ngày
                          </span>
                        )}
                        {d.contentChanged && (
                          <span
                            data-testid={`draft-content-changed-${d.id}`}
                            className='rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900'
                          >
                            ảnh dựa trên nội dung cũ
                          </span>
                        )}
                        {(() => {
                          if (d.seed == null || !d.parentDraftId) return null;
                          const parent = drafts.find((x) => x.id === d.parentDraftId);
                          if (!parent || parent.seed !== d.seed || parent.model !== d.model) {
                            return null;
                          }
                          return (
                            <span
                              data-testid={`draft-kept-seed-${d.id}`}
                              className='rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800'
                            >
                              giữ seed
                            </span>
                          );
                        })()}
                      </div>
                      <span className='text-[11px] text-stone-400'>{formatTime(d.createdAt)}</span>
                    </div>

                    {d.inputStageName && d.inputVersionNumber != null && (
                      <div
                        data-testid={`draft-input-freshness-${d.id}`}
                        className={`text-[11px] font-medium ${
                          d.inputIsCurrent === false ? 'text-amber-800' : 'text-stone-600'
                        }`}
                      >
                        Dựa trên: {d.inputStageName} v{d.inputVersionNumber}{' '}
                        {d.inputIsCurrent === false ? '(đã cũ)' : '(hiện hành)'}
                      </div>
                    )}

                    {hasImage && (
                      <div className='relative flex min-h-28 items-center justify-center rounded-lg border border-stone-200 bg-stone-900/95 p-1.5'>
                        {onPreviewArtwork ? (
                          <button
                            type='button'
                            data-testid={`draft-preview-btn-${d.id}`}
                            disabled={busyAction !== null}
                            onClick={() => void handlePreviewDraft(d)}
                            title={t('aiAgents.aiImage.zoomBtn')}
                            aria-label={t('aiAgents.aiImage.zoomBtn')}
                            className='group relative flex w-full cursor-pointer items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-violet-500'
                          >
                            <AuthenticatedImage
                              src={aiImageDraftsService.getDraftImagePath(seriesId, d.id)}
                              alt={`${panelLabel} AI draft`}
                              showLoader
                              className='max-h-40 w-auto max-w-full rounded object-contain'
                            />
                            <span className='pointer-events-none absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-stone-900/80 px-1.5 py-0.5 text-xs font-semibold text-white opacity-90 group-hover:opacity-100'>
                              <Eye className='h-3.5 w-3.5' aria-hidden='true' />
                              <span>{t('aiAgents.aiImage.zoomBtn')}</span>
                            </span>
                          </button>
                        ) : (
                          <AuthenticatedImage
                            src={aiImageDraftsService.getDraftImagePath(seriesId, d.id)}
                            alt={`${panelLabel} AI draft`}
                            showLoader
                            className='max-h-40 w-auto max-w-full rounded object-contain'
                          />
                        )}
                      </div>
                    )}

                    {d.instruction && (
                      <p
                        data-testid={`draft-instruction-${d.id}`}
                        className='text-xs text-stone-700'
                      >
                        “{d.instruction}”
                      </p>
                    )}

                    {d.status === 'Failed' && d.errorMessage && (
                      <p className='rounded bg-rose-50 px-2 py-1 text-xs text-rose-800'>
                        {d.errorMessage}
                      </p>
                    )}

                    <div className='text-xs text-stone-500'>
                      {d.provider} · {d.model}
                      {d.sha256 ? ` · sha ${d.sha256.slice(0, 8)}` : ''}
                    </div>

                    {/* Nút hành động trên thẻ nháp: Dùng / Bỏ / Sinh lại kèm yêu cầu / Tải PNG / So sánh */}
                    <div className='flex flex-wrap items-center gap-1.5 pt-1 border-t border-stone-100'>
                      {canUse && (
                        <button
                          type='button'
                          data-testid={`draft-use-${d.id}`}
                          disabled={busyAction !== null}
                          onClick={() => void handleUseDraft(d)}
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
                        >
                          <Check className='h-3 w-3' aria-hidden='true' />
                          <span>{t('aiAgents.aiImage.useBtn')}</span>
                        </button>
                      )}

                      {canDownloadPng && (
                        <button
                          type='button'
                          data-testid={`draft-download-${d.id}`}
                          disabled={busyAction !== null}
                          onClick={() => void handleDownloadPng(d)}
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50'
                        >
                          <Download className='h-3 w-3' aria-hidden='true' />
                          <span>{t('aiAgents.aiImage.downloadPngBtn')}</span>
                        </button>
                      )}

                      {hasImage && (
                        <button
                          type='button'
                          data-testid={`draft-regen-toggle-${d.id}`}
                          disabled={busyAction !== null}
                          onClick={() => {
                            setRegenDraftId((cur) => (cur === d.id ? null : d.id));
                            setRegenNote('');
                          }}
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50'
                        >
                          <RefreshCw className='h-3 w-3' aria-hidden='true' />
                          <span>{t('aiAgents.aiImage.regenerateBtn')}</span>
                        </button>
                      )}

                      {hasImage && (
                        <button
                          type='button'
                          data-testid={`draft-compare-${d.id}`}
                          onClick={() =>
                            setGraphModal({
                              open: true,
                              compareA: latestManualVersion
                                ? { kind: 'Version', id: latestManualVersion.id }
                                : null,
                              compareB: { kind: 'Draft', id: d.id },
                            })
                          }
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50'
                        >
                          <GitCompare className='h-3 w-3' aria-hidden='true' />
                          <span>{t('aiAgents.aiImage.compareBtn')}</span>
                        </button>
                      )}

                      {canDiscard && (
                        <button
                          type='button'
                          data-testid={`draft-discard-${d.id}`}
                          disabled={busyAction !== null}
                          onClick={() => void handleDiscardDraft(d)}
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50'
                        >
                          <Trash2 className='h-3 w-3' aria-hidden='true' />
                          <span>
                            {d.status === 'Queued'
                              ? t('aiAgents.aiImage.cancelQueueBtn')
                              : t('aiAgents.aiImage.discardBtn')}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Form nhập yêu cầu sinh lại */}
                    {regenDraftId === d.id && (
                      <div className='flex items-center gap-1.5 pt-1'>
                        <input
                          type='text'
                          data-testid={`draft-regen-input-${d.id}`}
                          value={regenNote}
                          onChange={(e) => setRegenNote(e.target.value)}
                          placeholder={t('aiAgents.aiImage.regeneratePlaceholder')}
                          className='flex-1 rounded border border-stone-300 px-2 py-1 text-xs outline-none focus:border-violet-500'
                        />
                        <button
                          type='button'
                          data-testid={`draft-regen-submit-${d.id}`}
                          disabled={busyAction !== null}
                          onClick={() => void handleRegenerate(d)}
                          className='cursor-pointer rounded bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                        >
                          {t('aiAgents.aiImage.regenerateConfirmBtn')}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Modal đồ thị version AI & so sánh / lớp chồng */}
      {graphModal.open && (
        <AiVersionGraphModal
          isOpen={graphModal.open}
          onClose={() => setGraphModal({ open: false })}
          seriesId={seriesId}
          chapterId={chapterId}
          panelId={panelId}
          panelLabel={panelLabel}
          nameById={nameById}
          initialCompareA={graphModal.compareA}
          initialCompareB={graphModal.compareB}
        />
      )}
    </div>
  );
};
