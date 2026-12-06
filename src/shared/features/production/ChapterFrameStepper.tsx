import React, { useMemo } from 'react';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import type { TaskGridDto } from '@/types';
import { ChapterStageStepper, type StepperStage } from './ChapterStageStepper';
import { resolveApprovalGateStages } from './pipelineStages';

export interface ChapterFrameStepperProps {
  phase: ChapterProductionPhase;
  isScriptFrozen: boolean;
  /** Công đoạn của series (đã lọc theo vai nếu cần). */
  pipelineStages: PipelineStageDto[];
  taskGrid: TaskGridDto | null;
  /** Ẩn công đoạn khỏi stepper (vd Artist không thấy Letter). */
  hideStage?: (stage: { name: string; slug?: string; allowedRole?: string | null }) => boolean;
  /** Công đoạn chạy song song (Letter của Letterer). */
  parallelStageIds?: string[];
  compact?: boolean;
  className?: string;
}

/**
 * CTR-11: bước công đoạn của khung chương, dùng chung cho mọi vai. Ưu tiên công đoạn của lưới
 * chương; chưa có lưới (Tiền SX) thì lấy pipeline của series, bỏ công đoạn kịch bản và cuối.
 */
export const ChapterFrameStepper: React.FC<ChapterFrameStepperProps> = ({
  phase,
  isScriptFrozen,
  pipelineStages,
  taskGrid,
  hideStage,
  parallelStageIds,
  compact,
  className = 'flex-wrap overflow-x-visible',
}) => {
  const gateStageId = useMemo(
    () =>
      pipelineStages.length === 0
        ? null
        : (resolveApprovalGateStages(pipelineStages, [taskGrid])[0]?.id ?? null),
    [pipelineStages, taskGrid],
  );

  const stages: StepperStage[] = useMemo(() => {
    const gridStages = taskGrid?.stages;
    const source =
      gridStages && gridStages.length > 0
        ? gridStages.filter((s) => s.isEnabled !== false)
        : pipelineStages.filter(
            (s) =>
              s.isEnabled !== false &&
              !s.isTerminal &&
              String(s.allowedRole ?? '').toLowerCase() !== 'writer',
          );
    return [...source]
      .filter((s) => !hideStage?.(s))
      .sort((a, b) => a.stageOrder - b.stageOrder)
      .map((s) => ({
        id: s.id,
        name: s.name,
        isParallel: parallelStageIds?.includes(s.id) ?? false,
      }));
  }, [taskGrid?.stages, pipelineStages, hideStage, parallelStageIds]);

  return (
    <ChapterStageStepper
      compact={compact}
      className={className}
      phase={phase}
      isScriptFrozen={isScriptFrozen}
      stages={stages}
      gateStageId={gateStageId}
      tasks={taskGrid?.tasks ?? []}
    />
  );
};
