import React from 'react';
import { cn } from '@/lib/utils';
import { Badge } from '@/shared/ui';
import {
  stageKindOf,
  type StageKind,
} from '@/shared/features/pipeline-board/productionBoard.utils';

/**
 * Màu theo loại công đoạn. Tránh các màu ngữ nghĩa của trạng thái (xanh lá, hổ phách, đỏ, lam)
 * để badge công đoạn và badge trạng thái trên cùng thẻ không bị đọc lẫn nhau.
 */
const STAGE_KIND_CLASSES: Record<StageKind, string> = {
  script: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  pencil: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  ink: 'border-stone-700 bg-stone-800 text-stone-50',
  color: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
  letter: 'border-teal-200 bg-teal-50 text-teal-800',
  other: 'border-stone-200 bg-stone-100 text-stone-700',
};

export const StageBadge: React.FC<{ stageName: string; className?: string }> = ({
  stageName,
  className,
}) => (
  <Badge
    data-stage-kind={stageKindOf(stageName)}
    className={cn('max-w-full', STAGE_KIND_CLASSES[stageKindOf(stageName)], className)}
  >
    <span className='min-w-0 truncate'>{stageName}</span>
  </Badge>
);
