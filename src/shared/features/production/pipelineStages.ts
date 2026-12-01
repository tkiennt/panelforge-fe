import type { TaskGridDto } from '@/types';
import type { PipelineStageDto } from '@/services/pipeline.service';

export interface PipelineStageInfo {
  id: string;
  name: string;
  slug: string;
  stageOrder: number;
  allowedRole?: string | null;
  track?: string | null;
  isApprovalGate?: boolean;
  isEnabled?: boolean;
}

const LETTER_PATTERN = /letter|chữ|thoại|balloon/i;
export const SCRIPT_PATTERN = /^script$|kịch bản/i;
const CHAPTER_REVIEW_PATTERN = /^review$/i;

export function isLetteringStage(
  stage?: Pick<PipelineStageInfo, 'name' | 'slug' | 'allowedRole' | 'track'> | null,
): boolean {
  if (!stage) return false;
  if (stage.track === 'B') return true;
  if (String(stage.allowedRole ?? '').toLowerCase() === 'letterer') return true;
  return LETTER_PATTERN.test(stage.slug) || LETTER_PATTERN.test(stage.name);
}

/**
 * TASK-387: Lấy danh sách tab cổng duyệt động từ pipeline của Series (hoặc task-grid).
 * Chỉ lấy các công đoạn cấp trang đang bật có `isApprovalGate === true` (không ghi cứng tên).
 * Series mặc định sau BE 4fe4def7 tự ra đúng 2 tab: Pencil và Letter.
 */
export function resolveApprovalGateStages(
  pipelineStages: PipelineStageDto[],
  grids: Array<TaskGridDto | null | undefined> = [],
): PipelineStageInfo[] {
  const pipeById = new Map(pipelineStages.map((s) => [s.id, s]));
  const firstGrid = grids.find((g) => g && (g.stages?.length ?? 0) > 0) ?? null;

  const isNonPageStage = (slug: string, name: string, isTerminal?: boolean) =>
    Boolean(isTerminal) ||
    SCRIPT_PATTERN.test(slug) ||
    SCRIPT_PATTERN.test(name) ||
    CHAPTER_REVIEW_PATTERN.test(slug) ||
    CHAPTER_REVIEW_PATTERN.test(name);

  const raw: PipelineStageInfo[] =
    pipelineStages.length > 0
      ? pipelineStages
          .filter(
            (s) => s.isEnabled !== false && !isNonPageStage(s.slug ?? '', s.name, s.isTerminal),
          )
          .map((s) => ({
            id: s.id,
            name: s.name,
            slug: s.slug ?? s.name.toLowerCase(),
            stageOrder: s.stageOrder,
            allowedRole: s.allowedRole ?? null,
            track: s.track ?? null,
            isApprovalGate: Boolean(s.isApprovalGate),
            isEnabled: s.isEnabled,
          }))
      : (firstGrid?.stages ?? [])
          .filter((s) => {
            const base = pipeById.get(s.id);
            const slug = base?.slug ?? s.name.toLowerCase();
            return s.isEnabled !== false && !isNonPageStage(slug, s.name, base?.isTerminal);
          })
          .map((s) => {
            const base = pipeById.get(s.id);
            return {
              id: s.id,
              name: s.name,
              slug: base?.slug ?? s.name.toLowerCase(),
              stageOrder: s.stageOrder,
              allowedRole: s.allowedRole ?? base?.allowedRole ?? null,
              track: base?.track ?? null,
              isApprovalGate: Boolean(s.isApprovalGate),
              isEnabled: s.isEnabled,
            };
          });

  const sorted = [...raw].sort((a, b) => a.stageOrder - b.stageOrder);
  const gates = sorted.filter((s) => s.isApprovalGate);
  return gates.length > 0 ? gates : sorted;
}
