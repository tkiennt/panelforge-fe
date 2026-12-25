import React, { useState } from 'react';
import { Download, Eye, ImageOff, Trash2, TriangleAlert } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';
import type { PanelArtworkData } from './PanelFrameOverlay';
import { cn } from '@/lib/utils';
import { Badge } from '@/shared/ui';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';

/** Ảnh cả trang đang dùng: ô khung hiện phần ảnh tương ứng thay cho ảnh riêng đã cũ. */
export interface CurrentPageArtwork {
  id?: string;
  imageUrl: string;
  fileName: string;
  widthPx: number;
  heightPx: number;
}

interface SplitPanelStripProps {
  panels: PanelDto[];
  artworks: Record<string, PanelArtworkData>;
  pageArtwork?: CurrentPageArtwork | null;
  /** Ảnh đang hiện là của công đoạn trước nên không tính là khung đã có ảnh. */
  isReference?: boolean;
  canEdit: boolean;
  /** Số khung kịch bản cần; khác số khung đang có thì cảnh báo. */
  expectedCount?: number;
  selectedPanelId?: string | null;
  flaggedPanelIds?: ReadonlySet<string>;
  onSelectPanel: (panelId: string | null) => void;
  onPreviewArtwork: (preview: {
    imageUrl: string;
    title: string;
    artworkId?: string;
    cropPanelId?: string;
  }) => void;
  /** Tải riêng phần ảnh của khung khi ô khung đang lấy từ ảnh cả trang. */
  onDownloadPanelCrop?: (panelId: string) => void;
  onRemoveArtwork: (panelId: string, panelNumber: number) => void;
  /** Công cụ của khung đang chọn (Phiên bản, AI, Vision) hiện dưới lưới khung. */
  children?: React.ReactNode;
  /** Phần của cả trang đặt trên lưới khung (yêu cầu sửa) và dưới cùng (kịch bản, Bible). */
  lead?: React.ReactNode;
  footer?: React.ReactNode;
}

const ACTION =
  'focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors';

/** Cột Khung: lưới khung, một dòng cho khung đang chọn (kèm Phiên bản/Vision). Ảnh lớn đã có trên canvas nên không lặp lại ở đây. */
export const SplitPanelStrip: React.FC<SplitPanelStripProps> = ({
  panels,
  artworks,
  pageArtwork = null,
  isReference = false,
  canEdit,
  expectedCount,
  selectedPanelId = null,
  flaggedPanelIds,
  onSelectPanel,
  onPreviewArtwork,
  onDownloadPanelCrop,
  onRemoveArtwork,
  children,
  lead,
  footer,
}) => {
  const { t } = useTranslation('artist');
  const ordered = [...panels].sort(
    (a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber),
  );
  const hasOwnArtwork = (panelId: string) =>
    isReference
      ? Boolean(artworks[panelId]?.pendingUpload)
      : Boolean(pageArtwork || artworks[panelId]);
  const filled = ordered.filter((panel) => hasOwnArtwork(panel.id)).length;
  const missing = ordered.length - filled;
  // Lọc nhanh các khung còn thiếu ảnh khi trang có nhiều khung.
  const [onlyMissing, setOnlyMissing] = useState(false);
  const showOnlyMissing = onlyMissing && missing > 0;
  const visible = showOnlyMissing ? ordered.filter((panel) => !hasOwnArtwork(panel.id)) : ordered;
  const percent = ordered.length ? Math.round((filled / ordered.length) * 100) : 0;
  const selectedIndex = ordered.findIndex((panel) => panel.id === selectedPanelId);
  const selected =
    selectedIndex >= 0
      ? {
          panel: ordered[selectedIndex],
          panelNum: ordered[selectedIndex].panelNumber || selectedIndex + 1,
          artwork: pageArtwork ?? artworks[ordered[selectedIndex].id],
          isFlagged: Boolean(flaggedPanelIds?.has(ordered[selectedIndex].id)),
        }
      : null;

  return (
    <section
      data-testid='split-panel-strip'
      aria-label={t('splitStrip.title')}
      className='flex h-full min-h-0 flex-col bg-studio-paper-pure'
    >
      <div className='custom-scrollbar min-h-0 flex-1 overflow-y-auto'>
        {lead}
        <header className='space-y-2 px-4 pt-3 pb-2'>
          <div className='flex items-baseline justify-between gap-2'>
            <h2 className='text-sm font-bold text-studio-ink'>
              {t('splitStrip.titleCount', {
                filled,
                total: ordered.length || (expectedCount ?? 0),
              })}
            </h2>
            {ordered.length > 0 && (
              <span className='text-xs text-studio-ink-subtle'>{t('splitStrip.readingOrder')}</span>
            )}
          </div>
          {(pageArtwork || isReference) && (
            <p data-testid='split-strip-page-source' className='text-xs text-studio-ink-subtle'>
              {t(isReference ? 'splitStrip.fromPreviousStage' : 'splitStrip.fromPage')}
            </p>
          )}
          {ordered.length === 0 && (
            <p className='text-sm text-studio-ink-subtle'>{t('splitStrip.noPanels')}</p>
          )}
          {ordered.length > 0 &&
            expectedCount !== undefined &&
            expectedCount !== ordered.length && (
              <p
                data-testid='split-strip-mismatch'
                className={cn(
                  'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                  toneTokens.warn.chip,
                )}
              >
                <TriangleAlert className='size-3.5 shrink-0' aria-hidden='true' />
                {t('splitStrip.mismatch', { expected: expectedCount, actual: ordered.length })}
              </p>
            )}
          {missing > 0 && (
            <div className='flex items-center gap-2'>
              <div
                className='h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-studio-track'
                role='progressbar'
                aria-valuemin={0}
                aria-valuemax={ordered.length}
                aria-valuenow={filled}
                aria-label={t('splitStrip.progressAria', { filled, total: ordered.length })}
                data-testid='split-strip-progress'
              >
                <div
                  className='h-full rounded-full bg-studio-success'
                  style={{ width: `${percent}%` }}
                />
              </div>
              <button
                type='button'
                aria-pressed={showOnlyMissing}
                onClick={() => setOnlyMissing((v) => !v)}
                data-testid='split-strip-filter-missing'
                className={`focus-ring shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold cursor-pointer ${
                  showOnlyMissing
                    ? 'border-studio-accent-border bg-studio-accent-soft text-studio-accent-text'
                    : 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover'
                }`}
              >
                {t('splitStrip.filterMissing', { count: missing })}
              </button>
            </div>
          )}
        </header>
        {ordered.length > 0 && (
          <>
            <ul className='grid grid-cols-4 gap-2 px-4 pb-3'>
              {visible.map((panel) => {
                const panelNum = panel.panelNumber || ordered.indexOf(panel) + 1;
                const artwork = artworks[panel.id];
                const crop = pageArtwork
                  ? parseBoundingBox(panel.boundingBox, pageArtwork.widthPx, pageArtwork.heightPx)
                  : null;
                const isSelected = selectedPanelId === panel.id;
                const isFlagged = Boolean(flaggedPanelIds?.has(panel.id));
                return (
                  <li
                    key={panel.id}
                    data-testid={`split-strip-item-${panelNum}`}
                    data-panel-flagged={isFlagged ? 'true' : undefined}
                  >
                    <button
                      type='button'
                      onClick={() => onSelectPanel(isSelected ? null : panel.id)}
                      aria-pressed={isSelected}
                      aria-label={t('splitStrip.selectAria', { panelNum })}
                      className={`focus-ring relative block aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-md border bg-studio-hover ${
                        isFlagged
                          ? 'border-studio-danger ring-1 ring-studio-danger'
                          : isSelected
                            ? 'border-studio-accent-border ring-2 ring-studio-accent-border'
                            : 'border-studio-line-soft hover:border-studio-ink-faint'
                      }`}
                    >
                      {pageArtwork && crop ? (
                        <svg
                          role='img'
                          aria-label={t('splitStrip.imageAlt', { panelNum })}
                          viewBox={`${crop.pixelX} ${crop.pixelY} ${crop.pixelW} ${crop.pixelH}`}
                          preserveAspectRatio='xMidYMid slice'
                          className='h-full w-full select-none'
                        >
                          <image
                            href={pageArtwork.imageUrl}
                            width={pageArtwork.widthPx}
                            height={pageArtwork.heightPx}
                          />
                        </svg>
                      ) : artwork ? (
                        <img
                          src={artwork.imageUrl}
                          alt={t('splitStrip.imageAlt', { panelNum })}
                          width={56}
                          height={70}
                          loading='lazy'
                          className='h-full w-full select-none object-cover'
                        />
                      ) : (
                        <span className='flex h-full w-full items-center justify-center text-studio-ink-subtle'>
                          <ImageOff className='h-4 w-4' aria-hidden='true' />
                        </span>
                      )}
                      <span
                        className={`pointer-events-none absolute left-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white ${
                          isFlagged ? 'bg-studio-danger' : 'bg-stone-900/85'
                        }`}
                      >
                        {panelNum}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selected ? (
              <section
                data-testid='split-strip-detail'
                aria-label={t('splitStrip.panelTitle', { panelNum: selected.panelNum })}
                className='border-t border-studio-line-soft px-4 py-2.5'
              >
                <div className='flex items-center justify-between gap-2'>
                  <div className='min-w-0'>
                    <h3
                      className='truncate text-sm font-bold text-studio-ink'
                      title={pageArtwork ? undefined : selected.artwork?.fileName}
                    >
                      {t('splitStrip.panelTitle', { panelNum: selected.panelNum })}
                      {!pageArtwork && (
                        <span className='font-normal text-studio-ink-subtle'>
                          {' · '}
                          {selected.artwork?.fileName || t('splitStrip.empty')}
                        </span>
                      )}
                    </h3>
                    {selected.isFlagged && (
                      <Badge
                        tone='danger'
                        appearance='solid'
                        size='sm'
                        data-testid={`split-strip-flagged-${selected.panelNum}`}
                        className='mt-1'
                      >
                        {t('panelFrame.flaggedBadge')}
                      </Badge>
                    )}
                  </div>
                  {selected.artwork && (
                    <div className='flex shrink-0 items-center gap-0.5'>
                      <button
                        type='button'
                        onClick={() =>
                          onPreviewArtwork({
                            artworkId: selected.artwork!.id,
                            imageUrl: selected.artwork!.imageUrl,
                            cropPanelId: pageArtwork ? selected.panel.id : undefined,
                            title: pageArtwork
                              ? t('splitStrip.panelTitle', { panelNum: selected.panelNum })
                              : t('panelFrame.previewTitle', {
                                  panelNum: selected.panelNum,
                                  fileName: selected.artwork!.fileName,
                                }),
                          })
                        }
                        data-testid={`split-strip-view-${selected.panelNum}`}
                        title={t('panelFrame.zoomTitle')}
                        aria-label={t('panelFrame.zoomAria', { panelNum: selected.panelNum })}
                        className={`${ACTION} text-studio-ink-muted hover:bg-studio-track`}
                      >
                        <Eye className='h-3.5 w-3.5' aria-hidden='true' />
                      </button>
                      {canEdit && (
                        <>
                          {pageArtwork ? (
                            <button
                              type='button'
                              onClick={() => onDownloadPanelCrop?.(selected.panel.id)}
                              data-testid={`split-strip-download-${selected.panelNum}`}
                              title={t('splitStrip.downloadTitle')}
                              aria-label={t('splitStrip.downloadAria', {
                                panelNum: selected.panelNum,
                              })}
                              className={`${ACTION} text-studio-ink-muted hover:bg-studio-track`}
                            >
                              <Download className='h-3.5 w-3.5' aria-hidden='true' />
                            </button>
                          ) : (
                            <a
                              href={selected.artwork.imageUrl}
                              download={selected.artwork.fileName}
                              data-testid={`split-strip-download-${selected.panelNum}`}
                              title={t('splitStrip.downloadTitle')}
                              aria-label={t('splitStrip.downloadAria', {
                                panelNum: selected.panelNum,
                              })}
                              className={`${ACTION} text-studio-ink-muted hover:bg-studio-track`}
                            >
                              <Download className='h-3.5 w-3.5' aria-hidden='true' />
                            </a>
                          )}
                          {!pageArtwork && hasOwnArtwork(selected.panel.id) && (
                            <button
                              type='button'
                              onClick={() => onRemoveArtwork(selected.panel.id, selected.panelNum)}
                              data-testid={`split-strip-remove-${selected.panelNum}`}
                              title={t('panelFrame.removeTitle')}
                              aria-label={t('panelFrame.removeAria', {
                                panelNum: selected.panelNum,
                              })}
                              className={`${ACTION} text-studio-danger hover:bg-studio-danger-soft`}
                            >
                              <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <p
                data-testid='split-strip-select-hint'
                className='border-t border-studio-line-soft px-4 py-2.5 text-xs text-studio-ink-subtle'
              >
                {t('splitStrip.selectHint')}
              </p>
            )}
          </>
        )}
        {React.Children.toArray(children).length > 0 && (
          <div className='space-y-3 border-t border-studio-line-soft px-4 py-3'>{children}</div>
        )}
        {footer && <div className='border-t border-studio-line-soft'>{footer}</div>}
      </div>
    </section>
  );
};
