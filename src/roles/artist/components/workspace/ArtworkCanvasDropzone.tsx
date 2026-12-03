import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from '@/lib/i18n';
import {
  Upload,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Trash2,
  RefreshCw,
  Eye,
  Sparkles,
  Clipboard,
  Layers,
} from 'lucide-react';
import { CanvasPanelItem, ViewMode } from './workspace.types';

interface ArtworkCanvasDropzoneProps {
  panels: CanvasPanelItem[];
  selectedPanelId: string | null;
  onSelectPanel: (panelId: string) => void;
  onDropArtwork: (panelId: string, file: File) => void;
  onPasteArtwork?: (panelId: string, file: File) => void;
  onDeleteArtwork?: (panelId: string) => void;
  onZoomArtwork?: (panelId: string) => void;
  viewMode?: ViewMode;
  pageNumber?: number;
}

export const ArtworkCanvasDropzone: React.FC<ArtworkCanvasDropzoneProps> = ({
  panels,
  selectedPanelId,
  onSelectPanel,
  onDropArtwork,
  onPasteArtwork,
  onDeleteArtwork,
  onZoomArtwork,
  viewMode = 'panel',
  pageNumber = 1,
}) => {
  const { t } = useTranslation('artist');
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [draggingOverPanelId, setDraggingOverPanelId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeUploadPanelId, setActiveUploadPanelId] = useState<string | null>(null);

  // Global Clipboard Paste Listener (Ctrl+V) into selected panel
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!selectedPanelId) return;
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            if (onPasteArtwork) {
              onPasteArtwork(selectedPanelId, file);
            } else {
              onDropArtwork(selectedPanelId, file);
            }
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [selectedPanelId, onPasteArtwork, onDropArtwork]);

  const handleDragOver = (e: React.DragEvent, panelId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggingOverPanelId !== panelId) {
      setDraggingOverPanelId(panelId);
    }
  };

  const handleDragLeave = (e: React.DragEvent, panelId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggingOverPanelId === panelId) {
      setDraggingOverPanelId(null);
    }
  };

  const handleDrop = (e: React.DragEvent, panelId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingOverPanelId(null);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        onDropArtwork(panelId, file);
      }
    }
  };

  const triggerFileInput = (panelId: string) => {
    setActiveUploadPanelId(panelId);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0 && activeUploadPanelId) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        onDropArtwork(activeUploadPanelId, file);
      }
    }
    setActiveUploadPanelId(null);
  };

  return (
    <main
      data-testid='artwork-canvas-dropzone-viewport'
      className='flex-1 bg-[#EBE7DF] relative flex items-center justify-center overflow-auto p-8 select-none'
      onClick={() => onSelectPanel('')}
    >
      {/* Hidden File Input for button uploads */}
      <input
        ref={fileInputRef}
        type='file'
        accept='image/png,image/jpeg,image/webp'
        className='hidden'
        onChange={handleFileChange}
      />

      {/* Manga Page Sheet Container (Tỉ lệ chuẩn Trang truyện Manga B5/A4: 1 : 1.414) */}
      <div
        data-testid='manga-paper-sheet'
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: `scale(${zoomLevel / 100})`,
          transformOrigin: 'center center',
          width: '580px',
          height: '820px',
        }}
        className='pf-paper-light bg-studio-paper-pure shadow-xl border border-studio-line rounded-sm relative transition-transform duration-200 ease-out shrink-0 p-8 flex flex-col justify-between'
      >
        {/* Subtle Manga Margins & Bleed Guides */}
        <div className='absolute inset-4 border border-dashed border-studio-line-soft pointer-events-none' />

        {/* Dynamic Panels Layout Container */}
        <div className='relative w-full h-full'>
          {panels.map((panel) => {
            const isSelected = selectedPanelId === panel.id;
            const isDragOver = draggingOverPanelId === panel.id;

            return (
              <div
                key={panel.id}
                data-testid={`manga-panel-${panel.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPanel(panel.id);
                }}
                onDragOver={(e) => handleDragOver(e, panel.id)}
                onDragLeave={(e) => handleDragLeave(e, panel.id)}
                onDrop={(e) => handleDrop(e, panel.id)}
                style={{
                  position: 'absolute',
                  left: `${panel.x}%`,
                  top: `${panel.y}%`,
                  width: `${panel.width}%`,
                  height: `${panel.height}%`,
                }}
                className={`border-2 border-stone-900 transition-all duration-150 cursor-pointer overflow-hidden flex flex-col group relative ${
                  isSelected
                    ? 'ring-4 ring-orange-500/80 shadow-md z-20'
                    : 'hover:border-orange-500/70 z-10'
                } ${isDragOver ? 'ring-4 ring-orange-500 bg-orange-500/10' : 'bg-studio-paper-warm/50'}`}
              >
                {/* Top-Left Header Badges: Panel Number & Reading Order */}
                <div className='absolute top-2 left-2 flex items-center gap-1 z-30 pointer-events-none'>
                  <span
                    className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded shadow-2xs ${
                      isSelected ? 'bg-orange-500 text-white' : 'bg-stone-900 text-white'
                    }`}
                  >
                    #{panel.panelNumber}
                  </span>
                  <span className='text-xs font-mono font-medium px-1.5 py-0.5 rounded bg-studio-paper-pure/90 text-studio-ink border border-studio-line-soft shadow-2xs'>
                    {t('artworkDropzone.readingOrder', { order: panel.readingOrder })}
                  </span>
                  {panel.cameraAngle && (
                    <span className='text-xs font-mono px-1 py-0.5 rounded bg-studio-hover/90 text-studio-ink-muted border border-studio-line-soft uppercase'>
                      {panel.cameraAngle}
                    </span>
                  )}
                </div>

                {/* Panel Content: Uploaded Image or Empty Drop Target */}
                {panel.imageUrl ? (
                  /* Uploaded State */
                  <div className='w-full h-full relative group/img bg-stone-900/5'>
                    <img
                      src={panel.imageUrl}
                      alt={t('artworkDropzone.artworkAlt', { panelNumber: panel.panelNumber })}
                      className='w-full h-full object-contain'
                    />

                    {/* Version Badge */}
                    <div className='absolute bottom-2 left-2 z-20'>
                      <span className='text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-stone-900/80 text-white backdrop-blur-xs'>
                        {panel.imageVersion || 'v1.0'}
                      </span>
                    </div>

                    {/* Floating Hover Action Bar */}
                    <div className='absolute inset-0 bg-stone-950/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-1.5 backdrop-blur-2xs z-30'>
                      <button
                        type='button'
                        title={t('artworkDropzone.replaceImageTitle')}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerFileInput(panel.id);
                        }}
                        className='p-1.5 rounded-md bg-studio-paper-pure hover:bg-studio-accent-soft text-studio-ink hover:text-orange-600 transition-colors shadow-sm cursor-pointer'
                      >
                        <RefreshCw className='w-3.5 h-3.5' />
                      </button>

                      <button
                        type='button'
                        title={t('artworkDropzone.zoomDetailTitle')}
                        onClick={(e) => {
                          e.stopPropagation();
                          onZoomArtwork?.(panel.id);
                        }}
                        className='p-1.5 rounded-md bg-studio-paper-pure hover:bg-studio-hover text-studio-ink transition-colors shadow-sm cursor-pointer'
                      >
                        <Eye className='w-3.5 h-3.5' />
                      </button>

                      <button
                        type='button'
                        title={t('artworkDropzone.deleteImageTitle')}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteArtwork?.(panel.id);
                        }}
                        className='p-1.5 rounded-md bg-studio-paper-pure hover:bg-red-50 text-studio-ink hover:text-red-600 transition-colors shadow-sm cursor-pointer'
                      >
                        <Trash2 className='w-3.5 h-3.5' />
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Empty Dropzone Target State */
                  <div className='w-full h-full flex flex-col items-center justify-center p-3 text-center transition-colors border border-dashed border-studio-line m-1 rounded-sm bg-studio-paper-pure/60 hover:bg-studio-accent-soft/40'>
                    {isDragOver ? (
                      <div className='flex flex-col items-center gap-1 text-orange-600 animate-pulse'>
                        <Upload className='w-6 h-6 stroke-[2]' />
                        <span className='text-xs font-bold font-sans'>
                          {t('artworkDropzone.dropIntoPanel', { panelNumber: panel.panelNumber })}
                        </span>
                      </div>
                    ) : (
                      <div className='flex flex-col items-center gap-2'>
                        <div className='w-8 h-8 rounded-full bg-studio-hover flex items-center justify-center text-studio-ink-faint group-hover:bg-orange-100 group-hover:text-orange-600 transition-colors'>
                          <ImageIcon className='w-4 h-4' />
                        </div>

                        <div className='space-y-0.5'>
                          <p className='text-xs font-semibold text-studio-ink-muted'>
                            {t('artworkDropzone.dragDropHere')}
                          </p>
                          <p className='text-xs text-studio-ink-faint'>
                            {t('artworkDropzone.supportedFormats')}
                          </p>
                        </div>

                        <div className='flex items-center gap-1 pt-1'>
                          <button
                            type='button'
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerFileInput(panel.id);
                            }}
                            className='px-2 py-1 text-xs font-bold rounded bg-stone-900 hover:bg-orange-600 text-white transition-colors cursor-pointer shadow-2xs flex items-center gap-1'
                          >
                            <Upload className='w-3 h-3' />
                            <span>{t('artworkDropzone.uploadArtwork')}</span>
                          </button>

                          <button
                            type='button'
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectPanel(panel.id);
                            }}
                            title={t('artworkDropzone.pasteTitle')}
                            className='px-2 py-1 text-xs font-medium rounded bg-studio-paper-pure hover:bg-studio-hover text-studio-ink-muted border border-studio-line transition-colors cursor-pointer shadow-2xs flex items-center gap-1'
                          >
                            <Clipboard className='w-3 h-3' />
                            <span>{t('artworkDropzone.pasteButton')}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Page Footer Note */}
        <div className='text-center pt-2 border-t border-studio-line-soft'>
          <span className='text-xs font-mono text-studio-ink-faint uppercase tracking-widest'>
            {t('artworkDropzone.footerNote', { pageNumber })}
          </span>
        </div>
      </div>

      {/* Floating Bottom-Right Canvas Controls (Pan & Zoom Overlay) */}
      <div
        data-testid='canvas-zoom-control-bar'
        onClick={(e) => e.stopPropagation()}
        className='absolute bottom-5 right-5 bg-studio-paper-pure/95 backdrop-blur-xs border border-studio-line rounded-xl p-1.5 shadow-lg flex items-center gap-1 text-studio-ink-muted z-40'
      >
        <button
          type='button'
          onClick={() => setZoomLevel((z) => Math.max(50, z - 10))}
          title={t('artworkDropzone.zoomOutTitle')}
          className='p-1.5 rounded-lg hover:bg-studio-hover active:bg-studio-track transition-colors cursor-pointer'
        >
          <ZoomOut className='w-4 h-4' />
        </button>

        <span className='text-xs font-mono font-bold w-12 text-center text-studio-ink select-none'>
          {zoomLevel}%
        </span>

        <button
          type='button'
          onClick={() => setZoomLevel((z) => Math.min(180, z + 10))}
          title={t('artworkDropzone.zoomInTitle')}
          className='p-1.5 rounded-lg hover:bg-studio-hover active:bg-studio-track transition-colors cursor-pointer'
        >
          <ZoomIn className='w-4 h-4' />
        </button>

        <div className='w-px h-4 bg-stone-300 mx-0.5' />

        <button
          type='button'
          onClick={() => setZoomLevel(100)}
          title={t('artworkDropzone.resetZoomTitle')}
          className='p-1.5 rounded-lg hover:bg-studio-hover active:bg-studio-track transition-colors cursor-pointer text-xs font-mono font-semibold'
        >
          <Maximize2 className='w-3.5 h-3.5' />
        </button>
      </div>
    </main>
  );
};
