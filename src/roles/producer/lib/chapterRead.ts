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
  const statusStr = String(cr.status ?? '');
  if (statusStr === 'Open' || cr.status === 0) {
    return true;
  }
  return false;
}

/**
 * Khung có phiếu sửa còn hiệu lực/đang mở hay không.
 */
export function isPanelBorderRed(panelId: string, changeRequests: ChangeRequestDto[]): boolean {
  return changeRequests.some((cr) => cr.panelId === panelId && isOpenChangeRequest(cr));
}

/**
 * Lọc phiếu sửa theo trang, kể cả phiếu chỉ gắn khung (`panelId`).
 */
export function filterChangeRequestsForPage(
  changeRequests: ChangeRequestDto[],
  pageId: string,
  pagePanelIds?: Iterable<string>,
): ChangeRequestDto[] {
  const panelIdSet = new Set(pagePanelIds ?? []);
  return changeRequests.filter((cr) => {
    if (cr.pageId && cr.pageId === pageId) {
      return true;
    }
    if (cr.panelId && panelIdSet.has(cr.panelId)) {
      return true;
    }
    return false;
  });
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
  kind?: string;
  pg?: number[];
}

/**
 * Chuyển sự kiện lịch sử thành một trong các loại của §4.5.
 * Chỉ dùng loại sự kiện và `details` có thật. Sự kiện không thuộc loại nào chỉ hiện ở "Tất cả" (trả về null), không đoán.
 */
export function classifyProvenanceEvent(event: HistoryEventInput): ClassifiedHistoryKind | null {
  // Nếu sự kiện đã mang sẵn loại hợp lệ
  if (
    event.kind &&
    ['cr', 'submit', 'approve', 'assign', 'phase', 'ai', 'loc'].includes(event.kind)
  ) {
    return event.kind as ClassifiedHistoryKind;
  }

  const evType = event.eventType;
  const d = event.details ?? {};

  switch (evType) {
    case 'RunStarted':
    case 'RunCompleted':
    case 'RunFailed':
    case 'StepCompleted':
    case 'SuggestionCreated':
      return 'ai';

    case 'ArtworkUploaded':
    case 'LetteringChanged':
    case 'WorkSubmitted':
      return 'submit';

    case 'DecisionMade': {
      const dec = String(d.decision ?? d.Decision ?? '').toLowerCase();
      if (dec === 'accept' || dec === 'approved') {
        return 'approve';
      }
      if (
        dec === 'reject' ||
        dec === 'rejected' ||
        dec === 'request-changes' ||
        dec === 'reworkrequired'
      ) {
        return 'cr';
      }
      return null;
    }

    case 'ReviewDecided': {
      const dec = String(d.decision ?? d.Decision ?? d.status ?? d.Status ?? '').toLowerCase();
      if (dec === 'approved' || dec === 'accept') {
        return 'approve';
      }
      if (dec === 'reworkrequired' || dec === 'reject' || dec === 'rejected') {
        return 'cr';
      }
      return null;
    }

    case 'SnapshotCreated': {
      const snapType = String(d.snapshotType ?? d.SnapshotType ?? '').toLowerCase();
      if (snapType.includes('phase') || snapType.includes('lock')) {
        return 'phase';
      }
      return 'approve';
    }

    default:
      return null;
  }
}

/**
 * Kiểm tra xem sự kiện có thuộc về trang cụ thể hay không.
 * Chỉ giữ sự kiện có thông tin trang thật. Không gán sự kiện cấp chương cho mọi trang.
 */
export function eventMatchesPage(
  event: HistoryEventInput,
  pageNumber: number,
  pageId?: string,
): boolean {
  if (Array.isArray(event.pg)) {
    return event.pg.includes(pageNumber);
  }

  const d = event.details;
  if (d) {
    if (pageId && (d.pageId === pageId || d.PageId === pageId)) {
      return true;
    }
    const p = d.pageNumber ?? d.PageNumber ?? d.page ?? d.Page;
    if (typeof p === 'number' && p === pageNumber) {
      return true;
    }
    if (Array.isArray(p) && p.includes(pageNumber)) {
      return true;
    }
    const pages = d.pages ?? d.Pages ?? d.pageNumbers ?? d.PageNumbers;
    if (Array.isArray(pages) && pages.includes(pageNumber)) {
      return true;
    }
  }

  if (event.summary) {
    const rangeMatch = event.summary.match(/(?:Tr\.|Trang\s*)(\d+)\s*[–-]\s*(\d+)/i);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (pageNumber >= start && pageNumber <= end) {
        return true;
      }
    } else {
      const singleMatch = event.summary.match(/(?:Tr\.|Trang\s*)(\d+)/i);
      if (singleMatch && parseInt(singleMatch[1], 10) === pageNumber) {
        return true;
      }
    }
  }

  return false;
}
