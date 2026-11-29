import type { ScriptVersionRow } from '@/services/chapter.service';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import type { BibleEntryDto } from '@/services/bible.service';

export type ScriptCharacterStatus =
  'missing_bible' | 'no_era' | 'pending_approval' | 'canon_locked';

export interface ScriptFirstAppearance {
  page: number;
  panel?: number | null;
}

export interface ScriptCharacter {
  name: string;
  lineCount: number;
  firstAppearance: ScriptFirstAppearance;
  bibleEntryId?: string | null;
  status: ScriptCharacterStatus;
  variantLabel?: string | null;
  boundRevisionId?: string | null;
  referenceImageUrl?: string | null;
  summary?: string | null;
  castItem?: ChapterCastItemDto | null;
  bibleEntry?: BibleEntryDto | null;
}

/**
 * Định dạng vị trí đầu tiên (§3.11.3):
 * "Tr.‹p› K‹k›" nếu có số khung, hoặc "Tr.‹p›" nếu không có số khung.
 * Không có số khung thì không ghi K1 hoặc K0.
 */
export function formatScriptAppearance(appearance: ScriptFirstAppearance): string {
  if (appearance.panel && appearance.panel > 0) {
    return `Tr.${appearance.page} K${appearance.panel}`;
  }
  return `Tr.${appearance.page}`;
}

export function isCharacterCompliant(character: ScriptCharacter): boolean {
  return character.status === 'canon_locked';
}

/**
 * Gom người nói từ dòng Dialogue / Thought theo thứ tự xuất hiện gốc trong kịch bản.
 * Đếm số lời, vị trí đầu tiên, và nối với dữ liệu Bible/Cast bằng ID trước, so tên sau.
 * Nếu không nối được chắc chắn (ví dụ 2 mục Bible trùng tên mà dòng không có ID) thì không gán.
 */
export function extractScriptCharacters(
  rows: ScriptVersionRow[],
  castItems?: ChapterCastItemDto[] | null,
  bibleEntries?: BibleEntryDto[] | null,
): ScriptCharacter[] {
  if (!rows || rows.length === 0) {
    return [];
  }

  // 1. Gom các dòng Dialogue / Thought theo người nói
  const characterMap = new Map<
    string,
    {
      name: string;
      lineCount: number;
      firstAppearance: ScriptFirstAppearance;
      candidateIds: Set<string>;
      firstRowIndex: number;
    }
  >();

  rows.forEach((row, index) => {
    const rawType = (row.type || '').trim().toLowerCase();
    if (rawType !== 'dialogue' && rawType !== 'thought') {
      return;
    }

    const speakerName = (row.label || '').trim();
    if (!speakerName) {
      return;
    }

    const key = speakerName.toLowerCase();
    const rowPanel = row.panel && row.panel > 0 ? row.panel : null;
    const currentAppearance: ScriptFirstAppearance = {
      page: row.page || 1,
      panel: rowPanel,
    };

    let existing = characterMap.get(key);
    if (!existing) {
      existing = {
        name: speakerName,
        lineCount: 0,
        firstAppearance: currentAppearance,
        candidateIds: new Set<string>(),
        firstRowIndex: index,
      };
      characterMap.set(key, existing);
    }

    existing.lineCount += 1;

    // Cập nhật vị trí xuất hiện sớm nhất (ưu tiên page nhỏ hơn, nếu cùng page thì panel nhỏ hơn)
    const prev = existing.firstAppearance;
    const isEarlier =
      currentAppearance.page < prev.page ||
      (currentAppearance.page === prev.page &&
        currentAppearance.panel !== null &&
        (prev.panel === null || currentAppearance.panel < prev.panel));

    if (isEarlier) {
      existing.firstAppearance = currentAppearance;
    }

    // Thu thập ID liên kết từ row
    if (row.entityId && row.entityId.trim()) {
      existing.candidateIds.add(row.entityId.trim());
    }
    if (row.castRevisions && Array.isArray(row.castRevisions)) {
      row.castRevisions.forEach((c) => {
        if (c.entryId && c.entryId.trim()) {
          existing.candidateIds.add(c.entryId.trim());
        }
      });
    }
    if (row.refs && Array.isArray(row.refs)) {
      row.refs.forEach((ref) => {
        if (ref.entryId && ref.surfaceText && ref.surfaceText.trim().toLowerCase() === key) {
          existing.candidateIds.add(ref.entryId.trim());
        }
      });
    }
  });

  // Chuyển Map thành mảng theo thứ tự xuất hiện đầu tiên trong kịch bản
  const list = Array.from(characterMap.values()).sort((a, b) => a.firstRowIndex - b.firstRowIndex);

  const safeCastItems = castItems || [];
  const safeBibleEntries = bibleEntries || [];

  return list.map((item) => {
    let matchedCastItem: ChapterCastItemDto | null = null;
    let matchedBibleEntry: BibleEntryDto | null = null;
    let resolvedId: string | null = null;

    // 2. Tìm ID theo candidateIds từ dòng kịch bản
    if (item.candidateIds.size === 1) {
      const singleId = Array.from(item.candidateIds)[0];
      matchedCastItem = safeCastItems.find((c) => c.bibleEntryId === singleId) || null;
      matchedBibleEntry = safeBibleEntries.find((e) => e.id === singleId) || null;
      if (matchedCastItem || matchedBibleEntry) {
        resolvedId = singleId;
      }
    }

    // 3. Nếu chưa tìm được qua ID, so khớp theo tên (chỉ gán khi duy nhất 1 mục)
    if (!resolvedId) {
      const normName = item.name.trim().toLowerCase();
      const castMatches = safeCastItems.filter(
        (c) => (c.name || '').trim().toLowerCase() === normName,
      );
      const entryMatches = safeBibleEntries.filter(
        (e) => (e.name || '').trim().toLowerCase() === normName,
      );

      // Nếu có 2 mục Bible/Cast cùng tên (ambiguous): không thể nối chắc chắn -> không gán
      if (castMatches.length === 1 && entryMatches.length <= 1) {
        matchedCastItem = castMatches[0];
        resolvedId = matchedCastItem.bibleEntryId;
        matchedBibleEntry = entryMatches[0] || null;
      } else if (entryMatches.length === 1 && castMatches.length === 0) {
        matchedBibleEntry = entryMatches[0];
        resolvedId = matchedBibleEntry.id;
      }
    }

    // 4. Xác định trạng thái và thông tin era (§3.11.3 + Rule 32)
    // Không tự tính era từ số chương; dùng biến thể gắn thật trong castItem
    let status: ScriptCharacterStatus = 'missing_bible';
    let variantLabel: string | null = null;
    let boundRevisionId: string | null = null;
    let referenceImageUrl: string | null = null;
    let summary: string | null = null;

    if (matchedCastItem) {
      referenceImageUrl =
        matchedCastItem.boundRevision?.referenceImageUrl ||
        matchedCastItem.availableRevisions?.[0]?.referenceImageUrl ||
        null;
      summary = matchedCastItem.boundRevision?.summary || null;

      if (!matchedCastItem.boundRevision) {
        status = 'no_era';
      } else {
        boundRevisionId = matchedCastItem.boundRevision.revisionId;
        variantLabel =
          matchedCastItem.boundRevision.variantLabel ||
          (matchedCastItem.boundRevision.versionNumber
            ? `v${matchedCastItem.boundRevision.versionNumber}`
            : null);

        const isCanon =
          matchedCastItem.boundRevision.isCanonLocked ||
          matchedCastItem.boundRevision.status === 'CanonLocked';
        status = isCanon ? 'canon_locked' : 'pending_approval';
      }
    } else if (matchedBibleEntry) {
      referenceImageUrl = matchedBibleEntry.referenceImageUrl || null;
      summary = matchedBibleEntry.description || null;
      // Có trong Bible nhưng chưa được gắn vào cast chương
      status = 'no_era';
    } else {
      status = 'missing_bible';
    }

    return {
      name: item.name,
      lineCount: item.lineCount,
      firstAppearance: item.firstAppearance,
      bibleEntryId: resolvedId,
      status,
      variantLabel,
      boundRevisionId,
      referenceImageUrl,
      summary,
      castItem: matchedCastItem,
      bibleEntry: matchedBibleEntry,
    };
  });
}
