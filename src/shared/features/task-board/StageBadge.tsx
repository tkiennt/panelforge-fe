import React from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { Badge } from '@/shared/ui';
import {
  stageKindOf,
  type StageKind,
} from '@/shared/features/pipeline-board/productionBoard.utils';

export type BoardStageKind = StageKind | 'translate' | 'bible';

/**
 * Màu theo loại công đoạn. Tránh các màu ngữ nghĩa của trạng thái (xanh lá, hổ phách, đỏ, lam)
 * để badge công đoạn và badge trạng thái trên cùng thẻ không bị đọc lẫn nhau.
 */
const STAGE_KIND_CLASSES: Record<BoardStageKind, string> = {
  script: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  pencil: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  ink: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  color: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  letter: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  translate: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  bible: 'border-studio-line bg-studio-hover text-studio-ink-muted',
  other: 'border-studio-line-soft bg-studio-hover text-studio-ink-muted',
};

export const STAGE_KIND_DOTS: Record<BoardStageKind, string> = {
  script: 'bg-studio-chart-9',
  pencil: 'bg-studio-chart-11',
  ink: 'bg-studio-ink',
  color: 'bg-studio-chart-10',
  letter: 'bg-studio-chart-7',
  translate: 'bg-studio-chart-3',
  bible: 'bg-studio-chart-4',
  other: 'bg-studio-ink-faint',
};

export const StageBadge: React.FC<{
  stageName: string;
  /** Ghi đè loại suy từ tên, cho việc không thuộc lưới công đoạn (dịch). */
  kind?: BoardStageKind;
  /** 'inline': dot + text nhẹ cho thẻ hẹp; 'badge': pill có khung cho bảng/drawer. */
  variant?: 'badge' | 'inline';
  className?: string;
}> = ({ stageName, kind, variant = 'badge', className }) => {
  const { lang } = useTranslation();
  const label = workStageLabel(stageName, lang);
  const resolved = kind ?? stageKindOf(stageName);
  if (variant === 'inline') {
    return (
      <span
        data-stage-kind={resolved}
        className={cn(
          'inline-flex max-w-full items-center gap-1 text-xs font-medium text-studio-ink-muted',
          className,
        )}
      >
        <span
          className={cn('size-1.5 shrink-0 rounded-full', STAGE_KIND_DOTS[resolved])}
          aria-hidden='true'
        />
        <span className='min-w-0 truncate'>{label}</span>
      </span>
    );
  }
  return (
    <Badge
      data-stage-kind={resolved}
      className={cn('max-w-full whitespace-normal', STAGE_KIND_CLASSES[resolved], className)}
    >
      <span className='min-w-0'>{label}</span>
    </Badge>
  );
};
