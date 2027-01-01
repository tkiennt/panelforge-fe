import React from 'react';
import { WriterStatusText, type StatusToneKey } from '../WriterStatusText';
import { useEraStatusLabel } from './eraStatus';

type EraStatus = 'Draft' | 'ConceptSubmitted' | 'ReworkRequired' | 'CanonLocked';

const statusTone: Record<EraStatus, StatusToneKey> = {
  Draft: 'warning',
  ConceptSubmitted: 'studioOwned',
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
    <WriterStatusText
      tone={isEraStatus(status) ? statusTone[status] : 'neutral'}
      label={statusLabel(status)}
      className={className}
    />
  );
};
