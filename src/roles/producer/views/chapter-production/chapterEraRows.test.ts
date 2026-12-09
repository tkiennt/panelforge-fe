import { describe, expect, it } from 'vitest';
import type { ChapterCastDto, ChapterCastItemDto } from '@/services/chapterCast.service';
import { buildChapterEraRows } from './chapterEraRows';

const entity = (over: Partial<ChapterCastItemDto>): ChapterCastItemDto => ({
  bibleEntryId: 'e1',
  code: 'C1',
  name: 'An',
  category: 'Character',
  isStub: false,
  isCrowd: false,
  source: 'Speaker',
  bibleStatus: 'Active',
  boundRevision: null,
  chosenByWriter: false,
  inheritedFromChapterNumber: null,
  panelRevisions: [],
  availableRevisions: [],
  mentions: [],
  ...over,
});

const cast = (entities: ChapterCastItemDto[]): ChapterCastDto => ({
  chapterId: 'c',
  chapterNumber: 3,
  chapterTitle: 't',
  entities,
  submitGate: { canSubmit: true, blockers: [] },
  gate: { canStart: true, blockers: [] },
});

const bound = (over: object = {}) => ({
  revisionId: 'r1',
  versionNumber: 1,
  variantLabel: 'Teen',
  status: 'Draft',
  isCanonLocked: false,
  ...over,
});

describe('buildChapterEraRows', () => {
  it('skips crowd entities', () => {
    const result = buildChapterEraRows(cast([entity({ isCrowd: true, boundRevision: bound() })]));
    expect(result.total).toBe(0);
  });

  it('adds one row per panel revision', () => {
    const result = buildChapterEraRows(
      cast([
        entity({
          boundRevision: bound(),
          panelRevisions: [
            {
              panelId: 'p1',
              pageNumber: 2,
              panelNumber: 4,
              revisionId: 'r2',
              versionNumber: 2,
              variantLabel: 'Adult',
              status: 'CanonLocked',
              isCanonLocked: true,
            },
          ],
        }),
      ]),
    );
    expect(result.total).toBe(2);
    expect(result.rows.find((r) => r.source.kind === 'panel')?.source).toEqual({
      kind: 'panel',
      pageNumber: 2,
      panelNumber: 4,
    });
  });

  it('sorts unlocked first, then by name, and counts locked', () => {
    const result = buildChapterEraRows(
      cast([
        entity({ bibleEntryId: 'a', name: 'Zed', boundRevision: bound() }),
        entity({
          bibleEntryId: 'b',
          name: 'Ann',
          boundRevision: bound({ revisionId: 'r9', status: 'CanonLocked', isCanonLocked: true }),
        }),
        entity({ bibleEntryId: 'c', name: 'Bob', boundRevision: bound({ revisionId: 'r8' }) }),
      ]),
    );
    expect(result.rows.map((r) => r.name)).toEqual(['Bob', 'Zed', 'Ann']);
    expect(result.lockedCount).toBe(1);
    expect(result.total).toBe(3);
  });

  it('marks inherited, writer and default sources', () => {
    const result = buildChapterEraRows(
      cast([
        entity({
          bibleEntryId: 'a',
          name: 'A',
          boundRevision: bound(),
          inheritedFromChapterNumber: 1,
        }),
        entity({ bibleEntryId: 'b', name: 'B', boundRevision: bound(), chosenByWriter: true }),
        entity({ bibleEntryId: 'c', name: 'C', boundRevision: bound() }),
      ]),
    );
    expect(result.rows.map((r) => r.source)).toEqual([
      { kind: 'inherited', chapterNumber: 1 },
      { kind: 'writer' },
      { kind: 'default' },
    ]);
  });
});
