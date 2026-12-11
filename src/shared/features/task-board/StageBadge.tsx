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
  script: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  pencil: 'border-cyan-200 bg-cyan-50 text-cyan-800',
  ink: 'border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200',
  color: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800',
  letter: 'border-teal-200 bg-teal-50 text-teal-800',
  translate: 'border-lime-200 bg-lime-50 text-lime-800',
  bible: 'border-violet-200 bg-violet-50 text-violet-800',
  other: 'border-studio-line-soft bg-studio-hover text-studio-ink-muted',
};

export const STAGE_KIND_DOTS: Record<BoardStageKind, string> = {
  script: 'bg-indigo-500',
  pencil: 'bg-cyan-500',
  ink: 'bg-stone-800 dark:bg-stone-300',
  color: 'bg-fuchsia-500',
  letter: 'bg-teal-500',
  translate: 'bg-lime-500',
  bible: 'bg-violet-500',
  other: 'bg-stone-400',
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
          'inline-flex max-w-full items-center gap-1 text-xs font-medium text-studio-ink-muted dark:text-stone-300',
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
