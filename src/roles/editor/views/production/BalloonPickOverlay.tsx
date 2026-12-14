import React from 'react';
import type { ReviewBalloon } from './reviewBalloons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';

/** Trả sửa lớp Chữ: bấm đúng bóng thoại trên ảnh trang để chọn làm đích (vùng khoanh = khung bóng). */
export const BalloonPickOverlay: React.FC<{
  balloons: ReviewBalloon[];
  pickedIds: ReadonlySet<string>;
  onPick: (balloon: ReviewBalloon) => void;
  disabled?: boolean;
}> = ({ balloons, pickedIds, onPick, disabled = false }) => {
  const { t } = useTranslation();
  return (
    <div className='pointer-events-none absolute inset-0 z-30' data-testid='balloon-pick-overlay'>
      {balloons.map((b) => {
        const picked = pickedIds.has(b.id);
        return (
          <button
            key={b.id}
            type='button'
            disabled={disabled}
            aria-pressed={picked}
            aria-label={t('production.review.balloonPick.aria', { n: b.number, text: b.text })}
            title={b.text}
            data-region='true'
            onClick={(e) => {
              e.stopPropagation();
              onPick(b);
            }}
            style={{
              left: `${b.box.x * 100}%`,
              top: `${b.box.y * 100}%`,
              width: `${b.box.w * 100}%`,
              height: `${b.box.h * 100}%`,
            }}
            className={cn(
              'pointer-events-auto absolute rounded-md border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500',
              disabled ? 'cursor-default' : 'cursor-pointer',
              picked
                ? 'border-rose-500 bg-rose-500/20'
                : 'border-dashed border-stone-900/70 bg-white/10 hover:bg-rose-500/10',
            )}
          >
            <span
              className={cn(
                'absolute -top-2.5 -left-2.5 flex size-5 select-none items-center justify-center rounded-full text-xs font-bold text-white shadow-xs',
                picked ? 'bg-rose-600' : 'bg-stone-900',
              )}
            >
              {b.number}
            </span>
          </button>
        );
      })}
    </div>
  );
};
