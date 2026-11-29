import type { ChangeRequestDto } from '@/types/pipeline';
import type { TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import { mapGridTaskStatus } from './chapterProduction';
import type { ProvenanceEventType } from '@/services/aiAgents.service';

export type ChapterPageState = TaskStatus;

export interface PageTaskItem {
  status?: string | null;
  pipelineStageId?: string | null;
}

export interface StageLike {
  id: string;
  name: string;
  stageOrder: number;
}

/**
 * Trạng thái trang (§3.11.6):
 * - Chương Tiền SX luôn là Chưa làm ('todo').
 * - Bỏ qua ô `Cancelled`.
 * - Trang không có ô nào (hoặc sau khi lọc chỉ còn 0 ô) là Chưa làm ('todo'), không phải Xong.
 * - Mọi công đoạn Xong ('done') -> 'done'.
 * - Có Cần sửa ('fix') -> 'fix'.
 * - Có Chờ duyệt ('review') -> 'review'.
 * - Có ô khác Chưa làm (vd 'doing') -> 'doing'.
 * - Còn lại -> 'todo'.
 */
export function computePageStatus(options: {
  isPreProduction?: boolean;
  tasks?: PageTaskItem[] | null;
}): ChapterPageState {
  if (options.isPreProduction) {
    return 'todo';
  }

  const activeTasks = (options.tasks ?? []).filter((t) => t.status !== 'Cancelled');
  if (activeTasks.length === 0) {
    return 'todo';
  }

  const mapped = activeTasks.map((t) => mapGridTaskStatus(t.status));

  if (mapped.every((s) => s === 'done')) {
    return 'done';
  }
  if (mapped.some((s) => s === 'fix')) {
    return 'fix';
  }
  if (mapped.some((s) => s === 'review')) {
    return 'review';
  }
  if (mapped.some((s) => s !== 'todo')) {
    return 'doing';
  }
  return 'todo';
}

/**
 * Công đoạn cuối cùng đã Xong của trang theo `stageOrder`; không có thì trả `null`.
 */
export function getLastDoneStageForPage(
  stages: StageLike[],
  pageTasks: PageTaskItem[],
): StageLike | null {
  const activeTasks = pageTasks.filter((t) => t.status !== 'Cancelled');
  const doneStageIds = new Set(
    activeTasks
      .filter((t) => Boolean(t.pipelineStageId) && mapGridTaskStatus(t.status) === 'done')
      .map((t) => t.pipelineStageId as string),
  );

  const doneStages = stages.filter((s) => doneStageIds.has(s.id));
  if (doneStages.length === 0) {
    return null;
  }

  return doneStages.reduce((prev, curr) => (curr.stageOrder > prev.stageOrder ? curr : prev));
}

/**
 * Phiếu sửa đang mở (Open).
 * Phiếu đã nộp lại (Resolved), đã xác nhận (Verified) hoặc bị bác (Rejected) không coi là đang mở.
 */
export function isOpenChangeRequest(cr: ChangeRequestDto): boolean {
  return cr.status === 'Open';
}

/**
 * Khung có phiếu sửa còn hiệu lực/đang mở hay không.
 */
export function isPanelBorderRed(panelId: string, changeRequests: ChangeRequestDto[]): boolean {
  return changeRequests.some((cr) => cr.panelId === panelId && isOpenChangeRequest(cr));
}

/**
 * Lọc phiếu sửa theo trang, kể cả phiếu chỉ gắn khung (`panelId`).
 * Khi `cr.pageId` có giá trị thì luôn ưu tiên nó hơn `panelId`.
 */
export function filterChangeRequestsForPage(
  changeRequests: ChangeRequestDto[],
  pageId: string,
  pagePanelIds?: Iterable<string>,
): ChangeRequestDto[] {
  const panelIdSet = new Set(pagePanelIds ?? []);
  return changeRequests.filter((cr) => {
    if (cr.pageId) {
      return cr.pageId === pageId;
    }
    if (cr.panelId && panelIdSet.has(cr.panelId)) {
      return true;
    }
    return false;
  });
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

/**
 * Kiểm tra boundingBox có dữ liệu toạ độ thật, đủ x, y, rộng, cao,
 * là số hữu hạn và rộng/cao lớn hơn 0.
 * Nhận mọi định dạng parseBoundingBox hỗ trợ: px, 0-1, normalized, %.
 */
export function hasValidBoundingBox(boundingBox: unknown): boolean {
  if (!boundingBox) return false;
  let p: any = boundingBox;
  if (typeof boundingBox === 'string') {
    const trimmed = boundingBox.trim();
    if (!trimmed) return false;
    try {
      p = JSON.parse(trimmed);
    } catch {
      return false;
    }
  }

  if (!p || typeof p !== 'object' || Array.isArray(p)) {
    return false;
  }

  // 1. Dạng normalized: p.normalized = { x, y, w/width, h/height }
  if (p.normalized && typeof p.normalized === 'object') {
    const norm = p.normalized;
    const nx = norm.x;
    const ny = norm.y;
    const nw = norm.w ?? norm.width;
    const nh = norm.h ?? norm.height;
    if (
      isFiniteNumber(nx) &&
      isFiniteNumber(ny) &&
      isFiniteNumber(nw) &&
      isFiniteNumber(nh) &&
      nw > 0 &&
      nh > 0
    ) {
      return true;
    }
  }

  // 2. Dạng gốc: x, y, width/w, height/h (hỗ trợ px, 0-1, %)
  const x = p.x;
  const y = p.y;
  const w = p.width ?? p.w;
  const h = p.height ?? p.h;
  if (
    isFiniteNumber(x) &&
    isFiniteNumber(y) &&
    isFiniteNumber(w) &&
    isFiniteNumber(h) &&
    w > 0 &&
    h > 0
  ) {
    return true;
  }

  return false;
}

export interface PanelRectCoords {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Tính toạ độ vẽ khung trong SVG.
 * Nếu box có pageWidthPx/pageHeightPx khác kích thước trang thì vẽ theo phần trăm để không lệch.
 */
export function getPanelRectCoords(
  box: {
    percentX: number;
    percentY: number;
    percentW: number;
    percentH: number;
    pixelX: number;
    pixelY: number;
    pixelW: number;
    pixelH: number;
  },
  rawBoundingBox: unknown,
  pageWidth: number,
  pageHeight: number,
): PanelRectCoords {
  let hasDiffDimensions = false;
  if (rawBoundingBox) {
    try {
      const p = typeof rawBoundingBox === 'string' ? JSON.parse(rawBoundingBox) : rawBoundingBox;
      if (
        (isFiniteNumber(p?.pageWidthPx) && p.pageWidthPx !== pageWidth) ||
        (isFiniteNumber(p?.pageHeightPx) && p.pageHeightPx !== pageHeight)
      ) {
        hasDiffDimensions = true;
      }
    } catch {
      // ignore
    }
  }

  if (hasDiffDimensions) {
    return {
      x: (box.percentX / 100) * pageWidth,
      y: (box.percentY / 100) * pageHeight,
      width: (box.percentW / 100) * pageWidth,
      height: (box.percentH / 100) * pageHeight,
    };
  }

  return {
    x: box.pixelX,
    y: box.pixelY,
    width: box.pixelW,
    height: box.pixelH,
  };
}

/**
 * Tìm trang hợp lệ gần nhất với targetPage (dành cho danh sách trang không liên tục).
 */
export function findClosestPage<T extends { pageNumber: number }>(
  pages: T[],
  targetPage: number,
): T | null {
  if (!pages || pages.length === 0) return null;
  let closest = pages[0];
  let minDiff = Math.abs(pages[0].pageNumber - targetPage);
  for (let i = 1; i < pages.length; i++) {
    const diff = Math.abs(pages[i].pageNumber - targetPage);
    if (diff < minDiff) {
      minDiff = diff;
      closest = pages[i];
    }
  }
  return closest;
}

/**
 * Đọc thuộc tính case-insensitive trong object
 */
export function getFieldCaseInsensitive(obj: unknown, key: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  const record = obj as Record<string, unknown>;
  if (key in record) return record[key];
  const lower = key.toLowerCase();
  for (const k of Object.keys(record)) {
    if (k.toLowerCase() === lower) return record[k];
  }
  return undefined;
}

/**
 * 8 loại sự kiện theo §4.5
 */
export type HistoryFilterKind =
  'all' | 'cr' | 'submit' | 'approve' | 'assign' | 'phase' | 'ai' | 'loc';

export type ClassifiedHistoryKind = Exclude<HistoryFilterKind, 'all'>;

export interface HistoryEventInput {
  eventType?: ProvenanceEventType | string;
  summary?: string;
  details?: Record<string, unknown> | null;
}

/**
 * Chuyển sự kiện lịch sử thành một trong các loại của §4.5.
 * Chỉ dùng loại sự kiện và `details` có thật. Sự kiện không thuộc loại nào chỉ hiện ở "Tất cả" (trả về null), không đoán.
 */
export function classifyProvenanceEvent(event: HistoryEventInput): ClassifiedHistoryKind | null {
  const evType = event.eventType;
  const d = event.details;
  const prod = getFieldCaseInsensitive(d, 'production') ?? d;

  switch (evType) {
    case 'RunStarted':
    case 'RunCompleted':
    case 'RunFailed':
    case 'StepCompleted':
    case 'SuggestionCreated':
    case 'DecisionMade':
      return 'ai';

    case 'WorkSubmitted':
      return 'submit';

    case 'ReviewDecided': {
      const status = String(getFieldCaseInsensitive(prod, 'status') ?? '')
        .trim()
        .toLowerCase();
      if (status === 'approved') {
        return 'approve';
      }
      if (status === 'rejected') {
        return 'cr';
      }
      return null;
    }

    case 'SnapshotCreated':
      return 'phase';

    case 'ArtworkUploaded':
    case 'LetteringChanged':
    default:
      return null;
  }
}

/**
 * Kiểm tra xem sự kiện có thuộc về trang cụ thể hay không.
 * Chỉ dùng production.pageId / production.pageNumber.
 * Không dùng regex từ summary, không dùng trường tự đặt.
 */
export function eventMatchesPage(
  event: HistoryEventInput,
  pageNumber: number,
  pageId?: string,
): boolean {
  const d = event.details;
  if (!d) return false;
  const prod = getFieldCaseInsensitive(d, 'production') ?? d;

  if (pageId) {
    const pId = getFieldCaseInsensitive(prod, 'pageId');
    if (typeof pId === 'string' && pId === pageId) {
      return true;
    }
  }

  const pNum = getFieldCaseInsensitive(prod, 'pageNumber');
  if (typeof pNum === 'number' && pNum === pageNumber) {
    return true;
  }

  return false;
}
