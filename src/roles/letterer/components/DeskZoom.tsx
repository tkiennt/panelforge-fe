import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui/Button';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** Cụm thu phóng của bàn chữ, dùng chung cho đặt chữ và dịch. */
export const DeskZoom: React.FC<{ zoom: number; onZoomChange: (zoom: number) => void }> = ({
  zoom,
  onZoomChange,
}) => {
  const { t } = useTranslation();
  const index = ZOOM_STEPS.indexOf(zoom);
  return (
    <div className='flex shrink-0 items-center rounded-full border border-studio-line-control bg-studio-paper-pure'>
      <Button
        size='sm'
        variant='ghost'
        className='px-2'
        aria-label={t('production.lettererDesk.zoomOut')}
        disabled={index <= 0}
        onClick={() => onZoomChange(ZOOM_STEPS[index - 1])}
      >
        <Minus className='h-4 w-4' aria-hidden='true' />
      </Button>
      <span className='w-10 text-center font-mono text-xs font-semibold text-studio-ink'>
        {Math.round(zoom * 100)}%
      </span>
      <Button
        size='sm'
        variant='ghost'
        className='px-2'
        aria-label={t('production.lettererDesk.zoomIn')}
        disabled={index >= ZOOM_STEPS.length - 1}
        onClick={() => onZoomChange(ZOOM_STEPS[index + 1])}
      >
        <Plus className='h-4 w-4' aria-hidden='true' />
      </Button>
    </div>
  );
};
