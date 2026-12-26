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
              'absolute pointer-events-auto transition-all focus-ring',
              canSelect ? 'cursor-pointer' : 'cursor-default',
              isSelected
                ? 'border-2 border-studio-accent bg-studio-accent/15 z-20'
                : hasOpenCr
                  ? 'border-2 border-studio-danger bg-studio-danger/10 z-10 hover:bg-studio-danger/20'
                  : 'border border-stone-800/60 bg-transparent hover:border-stone-900 hover:bg-stone-900/5 z-0',
            )}
          >
            {/* Huy hiệu số khung (vuông đen, số trắng) */}
            <span
              className={cn(
                'absolute top-1 left-1 size-5 text-xs font-bold flex items-center justify-center select-none',
                isSelected
                  ? 'bg-studio-action text-studio-accent-ink'
                  : hasOpenCr
                    ? 'bg-studio-danger text-studio-paper-pure'
                    : 'bg-stone-900 text-white',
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
