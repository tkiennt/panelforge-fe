import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useRef } from 'react';
import { AlertTriangle, Eye, ImagePlus, Trash2, UploadCloud } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';
import { Badge } from '@/shared/ui/Badge';
import type { PanelDto } from '@/types/pipeline';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';

export interface PanelArtworkData {
  id: string;
  panelId: string;
  panelNumber: number;
  imageUrl: string;
  fileName: string;
  uploadedAt: string;
  /** 'auto-split': ảnh cắt tự động từ ảnh phác thảo toàn trang (chỉ có ở máy, chưa tải lên). */
  source?: 'auto-split' | 'upload';
  /** Ảnh mới chỉ ở máy (bố cục chưa lưu): được tải lên server khi lưu bố cục. */
  pendingUpload?: boolean;
}

const ACCEPTED_IMAGES = 'image/png,image/jpeg,image/webp';
const HOVER_ACTION =
  'focus-ring w-9 h-9 flex items-center justify-center rounded-lg shadow-sm cursor-pointer transition-colors';

interface PanelFrameOverlayProps {
  panels: PanelDto[];
  pageWidth: number;
  pageHeight: number;
  templateCode?: string;
  artworks: Record<string, PanelArtworkData>;
  isLayoutSaved: boolean;
  mode?: 'page' | 'panel' | 'highlight';
  /** TASK-430: ở tab Cả trang khi chưa có ảnh nguyên trang, ghép ảnh các khung ở chế độ chỉ xem. */
  showArtworksInPageMode?: boolean;
  uploadingPanelId?: string | null;
  canUploadArtwork?: boolean;
  canSelectPanel?: boolean;
  selectedPanelId?: string | null;
  /** Các Panel bị gắn cờ cần xem/sửa lại theo StageTaskDto.flaggedPanelIds (Q27/REV-09). */
  flaggedPanelIds?: ReadonlySet<string>;
  onSelectPanel?: (panelId: string | null) => void;
  onUploadArtwork?: (panelId: string, panelNumber: number, file: File) => void;
  onRemoveArtwork?: (panelId: string, panelNumber: number) => void;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string; artworkId?: string }) => void;
}

const frameClass = (borderless: boolean, locked: boolean, inset: boolean): string => {
  if (borderless) return 'border-2 border-dashed border-orange-500/85 bg-orange-50/15';
  if (locked)
    return inset
      ? 'border-2 border-stone-900 bg-white'
      : 'border-2 border-stone-900 bg-stone-50/20';
  return inset
    ? 'border-2 border-dashed border-stone-600 bg-white'
    : 'border-2 border-dashed border-stone-400/80 bg-stone-100/30';
};

export const PanelFrameOverlay: React.FC<PanelFrameOverlayProps> = ({
  panels,
  pageWidth,
  pageHeight,
  templateCode,
  artworks,
  isLayoutSaved,
  mode = 'panel',
  showArtworksInPageMode = false,
  uploadingPanelId = null,
  canUploadArtwork = true,
  canSelectPanel,
  selectedPanelId = null,
  flaggedPanelIds,
  onSelectPanel,
  onUploadArtwork,
  onRemoveArtwork,
  onPreviewArtwork,
}) => {
  const colors = useThemeColors();
  const { t } = useTranslation('artist');
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const boxes = panels.map((p) => parseBoundingBox(p.boundingBox, pageWidth, pageHeight));
  const effectiveCanSelectPanel = canSelectPanel ?? mode === 'panel';

  return (
    <div
      data-testid='canvas-panel-template-overlay'
      className='absolute inset-0 z-20 pointer-events-none'
    >
      {panels.map((pnl, idx) => {
        const box = boxes[idx];
        const panelNum = pnl.panelNumber || idx + 1;
        const artwork = artworks[pnl.id];
        const isHighlightMode = mode === 'highlight';
        if (isHighlightMode && selectedPanelId && pnl.id !== selectedPanelId) {
          return null;
        }
        const isPageMode = mode === 'page' || isHighlightMode;
        const isUploading = uploadingPanelId === pnl.id;
        const isUploadLocked = Boolean(uploadingPanelId && !isUploading);
        const corners = box.corners && box.corners.length >= 3 ? box.corners : null;
        // An inset panel is a small frame drawn on top of a full-width one (TPL-MANGA-06 is the inset template).
        const isInset =
          (templateCode === 'TPL-MANGA-06' && idx > 0) ||
          (box.percentW < 50 &&
            box.percentH < 50 &&
            boxes.some((b, i) => i !== idx && b.percentW > 80));
        const openPicker = () => {
          if (!canUploadArtwork || isUploadLocked) return;
          fileInputs.current[pnl.id]?.click();
        };

        const isSelectable = !isHighlightMode && effectiveCanSelectPanel;
        const isSelected = isHighlightMode
          ? !selectedPanelId || selectedPanelId === pnl.id
          : isSelectable && selectedPanelId === pnl.id;
        const needsBalloonCheck = !isHighlightMode && Boolean(pnl.balloonCheckRequired);
        const isFlagged = !isHighlightMode && Boolean(flaggedPanelIds?.has(pnl.id));

        return (
          <div
            key={pnl.id}
            data-testid={`canvas-panel-frame-${panelNum}`}
            data-panel-selected={isSelected ? 'true' : 'false'}
            data-panel-flagged={isFlagged ? 'true' : undefined}
            data-balloon-check={needsBalloonCheck ? 'true' : undefined}
            onClick={(e) => {
              if (isPageMode && !isSelectable) return;
              e.stopPropagation();
              if (!isSelectable) return;
              onSelectPanel?.(isSelected ? null : pnl.id);
            }}
            className={`absolute overflow-hidden ${
              isInset ? (isPageMode ? 'z-30' : 'z-30 shadow-md bg-white') : 'z-20'
            } ${
              corners
                ? ''
                : isHighlightMode
                  ? 'border-2 border-[#EA580C] bg-orange-500/10'
                  : isPageMode && !showArtworksInPageMode
                    ? 'border border-dashed border-stone-500 bg-transparent'
                    : frameClass(!!box.borderless, isLayoutSaved, isInset)
            } ${
              isFlagged
                ? 'ring-2 ring-rose-500 outline-2 -outline-offset-2 outline-rose-500'
                : isSelected
                  ? 'ring-2 ring-[#F97316]'
                  : ''
            } ${
              !isFlagged && needsBalloonCheck
                ? 'outline-2 outline-dashed -outline-offset-2 outline-orange-500'
                : ''
            } ${
              isPageMode && !isSelectable
                ? 'pointer-events-none'
                : isPageMode
                  ? 'pointer-events-auto cursor-pointer'
                  : 'pointer-events-auto'
            }`}
            style={{
              left: `${box.percentX}%`,
              top: `${box.percentY}%`,
              width: `${box.percentW}%`,
              height: `${box.percentH}%`,
              clipPath: corners
                ? `polygon(${corners.map((c) => `${c.x * 100}% ${c.y * 100}%`).join(', ')})`
                : undefined,
            }}
          >
            {corners && (
              <svg
                className='absolute inset-0 w-full h-full pointer-events-none z-10'
                viewBox='0 0 100 100'
                preserveAspectRatio='none'
                aria-hidden='true'
              >
                <polygon
                  points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                  fill={
                    isHighlightMode
                      ? 'rgba(234, 88, 12, 0.12)'
                      : isPageMode
                        ? 'transparent'
                        : isInset
                          ? colors.handleFill
                          : isLayoutSaved
                            ? 'rgba(250, 250, 249, 0.2)'
                            : 'rgba(245, 245, 244, 0.3)'
                  }
                  stroke={
                    isHighlightMode
                      ? colors.overlaySelection
                      : isFlagged
                        ? '#e11d48'
                        : isPageMode
                          ? isSelected
                            ? '#f97316'
                            : '#78716c'
                          : box.borderless
                            ? colors.overlayAccent
                            : isLayoutSaved
                              ? colors.overlayInk
                              : '#78716c'
                  }
                  strokeWidth={isHighlightMode || isFlagged ? '3' : isLayoutSaved ? '2.5' : '2'}
                  strokeDasharray={
                    !isHighlightMode && (box.borderless || !isLayoutSaved) ? '6 4' : undefined
                  }
                  vectorEffect='non-scaling-stroke'
                />
              </svg>
            )}

            {!isSelectable ? (
              <span
                data-testid={`canvas-panel-badge-${panelNum}`}
                className={`absolute left-2 top-2 z-20 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-bold shadow-2xs ${
                  isHighlightMode
                    ? 'bg-[#EA580C] text-white'
                    : 'border border-stone-200 bg-stone-100 text-stone-500'
                }`}
              >
                {panelNum}
              </span>
            ) : (
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPanel?.(isSelected ? null : pnl.id);
                }}
                data-testid={`canvas-panel-badge-${panelNum}`}
                title={t('panelFrame.selectPanelTitle', { panelNum })}
                aria-label={t('panelFrame.selectPanelTitle', { panelNum })}
                className={`focus-ring absolute left-2 top-2 z-20 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shadow-2xs transition-colors ${
                  isFlagged
                    ? 'bg-rose-600 text-white'
                    : isSelected || (!isPageMode && !artwork)
                      ? 'bg-[#EA580C] text-white'
                      : 'border border-stone-200 bg-white text-stone-900 hover:border-[#EA580C]'
                }`}
              >
                {panelNum}
              </button>
            )}
            {isFlagged && (
              <Badge
                tone='danger'
                appearance='solid'
                size='sm'
                icon={<AlertTriangle aria-hidden='true' />}
                data-testid={`canvas-panel-flagged-badge-${panelNum}`}
                title={t('panelFrame.flaggedTitle')}
                className='absolute top-2 left-9 z-20 pointer-events-none shadow-2xs'
              >
                {t('panelFrame.flaggedBadge')}
              </Badge>
            )}
            {needsBalloonCheck && (
              <span
                data-testid={`canvas-panel-balloon-check-${panelNum}`}
                title={t('panelFrame.balloonCheckTitle')}
                className='pointer-events-auto absolute right-2 top-2 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-orange-500 text-white shadow-2xs'
              >
                <AlertTriangle
                  className='h-3.5 w-3.5'
                  aria-label={t('panelFrame.balloonCheckTitle')}
                />
              </span>
            )}

            {isPageMode ? (
              showArtworksInPageMode && artwork ? (
                <img
                  src={artwork.imageUrl}
                  alt={artwork.fileName}
                  data-testid={`composed-panel-image-${panelNum}`}
                  className='w-full h-full object-cover select-none'
                />
              ) : null
            ) : artwork ? (
              <div className='relative w-full h-full group'>
                <img
                  src={artwork.imageUrl}
                  alt={artwork.fileName}
                  className='w-full h-full object-cover select-none'
                />
                <div className='absolute inset-0 bg-stone-900/40 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center gap-2'>
                  <button
                    type='button'
                    onClick={() =>
                      onPreviewArtwork?.({
                        artworkId: artwork.id,
                        imageUrl: artwork.imageUrl,
                        title: t('panelFrame.previewTitle', {
                          panelNum,
                          fileName: artwork.fileName,
                        }),
                      })
                    }
                    data-testid={`panel-btn-view-${panelNum}`}
                    className={`${HOVER_ACTION} bg-white/90 hover:bg-white text-stone-800`}
                    title={t('panelFrame.zoomTitle')}
                    aria-label={t('panelFrame.zoomAria', { panelNum })}
                  >
                    <Eye className='w-4 h-4' aria-hidden='true' />
                  </button>
                  {canUploadArtwork && (
                    <>
                      <button
                        type='button'
                        disabled={isUploadLocked || isUploading}
                        onClick={openPicker}
                        data-testid={`panel-btn-replace-${panelNum}`}
                        className={`${HOVER_ACTION} bg-white/90 text-stone-800 hover:bg-white disabled:cursor-wait disabled:opacity-40`}
                        title={t('panelFrame.replaceTitle')}
                        aria-label={t('panelFrame.replaceAria', { panelNum })}
                      >
                        {isUploading ? (
                          <Spinner />
                        ) : (
                          <UploadCloud className='h-4 w-4' aria-hidden='true' />
                        )}
                      </button>
                      <button
                        type='button'
                        disabled={Boolean(uploadingPanelId)}
                        onClick={() => !uploadingPanelId && onRemoveArtwork?.(pnl.id, panelNum)}
                        data-testid={`panel-btn-remove-${panelNum}`}
                        className={`${HOVER_ACTION} bg-rose-600 text-white hover:bg-rose-700 disabled:cursor-wait disabled:opacity-40`}
                        title={t('panelFrame.removeTitle')}
                        aria-label={t('panelFrame.removeAria', { panelNum })}
                      >
                        <Trash2 className='h-4 w-4' aria-hidden='true' />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : canUploadArtwork ? (
              // Khung trống là giấy trắng (che phác thảo/ảnh trang bên dưới) kèm ô nạp ảnh mới,
              // kể cả khi bố cục chưa lưu; bị khoá khi trang không có ô đang mở.
              <button
                type='button'
                disabled={!canUploadArtwork || Boolean(uploadingPanelId)}
                onDragOver={(e) => {
                  if (canUploadArtwork && !uploadingPanelId) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!canUploadArtwork || uploadingPanelId) return;
                  const file = e.dataTransfer.files?.[0];
                  if (file) onUploadArtwork?.(pnl.id, panelNum, file);
                }}
                onClick={openPicker}
                data-testid={`panel-dropzone-${panelNum}`}
                aria-label={t('panelFrame.uploadPanel', { panelNum })}
                title={canUploadArtwork ? undefined : t('common.noOpenSlotForPageStage')}
                className='group focus-ring w-full h-full flex flex-col items-center justify-center gap-1 p-2 bg-white text-stone-600 hover:text-stone-900 hover:bg-orange-50/30 cursor-pointer transition-colors border-2 border-dashed border-stone-300 hover:border-[#EA580C] disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-stone-300'
              >
                <span
                  className='w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center text-stone-500 group-hover:text-[#EA580C] group-disabled:opacity-40 transition-colors'
                  aria-hidden='true'
                >
                  <ImagePlus className='w-4 h-4' />
                </span>
                <span className='text-xs font-semibold text-stone-800 text-center group-disabled:opacity-40'>
                  {t('panelFrame.uploadPanel', { panelNum })}
                </span>
                <span className='text-xs text-studio-ink-subtle text-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:hidden'>
                  {t('panelFrame.dropOrClick')}
                </span>
              </button>
            ) : null}

            {mode === 'panel' && canUploadArtwork && (
              <input
                type='file'
                disabled={Boolean(uploadingPanelId)}
                ref={(el) => {
                  fileInputs.current[pnl.id] = el;
                }}
                accept={ACCEPTED_IMAGES}
                className='hidden'
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && !uploadingPanelId) {
                    onUploadArtwork?.(pnl.id, panelNum, file);
                    e.target.value = '';
                  }
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
