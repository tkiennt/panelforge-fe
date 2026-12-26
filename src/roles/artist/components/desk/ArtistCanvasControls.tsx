import React from 'react';
import { Maximize2, MessageSquare, Minimize2, Minus, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui';

export interface ArtistCanvasControlsProps {
  activePageNumber: number;
  totalPages: number;
  zoomScale: number;
  onZoomChange: (zoom: number) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  /** Bật/tắt lớp bóng thoại trên tranh (mặc định mờ cho Artist). Không truyền thì không hiện nút. */
  dialogueVisible?: boolean;
  onToggleDialogue?: () => void;
}

const stepZoom = (zoom: number, step: number) =>
  Math.min(4, Math.max(0.3, Math.round((zoom + step) * 100) / 100));

/** Cụm xem trang ở bên phải thanh trên trang: lớp thoại, thu phóng, toàn màn hình. */
export const ArtistCanvasControls: React.FC<ArtistCanvasControlsProps> = ({
  activePageNumber,
  totalPages,
  zoomScale,
  onZoomChange,
  isFullscreen = false,
  onToggleFullscreen,
  dialogueVisible = false,
  onToggleDialogue,
}) => {
  const { t } = useTranslation('artist');
  const fullscreenLabel = t(
    isFullscreen ? 'canvasControls.exitFullscreen' : 'canvasControls.fullscreen',
  );
  return (
    <div className='ml-auto flex shrink-0 items-center gap-1.5 lg:max-xl:gap-0.5'>
      <span className='sr-only' data-testid='canva-page-counter'>
        {activePageNumber} / {totalPages || 1}
      </span>
      {onToggleDialogue && (
        <Button
          size='sm'
          variant='secondary'
          onClick={onToggleDialogue}
          aria-pressed={dialogueVisible}
          data-testid='artist-dialogue-toggle'
          title={t('canvasControls.dialogueToggleTitle')}
          leadingIcon={<MessageSquare className='size-3.5' aria-hidden='true' />}
          className={cn(dialogueVisible && 'bg-studio-accent-soft text-studio-accent-text')}
        >
          <span className='lg:max-xl:sr-only'>{t('canvasControls.dialogueToggle')}</span>
        </Button>
      )}
      <div
        className='flex items-center rounded-none [&_button]:rounded-none border border-studio-line-control bg-studio-paper-pure'
        title={Math.round(zoomScale * 100) + '%'}
        data-testid='canva-bottom-bar'
      >
        <Button
          size='sm'
          variant='ghost'
          className='px-2'
          disabled={zoomScale <= 0.3}
          onClick={() => onZoomChange(stepZoom(zoomScale, -0.1))}
          title={t('canvasControls.zoomOutTitle')}
          aria-label={t('canvasControls.zoomOutTitle')}
        >
          <Minus className='size-4' aria-hidden='true' />
        </Button>
        <span className='lg:max-xl:sr-only w-10 text-center font-mono text-xs font-semibold text-studio-ink'>
          {Math.round(zoomScale * 100)}%
        </span>
        <Button
          size='sm'
          variant='ghost'
          className='px-2'
          disabled={zoomScale >= 4}
          onClick={() => onZoomChange(stepZoom(zoomScale, 0.1))}
          title={t('canvasControls.zoomInTitle')}
          aria-label={t('canvasControls.zoomInTitle')}
        >
          <Plus className='size-4' aria-hidden='true' />
        </Button>
      </div>
      {onToggleFullscreen && (
        <Button
          size='sm'
          variant='ghost'
          className='px-2'
          onClick={onToggleFullscreen}
          title={fullscreenLabel}
          aria-label={fullscreenLabel}
        >
          {isFullscreen ? (
            <Minimize2 className='size-4' aria-hidden='true' />
          ) : (
            <Maximize2 className='size-4' aria-hidden='true' />
          )}
        </Button>
      )}
    </div>
  );
};
