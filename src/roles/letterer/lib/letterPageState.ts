import type { PipelineStageDto } from '@/services/pipeline.service';
import type { ChangeRequestDto, StageTaskDto, TaskGridDto } from '@/types';
import type { DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { isLetteringStage } from '@/shared/features/production/pipelineStages';
import { parseRegionBox } from '@/shared/features/collaboration/collaborationRules';
import type { LettererCrState } from '@/roles/letterer/components/LettererChangeRequestList';

export type LetterPageState = 'fix' | 'doing' | 'ready' | 'review' | 'done' | 'locked';

export const LETTER_STATE_ORDER: LetterPageState[] = [
  'fix',
  'doing',
  'ready',
  'review',
  'done',
  'locked',
];

export const LETTER_STATE_TONE: Record<LetterPageState, DashboardTone> = {
  fix: 'bad',
  doing: 'doing',
  ready: 'brand',
  review: 'warn',
  done: 'ok',
  locked: 'muted',
};

/** Trạng thái ô Chữ của một trang; `null` khi ô đã huỷ. */
export const classifyLetterTask = (task: StageTaskDto): LetterPageState | null => {
  switch (task.status) {
    case 'Cancelled':
      return null;
    case 'ReworkRequired':
      return 'fix';
    case 'InProgress':
      return 'doing';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'Approved':
      return 'done';
    default:
      return task.isStartable ? 'ready' : 'locked';
  }
};

export const letterCrState = (cr: ChangeRequestDto): LettererCrState => {
  const status = String(cr.status);
  if (status === 'Open') return cr.objectedAt ? 'objected' : 'open';
  if (status === 'Resolved') return 'resubmitted';
  return 'closed';
};

/** Id các công đoạn Chữ (nhánh B / vai Letterer) theo lưới chương, lùi về pipeline series. */
export function resolveLetterStageIds(
  pipelineStages: PipelineStageDto[],
  gridStages: TaskGridDto['stages'] | undefined,
): string[] {
  const byId = new Map(pipelineStages.map((s) => [s.id, s]));
  const source = gridStages ?? pipelineStages;
  return source
    .filter((s) => {
      const base = byId.get(s.id);
      return isLetteringStage({
        name: s.name,
        slug: base?.slug ?? s.name.toLowerCase(),
        allowedRole: s.allowedRole ?? base?.allowedRole ?? null,
        track: base?.track ?? null,
      });
    })
    .map((s) => s.id);
}

export interface LetterReworkMark {
  id: string;
  /** Vùng Editor chọn (khung bóng thoại), toạ độ 0–1 theo trang. */
  box: { x: number; y: number; w: number; h: number };
  comment: string;
}

/**
 * Phiếu sửa lớp Chữ còn mở của người xem trên một trang, kèm vùng Editor đã chọn,
 * để bàn đặt chữ khoanh đúng bóng bị trả sửa.
 */
export function letterReworkMarks(
  changeRequests: ChangeRequestDto[],
  pageId: string,
  pagePanelIds: ReadonlySet<string>,
  currentUserId: string | null | undefined,
): LetterReworkMark[] {
  return changeRequests.flatMap((cr) => {
    if (String(cr.status) !== 'Open' || cr.layer !== 'Lettering') return [];
    if (currentUserId && cr.responsibleUserId !== currentUserId) return [];
    const onPage = cr.pageId
      ? cr.pageId === pageId
      : Boolean(cr.panelId && pagePanelIds.has(cr.panelId));
    if (!onPage) return [];
    const box = parseRegionBox(cr.regionJson);
    return box ? [{ id: cr.id, box, comment: cr.description }] : [];
  });
}
