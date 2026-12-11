import type { ProvenanceEventType } from '@/services/aiAgents.service';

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
