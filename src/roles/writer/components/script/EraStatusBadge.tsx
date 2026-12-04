import React from 'react';
import { Badge, type BadgeProps } from '@/shared/ui';
import { useEraStatusLabel } from './eraStatus';

type EraStatus = 'Draft' | 'ConceptSubmitted' | 'ReworkRequired' | 'CanonLocked';

const statusTone: Record<EraStatus, BadgeProps['tone']> = {
  Draft: 'warning',
  ConceptSubmitted: 'info',
  ReworkRequired: 'danger',
  CanonLocked: 'success',
};

const isEraStatus = (status: string): status is EraStatus => status in statusTone;

export const EraStatusBadge: React.FC<{ status: string; className?: string }> = ({
  status,
  className,
}) => {
  const statusLabel = useEraStatusLabel();
  return (
    <Badge
      size='sm'
      tone={isEraStatus(status) ? statusTone[status] : 'neutral'}
      className={className}
    >
      {statusLabel(status)}
    </Badge>
  );
};
