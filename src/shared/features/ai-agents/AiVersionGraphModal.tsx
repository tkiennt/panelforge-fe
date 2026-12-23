// src/shared/features/ai-agents/AiVersionGraphModal.tsx
/**
 * TASK-425.20 (BE TASK-425.14): Đồ thị version AI đầy đủ, so sánh hai bản bất kỳ
 * (cạnh nhau / thanh trượt / lớp chồng bán trong suốt) và chồng lớp nhanh lên bản đã duyệt của bước trước.
 * Nói bằng ngôn ngữ nghề vẽ (KE_HOACH_AI_SINH_ANH mục 7 & mục 12 bậc 7).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Columns2,
  GitBranch,
  Layers,
  MessageSquareText,
  MoveHorizontal,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, EmptyState, Modal, Spinner, Badge } from '@/shared/ui';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { assignmentService } from '@/services/assignment.service';
import {
  aiImageDraftsService,
  formatAiDownloadRefs,
  hasDeclinedAiDownload,
  type AiVersionGraphDto,
  type AiImageDraftStatus,
  type AiVersionNodeDto,
} from '@/services/aiImageDrafts.service';
import type { AiImageTool } from '@/services/pipeline.service';
import { workStageLabel } from '@/shared/lib/workDisplay';
import {
  parseBoundingBox,
  parseStrictBoundingBox,
  type ParsedBoundingBox,
} from '@/shared/utils/panelBoundingBox';

export type AiCompareMode = 'side-by-side' | 'slider' | 'overlay';

export interface CompareNodeRef {
  kind: 'Version' | 'Draft';
  id: string;
}

export interface AiVersionGraphModalProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  chapterId: string;
  panelId: string;
  panelLabel?: string;
  panels?: Array<{ id: string; label: string }>;
  onSelectPanel?: (panelId: string) => void;
  nameById?: Record<string, string>;
  initialCompareA?: CompareNodeRef | null;
  initialCompareB?: CompareNodeRef | null;
  initialCompareMode?: AiCompareMode;
  /** TASK-425.38 (BE 425.28): Editor/Producer có quyền gỡ dấu AI theo khung cho bản tải AI về vẽ lại. */
  canClearAiMarks?: boolean;
  onAiMarkCleared?: () => void | Promise<void>;
}

interface FlatNode {
  key: string;
  kind: 'Version' | 'Draft';
  id: string;
  label: string;
  sha256?: string | null;
  stageName?: string;
  node: AiVersionNodeDto;
  hasImage: boolean;
}

const nodeKey = (kind: 'Version' | 'Draft', id: string) => `${kind}:${id}`;

function toolLabel(tool: AiImageTool | null | undefined, t: (k: string) => string): string {
  if (tool === 'TextToImage') return t('aiAgents.aiImage.toolTextToImage');
  if (tool === 'LineArt') return t('aiAgents.aiImage.toolLineArt');
  if (tool === 'FlatColor') return t('aiAgents.aiImage.toolFlatColor');
  return t('aiAgents.aiImage.toolNone');
}

const DRAFT_STATUS_KEYS: Record<AiImageDraftStatus, string> = {
  Queued: 'statusQueuedNoPos',
  Running: 'statusRunning',
  Ready: 'graphStatusReady',
  Failed: 'statusFailed',
  Used: 'statusUsed',
  Discarded: 'statusDiscarded',
};

/** Số thứ tự "AI #n" đếm riêng nháp của khung và nháp cả trang, khớp số ở ngăn AI vẽ trang của Artist. */
function numberDrafts(drafts: AiVersionNodeDto[]): Map<string, number> {
  const counts = { page: 0, panel: 0 };
  return new Map(drafts.map((d) => [d.id, ++counts[d.isWholePage ? 'page' : 'panel']]));
}

interface PageCrop {
  box: ParsedBoundingBox;
  width: number;
  height: number;
}

/** Ảnh của một bản; ảnh cả trang chỉ hiện phần của khung đang xem. */
const NodeImage: React.FC<{
  src: string;
  alt: string;
  crop: PageCrop | null;
  className: string;
  style?: React.CSSProperties;
  testId?: string;
}> = ({ src, alt, crop, className, style, testId }) =>
  crop ? (
    <svg
      role='img'
      aria-label={alt}
      width={crop.box.pixelW}
      height={crop.box.pixelH}
      viewBox={`${crop.box.pixelX} ${crop.box.pixelY} ${crop.box.pixelW} ${crop.box.pixelH}`}
      style={style}
      data-testid={testId}
      className={className}
    >
      {/* svg lồng để cắt đúng mép khung: svg ngoài lệch tỉ lệ thì phần thừa không lộ khung bên cạnh */}
      <svg
        x={crop.box.pixelX}
        y={crop.box.pixelY}
        width={crop.box.pixelW}
        height={crop.box.pixelH}
        viewBox={`${crop.box.pixelX} ${crop.box.pixelY} ${crop.box.pixelW} ${crop.box.pixelH}`}
      >
        <image href={src} width={crop.width} height={crop.height} />
      </svg>
    </svg>
  ) : (
    <img
      src={src}
      alt={alt}
      draggable={false}
      style={style}
      data-testid={testId}
      className={className}
    />
  );

export const AiVersionGraphModal: React.FC<AiVersionGraphModalProps> = ({
  isOpen,
  onClose,
  seriesId,
  chapterId,
  panelId,
  panelLabel = 'Panel',
  panels,
  onSelectPanel,
  nameById = {},
  initialCompareA = null,
  initialCompareB = null,
  initialCompareMode = 'side-by-side',
  canClearAiMarks = false,
  onAiMarkCleared,
}) => {
  const { t, lang } = useTranslation('features');
  const [graph, setGraph] = useState<AiVersionGraphDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clearingVersionId, setClearingVersionId] = useState<string | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [compareAKey, setCompareAKey] = useState<string>('');
  const [compareBKey, setCompareBKey] = useState<string>('');
  const [compareMode, setCompareMode] = useState<AiCompareMode>(initialCompareMode);
  const [splitPercent, setSplitPercent] = useState(50);
  const [overlayOpacity, setOverlayOpacity] = useState(50);

  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [loadingImageKeys, setLoadingImageKeys] = useState<Record<string, boolean>>({});
  const blobUrlsRef = useRef<string[]>([]);
  // Ảnh đang tải (ref, không phải state: đổi state trong effect tải ảnh làm effect chạy lại và bỏ mất kết quả)
  const inflightImageKeysRef = useRef<Set<string>>(new Set());
  // Tăng mỗi lần đóng modal: kết quả về sau khi đóng thì bỏ
  const openGenerationRef = useRef(0);
  const sliderFrameRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const handleClearAiMark = async (versionId: string) => {
    if (!canClearAiMarks || clearingVersionId) return;
    if (typeof assignmentService.clearPanelAiMarks !== 'function') return;
    setClearingVersionId(versionId);
    setClearError(null);
    try {
      await assignmentService.clearPanelAiMarks(chapterId, [versionId]);
      setReloadNonce((n) => n + 1);
      await onAiMarkCleared?.();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.data?.message ||
        err?.message ||
        'Không thể gỡ dấu AI cho bản này.';
      setClearError(msg);
    } finally {
      setClearingVersionId(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setLoading(true);
    setError(null);
    aiImageDraftsService
      .getPanelVersionGraph(seriesId, panelId)
      .then((data) => {
        if (!alive) return;
        setGraph(data);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : t('aiAgents.aiImage.graphEmpty'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isOpen, seriesId, panelId, reloadNonce, t]);

  // Dọn blob URL khi đóng modal hoặc unmount
  useEffect(() => {
    if (isOpen) return;
    for (const u of blobUrlsRef.current) {
      URL.revokeObjectURL(u);
    }
    blobUrlsRef.current = [];
    openGenerationRef.current += 1;
    inflightImageKeysRef.current.clear();
    setImageUrls({});
    setLoadingImageKeys({});
  }, [isOpen]);

  useEffect(() => {
    return () => {
      for (const u of blobUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      blobUrlsRef.current = [];
    };
  }, []);

  const pageCrop = useMemo<PageCrop | null>(() => {
    const { boundingBox, pageWidthPx: width, pageHeightPx: height } = graph ?? {};
    if (!boundingBox || !width || !height) return null;
    const strict = parseStrictBoundingBox(boundingBox, width, height);
    // Khung chéo hoặc không viền vẫn cắt được theo hình bao; toạ độ hỏng thì hiện cả trang.
    if (
      strict.ok === false &&
      strict.code !== 'PANEL_NOT_RECTANGULAR' &&
      strict.code !== 'PANEL_BORDERLESS'
    )
      return null;
    return { box: parseBoundingBox(boundingBox, width, height), width, height };
  }, [graph]);
  const cropOf = (node?: AiVersionNodeDto) => (node?.isWholePage ? pageCrop : null);

  const panelNumber = graph?.panelNumber;
  const scopeLabel = useCallback(
    (node: AiVersionNodeDto) => {
      if (node.patchPanelNumber != null)
        return t('aiAgents.aiImage.graphScopePatch', { panelNum: node.patchPanelNumber });
      if (node.isWholePage) return t('aiAgents.aiImage.graphScopePage');
      return panelNumber != null
        ? t('aiAgents.aiImage.graphScopePanel', { panelNum: panelNumber })
        : t('aiAgents.aiImage.graphScopeOwnPanel');
    },
    [panelNumber, t],
  );
  const statusLabel = (status?: AiImageDraftStatus | null) =>
    status ? t(`aiAgents.aiImage.${DRAFT_STATUS_KEYS[status]}`) : '';

  const flatNodes = useMemo<FlatNode[]>(() => {
    if (!graph) return [];
    const list: FlatNode[] = [];
    for (const stg of graph.stages) {
      const stageDraftIndexById = numberDrafts(stg.drafts);
      const stageName = workStageLabel(stg.name, lang);
      for (const v of stg.versions) {
        const downloadRefs = formatAiDownloadRefs(v.aiDownloadDraftIds, stageDraftIndexById);
        const srcTag =
          v.source === 'AiDraft'
            ? t('aiAgents.aiImage.sourceAiDraft')
            : v.source === 'AiThumbnail'
              ? t('aiAgents.aiImage.sourceAiThumbnail')
              : v.source === 'AiDownload'
                ? downloadRefs
                  ? t('aiAgents.aiImage.graphSourceAiDownload', { refs: downloadRefs })
                  : t('aiAgents.aiImage.basedOnAiFallback')
                : hasDeclinedAiDownload(v) && downloadRefs
                  ? `${t('aiAgents.aiImage.graphSourceManual')} · ${t('aiAgents.aiImage.previouslyDownloadedAiBadge', { refs: downloadRefs })}`
                  : t('aiAgents.aiImage.graphSourceManual');
        list.push({
          key: nodeKey('Version', v.id),
          kind: 'Version',
          id: v.id,
          label: `${stageName} · ${scopeLabel(v)} · v${v.versionNumber ?? '?'} (${srcTag})`,
          sha256: v.sha256,
          stageName,
          node: v,
          hasImage: true,
        });
      }
      stg.drafts.forEach((d) => {
        const hasImage = Boolean(d.sha256 || d.status === 'Ready' || d.status === 'Used');
        list.push({
          key: nodeKey('Draft', d.id),
          kind: 'Draft',
          id: d.id,
          label: `${stageName} · ${scopeLabel(d)} · AI #${stageDraftIndexById.get(d.id)} (${toolLabel(d.tool, t)})${
            d.instruction ? ` — “${d.instruction}”` : ''
          }`,
          sha256: d.sha256,
          stageName,
          node: d,
          hasImage,
        });
      });
    }
    graph.references.forEach((r, i) => {
      const hasImage = Boolean(r.sha256 || r.status === 'Ready' || r.status === 'Used');
      list.push({
        key: nodeKey('Draft', r.id),
        kind: 'Draft',
        id: r.id,
        label: `${t('aiAgents.aiImage.purposeReference')} #${i + 1}`,
        sha256: r.sha256,
        node: r,
        hasImage,
      });
    });
    return list;
  }, [graph, t, lang, scopeLabel]);

  const comparableNodes = useMemo(() => flatNodes.filter((n) => n.hasImage), [flatNodes]);
  const nodeByKey = useMemo(() => new Map(flatNodes.map((n) => [n.key, n])), [flatNodes]);

  // Chọn sẵn cặp so sánh khi dữ liệu đồ thị tải xong
  useEffect(() => {
    if (!isOpen || comparableNodes.length === 0) return;
    setCompareMode(initialCompareMode);
    const reqA = initialCompareA ? nodeKey(initialCompareA.kind, initialCompareA.id) : '';
    const reqB = initialCompareB ? nodeKey(initialCompareB.kind, initialCompareB.id) : '';
    if (reqA && nodeByKey.has(reqA)) {
      setCompareAKey(reqA);
    } else if (comparableNodes.length >= 2) {
      setCompareAKey(comparableNodes[comparableNodes.length - 2].key);
    } else {
      setCompareAKey(comparableNodes[0].key);
    }
    if (reqB && nodeByKey.has(reqB)) {
      setCompareBKey(reqB);
    } else {
      setCompareBKey(comparableNodes[comparableNodes.length - 1].key);
    }
  }, [isOpen, comparableNodes, nodeByKey, initialCompareA, initialCompareB, initialCompareMode]);

  // Tải ảnh cho Bản A, Bản B rồi tới mọi bản còn lại để hiện ảnh thu nhỏ trên thẻ
  // (artwork qua access-link ngắn hạn BR-16, nháp qua blob có xác thực)
  useEffect(() => {
    if (!isOpen) return;
    const keysToLoad = [
      ...new Set([compareAKey, compareBKey, ...comparableNodes.map((n) => n.key)]),
    ].filter((k) => k && !imageUrls[k] && !inflightImageKeysRef.current.has(k) && nodeByKey.has(k));
    if (keysToLoad.length === 0) return;
    const generation = openGenerationRef.current;
    const current = () => generation === openGenerationRef.current;
    for (const k of keysToLoad) {
      const item = nodeByKey.get(k);
      if (!item) continue;
      inflightImageKeysRef.current.add(k);
      setLoadingImageKeys((prev) => ({ ...prev, [k]: true }));
      const promise =
        item.kind === 'Version'
          ? artworkService
              .getArtworkAccessLink(chapterId, item.id)
              .then((link) => (link?.url ? resolveArtworkUrl(link.url) : ''))
          : aiImageDraftsService.fetchDraftImageBlobUrl(seriesId, item.id).then((blobUrl) => {
              blobUrlsRef.current.push(blobUrl);
              return blobUrl;
            });
      promise
        .then((url) => {
          if (current() && url) {
            setImageUrls((prev) => ({ ...prev, [k]: url }));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (current()) {
            inflightImageKeysRef.current.delete(k);
            setLoadingImageKeys((prev) => ({ ...prev, [k]: false }));
          }
        });
    }
  }, [
    isOpen,
    compareAKey,
    compareBKey,
    comparableNodes,
    imageUrls,
    nodeByKey,
    chapterId,
    seriesId,
  ]);

  // Ảnh thu nhỏ trên thẻ: xem nhanh từng bản để chọn; bấm vào = đưa bản đó vào Bản B
  const renderThumb = (k: string, label: string) => (
    <button
      type='button'
      data-testid={`graph-thumb-${k}`}
      onClick={() => setCompareBKey(k)}
      title={`${label} → ${t('aiAgents.aiImage.graphPickB')}`}
      className={`block w-full cursor-pointer overflow-hidden rounded border bg-studio-hover ${
        compareBKey === k ? 'border-violet-500' : 'border-studio-line-soft hover:border-violet-300'
      }`}
    >
      {imageUrls[k] ? (
        <NodeImage
          src={imageUrls[k]}
          alt={label}
          crop={cropOf(nodeByKey.get(k)?.node)}
          className='mx-auto h-[110px] w-auto max-w-full object-contain'
        />
      ) : (
        <span className='flex h-[110px] items-center justify-center text-studio-ink-subtle'>
          <Spinner size='sm' tone='current' />
        </span>
      )}
    </button>
  );

  const nodeA = compareAKey ? nodeByKey.get(compareAKey) : undefined;
  const nodeB = compareBKey ? nodeByKey.get(compareBKey) : undefined;
  const urlA = compareAKey ? imageUrls[compareAKey] : undefined;
  const urlB = compareBKey ? imageUrls[compareBKey] : undefined;
  const isSameSha256 = Boolean(
    nodeA?.sha256 && nodeB?.sha256 && nodeA.id !== nodeB.id && nodeA.sha256 === nodeB.sha256,
  );

  const updateSplitFromClientX = (clientX: number) => {
    const rect = sliderFrameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.round(Math.min(100, Math.max(0, pct))));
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

  const applyPriorOverlay = (priorVersionId: string, target: CompareNodeRef) => {
    setCompareAKey(nodeKey('Version', priorVersionId));
    setCompareBKey(nodeKey(target.kind, target.id));
    setCompareMode('overlay');
    setOverlayOpacity(55);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='full'
      closeLabel={t('aiAgents.aiImage.graphClose')}
      title={t('aiAgents.aiImage.graphModalTitle', { panel: panelLabel })}
    >
      <div className='space-y-5 text-xs text-studio-ink' data-testid='ai-version-graph-modal'>
        {panels && panels.length > 1 && onSelectPanel && (
          <div className='flex flex-wrap items-center gap-1.5'>
            {panels.map((p) => (
              <button
                key={p.id}
                type='button'
                onClick={() => onSelectPanel(p.id)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  p.id === panelId
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : 'border-studio-line-soft bg-white text-studio-ink hover:bg-studio-hover'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <div className='flex items-center justify-center gap-2 py-12 text-studio-ink-subtle'>
            <Spinner size='sm' tone='current' />
            <span>{t('aiAgents.aiImage.graphLoading')}</span>
          </div>
        ) : error ? (
          <Alert tone='danger'>{error}</Alert>
        ) : !graph || (graph.stages.length === 0 && graph.references.length === 0) ? (
          <EmptyState title={t('aiAgents.aiImage.graphEmpty')} />
        ) : (
          <>
            {/* Đồ thị hai dòng song song qua từng bước */}
            {clearError && (
              <Alert tone='danger' data-testid='graph-clear-ai-mark-error'>
                {clearError}
              </Alert>
            )}
            <div className='space-y-3' data-testid='ai-version-graph-stages'>
              {graph.stages.map((stage) => {
                const overlayTarget: CompareNodeRef | null = stage.currentVersionId
                  ? { kind: 'Version', id: stage.currentVersionId }
                  : (() => {
                      const readyDraft = [...stage.drafts]
                        .reverse()
                        .find((d) => d.sha256 || d.status === 'Ready' || d.status === 'Used');
                      return readyDraft ? { kind: 'Draft', id: readyDraft.id } : null;
                    })();
                return (
                  <section
                    key={stage.stageId}
                    data-testid={`graph-stage-${stage.stageId}`}
                    className='rounded-xl border border-studio-line-soft bg-[#FAF9F5] p-3.5 space-y-3'
                  >
                    <div className='flex flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft pb-2'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <span className='inline-flex h-5 w-5 items-center justify-center rounded-full bg-studio-ink font-mono text-xs font-bold text-studio-paper-pure'>
                          {stage.stageOrder}
                        </span>
                        <h3 className='text-sm font-bold text-studio-ink'>
                          {workStageLabel(stage.name, lang)}
                        </h3>
                        {stage.aiImageTool !== 'None' && (
                          <Badge tone='ai' size='sm'>
                            <Sparkles className='h-3 w-3' aria-hidden='true' />
                            {toolLabel(stage.aiImageTool, t)}
                          </Badge>
                        )}
                        {stage.aiPixelsInFinal && (
                          <Badge tone='brand' size='sm'>
                            {t('aiAgents.aiImage.graphPixelsInFinal')}
                          </Badge>
                        )}
                      </div>
                      {stage.approvedPriorVersionId && overlayTarget && (
                        <button
                          type='button'
                          data-testid={`graph-overlay-prior-${stage.stageId}`}
                          onClick={() =>
                            applyPriorOverlay(stage.approvedPriorVersionId!, overlayTarget)
                          }
                          className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-900 hover:bg-violet-100'
                        >
                          <Layers className='h-3.5 w-3.5' aria-hidden='true' />
                          <span>{t('aiAgents.aiImage.graphOverlayPriorBtn')}</span>
                        </button>
                      )}
                    </div>

                    <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
                      {/* Dòng chính (Thủ công & Đã dùng) */}
                      <div className='space-y-2 rounded-lg border border-studio-line-soft bg-white p-2.5'>
                        <div className='font-bold text-studio-ink'>
                          {t('aiAgents.aiImage.graphManualLane')} ({stage.versions.length})
                        </div>
                        {stage.versions.length === 0 ? (
                          <p className='text-studio-ink-subtle italic'>
                            {t('aiAgents.aiImage.manualEmpty')}
                          </p>
                        ) : (
                          <ol className='flex items-stretch gap-2 overflow-x-auto pb-1'>
                            {(() => {
                              const stageDraftIndexById = numberDrafts(stage.drafts);
                              return stage.versions.map((v) => {
                                const k = nodeKey('Version', v.id);
                                const isDirectAi =
                                  v.source === 'AiDraft' || v.source === 'AiThumbnail';
                                const isAiDownload = v.source === 'AiDownload';
                                const isDeclinedDownload = hasDeclinedAiDownload(v);
                                const downloadRefs = formatAiDownloadRefs(
                                  v.aiDownloadDraftIds,
                                  stageDraftIndexById,
                                );
                                return (
                                  <li
                                    key={v.id}
                                    data-testid={`graph-version-${v.id}`}
                                    className={`shrink-0 min-w-[170px] rounded-lg border p-2 space-y-1 ${
                                      v.isCurrent
                                        ? 'border-studio-accent-border bg-studio-accent-soft'
                                        : 'border-studio-line-soft bg-[#FCFBF8]'
                                    }`}
                                  >
                                    <div className='flex flex-wrap items-center justify-between gap-1'>
                                      <span className='font-bold text-studio-ink'>
                                        {scopeLabel(v)} ·{' '}
                                        <span className='font-mono'>v{v.versionNumber ?? '?'}</span>
                                      </span>
                                      <div className='flex flex-wrap items-center gap-1'>
                                        {v.isCurrent && (
                                          <span className='text-xs font-semibold text-studio-success'>
                                            {t('aiAgents.aiImage.graphCurrentBadge')}
                                          </span>
                                        )}
                                        {isDirectAi && (
                                          <Badge tone='ai' size='sm'>
                                            {v.source === 'AiDraft'
                                              ? t('aiAgents.aiImage.graphSourceAiDraft')
                                              : t('aiAgents.aiImage.graphSourceAiThumbnail')}
                                          </Badge>
                                        )}
                                        {isAiDownload && (
                                          <Badge
                                            tone='ai'
                                            size='sm'
                                            data-testid={`graph-version-ai-download-${v.id}`}
                                          >
                                            {downloadRefs
                                              ? t('aiAgents.aiImage.basedOnAiBadge', {
                                                  refs: downloadRefs,
                                                })
                                              : t('aiAgents.aiImage.basedOnAiFallback')}
                                          </Badge>
                                        )}
                                        {isDeclinedDownload && (
                                          <Badge
                                            tone='warning'
                                            size='sm'
                                            data-testid={`graph-version-ai-declined-${v.id}`}
                                            title={t(
                                              'aiAgents.aiImage.previouslyDownloadedAiTitle',
                                            )}
                                          >
                                            {downloadRefs
                                              ? t('aiAgents.aiImage.previouslyDownloadedAiBadge', {
                                                  refs: downloadRefs,
                                                })
                                              : t(
                                                  'aiAgents.aiImage.previouslyDownloadedAiFallback',
                                                )}
                                          </Badge>
                                        )}
                                      </div>
                                    </div>
                                    <div className='text-xs text-studio-ink-muted'>
                                      {nameById[v.byUserId] || v.byUserId.slice(0, 8)} ·{' '}
                                      {formatTime(v.createdAt)}
                                    </div>
                                    {renderThumb(
                                      k,
                                      `${scopeLabel(v)} · v${v.versionNumber ?? '?'}`,
                                    )}
                                    {v.sha256 && (
                                      <div className='font-mono text-xs text-studio-ink-subtle'>
                                        sha: {v.sha256.slice(0, 8)}
                                      </div>
                                    )}
                                    <div className='flex gap-1 pt-1'>
                                      <button
                                        type='button'
                                        onClick={() => setCompareAKey(k)}
                                        className={`flex-1 cursor-pointer rounded border px-1.5 py-0.5 text-xs font-semibold ${
                                          compareAKey === k
                                            ? 'border-studio-accent bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover'
                                            : 'border-studio-line-soft bg-white text-studio-ink hover:bg-studio-hover'
                                        }`}
                                      >
                                        {t('aiAgents.aiImage.graphPickA')}
                                      </button>
                                      <button
                                        type='button'
                                        onClick={() => setCompareBKey(k)}
                                        className={`flex-1 cursor-pointer rounded border px-1.5 py-0.5 text-xs font-semibold ${
                                          compareBKey === k
                                            ? 'border-violet-600 bg-violet-600 text-white'
                                            : 'border-studio-line-soft bg-white text-studio-ink hover:bg-studio-hover'
                                        }`}
                                      >
                                        {t('aiAgents.aiImage.graphPickB')}
                                      </button>
                                    </div>
                                    {canClearAiMarks && isAiDownload && !isDirectAi && (
                                      <button
                                        type='button'
                                        data-testid={`graph-clear-ai-mark-${v.id}`}
                                        disabled={clearingVersionId !== null}
                                        onClick={() => void handleClearAiMark(v.id)}
                                        className='mt-1 w-full cursor-pointer rounded border border-studio-success/40 bg-studio-mint-soft px-2 py-0.5 text-xs font-semibold text-studio-success hover:bg-studio-mint-soft disabled:opacity-50'
                                      >
                                        {clearingVersionId === v.id ? 'Đang gỡ...' : 'Gỡ dấu AI'}
                                      </button>
                                    )}
                                  </li>
                                );
                              });
                            })()}
                          </ol>
                        )}
                      </div>

                      {/* Dòng nháp AI song song */}
                      <div className='space-y-2 rounded-lg border border-violet-200/80 bg-violet-50/20 p-2.5'>
                        <div className='flex items-center gap-1.5 font-bold text-violet-900'>
                          <GitBranch className='h-3.5 w-3.5' aria-hidden='true' />
                          <span>
                            {t('aiAgents.aiImage.graphAiLane')} ({stage.drafts.length})
                          </span>
                        </div>
                        {stage.drafts.length === 0 ? (
                          <p className='text-studio-ink-subtle italic'>
                            {t('aiAgents.aiImage.draftsEmpty')}
                          </p>
                        ) : (
                          <ol className='flex items-stretch gap-2 overflow-x-auto pb-1'>
                            {stage.drafts.map((d) => {
                              const k = nodeKey('Draft', d.id);
                              const draftNumber = numberDrafts(stage.drafts).get(d.id);
                              const canCompare = Boolean(
                                d.sha256 || d.status === 'Ready' || d.status === 'Used',
                              );
                              return (
                                <li
                                  key={d.id}
                                  data-testid={`graph-draft-${d.id}`}
                                  className={`shrink-0 min-w-[180px] rounded-lg border p-2 space-y-1 ${
                                    d.status === 'Discarded'
                                      ? 'border-dashed border-studio-line-control bg-studio-hover opacity-75'
                                      : 'border-violet-200 bg-white'
                                  }`}
                                >
                                  <div className='flex items-center justify-between gap-1'>
                                    <span className='font-bold text-violet-900'>
                                      {scopeLabel(d)} ·{' '}
                                      <span className='font-mono'>AI #{draftNumber}</span>
                                    </span>
                                    <span className='rounded bg-studio-hover px-1.5 py-0.2 text-xs font-semibold text-studio-ink'>
                                      {statusLabel(d.status)}
                                    </span>
                                  </div>
                                  <div className='text-xs text-studio-ink-muted'>
                                    {toolLabel(d.tool, t)} · {formatTime(d.createdAt)}
                                  </div>
                                  <div className='flex flex-wrap gap-1'>
                                    {d.parentDraftId && (
                                      <span className='rounded bg-studio-info/10 px-1.5 py-0.2 text-xs text-studio-info'>
                                        {t('aiAgents.aiImage.graphRegeneratedFrom')}
                                      </span>
                                    )}
                                    {d.inputAssetReferenceId && (
                                      <span className='rounded bg-studio-warning-soft px-1.5 py-0.2 text-xs text-studio-warning'>
                                        {t('aiAgents.aiImage.graphFromPriorInput')}
                                      </span>
                                    )}
                                    {d.previousPanelAssetReferenceId && (
                                      <span className='rounded bg-studio-info/10 px-1.5 py-0.2 text-xs text-studio-info'>
                                        {t('aiAgents.aiImage.previousPanelBadge')}
                                      </span>
                                    )}
                                    {d.usedAssetReferenceId && (
                                      <span className='rounded bg-studio-mint-soft px-1.5 py-0.2 text-xs font-semibold text-studio-success'>
                                        {t('aiAgents.aiImage.graphUsedAsVersion')}
                                      </span>
                                    )}
                                  </div>
                                  {d.instruction && (
                                    <p
                                      data-testid={`graph-draft-instruction-${d.id}`}
                                      title={d.instruction}
                                      className='flex max-w-[200px] items-start gap-1 rounded bg-violet-50 px-1.5 py-1 text-xs text-violet-900'
                                    >
                                      <MessageSquareText
                                        className='mt-0.5 h-3 w-3 shrink-0'
                                        aria-hidden='true'
                                      />
                                      <span className='line-clamp-3 break-words'>
                                        “{d.instruction}”
                                      </span>
                                    </p>
                                  )}
                                  {canCompare &&
                                    renderThumb(k, `${scopeLabel(d)} · AI #${draftNumber}`)}
                                  {d.sha256 && (
                                    <div className='font-mono text-xs text-studio-ink-subtle'>
                                      sha: {d.sha256.slice(0, 8)}
                                    </div>
                                  )}
                                  {canCompare && (
                                    <div className='flex gap-1 pt-1'>
                                      <button
                                        type='button'
                                        onClick={() => setCompareAKey(k)}
                                        className={`flex-1 cursor-pointer rounded border px-1.5 py-0.5 text-xs font-semibold ${
                                          compareAKey === k
                                            ? 'border-studio-accent bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover'
                                            : 'border-studio-line-soft bg-white text-studio-ink hover:bg-studio-hover'
                                        }`}
                                      >
                                        {t('aiAgents.aiImage.graphPickA')}
                                      </button>
                                      <button
                                        type='button'
                                        onClick={() => setCompareBKey(k)}
                                        className={`flex-1 cursor-pointer rounded border px-1.5 py-0.5 text-xs font-semibold ${
                                          compareBKey === k
                                            ? 'border-violet-600 bg-violet-600 text-white'
                                            : 'border-studio-line-soft bg-white text-studio-ink hover:bg-studio-hover'
                                        }`}
                                      >
                                        {t('aiAgents.aiImage.graphPickB')}
                                      </button>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}

              {/* Ảnh tham khảo độc lập */}
              {graph.references.length > 0 && (
                <section className='rounded-xl border border-dashed border-studio-line-control bg-white p-3 space-y-2'>
                  <h4 className='font-bold text-studio-ink'>
                    {t('aiAgents.aiImage.graphReferencesTitle')} ({graph.references.length})
                  </h4>
                  <div className='flex flex-wrap gap-2'>
                    {graph.references.map((r, i) => {
                      const k = nodeKey('Draft', r.id);
                      const canCompare = Boolean(r.sha256 || r.status === 'Ready');
                      return (
                        <div
                          key={r.id}
                          className='rounded-lg border border-studio-line-soft bg-[#FAF9F5] px-2.5 py-1.5 space-y-1'
                        >
                          <div className='font-semibold text-studio-ink'>
                            {t('aiAgents.aiImage.purposeReference')} #{i + 1} ·{' '}
                            {statusLabel(r.status)}
                          </div>
                          {canCompare &&
                            renderThumb(k, `${t('aiAgents.aiImage.purposeReference')} #${i + 1}`)}
                          {canCompare && (
                            <div className='flex gap-1'>
                              <button
                                type='button'
                                onClick={() => setCompareAKey(k)}
                                className='cursor-pointer rounded border border-studio-line-soft bg-white px-2 py-0.5 text-xs font-semibold hover:bg-studio-hover'
                              >
                                {t('aiAgents.aiImage.graphPickA')}
                              </button>
                              <button
                                type='button'
                                onClick={() => setCompareBKey(k)}
                                className='cursor-pointer rounded border border-studio-line-soft bg-white px-2 py-0.5 text-xs font-semibold hover:bg-studio-hover'
                              >
                                {t('aiAgents.aiImage.graphPickB')}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Khung so sánh hai bản bất kỳ + Lớp chồng */}
            {comparableNodes.length > 0 && (
              <section
                data-testid='ai-compare-panel'
                className='space-y-3 rounded-xl border border-studio-line-soft bg-white p-4'
              >
                <div className='flex flex-wrap items-end justify-between gap-3 border-b border-studio-line-soft pb-3'>
                  <div className='flex flex-wrap items-end gap-3'>
                    <label className='flex flex-col gap-1 font-semibold text-studio-ink'>
                      <span>{t('aiAgents.aiImage.compareLabelA')}</span>
                      <select
                        data-testid='ai-compare-select-a'
                        value={compareAKey}
                        onChange={(e) => setCompareAKey(e.target.value)}
                        className='rounded-lg border border-studio-line-control bg-white px-2.5 py-1.5 text-xs font-medium'
                      >
                        {comparableNodes.map((n) => (
                          <option key={n.key} value={n.key}>
                            {n.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className='flex flex-col gap-1 font-semibold text-studio-ink'>
                      <span>{t('aiAgents.aiImage.compareLabelB')}</span>
                      <select
                        data-testid='ai-compare-select-b'
                        value={compareBKey}
                        onChange={(e) => setCompareBKey(e.target.value)}
                        className='rounded-lg border border-studio-line-control bg-white px-2.5 py-1.5 text-xs font-medium'
                      >
                        {comparableNodes.map((n) => (
                          <option key={n.key} value={n.key}>
                            {n.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {isSameSha256 && (
                      <span
                        data-testid='compare-same-sha256'
                        className='inline-flex items-center gap-1 rounded-full border border-studio-success/40 bg-studio-mint-soft px-2.5 py-1 text-xs font-semibold text-studio-success'
                      >
                        <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
                        {t('aiAgents.aiImage.compareSameSha256')}
                      </span>
                    )}
                  </div>

                  <div
                    role='tablist'
                    className='inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-hover p-1'
                  >
                    {(
                      [
                        {
                          mode: 'side-by-side' as const,
                          icon: Columns2,
                          label: t('aiAgents.aiImage.compareModeSideBySide'),
                        },
                        {
                          mode: 'slider' as const,
                          icon: SlidersHorizontal,
                          label: t('aiAgents.aiImage.compareModeSlider'),
                        },
                        {
                          mode: 'overlay' as const,
                          icon: Layers,
                          label: t('aiAgents.aiImage.compareModeOverlay'),
                        },
                      ] as const
                    ).map(({ mode, icon: Icon, label }) => (
                      <button
                        key={mode}
                        type='button'
                        role='tab'
                        data-testid={`ai-compare-mode-${mode}`}
                        aria-selected={compareMode === mode}
                        onClick={() => setCompareMode(mode)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          compareMode === mode
                            ? 'bg-violet-600 text-white'
                            : 'text-studio-ink hover:bg-studio-track'
                        }`}
                      >
                        <Icon className='h-3.5 w-3.5' aria-hidden='true' />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {compareMode === 'side-by-side' ? (
                  <div
                    data-testid='ai-compare-side-by-side'
                    className='grid grid-cols-1 gap-4 rounded-xl bg-studio-hover p-4 md:grid-cols-2'
                  >
                    {[
                      {
                        key: 'a',
                        node: nodeA,
                        url: urlA,
                        loadingImg: loadingImageKeys[compareAKey],
                      },
                      {
                        key: 'b',
                        node: nodeB,
                        url: urlB,
                        loadingImg: loadingImageKeys[compareBKey],
                      },
                    ].map((side) => (
                      <figure key={side.key} className='flex flex-col items-center gap-2'>
                        <figcaption className='rounded-full border border-studio-line-soft bg-white px-3 py-0.5 text-xs font-semibold text-studio-ink'>
                          {side.node?.label ?? '—'}
                        </figcaption>
                        <div className='flex min-h-[240px] w-full items-center justify-center rounded-lg border border-studio-line-soft bg-white p-2'>
                          {side.url ? (
                            <NodeImage
                              src={side.url}
                              alt={side.node?.label ?? ''}
                              crop={cropOf(side.node?.node)}
                              className='h-auto max-h-[52vh] w-auto max-w-full object-contain'
                            />
                          ) : side.loadingImg ? (
                            <span className='inline-flex items-center gap-1.5 text-studio-ink-subtle'>
                              <Spinner size='sm' tone='current' />
                              {t('aiAgents.aiImage.compareLoadingImage')}
                            </span>
                          ) : (
                            <span className='text-studio-ink-subtle'>
                              {t('aiAgents.aiImage.compareNoImage')}
                            </span>
                          )}
                        </div>
                      </figure>
                    ))}
                  </div>
                ) : compareMode === 'slider' ? (
                  <div
                    data-testid='ai-compare-slider'
                    className='flex flex-col items-center gap-3 rounded-xl bg-studio-hover p-4'
                  >
                    <div
                      ref={sliderFrameRef}
                      onPointerDown={(e) => {
                        draggingRef.current = true;
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        updateSplitFromClientX(e.clientX);
                      }}
                      onPointerMove={(e) => {
                        if (draggingRef.current) updateSplitFromClientX(e.clientX);
                      }}
                      onPointerUp={() => {
                        draggingRef.current = false;
                      }}
                      onPointerCancel={() => {
                        draggingRef.current = false;
                      }}
                      className='relative inline-block cursor-ew-resize select-none overflow-hidden rounded-lg border border-studio-line-soft bg-white'
                    >
                      {urlB ? (
                        <NodeImage
                          src={urlB}
                          alt={nodeB?.label ?? ''}
                          crop={cropOf(nodeB?.node)}
                          className='block h-auto max-h-[55vh] w-auto max-w-full object-contain'
                        />
                      ) : (
                        <div className='flex h-[40vh] w-[320px] items-center justify-center text-studio-ink-subtle'>
                          {t('aiAgents.aiImage.compareNoImage')}
                        </div>
                      )}
                      {urlA && (
                        <div
                          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                          className='pointer-events-none absolute inset-0'
                        >
                          <NodeImage
                            src={urlA}
                            alt={nodeA?.label ?? ''}
                            crop={cropOf(nodeA?.node)}
                            className='h-full w-full object-contain'
                          />
                        </div>
                      )}
                      <div
                        aria-hidden='true'
                        style={{ left: `${splitPercent}%` }}
                        className='pointer-events-none absolute inset-y-0 -ml-px w-0.5 bg-violet-600'
                      >
                        <span className='absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-violet-600 text-white shadow'>
                          <MoveHorizontal className='h-3.5 w-3.5' />
                        </span>
                      </div>
                    </div>
                    <input
                      type='range'
                      min={0}
                      max={100}
                      value={splitPercent}
                      onChange={(e) => setSplitPercent(Number(e.target.value))}
                      aria-label={t('aiAgents.aiImage.compareSliderAria')}
                      data-testid='ai-compare-slider-input'
                      className='w-full max-w-md accent-violet-600'
                    />
                  </div>
                ) : (
                  <div
                    data-testid='ai-compare-overlay'
                    className='flex flex-col items-center gap-3 rounded-xl bg-studio-hover p-4'
                  >
                    <div className='relative inline-block overflow-hidden rounded-lg border border-studio-line-soft bg-white'>
                      {urlA ? (
                        <NodeImage
                          src={urlA}
                          alt={nodeA?.label ?? ''}
                          crop={cropOf(nodeA?.node)}
                          className='block h-auto max-h-[55vh] w-auto max-w-full object-contain'
                        />
                      ) : (
                        <div className='flex h-[40vh] w-[320px] items-center justify-center text-studio-ink-subtle'>
                          {t('aiAgents.aiImage.compareNoImage')}
                        </div>
                      )}
                      {urlB && (
                        <NodeImage
                          src={urlB}
                          alt={nodeB?.label ?? ''}
                          crop={cropOf(nodeB?.node)}
                          testId='ai-compare-overlay-img'
                          style={{ opacity: overlayOpacity / 100 }}
                          className='pointer-events-none absolute inset-0 h-full w-full object-contain'
                        />
                      )}
                    </div>
                    <label className='flex w-full max-w-md items-center gap-3 font-semibold text-studio-ink'>
                      <span className='shrink-0'>
                        {t('aiAgents.aiImage.compareOverlayOpacity', { pct: overlayOpacity })}
                      </span>
                      <input
                        type='range'
                        min={0}
                        max={100}
                        value={overlayOpacity}
                        onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                        data-testid='ai-compare-overlay-opacity'
                        className='flex-1 accent-violet-600'
                      />
                    </label>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
