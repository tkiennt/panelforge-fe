import React from 'react';
import { CheckCircle2, CircleDashed, ImageIcon, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { PanelDto } from '@/types/pipeline';
import type { AiPanelState } from './aiStudioModel';

export interface AiStudioPanelListProps {
  panels: PanelDto[];
  states: Record<string, AiPanelState>;
  selectedPanelId: string | null;
  onSelect: (panelId: string) => void;
}

const STATE_ICON: Record<AiPanelState, React.ReactNode> = {
  empty: <CircleDashed aria-hidden='true' className='h-3.5 w-3.5 text-studio-ink-faint' />,
  running: <LoaderCircle aria-hidden='true' className='h-3.5 w-3.5 animate-spin text-blue-600' />,
  ready: <ImageIcon aria-hidden='true' className='h-3.5 w-3.5 text-amber-600' />,
  chosen: <CheckCircle2 aria-hidden='true' className='h-3.5 w-3.5 text-emerald-600' />,
  failed: <TriangleAlert aria-hidden='true' className='h-3.5 w-3.5 text-rose-600' />,
};

/** Cột trái AI Studio: panel của trang theo thứ tự đọc, kèm trạng thái ảnh AI. */
export const AiStudioPanelList: React.FC<AiStudioPanelListProps> = ({
  panels,
  states,
  selectedPanelId,
  onSelect,
}) => {
  const { t } = useTranslation();

  if (panels.length === 0) {
    return (
      <p className='px-1 text-xs text-studio-ink-muted'>{t('features.aiStudio.panels.empty')}</p>
    );
  }

  return (
    <ul className='flex flex-col gap-1' aria-label={t('features.aiStudio.panels.listLabel')}>
      {panels.map((panel) => {
        const state = states[panel.id] ?? 'empty';
        const selected = panel.id === selectedPanelId;
        return (
          <li key={panel.id}>
            <button
              type='button'
              data-testid={`ai-studio-panel-${panel.id}`}
              aria-current={selected ? 'true' : undefined}
              onClick={() => onSelect(panel.id)}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors',
                selected
                  ? 'border-violet-400 bg-violet-50 text-studio-ink dark:border-violet-700 dark:bg-violet-950/40'
                  : 'border-transparent text-studio-ink-muted hover:bg-studio-hover',
              )}
            >
              <span className='flex min-w-0 flex-col'>
                <span className='font-semibold text-studio-ink'>
                  {t('features.aiStudio.panels.panelLabel', { num: panel.panelNumber })}
                </span>
                {panel.direction && (
                  <span className='truncate text-studio-ink-subtle'>{panel.direction}</span>
                )}
              </span>
              <span className='flex shrink-0 items-center gap-1'>
                {STATE_ICON[state]}
                <span className='sr-only sm:not-sr-only'>
                  {t(`features.aiStudio.state.${state}`)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};
