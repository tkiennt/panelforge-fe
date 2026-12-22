import React, { useState } from 'react';
import { Check, Download, Eye, ImageOff, Loader2, PanelsTopLeft, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';
import type { PanelArtworkData } from './PanelFrameOverlay';
import { Badge, Spinner } from '@/shared/ui';

interface SplitPanelStripProps {
  panels: PanelDto[];
  artworks: Record<string, PanelArtworkData>;
  canEdit: boolean;
  canSave?: boolean;
  isSaving?: boolean;
  saveLabel?: string;
  selectedPanelId?: string | null;
  flaggedPanelIds?: ReadonlySet<string>;
  /** TASK-429: true khi nằm trong Inspector bên phải (không tự vẽ viền/cột w-64 riêng). */
  embedded?: boolean;
  onSelectPanel: (panelId: string | null) => void;
  onPreviewArtwork: (preview: { imageUrl: string; title: string }) => void;
  onRemoveArtwork: (panelId: string, panelNumber: number) => void;
  onSave?: () => void;
  /** Công cụ của khung đang chọn (Phiên bản, AI, Vision) hiện dưới lưới khung. */
  children?: React.ReactNode;
  /** Phần của cả trang đặt trên lưới khung (yêu cầu sửa) và dưới cùng (kịch bản, Bible). */
  lead?: React.ReactNode;
  footer?: React.ReactNode;
}

const ACTION =
  'focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors';

/** Cột Khung: lưới khung, một dòng cho khung đang chọn (kèm Phiên bản/Vision) và nút lưu. Ảnh lớn đã có trên canvas nên không lặp lại ở đây. */
export const SplitPanelStrip: React.FC<SplitPanelStripProps> = ({
  panels,
  artworks,
  canEdit,
  canSave = false,
  isSaving = false,
  saveLabel,
  selectedPanelId = null,
  flaggedPanelIds,
  embedded = false,
  onSelectPanel,
  onPreviewArtwork,
  onRemoveArtwork,
  onSave,
  children,
  lead,
  footer,
}) => {
  const { t } = useTranslation('artist');
  const ordered = [...panels].sort(
    (a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber),
  );
  const filled = ordered.filter((panel) => artworks[panel.id]).length;
  const missing = ordered.length - filled;
  // Lọc nhanh các khung còn thiếu ảnh khi trang có nhiều khung.
  const [onlyMissing, setOnlyMissing] = useState(false);
  const showOnlyMissing = onlyMissing && missing > 0;
  const visible = showOnlyMissing ? ordered.filter((panel) => !artworks[panel.id]) : ordered;
  const percent = ordered.length ? Math.round((filled / ordered.length) * 100) : 0;
  const selectedIndex = ordered.findIndex((panel) => panel.id === selectedPanelId);
  const selected =
    selectedIndex >= 0
      ? {
          panel: ordered[selectedIndex],
          panelNum: ordered[selectedIndex].panelNumber || selectedIndex + 1,
          artwork: artworks[ordered[selectedIndex].id],
          isFlagged: Boolean(flaggedPanelIds?.has(ordered[selectedIndex].id)),
        }
      : null;

  const Wrapper = embedded ? 'div' : 'aside';

  return (
    <Wrapper
      data-testid='split-panel-strip'
      aria-label={t('splitStrip.title')}
      className={
        embedded
          ? 'flex h-full min-h-0 flex-col bg-studio-paper-pure'
          : 'flex h-full w-80 shrink-0 flex-col border-l border-studio-line-soft bg-studio-paper-pure'
      }
    >
      <div className='custom-scrollbar min-h-0 flex-1 overflow-y-auto'>
        {lead}
        {ordered.length > 0 && (
          <>
            <header className='border-b border-studio-line-soft px-3 py-2.5'>
              <div className='flex items-center justify-between gap-2'>
                <h2 className='flex items-center gap-1.5 text-sm font-bold text-studio-ink'>
                  <PanelsTopLeft className='h-4 w-4 text-studio-accent-text' aria-hidden='true' />
                  {t('splitStrip.title')}
                </h2>
                <span className='font-mono text-xs font-semibold text-studio-ink-muted'>
                  {filled}/{ordered.length}
                </span>
              </div>
              {missing > 0 && (
                <div className='mt-2 flex items-center gap-2'>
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
                        ? 'border-accent bg-accent-soft text-accent-dark'
                        : 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-paper-warm'
                    }`}
                  >
                    {t('splitStrip.filterMissing', { count: missing })}
                  </button>
                </div>
              )}
            </header>

            <ul className='grid grid-cols-4 gap-1.5 p-2'>
              {visible.map((panel) => {
                const panelNum = panel.panelNumber || ordered.indexOf(panel) + 1;
                const artwork = artworks[panel.id];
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
                      className={`focus-ring relative block aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-md border bg-studio-paper-warm ${
                        isFlagged
                          ? 'border-studio-danger ring-1 ring-studio-danger'
                          : isSelected
                            ? 'border-studio-accent-border ring-2 ring-studio-accent-border'
                            : 'border-studio-line-soft hover:border-studio-ink-faint'
                      }`}
                    >
                      {artwork ? (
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
                className='border-t border-studio-line-soft px-3 py-2.5'
              >
                <div className='flex items-center justify-between gap-2'>
                  <div className='min-w-0'>
                    <h3
                      className='truncate text-sm font-bold text-studio-ink'
                      title={selected.artwork?.fileName}
                    >
                      {t('splitStrip.panelTitle', { panelNum: selected.panelNum })}
                      <span className='font-normal text-studio-ink-subtle'>
                        {' · '}
                        {selected.artwork?.fileName || t('splitStrip.empty')}
                      </span>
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
                            imageUrl: selected.artwork!.imageUrl,
                            title: t('panelFrame.previewTitle', {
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
                          <button
                            type='button'
                            onClick={() => onRemoveArtwork(selected.panel.id, selected.panelNum)}
                            data-testid={`split-strip-remove-${selected.panelNum}`}
                            title={t('panelFrame.removeTitle')}
                            aria-label={t('panelFrame.removeAria', { panelNum: selected.panelNum })}
                            className={`${ACTION} text-studio-danger hover:bg-studio-danger-soft`}
                          >
                            <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <p
                data-testid='split-strip-select-hint'
                className='border-t border-studio-line-soft px-3 py-2.5 text-xs text-studio-ink-subtle'
              >
                {t('splitStrip.selectHint')}
              </p>
            )}

            {React.Children.toArray(children).length > 0 && (
              <div className='space-y-3 border-t border-studio-line-soft px-3 py-2.5'>
                {children}
              </div>
            )}
          </>
        )}
        {footer && <div className='border-t border-studio-line-soft'>{footer}</div>}
      </div>

      {canSave && onSave && (
        <footer className='shrink-0 border-t border-studio-line-soft p-3'>
          <button
            type='button'
            onClick={onSave}
            disabled={isSaving}
            data-testid='split-drawer-save'
            className='focus-ring flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-studio-action px-3 text-xs font-semibold text-white hover:bg-studio-action-hover disabled:cursor-wait disabled:opacity-70'
          >
            {isSaving ? (
              <Spinner size='sm' tone='current' label={t('common.loading')} />
            ) : (
              <Check className='h-4 w-4' aria-hidden='true' />
            )}
            {saveLabel || t('layoutToolbar.saveLayout')}
          </button>
        </footer>
      )}
    </Wrapper>
  );
};
