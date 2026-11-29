import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { chapterStatusToPhase, phaseTokens, type ProductionPhaseKey } from './statusTokens';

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
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap border',
        token.chip,
        className,
      )}
      {...props}
    >
      {dot && (
        <span className={cn('size-1.5 rounded-full shrink-0', token.dot)} aria-hidden='true' />
      )}
      <span>{displayLabel}</span>
    </span>
  );
});
