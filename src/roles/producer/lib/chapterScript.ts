import type { ScriptVersionRow, ScriptVersionSummaryDto } from '@/services/chapter.service';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import type { BibleEntryDto } from '@/services/bible.service';

export type ScriptCharacterStatus =
  'missing_bible' | 'no_era' | 'pending_approval' | 'canon_locked' | 'crowd';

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
  isCrowd?: boolean;
}

export function formatScriptAppearance(appearance: ScriptFirstAppearance): string {
  if (appearance.panel && appearance.panel > 0) {
    return `Tr.${appearance.page} K${appearance.panel}`;
  }
  return `Tr.${appearance.page}`;
}

export function isCharacterCompliant(character: ScriptCharacter): boolean {
  if (character.isCrowd || character.status === 'crowd') {
    return true;
  }
  return character.status === 'canon_locked';
}

export function normalizeSpeakerName(name?: string | null): string {
  if (!name) return '';
  return name
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*\((?:nghĩ|nghi)\)\s*$/i, '')
    .trim()
    .toLowerCase();
}

export function isBibleEntryUsedInChapter(
  entryOrId: BibleEntryDto | string,
  castEntities?: ChapterCastItemDto[] | null,
  scriptRows?: ScriptVersionRow[] | null,
): boolean {
  const id = typeof entryOrId === 'string' ? entryOrId : entryOrId?.id;
  if (!id) return false;
  if (castEntities && castEntities.some((c) => c.bibleEntryId === id)) {
    return true;
  }
  if (scriptRows && scriptRows.some((row) => row.refs?.some((ref) => ref.entryId === id))) {
    return true;
  }
  return false;
}

export function filterUsedBibleEntries(
  entries: BibleEntryDto[] | null | undefined,
  castEntities?: ChapterCastItemDto[] | null,
  scriptRows?: ScriptVersionRow[] | null,
): BibleEntryDto[] {
  if (!entries || entries.length === 0) return [];
  return entries.filter((entry) => isBibleEntryUsedInChapter(entry, castEntities, scriptRows));
}

export function resolveScriptVersionId(
  chapter: {
    isScriptFrozen?: boolean | null;
    scriptStatus?: string | null;
    frozenScriptVersionId?: string | null;
    lastSubmittedVersionId?: string | null;
  },
  phase?: string | null,
  versions?: ScriptVersionSummaryDto[] | null,
): string | null {
  const isLocked =
    (phase && phase !== 'preProduction') ||
    Boolean(chapter.isScriptFrozen) ||
    chapter.scriptStatus === 'Frozen';

  if (isLocked) {
    return chapter.frozenScriptVersionId?.trim() || null;
  }

  if (chapter.scriptStatus === 'InReview') {
    if (chapter.lastSubmittedVersionId?.trim()) {
      return chapter.lastSubmittedVersionId.trim();
    }
    if (versions && versions.length > 0) {
      const submitted = versions.filter((v) => Boolean(v.submittedAt));
      if (submitted.length === 0) {
        return null;
      }
      const sorted = [...submitted].sort((a, b) => {
        const timeA = new Date(a.submittedAt!).getTime();
        const timeB = new Date(b.submittedAt!).getTime();
        return timeB - timeA;
      });
      return sorted[0].id;
    }
    return null;
  }

  return null;
}

export function extractScriptCharacters(
  rows: ScriptVersionRow[],
  castItems?: ChapterCastItemDto[] | null,
  bibleEntries?: BibleEntryDto[] | null,
): ScriptCharacter[] {
  if (!rows || rows.length === 0) {
    return [];
  }

  const characterMap = new Map<
    string,
    {
      displayName: string;
      lineCount: number;
      firstAppearance: ScriptFirstAppearance;
      firstRowIndex: number;
      lineIds: Set<string>;
      refEntryIds: Set<string>;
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

    const key = normalizeSpeakerName(speakerName);
    if (!key) {
      return;
    }

    const cleanDisplayName = speakerName.replace(/\s*\((?:nghĩ|nghi)\)\s*$/i, '').trim();
    const rowPanel = row.panel && row.panel > 0 ? row.panel : null;
    const currentAppearance: ScriptFirstAppearance = {
      page: row.page || 1,
      panel: rowPanel,
    };

    let existing = characterMap.get(key);
    if (!existing) {
      existing = {
        displayName: cleanDisplayName || speakerName,
        lineCount: 0,
        firstAppearance: currentAppearance,
        firstRowIndex: index,
        lineIds: new Set<string>(),
        refEntryIds: new Set<string>(),
      };
      characterMap.set(key, existing);
    }

    existing.lineCount += 1;

    const prev = existing.firstAppearance;
    const isEarlier =
      currentAppearance.page < prev.page ||
      (currentAppearance.page === prev.page &&
        currentAppearance.panel !== null &&
        (prev.panel === null || currentAppearance.panel < prev.panel));

    if (isEarlier) {
      existing.firstAppearance = currentAppearance;
    }

    if (row.entityId && row.entityId.trim()) {
      existing.lineIds.add(row.entityId.trim());
    }
    if (row.key && row.key.trim()) {
      existing.lineIds.add(row.key.trim());
      if (row.key.startsWith('line:')) {
        existing.lineIds.add(row.key.replace(/^line:/, '').trim());
      }
    }

    if (row.refs && Array.isArray(row.refs)) {
      row.refs.forEach((ref) => {
        if (ref.entryId && ref.surfaceText && normalizeSpeakerName(ref.surfaceText) === key) {
          existing.refEntryIds.add(ref.entryId.trim());
        }
      });
    }
  });

  const list = Array.from(characterMap.entries()).sort(
    ([, a], [, b]) => a.firstRowIndex - b.firstRowIndex,
  );

  const safeCastItems = castItems || [];
  const safeBibleEntries = bibleEntries || [];

  return list.map(([normKey, item]) => {
    let matchedCastItem: ChapterCastItemDto | null = null;
    let matchedBibleEntry: BibleEntryDto | null = null;
    let resolvedId: string | null = null;

    const candidateIds = new Set<string>();

    for (const castItem of safeCastItems) {
      const isSpeaker = castItem.source === 'Speaker';
      const nameMatches = normalizeSpeakerName(castItem.name) === normKey;
      if (isSpeaker && nameMatches && castItem.mentions && Array.isArray(castItem.mentions)) {
        const hasLineMatch = castItem.mentions.some(
          (m) => m.lineId && item.lineIds.has(m.lineId.trim()),
        );
        if (hasLineMatch && castItem.bibleEntryId) {
          candidateIds.add(castItem.bibleEntryId.trim());
        }
      }
    }

    item.refEntryIds.forEach((refId) => {
      candidateIds.add(refId);
    });

    const hasConflict = candidateIds.size > 1;

    if (!hasConflict && candidateIds.size === 1) {
      const singleId = Array.from(candidateIds)[0];
      matchedCastItem = safeCastItems.find((c) => c.bibleEntryId === singleId) || null;
      matchedBibleEntry = safeBibleEntries.find((e) => e.id === singleId) || null;
      if (matchedCastItem || matchedBibleEntry) {
        resolvedId = singleId;
      }
    }

    if (!resolvedId && !hasConflict) {
      const castMatches = safeCastItems.filter((c) => normalizeSpeakerName(c.name) === normKey);
      const entryMatches = safeBibleEntries.filter((e) => normalizeSpeakerName(e.name) === normKey);

      if (castMatches.length === 1 && entryMatches.length <= 1) {
        matchedCastItem = castMatches[0];
        resolvedId = matchedCastItem.bibleEntryId;
        matchedBibleEntry = entryMatches[0] || null;
      } else if (entryMatches.length === 1 && castMatches.length === 0) {
        matchedBibleEntry = entryMatches[0];
        resolvedId = matchedBibleEntry.id;
      }
    }

    const isCrowd = Boolean(matchedCastItem?.isCrowd || matchedBibleEntry?.isCrowd);

    let status: ScriptCharacterStatus = 'missing_bible';
    let variantLabel: string | null = null;
    let boundRevisionId: string | null = null;
    let referenceImageUrl: string | null = null;
    let summary: string | null = null;

    if (isCrowd) {
      status = 'crowd';
      summary = matchedCastItem?.boundRevision?.summary || matchedBibleEntry?.description || null;
      referenceImageUrl =
        matchedCastItem?.boundRevision?.referenceImageUrl ||
        matchedBibleEntry?.referenceImageUrl ||
        null;
    } else if (matchedCastItem) {
      referenceImageUrl = matchedCastItem.boundRevision?.referenceImageUrl || null;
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
      status = 'no_era';
    } else {
      status = 'missing_bible';
    }

    return {
      name: item.displayName,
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
      isCrowd,
    };
  });
}
