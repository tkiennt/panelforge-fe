import { LOCALE_MAP, formatDateTime } from '@/lib/format';
import type { AiImageDraftDto } from '@/services/aiImageDrafts.service';
import type { BibleRevisionEventDto } from '@/services/bible.service';

export const bibleDraftsKey = (seriesId: string, entryId: string) =>
  ['ai-studio', 'bible-drafts', seriesId, entryId] as const;

export interface MatchBibleAiDraftInput {
  drafts: readonly AiImageDraftDto[] | null | undefined;
  revisionId?: string | null;
  conceptEvent?: Pick<BibleRevisionEventDto, 'assetSha256' | 'imageUrl'> | null;
  fallbackImageUrl?: string | null;
  isPreviewingLocalFile?: boolean;
}

const BIBLE_ASSET_SHA_RE = /\/bible\/assets\/([^/]+)$/i;

/**
 * Tách mã SHA-256 ở cuối đường dẫn `/bible/assets/{sha}` (bỏ query, hash và dấu `/` cuối).
 */
export function extractBibleAssetSha256(url?: string | null): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  const clean = trimmed.split(/[?#]/)[0].replace(/\/+$/, '');
  const match = clean.match(BIBLE_ASSET_SHA_RE);
  const sha = match?.[1]?.trim();
  return sha ? sha : null;
}

/**
 * Xác định SHA-256 của ảnh concept đang xem theo thứ tự: `assetSha256` trên event,
 * URL trên event (không rơi về fallback nếu event đã có URL riêng), rồi tới URL fallback.
 */
export function resolveConceptImageSha256(
  conceptEvent?: Pick<BibleRevisionEventDto, 'assetSha256' | 'imageUrl'> | null,
  fallbackImageUrl?: string | null,
): string | null {
  const eventSha = conceptEvent?.assetSha256?.trim();
  if (eventSha) return eventSha;

  if (conceptEvent?.imageUrl?.trim()) {
    return extractBibleAssetSha256(conceptEvent.imageUrl);
  }

  return extractBibleAssetSha256(fallbackImageUrl);
}

function parseTimestampMs(iso?: string | null): number {
  if (!iso?.trim()) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

function compareTimestamps(a?: string | null, b?: string | null): number {
  const ma = parseTimestampMs(a);
  const mb = parseTimestampMs(b);
  if (ma === mb) return 0;
  return ma > mb ? 1 : -1;
}

function compareDraftRecency(a: AiImageDraftDto, b: AiImageDraftDto): number {
  return (
    compareTimestamps(a.decidedAt, b.decidedAt) ||
    compareTimestamps(a.completedAt, b.completedAt) ||
    compareTimestamps(a.createdAt, b.createdAt)
  );
}

/**
 * Khớp nháp AI đã dùng cho đúng phiên bản và đúng SHA-256 của ảnh concept hiện hành.
 * Không suy đoán từ ghi chú hay bình luận; nếu nhiều nháp khớp thì chọn bản dùng gần nhất.
 */
export function findMatchingBibleAiDraft({
  drafts,
  revisionId,
  conceptEvent,
  fallbackImageUrl,
  isPreviewingLocalFile = false,
}: MatchBibleAiDraftInput): AiImageDraftDto | null {
  if (isPreviewingLocalFile || !revisionId?.trim() || !drafts?.length) return null;

  const currentSha = resolveConceptImageSha256(conceptEvent, fallbackImageUrl);
  if (!currentSha) return null;

  const targetSha = currentSha.toLowerCase();
  let best: AiImageDraftDto | null = null;

  for (const draft of drafts) {
    if (draft.status !== 'Used') continue;
    if (draft.usedBibleRevisionId !== revisionId) continue;
    const draftSha = draft.sha256?.trim().toLowerCase();
    if (!draftSha || draftSha !== targetSha) continue;

    if (!best || compareDraftRecency(draft, best) > 0) {
      best = draft;
    }
  }

  return best;
}

/**
 * Đọc danh sách ID mục Bible tham chiếu từ JSON, bỏ trùng và bỏ phần tử rỗng, không ném lỗi khi JSON hỏng.
 */
export function parseReferenceEntryIds(json?: string | null): string[] {
  const raw = json?.trim();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      result.push(id);
    }
    return result;
  } catch {
    return [];
  }
}

/**
 * Định dạng mốc thời gian ISO (ngày + giờ + phút) theo locale UI; trả `null` nếu thiếu hoặc không hợp lệ.
 */
export function formatAiOriginTimestamp(
  iso: string | null | undefined,
  locale: string,
): string | null {
  if (!iso?.trim()) return null;
  const resolvedLocale = LOCALE_MAP[locale as keyof typeof LOCALE_MAP] ?? (locale || undefined);
  const formatted = formatDateTime(iso, { dateStyle: 'short', timeStyle: 'short' }, resolvedLocale);
  return formatted || null;
}
