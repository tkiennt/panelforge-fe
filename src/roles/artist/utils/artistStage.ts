import type { PipelineStageDto } from '@/services/pipeline.service';

export type ArtistStageKind = 'pencil' | 'ink' | 'color' | 'lettering' | null;

type StageLike = Pick<PipelineStageDto, 'slug' | 'name'> & {
  allowedRole?: string | null;
};

/**
 * Phân loại công đoạn Artist theo slug trước, chỉ fallback sang tên khi slug trống.
 *
 * Lý do: tên tiếng Việt của Pencil là "Nét chì (Pencil)" cũng chứa chữ "nét",
 * nên nếu so khớp chuỗi trên tên trước sẽ nhận nhầm Pencil thành Ink.
 */
export function getArtistStageKind(stage?: StageLike | null): ArtistStageKind {
  if (!stage) return null;

  const slug = (stage.slug || '').toLowerCase();
  const name = (stage.name || '').toLowerCase();

  // Slug là nguồn chính xác nhất. Pencil phải được kiểm tra trước Ink.
  if (slug) {
    if (slug.includes('pencil') || slug.includes('chì')) return 'pencil';
    if (slug.includes('color') || slug.includes('colour') || slug.includes('màu')) return 'color';
    if (slug.includes('ink') || slug.includes('mực') || slug.includes('nét')) return 'ink';
    if (slug.includes('letter') || slug.includes('thoại')) return 'lettering';
  }

  // Fallback theo tên: "Nét chì" phải khớp Pencil trước khi xét "nét" của Ink.
  if (name.includes('pencil') || name.includes('chì')) return 'pencil';
  if (name.includes('color') || name.includes('colour') || name.includes('màu')) return 'color';
  if (name.includes('ink') || name.includes('mực') || name.includes('nét')) return 'ink';
  if (name.includes('letter') || name.includes('thoại')) return 'lettering';

  if ((stage.allowedRole || '').toLowerCase() === 'letterer') return 'lettering';
  return null;
}

export function isArtistPencilStage(stage?: StageLike | null): boolean {
  return getArtistStageKind(stage) === 'pencil';
}

export function isArtistInkStage(stage?: StageLike | null): boolean {
  return getArtistStageKind(stage) === 'ink';
}

export function isArtistLetteringStage(stage?: StageLike | null): boolean {
  return getArtistStageKind(stage) === 'lettering';
}

/** Stage đầu tiên trong pipeline thuộc một loại công đoạn Artist. */
export function findStageByKind<T extends StageLike>(
  stages: T[],
  kind: Exclude<ArtistStageKind, null>,
): T | undefined {
  return stages.find((stage) => getArtistStageKind(stage) === kind);
}

export type GridTaskLike = {
  id: string;
  pipelineStageId: string;
  assigneeUserId?: string | null;
  status: string;
  isStartable?: boolean;
};

export type StageIdentityLike = {
  id: string;
  label?: string;
  slug?: string;
  name?: string;
};

/**
 * Tự động tính stage phù hợp trên bàn vẽ (ArtistDeskView) dựa theo task grid.
 * Ưu tiên:
 * 1. Ô đang làm (InProgress, ReworkRequired)
 * 2. Ô đã đến lượt bắt đầu (Assigned + isStartable)
 * 3. Ô đã giao (Assigned)
 * Cùng hạng thì theo thứ tự công đoạn artistStages.
 * Nếu mọi ô đã nộp/duyệt (Submitted, UnderReview, Approved) -> completed: true.
 */
export function resolveArtistStageFromGrid<
  TStage extends StageIdentityLike,
  TTask extends GridTaskLike,
>(
  tasks: TTask[],
  artistStages: TStage[],
  currentUserId?: string | null,
): { index: number; completed: boolean } | null {
  if (!tasks.length || !artistStages.length) return null;

  const stageIds = new Set(artistStages.map((s) => s.id));
  const assignedCells = tasks.filter(
    (t) =>
      stageIds.has(t.pipelineStageId) &&
      t.status !== 'Unassigned' &&
      t.status !== 'Cancelled' &&
      (!currentUserId || !t.assigneeUserId || t.assigneeUserId === currentUserId),
  );

  if (assignedCells.length === 0) return null;

  const cellRank = (t: TTask) =>
    t.status === 'InProgress' || t.status === 'ReworkRequired'
      ? 0
      : t.status === 'Assigned' && t.isStartable
        ? 1
        : t.status === 'Assigned'
          ? 2
          : 9;

  const stageOrder = (t: TTask) => artistStages.findIndex((s) => s.id === t.pipelineStageId);

  const activeCell = [...assignedCells]
    .filter((t) => cellRank(t) < 9)
    .sort((a, b) => cellRank(a) - cellRank(b) || stageOrder(a) - stageOrder(b))[0];

  if (activeCell) {
    const idx = artistStages.findIndex((s) => s.id === activeCell.pipelineStageId);
    if (idx >= 0) {
      return { index: idx, completed: false };
    }
  }

  const allFinished = assignedCells.every(
    (t) => t.status === 'Submitted' || t.status === 'UnderReview' || t.status === 'Approved',
  );

  if (allFinished) {
    return {
      index: Math.max(0, artistStages.length - 1),
      completed: true,
    };
  }

  return null;
}

/** Giới hạn dung lượng tải ảnh trang và khung panel: 20 MB (thống nhất với giới hạn nhận diện vùng). */
export const MAX_ARTWORK_IMAGE_BYTES = 20 * 1024 * 1024;
export const ALLOWED_ARTWORK_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

let localIdCounter = 0;
/** Tạo định danh duy nhất an toàn trên cả Secure Context và HTTP LAN / Non-secure Context. */
export function generateSafeId(prefix = 'local'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  localIdCounter += 1;
  return `${prefix}-${Date.now()}-${localIdCounter}`;
}
