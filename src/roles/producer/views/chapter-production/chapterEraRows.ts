import type { ChapterCastDto, ChapterCastItemDto } from '@/services/chapterCast.service';
import { mapBibleCategory } from '@/roles/artist/lib/artistDeskHelpers';

export type ChapterEraSource =
  | { kind: 'writer' }
  | { kind: 'inherited'; chapterNumber: number }
  | { kind: 'default' }
  | { kind: 'panel'; pageNumber: number; panelNumber: number };

export interface ChapterEraRow {
  key: string;
  name: string;
  era: string;
  version: number;
  source: ChapterEraSource;
  status: string;
  locked: boolean;
}

export interface ChapterEraRows {
  rows: ChapterEraRow[];
  lockedCount: number;
  total: number;
}

const isVisualEntity = (entity: ChapterCastItemDto): boolean =>
  !entity.isCrowd &&
  (entity.category === 3 ||
    String(entity.category).toLowerCase().includes('prop') ||
    mapBibleCategory(entity.category) !== 'lore');

const boundSource = (entity: ChapterCastItemDto): ChapterEraSource => {
  if (entity.chosenByWriter) return { kind: 'writer' };
  if (entity.inheritedFromChapterNumber != null) {
    return { kind: 'inherited', chapterNumber: entity.inheritedFromChapterNumber };
  }
  return { kind: 'default' };
};

export function buildChapterEraRows(cast: ChapterCastDto | undefined): ChapterEraRows {
  const rows: ChapterEraRow[] = [];

  for (const entity of cast?.entities ?? []) {
    if (!isVisualEntity(entity)) continue;

    const bound = entity.boundRevision;
    if (bound) {
      rows.push({
        key: `${entity.bibleEntryId}:${bound.revisionId}:bound`,
        name: entity.name,
        era: bound.variantLabel ?? '',
        version: bound.versionNumber,
        source: boundSource(entity),
        status: bound.status,
        locked: bound.isCanonLocked,
      });
    }

    for (const panel of entity.panelRevisions) {
      rows.push({
        key: `${entity.bibleEntryId}:${panel.panelId}:${panel.revisionId}`,
        name: entity.name,
        era: panel.variantLabel ?? '',
        version: panel.versionNumber,
        source: { kind: 'panel', pageNumber: panel.pageNumber, panelNumber: panel.panelNumber },
        status: panel.status,
        locked: panel.isCanonLocked,
      });
    }
  }

  rows.sort((a, b) => Number(a.locked) - Number(b.locked) || a.name.localeCompare(b.name));

  return { rows, lockedCount: rows.filter((r) => r.locked).length, total: rows.length };
}
