import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge } from '../Badge';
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
    <Badge
      ref={ref}
      size='sm'
      dot={dot ? token.dot : false}
      className={cn(token.chip, className)}
      {...props}
    >
      <span>{displayLabel}</span>
    </Badge>
  );
});
