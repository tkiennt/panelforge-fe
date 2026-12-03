import React, { useState } from 'react';
import { Check, Download, Eye, ImageOff, Loader2, PanelsTopLeft, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';
import type { PanelArtworkData } from './PanelFrameOverlay';
import { Spinner } from '@/shared/ui';

interface SplitPanelStripProps {
  panels: PanelDto[];
  artworks: Record<string, PanelArtworkData>;
  canEdit: boolean;
  canSave?: boolean;
  isSaving?: boolean;
  saveLabel?: string;
  selectedPanelId?: string | null;
  flaggedPanelIds?: ReadonlySet<string>;
  onSelectPanel: (panelId: string | null) => void;
  onPreviewArtwork: (preview: { imageUrl: string; title: string }) => void;
  onRemoveArtwork: (panelId: string, panelNumber: number) => void;
  onSave?: () => void;
}

const ACTION =
  'focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors';

/** Drawer Khung: xem nhanh ảnh đã tách/tải và lưu kết quả ngay cạnh trang. */
export const SplitPanelStrip: React.FC<SplitPanelStripProps> = ({
  panels,
  artworks,
  canEdit,
  canSave = false,
  isSaving = false,
  saveLabel,
  selectedPanelId = null,
  flaggedPanelIds,
  onSelectPanel,
  onPreviewArtwork,
  onRemoveArtwork,
  onSave,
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

  return (
    <aside
      data-testid='split-panel-strip'
      aria-label={t('splitStrip.title')}
      className='flex h-full w-64 shrink-0 flex-col border-l border-studio-line-soft bg-studio-paper-pure'
    >
      <header className='shrink-0 border-b border-studio-line-soft px-3 py-2.5'>
        <div className='flex items-center justify-between gap-2'>
          <h2 className='flex items-center gap-1.5 text-sm font-bold text-studio-ink'>
            <PanelsTopLeft className='h-4 w-4 text-orange-600' aria-hidden='true' />
            {t('splitStrip.title')}
          </h2>
          <span className='rounded-full bg-studio-hover px-2 py-0.5 text-xs font-semibold text-studio-ink-muted'>
            {filled}/{ordered.length}
          </span>
        </div>
        <p className='mt-1 text-xs text-studio-ink-subtle'>{t('splitStrip.previewHint')}</p>
        <div
          className='mt-2 h-1.5 w-full overflow-hidden rounded-full bg-studio-track'
          role='progressbar'
          aria-valuemin={0}
          aria-valuemax={ordered.length}
          aria-valuenow={filled}
          aria-label={t('splitStrip.progressAria', { filled, total: ordered.length })}
          data-testid='split-strip-progress'
        >
          <div className='h-full rounded-full bg-emerald-500' style={{ width: `${percent}%` }} />
        </div>
        <div className='mt-2 flex items-center justify-between gap-2 text-xs'>
          <span className='text-studio-ink-muted'>
            {t('splitStrip.progressLabel', { filled, total: ordered.length })}
          </span>
          {missing > 0 && (
            <button
              type='button'
              aria-pressed={showOnlyMissing}
              onClick={() => setOnlyMissing((v) => !v)}
              data-testid='split-strip-filter-missing'
              className={`focus-ring rounded-full border px-2 py-0.5 font-semibold cursor-pointer ${
                showOnlyMissing
                  ? 'border-accent bg-accent-soft text-accent-dark'
                  : 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-paper-warm'
              }`}
            >
              {t('splitStrip.filterMissing', { count: missing })}
            </button>
          )}
        </div>
      </header>

      <ul className='min-h-0 flex-1 space-y-2 overflow-y-auto p-2 custom-scrollbar'>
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
              className={`rounded-lg border p-1.5 transition-colors ${
                isFlagged
                  ? 'border-rose-500 bg-rose-50/50 ring-1 ring-rose-500'
                  : isSelected
                    ? 'border-orange-500 bg-studio-accent-soft/60 ring-1 ring-orange-500'
                    : 'border-studio-line-soft bg-studio-paper-warm'
              }`}
            >
              <div className='flex gap-2'>
                <button
                  type='button'
                  onClick={() => onSelectPanel(isSelected ? null : panel.id)}
                  aria-pressed={isSelected}
                  aria-label={t('splitStrip.selectAria', { panelNum })}
                  className='focus-ring relative h-20 w-16 shrink-0 cursor-pointer overflow-hidden rounded-md border border-studio-line-soft bg-studio-paper-pure'
                >
                  {artwork ? (
                    <img
                      src={artwork.imageUrl}
                      alt={t('splitStrip.imageAlt', { panelNum })}
                      width={64}
                      height={80}
                      loading='lazy'
                      className='h-full w-full select-none object-cover'
                    />
                  ) : (
                    <span className='flex h-full w-full items-center justify-center text-studio-ink-faint'>
                      <ImageOff className='h-5 w-5' aria-hidden='true' />
                    </span>
                  )}
                  <span
                    className={`pointer-events-none absolute left-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white ${
                      isFlagged ? 'bg-rose-600' : 'bg-stone-900/85'
                    }`}
                  >
                    {panelNum}
                  </span>
                </button>

                <div className='flex min-w-0 flex-1 flex-col justify-between py-0.5'>
                  <div>
                    <p className='text-xs font-bold text-studio-ink'>
                      {t('splitStrip.panelTitle', { panelNum })}
                    </p>
                    <p className='mt-0.5 truncate text-xs text-studio-ink-subtle'>
                      {artwork?.fileName || t('splitStrip.empty')}
                    </p>
                    {isFlagged && (
                      <span
                        data-testid={`split-strip-flagged-${panelNum}`}
                        className='mt-1 inline-block rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white'
                      >
                        {t('panelFrame.flaggedBadge')}
                      </span>
                    )}
                  </div>
                  {artwork && (
                    <div className='flex items-center gap-1'>
                      <button
                        type='button'
                        onClick={() =>
                          onPreviewArtwork({
                            imageUrl: artwork.imageUrl,
                            title: t('panelFrame.previewTitle', {
                              panelNum,
                              fileName: artwork.fileName,
                            }),
                          })
                        }
                        data-testid={`split-strip-view-${panelNum}`}
                        title={t('panelFrame.zoomTitle')}
                        aria-label={t('panelFrame.zoomAria', { panelNum })}
                        className={`${ACTION} text-studio-ink-muted hover:bg-studio-track`}
                      >
                        <Eye className='h-3.5 w-3.5' aria-hidden='true' />
                      </button>
                      {canEdit && (
                        <>
                          <a
                            href={artwork.imageUrl}
                            download={artwork.fileName}
                            data-testid={`split-strip-download-${panelNum}`}
                            title={t('splitStrip.downloadTitle')}
                            aria-label={t('splitStrip.downloadAria', { panelNum })}
                            className={`${ACTION} text-studio-ink-muted hover:bg-studio-track`}
                          >
                            <Download className='h-3.5 w-3.5' aria-hidden='true' />
                          </a>
                          <button
                            type='button'
                            onClick={() => onRemoveArtwork(panel.id, panelNum)}
                            data-testid={`split-strip-remove-${panelNum}`}
                            title={t('panelFrame.removeTitle')}
                            aria-label={t('panelFrame.removeAria', { panelNum })}
                            className={`${ACTION} text-rose-600 hover:bg-rose-50`}
                          >
                            <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {canSave && onSave && (
        <footer className='shrink-0 border-t border-studio-line-soft p-3'>
          <button
            type='button'
            onClick={onSave}
            disabled={isSaving}
            data-testid='split-drawer-save'
            className='focus-ring flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-orange-600 px-3 text-xs font-semibold text-white hover:bg-orange-700 disabled:cursor-wait disabled:opacity-70'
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
    </aside>
  );
};
