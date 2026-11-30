import React from 'react';
import type { PanelDto } from '@/types';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { isValidBoundingBox } from './pageReviewRules';

export interface PagePanelOverlayProps {
  panels: PanelDto[];
  selectedPanelIds: string[];
  onSelectPanel: (panelId: string) => void;
  panelOpenCrMap?: Map<string, number>;
  isReviewDataPending?: boolean;
  canSelect: boolean;
}

export const PagePanelOverlay: React.FC<PagePanelOverlayProps> = ({
  panels = [],
  selectedPanelIds = [],
  onSelectPanel,
  panelOpenCrMap,
  isReviewDataPending = false,
  canSelect = false,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className='absolute inset-0 pointer-events-none'
      data-testid='page-panel-overlay'
      aria-hidden='false'
    >
      {panels.map((panel) => {
        if (!isValidBoundingBox(panel.boundingBox)) {
          // Toạ độ không hợp lệ: không vẽ trên ảnh
          return null;
        }

        const box = parseBoundingBox(panel.boundingBox);
        const isSelected = selectedPanelIds.includes(panel.id);
        const openCrCount = panelOpenCrMap?.get(panel.id) ?? 0;
        const hasOpenCr = !isReviewDataPending && openCrCount > 0;

        return (
          <button
            key={panel.id}
            type='button'
            disabled={!canSelect}
            aria-pressed={isSelected}
            aria-label={t(
              'production.review.panelAria',
              { num: panel.panelNumber },
              `Khung ${panel.panelNumber}`,
            )}
            onClick={() => canSelect && onSelectPanel(panel.id)}
            style={{
              left: `${box.percentX}%`,
              top: `${box.percentY}%`,
              width: `${box.percentW}%`,
              height: `${box.percentH}%`,
            }}
            className={cn(
              'absolute pointer-events-auto transition-all rounded-xs focus:outline-none',
              canSelect ? 'cursor-pointer' : 'cursor-default',
              isSelected
                ? 'border-2 border-orange-500 bg-orange-500/15 ring-2 ring-orange-200/60 dark:ring-orange-950/60 z-20'
                : hasOpenCr
                  ? 'border-2 border-rose-500 bg-rose-500/10 z-10 hover:bg-rose-500/20'
                  : 'border border-stone-800/60 dark:border-stone-300/60 bg-transparent hover:border-stone-900 dark:hover:border-stone-100 hover:bg-stone-900/5 dark:hover:bg-stone-100/10 z-0',
            )}
          >
            {/* Huy hiệu số khung (tròn đen, số trắng) */}
            <span
              className={cn(
                'absolute top-1 left-1 size-5 rounded-full text-xs font-bold flex items-center justify-center shadow-xs select-none',
                isSelected
                  ? 'bg-orange-600 text-white'
                  : hasOpenCr
                    ? 'bg-rose-600 text-white'
                    : 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900',
              )}
            >
              {panel.panelNumber}
            </span>
          </button>
        );
      })}
    </div>
  );
};
