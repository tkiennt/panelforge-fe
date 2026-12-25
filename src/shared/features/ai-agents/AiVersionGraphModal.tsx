// src/shared/features/ai-agents/AiVersionGraphModal.tsx
/**
 * TASK-425.20 (BE TASK-425.14): Đồ thị version AI đầy đủ, so sánh hai bản bất kỳ
 * (cạnh nhau / thanh trượt / lớp chồng bán trong suốt) và chồng lớp nhanh lên bản đã duyệt của bước trước.
 * Nói bằng ngôn ngữ nghề vẽ (KE_HOACH_AI_SINH_ANH mục 7 & mục 12 bậc 7).
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert, Button, EmptyState, Modal, Spinner } from '@/shared/ui';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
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
  const compareTabsId = useId();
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
        t('aiAgents.aiImage.graphClearAiMarkError');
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

  /** Ảnh thu nhỏ: xem nhanh từng bản; bấm vào = đưa bản đó vào Bản B. */
  const renderThumb = (k: string, label: string, sha256?: string | null) => (
    <button
      type='button'
      data-testid={`graph-thumb-${k}`}
      onClick={() => setCompareBKey(k)}
      aria-label={`${label} → ${t('aiAgents.aiImage.graphPickB')}`}
      title={sha256 ? `SHA ${sha256.slice(0, 8)}` : undefined}
      className='focus-ring block h-14 w-20 shrink-0 cursor-pointer overflow-hidden border border-studio-line bg-studio-paper-pure hover:border-studio-ink'
    >
      {imageUrls[k] ? (
        <NodeImage
          src={imageUrls[k]}
          alt={label}
          crop={cropOf(nodeByKey.get(k)?.node)}
          className='h-full w-full object-contain'
        />
      ) : (
        <span className='flex h-full items-center justify-center text-studio-ink-subtle'>
          {loadingImageKeys[k] && <Spinner size='sm' tone='current' />}
        </span>
      )}
    </button>
  );

  const renderPickers = (k: string, label: string) => (
    <div className='flex shrink-0' role='group' aria-label={label}>
      {(
        [
          ['A', compareAKey, setCompareAKey, t('aiAgents.aiImage.graphPickA')],
          ['B', compareBKey, setCompareBKey, t('aiAgents.aiImage.graphPickB')],
        ] as const
      ).map(([letter, activeKey, pick, pickLabel]) => (
        <button
          key={letter}
          type='button'
          aria-label={pickLabel}
          aria-pressed={activeKey === k}
          title={pickLabel}
          onClick={() => pick(k)}
          className={cn(
            'focus-ring size-8 cursor-pointer border border-studio-ink text-xs font-bold max-md:size-10',
            letter === 'B' && '-ml-px',
            activeKey === k
              ? 'bg-studio-ink text-studio-paper-pure'
              : 'bg-studio-paper-pure text-studio-ink hover:bg-studio-hover',
          )}
        >
          {letter}
        </button>
      ))}
    </div>
  );

  /** Các dòng phụ của một bản, bỏ dòng trống. */
  const joinFacts = (...facts: Array<string | null | undefined | false>) =>
    facts.filter(Boolean).join(' · ');

  const renderVersion = (v: AiVersionNodeDto, draftNumbers: Map<string, number>) => {
    const k = nodeKey('Version', v.id);
    const label = `${scopeLabel(v)} · v${v.versionNumber ?? '?'}`;
    const downloadRefs = formatAiDownloadRefs(v.aiDownloadDraftIds, draftNumbers);
    return (
      <li key={v.id} data-testid={`graph-version-${v.id}`} className='relative py-2.5 pl-5'>
        <span
          aria-hidden='true'
          className={cn(
            'absolute top-4 -left-1 size-2',
            v.isCurrent ? 'bg-studio-accent' : 'bg-studio-ink',
          )}
        />
        <div className='flex items-start gap-3'>
          {renderThumb(k, label, v.sha256)}
          <div className='min-w-0 flex-1 space-y-0.5'>
            <p className='font-semibold text-studio-ink'>{label}</p>
            {v.isCurrent && (
              <p className='font-medium text-studio-accent-text'>
                {t('aiAgents.aiImage.graphCurrentBadge')}
              </p>
            )}
            <p className='text-studio-ink-muted'>
              {joinFacts(nameById[v.byUserId], formatTime(v.createdAt))}
            </p>
            {(v.source === 'AiDraft' || v.source === 'AiThumbnail') && (
              <p className='text-studio-ink-muted'>
                {v.source === 'AiDraft'
                  ? t('aiAgents.aiImage.graphSourceAiDraft')
                  : t('aiAgents.aiImage.graphSourceAiThumbnail')}
              </p>
            )}
            {v.source === 'AiDownload' && (
              <p
                className='text-studio-ink-muted'
                data-testid={`graph-version-ai-download-${v.id}`}
              >
                {downloadRefs
                  ? t('aiAgents.aiImage.basedOnAiBadge', { refs: downloadRefs })
                  : t('aiAgents.aiImage.basedOnAiFallback')}
              </p>
            )}
            {hasDeclinedAiDownload(v) && (
              <p
                className='text-studio-ink-muted'
                data-testid={`graph-version-ai-declined-${v.id}`}
                title={t('aiAgents.aiImage.previouslyDownloadedAiTitle')}
              >
                {downloadRefs
                  ? t('aiAgents.aiImage.previouslyDownloadedAiBadge', { refs: downloadRefs })
                  : t('aiAgents.aiImage.previouslyDownloadedAiFallback')}
              </p>
            )}
            {canClearAiMarks && v.source === 'AiDownload' && (
              <Button
                size='sm'
                variant='secondary'
                className='mt-1'
                data-testid={`graph-clear-ai-mark-${v.id}`}
                disabled={clearingVersionId !== null}
                onClick={() => void handleClearAiMark(v.id)}
              >
                {clearingVersionId === v.id
                  ? t('aiAgents.aiImage.graphClearingAiMark')
                  : t('aiAgents.aiImage.graphClearAiMark')}
              </Button>
            )}
          </div>
          {renderPickers(k, label)}
        </div>
      </li>
    );
  };

  const renderDraft = (d: AiVersionNodeDto, draftNumber?: number) => {
    const k = nodeKey('Draft', d.id);
    const label = `${scopeLabel(d)} · AI #${draftNumber}`;
    const canCompare = Boolean(nodeByKey.get(k)?.hasImage);
    const origin = joinFacts(
      d.parentDraftId && t('aiAgents.aiImage.graphRegeneratedFrom'),
      d.inputAssetReferenceId && t('aiAgents.aiImage.graphFromPriorInput'),
      d.previousPanelAssetReferenceId && t('aiAgents.aiImage.previousPanelBadge'),
      // "Đã dùng" ở dòng trạng thái đã nói đúng ý này.
      d.usedAssetReferenceId && d.status !== 'Used' && t('aiAgents.aiImage.graphUsedAsVersion'),
    );
    return (
      <li key={d.id} data-testid={`graph-draft-${d.id}`} className='relative py-2.5 pl-5'>
        <span
          aria-hidden='true'
          className={cn(
            'absolute top-4 -left-1 size-2',
            d.status === 'Failed'
              ? 'bg-studio-danger'
              : d.status === 'Used'
                ? 'bg-studio-ink'
                : 'bg-studio-line-control',
          )}
        />
        <div className='flex items-start gap-3'>
          {canCompare && renderThumb(k, label, d.sha256)}
          <div className='min-w-0 flex-1 space-y-0.5'>
            <p className='font-semibold text-studio-ink'>{label}</p>
            <p className={d.status === 'Failed' ? 'text-studio-danger' : 'text-studio-ink-muted'}>
              {statusLabel(d.status)}
            </p>
            <p className='text-studio-ink-muted'>
              {toolLabel(d.tool, t)} ·{' '}
              <span className='whitespace-nowrap'>{formatTime(d.createdAt)}</span>
            </p>
            {origin && <p className='text-studio-ink-muted'>{origin}</p>}
            {d.instruction && (
              <p
                data-testid={`graph-draft-instruction-${d.id}`}
                title={d.instruction}
                className='line-clamp-2 break-words text-studio-ink'
              >
                “{d.instruction}”
              </p>
            )}
          </div>
          {canCompare && renderPickers(k, label)}
        </div>
      </li>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='full'
      closeLabel={t('aiAgents.aiImage.graphClose')}
      title={t('aiAgents.aiImage.graphModalTitle', { panel: panelLabel })}
    >
      <div className='space-y-4 text-xs text-studio-ink' data-testid='ai-version-graph-modal'>
        {panels && panels.length > 1 && onSelectPanel && (
          <FilterChips
            options={panels}
            value={panelId}
            onChange={onSelectPanel}
            aria-label={t('aiAgents.aiImage.graphPanelPicker')}
          />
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
            {clearError && (
              <Alert tone='danger' data-testid='graph-clear-ai-mark-error'>
                {clearError}
              </Alert>
            )}
            <div className='grid grid-cols-1 items-start gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]'>
              {/* Các bản theo từng bước: trục đen là bản chính, nhánh xám là nháp AI */}
              <div
                className='min-w-0 divide-y divide-studio-line border-y border-studio-line'
                data-testid='ai-version-graph-stages'
              >
                {graph.stages.map((stage) => {
                  const draftNumbers = numberDrafts(stage.drafts);
                  const readyDraft = [...stage.drafts]
                    .reverse()
                    .find((d) => d.sha256 || d.status === 'Ready' || d.status === 'Used');
                  const overlayTarget: CompareNodeRef | null = stage.currentVersionId
                    ? { kind: 'Version', id: stage.currentVersionId }
                    : readyDraft
                      ? { kind: 'Draft', id: readyDraft.id }
                      : null;
                  return (
                    <section
                      key={stage.stageId}
                      data-testid={`graph-stage-${stage.stageId}`}
                      className='py-4'
                    >
                      <div className='mb-1 flex min-h-8 flex-wrap items-center gap-x-2'>
                        <h3 className='text-sm font-bold text-studio-ink'>
                          {workStageLabel(stage.name, lang)}
                        </h3>
                        {stage.aiPixelsInFinal && (
                          <span className='text-studio-ink-muted'>
                            {t('aiAgents.aiImage.graphPixelsInFinal')}
                          </span>
                        )}
                        {stage.approvedPriorVersionId && overlayTarget && (
                          <Button
                            size='sm'
                            variant='secondary'
                            className='ml-auto'
                            data-testid={`graph-overlay-prior-${stage.stageId}`}
                            onClick={() =>
                              applyPriorOverlay(stage.approvedPriorVersionId!, overlayTarget)
                            }
                          >
                            {t('aiAgents.aiImage.graphOverlayPriorBtn')}
                          </Button>
                        )}
                      </div>
                      {stage.versions.length === 0 ? (
                        <p className='text-studio-ink-muted'>{t('aiAgents.aiImage.manualEmpty')}</p>
                      ) : (
                        <ol
                          aria-label={t('aiAgents.aiImage.graphManualLane')}
                          className='ml-1 border-l border-studio-ink'
                        >
                          {stage.versions.map((v) => renderVersion(v, draftNumbers))}
                        </ol>
                      )}
                      {stage.drafts.length > 0 && (
                        <div className='mt-2 ml-6'>
                          <h4 className='font-semibold text-studio-ink-muted'>
                            {t('aiAgents.aiImage.graphAiLane')}
                          </h4>
                          <ol className='ml-1 border-l border-studio-line-control'>
                            {stage.drafts.map((d) => renderDraft(d, draftNumbers.get(d.id)))}
                          </ol>
                        </div>
                      )}
                    </section>
                  );
                })}

                {graph.references.length > 0 && (
                  <section className='py-4'>
                    <h3 className='text-sm font-bold text-studio-ink'>
                      {t('aiAgents.aiImage.graphReferencesTitle')}
                    </h3>
                    <ul className='divide-y divide-studio-line-soft'>
                      {graph.references.map((r, i) => {
                        const k = nodeKey('Draft', r.id);
                        const canCompare = Boolean(nodeByKey.get(k)?.hasImage);
                        const label = `${t('aiAgents.aiImage.purposeReference')} #${i + 1}`;
                        return (
                          <li key={r.id} className='flex items-start gap-3 py-2.5'>
                            {canCompare && renderThumb(k, label, r.sha256)}
                            <div className='min-w-0 flex-1 space-y-0.5'>
                              <p className='font-semibold'>{label}</p>
                              <p className='text-studio-ink-muted'>{statusLabel(r.status)}</p>
                            </div>
                            {canCompare && renderPickers(k, label)}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </div>

              {/* So sánh hai bản: trên máy tính luôn nằm trong tầm mắt khi cuộn danh sách */}
              {comparableNodes.length > 0 && (
                <section
                  data-testid='ai-compare-panel'
                  aria-label={t('aiAgents.aiImage.compareTitle')}
                  className='min-w-0 space-y-4 max-lg:order-first lg:sticky lg:top-0'
                >
                  <div className='flex flex-wrap items-center justify-between gap-3'>
                    <SegTabs
                      idPrefix={compareTabsId}
                      aria-label={t('aiAgents.aiImage.compareTitle')}
                      value={compareMode}
                      onChange={(id) => setCompareMode(id as AiCompareMode)}
                      items={[
                        {
                          id: 'side-by-side',
                          label: t('aiAgents.aiImage.compareModeSideBySide'),
                          testId: 'ai-compare-mode-side-by-side',
                        },
                        {
                          id: 'slider',
                          label: t('aiAgents.aiImage.compareModeSlider'),
                          testId: 'ai-compare-mode-slider',
                        },
                        {
                          id: 'overlay',
                          label: t('aiAgents.aiImage.compareModeOverlay'),
                          testId: 'ai-compare-mode-overlay',
                        },
                      ]}
                    />
                    {isSameSha256 && (
                      <span
                        data-testid='compare-same-sha256'
                        className='inline-flex items-center gap-1.5 font-medium text-studio-ink-muted'
                      >
                        <span aria-hidden='true' className='size-2 bg-studio-ink' />
                        {t('aiAgents.aiImage.compareSameSha256')}
                      </span>
                    )}
                  </div>

                  <div className='grid grid-cols-1 gap-x-4 gap-y-2 md:grid-cols-2'>
                    {(
                      [
                        ['A', 'a', compareAKey, setCompareAKey, 'compareLabelA'],
                        ['B', 'b', compareBKey, setCompareBKey, 'compareLabelB'],
                      ] as const
                    ).map(([letter, id, value, pick, labelKey]) => (
                      <label key={id} className='flex min-w-0 items-center'>
                        <span
                          aria-hidden='true'
                          className='grid size-10 shrink-0 place-items-center bg-studio-ink text-sm font-bold text-studio-paper-pure'
                        >
                          {letter}
                        </span>
                        <select
                          data-testid={`ai-compare-select-${id}`}
                          aria-label={t(`aiAgents.aiImage.${labelKey}`)}
                          value={value}
                          onChange={(e) => pick(e.target.value)}
                          className='focus-ring h-10 min-w-0 flex-1 truncate border border-studio-ink bg-studio-paper-pure px-2.5 text-xs font-medium text-studio-ink'
                        >
                          {comparableNodes.map((n) => (
                            <option key={n.key} value={n.key}>
                              {n.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>

                  <div
                    role='tabpanel'
                    id={`${compareTabsId}-panel-${compareMode}`}
                    aria-labelledby={`${compareTabsId}-segtab-${compareMode}`}
                  >
                    {compareMode === 'side-by-side' ? (
                      <div
                        data-testid='ai-compare-side-by-side'
                        className='grid grid-cols-1 gap-4 md:grid-cols-2'
                      >
                        {[
                          { key: 'a', node: nodeA, url: urlA, busy: loadingImageKeys[compareAKey] },
                          { key: 'b', node: nodeB, url: urlB, busy: loadingImageKeys[compareBKey] },
                        ].map((side) => (
                          <div
                            key={side.key}
                            className='flex min-h-[240px] items-center justify-center border border-studio-line bg-studio-paper-pure p-2'
                          >
                            {side.url ? (
                              <NodeImage
                                src={side.url}
                                alt={side.node?.label ?? ''}
                                crop={cropOf(side.node?.node)}
                                className='h-auto max-h-[58vh] w-auto max-w-full object-contain'
                              />
                            ) : side.busy ? (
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
                        ))}
                      </div>
                    ) : compareMode === 'slider' ? (
                      <div
                        data-testid='ai-compare-slider'
                        className='flex flex-col items-center gap-3'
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
                          className='relative inline-block cursor-ew-resize touch-pan-y select-none overflow-hidden border border-studio-line bg-studio-paper-pure'
                        >
                          {urlB ? (
                            <NodeImage
                              src={urlB}
                              alt={nodeB?.label ?? ''}
                              crop={cropOf(nodeB?.node)}
                              className='block h-auto max-h-[58vh] w-auto max-w-full object-contain'
                            />
                          ) : (
                            <div className='flex h-[40vh] w-[320px] max-w-full items-center justify-center text-studio-ink-subtle'>
                              {t('aiAgents.aiImage.compareNoImage')}
                            </div>
                          )}
                          {urlA && (
                            <div
                              style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                              className='pointer-events-none absolute inset-0 bg-studio-paper-pure'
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
                            className='pointer-events-none absolute inset-y-0 -ml-px w-0.5 bg-studio-accent'
                          >
                            <span className='absolute top-1/2 left-1/2 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center bg-studio-action text-studio-accent-ink'>
                              <MoveHorizontal className='size-3.5' />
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
                          className='w-full max-w-md accent-studio-accent'
                        />
                      </div>
                    ) : (
                      <div
                        data-testid='ai-compare-overlay'
                        className='flex flex-col items-center gap-3'
                      >
                        <div className='relative inline-block overflow-hidden border border-studio-line bg-studio-paper-pure'>
                          {urlA ? (
                            <NodeImage
                              src={urlA}
                              alt={nodeA?.label ?? ''}
                              crop={cropOf(nodeA?.node)}
                              className='block h-auto max-h-[58vh] w-auto max-w-full object-contain'
                            />
                          ) : (
                            <div className='flex h-[40vh] w-[320px] max-w-full items-center justify-center text-studio-ink-subtle'>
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
                        <label className='flex w-full max-w-md items-center gap-3 font-medium text-studio-ink'>
                          <span className='shrink-0 tabular-nums'>
                            {t('aiAgents.aiImage.compareOverlayOpacity', { pct: overlayOpacity })}
                          </span>
                          <input
                            type='range'
                            min={0}
                            max={100}
                            value={overlayOpacity}
                            onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                            data-testid='ai-compare-overlay-opacity'
                            className='min-w-0 flex-1 accent-studio-accent'
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
