import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { chapterStatusToPhase, phaseTokens, type ProductionPhaseKey } from './statusTokens';

/** Cam là đang sản xuất; các giai đoạn khác trung tính. */
const phaseDots: Record<ProductionPhaseKey, string> = {
  preProduction: 'bg-studio-line-control',
  production: 'bg-studio-accent',
  postProduction: 'bg-studio-ink-muted',
  published: 'bg-studio-ink',
};

export interface PhasePillProps extends React.HTMLAttributes<HTMLSpanElement> {
  phase?: ProductionPhaseKey;
  chapterStatus?: string | { status?: string | null } | null;
  variant?: 'full' | 'short';
  dot?: boolean;
}

export const PhasePill = forwardRef<HTMLSpanElement, PhasePillProps>(function PhasePill(
  { phase, chapterStatus, variant = 'full', dot = true, className, ...props },
  ref,
) {
  const { t } = useTranslation('shared');

  const resolvedPhase: ProductionPhaseKey =
    chapterStatus !== undefined ? chapterStatusToPhase(chapterStatus) : (phase ?? 'preProduction');

  const token = phaseTokens[resolvedPhase] ?? phaseTokens.preProduction;

  const displayLabel =
    variant === 'short'
      ? t(token.shortLabelKey, token.defaultShortLabel)
      : t(token.fullLabelKey, token.defaultFullLabel);

  return (
    <span
      ref={ref}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-studio-ink-muted',
        className,
      )}
      {...props}
    >
      {dot && <span className={cn('size-2', phaseDots[resolvedPhase])} aria-hidden='true' />}
      {displayLabel}
    </span>
  );
});
