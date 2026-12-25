import type { PanelDto, ReviewTask, StageTaskDto, StageTaskLotDto, WorkspaceRole } from '@/types';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Tìm mọi Panel chiếm ít nhất 15% diện tích vùng khoanh (chuẩn hoá 0..1).
 * Theo D8: mẫu số là diện tích nhỏ hơn giữa vùng khoanh và Panel (khớp BE PanelOverlap).
 */
export function findIntersectingPanelIds(box: Box, panels: PanelDto[]): string[] {
  if (!panels || panels.length === 0 || box.w <= 0 || box.h <= 0) return [];

  const errorArea = box.w * box.h;
  const matches: string[] = [];

  for (const p of panels) {
    if (!p.boundingBox) continue;
    try {
      const parsed = parseBoundingBox(p.boundingBox);
      const pBox: Box = {
        x: parsed.percentX / 100,
        y: parsed.percentY / 100,
        w: parsed.percentW / 100,
        h: parsed.percentH / 100,
      };

      const ox = Math.max(0, Math.min(box.x + box.w, pBox.x + pBox.w) - Math.max(box.x, pBox.x));
      const oy = Math.max(0, Math.min(box.y + box.h, pBox.y + pBox.h) - Math.max(box.y, pBox.y));
      // Mẫu số là min(diện tích vùng khoanh, diện tích Panel); Panel diện tích 0 không khớp.
      const minArea = Math.min(errorArea, pBox.w * pBox.h);
      if (minArea <= 0) continue;
      const overlapRatio = (ox * oy) / minArea;
      if (overlapRatio >= 0.15) matches.push(p.id);
    } catch {
      /* ignore invalid boundingBox */
    }
  }

  return matches;
}

/** Công đoạn đủ để ghép thành {@link ReviewTask}: lấy từ lưới (`TaskGridStageDto`) hoặc pipeline. */
export interface ReviewTaskStage {
  name: string;
  stageOrder: number;
  allowedRole?: WorkspaceRole | string | null;
}

/** Ghép ô lưới với công đoạn và lô của nó thành {@link ReviewTask} cho màn duyệt. */
export function toReviewTask(args: {
  seriesId: string;
  chapterId: string;
  task: StageTaskDto;
  stage?: ReviewTaskStage;
  lot?: StageTaskLotDto;
  /** Mô tả khi lô không có brief. */
  fallbackBrief: string;
  /** Lý do mặc định khi ô bị đánh dấu đầu vào lỗi thời mà không kèm lý do. */
  outdatedFallback?: string | null;
}): ReviewTask {
  const { task, stage, lot } = args;
  return {
    id: task.id,
    seriesId: args.seriesId,
    chapterId: args.chapterId,
    pageId: task.pageId ?? null,
    pipelineStageId: task.pipelineStageId,
    stageName: stage?.name ?? 'Stage',
    stageOrder: stage?.stageOrder ?? 99,
    assigneeUserId: task.assigneeUserId ?? lot?.assigneeUserId ?? '',
    assignedRole: lot?.assignedRole || stage?.allowedRole || 'Artist',
    brief: lot?.brief?.trim() || args.fallbackBrief,
    dueDate: lot?.dueDate ?? null,
    status: task.status,
    impactReviewReason: task.isInputOutdated
      ? task.outdatedReason || args.outdatedFallback || null
      : null,
  };
}
