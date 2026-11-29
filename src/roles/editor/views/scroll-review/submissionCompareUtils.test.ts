import { describe, expect, it } from 'vitest';
import type { AssetReferenceDto, ChangeRequestDto, SubmissionDto } from '@/types';
import {
  buildCompareRegions,
  canCompareSubmissions,
  normalizeComparePair,
  pickDefaultComparePair,
  resolveSubmissionArtworkId,
  sortSubmissionsByAttempt,
} from './submissionCompareUtils';

const sub = (
  over: Partial<SubmissionDto> & { id: string; attemptNumber: number },
): SubmissionDto => ({
  assignmentId: 'task-1',
  chapterId: 'ch-1',
  submittedByUserId: 'artist-1',
  status: 'Pending',
  submittedAt: `2026-11-2${over.attemptNumber}T10:00:00Z`,
  artworkReferenceIds: [],
  ...over,
});

const art = (over: Partial<AssetReferenceDto> & { id: string }): AssetReferenceDto => ({
  assetId: `asset-${over.id}`,
  chapterId: 'ch-1',
  pageId: 'page-1',
  pipelineStageId: 'stage-1',
  versionNumber: 1,
  fileName: `${over.id}.png`,
  contentType: 'image/png',
  sizeBytes: 1024,
  sha256: 'a'.repeat(64),
  reused: false,
  uploadedByUserId: 'artist-1',
  createdAt: '2026-11-20T00:00:00Z',
  ...over,
});

describe('submissionCompareUtils', () => {
  it('picks immediately previous vs latest attempt by default regardless of input order', () => {
    const subs = [
      sub({ id: 'sub-3', attemptNumber: 3, status: 'Pending' }),
      sub({ id: 'sub-1', attemptNumber: 1, status: 'Rejected' }),
      sub({ id: 'sub-2', attemptNumber: 2, status: 'Rejected' }),
    ];

    expect(canCompareSubmissions(subs)).toBe(true);
    expect(sortSubmissionsByAttempt(subs).map((s) => s.attemptNumber)).toEqual([1, 2, 3]);
    expect(pickDefaultComparePair(subs)).toEqual({
      beforeId: 'sub-2',
      afterId: 'sub-3',
    });
  });

  it('disables compare when fewer than 2 submissions exist', () => {
    expect(canCompareSubmissions([])).toBe(false);
    expect(pickDefaultComparePair([])).toEqual({ beforeId: null, afterId: null });

    const single = [sub({ id: 'sub-1', attemptNumber: 1 })];
    expect(canCompareSubmissions(single)).toBe(false);
    expect(pickDefaultComparePair(single)).toEqual({ beforeId: null, afterId: 'sub-1' });
  });

  it('preserves valid user selection and falls back when a chosen submission disappears', () => {
    const subs = [
      sub({ id: 'sub-1', attemptNumber: 1 }),
      sub({ id: 'sub-2', attemptNumber: 2 }),
      sub({ id: 'sub-3', attemptNumber: 3 }),
    ];

    expect(normalizeComparePair(subs, { beforeId: 'sub-1', afterId: 'sub-3' })).toEqual({
      beforeId: 'sub-1',
      afterId: 'sub-3',
    });

    expect(normalizeComparePair(subs, { beforeId: 'missing', afterId: 'sub-2' })).toEqual({
      beforeId: 'sub-2',
      afterId: 'sub-2',
    });
  });

  it('resolves whole-page artwork id first and falls back to composite-sub id for panel composites', () => {
    const wholeSub = sub({ id: 'sub-1', attemptNumber: 1, artworkReferenceIds: ['art-whole-1'] });
    const panelSub = sub({ id: 'sub-2', attemptNumber: 2, artworkReferenceIds: ['art-panel-a'] });

    const artworks = [
      art({ id: 'art-whole-1', versionNumber: 1 }),
      art({ id: 'composite-sub-sub-2', versionNumber: 2 }),
    ];

    expect(resolveSubmissionArtworkId(wholeSub, artworks)).toBe('art-whole-1');
    expect(resolveSubmissionArtworkId(panelSub, artworks)).toBe('composite-sub-sub-2');
    expect(resolveSubmissionArtworkId(undefined, artworks)).toBeNull();
  });

  it('builds compare regions from valid regionJson and skips rejected or malformed entries', () => {
    const crs: ChangeRequestDto[] = [
      {
        id: 'cr-1',
        assignmentId: 'task-1',
        chapterId: 'ch-1',
        responsibleUserId: 'artist-1',
        createdByUserId: 'editor-1',
        description: 'Sửa mắt nhân vật',
        regionJson: JSON.stringify({ x: 0.1, y: 0.2, w: 0.3, h: 0.25 }),
        status: 'Resolved',
        createdAt: '2026-11-28T00:00:00Z',
      },
      {
        id: 'cr-2',
        assignmentId: 'task-1',
        chapterId: 'ch-1',
        responsibleUserId: 'artist-1',
        createdByUserId: 'editor-1',
        description: 'Đã đóng không sửa',
        regionJson: JSON.stringify({ x: 0.5, y: 0.5, w: 0.2, h: 0.2 }),
        status: 'Rejected',
        createdAt: '2026-11-28T00:00:00Z',
      },
      {
        id: 'cr-3',
        assignmentId: 'task-1',
        chapterId: 'ch-1',
        responsibleUserId: 'artist-1',
        createdByUserId: 'editor-1',
        description: 'Lỗi JSON',
        regionJson: '{invalid',
        status: 'Open',
        createdAt: '2026-11-28T00:00:00Z',
      },
    ];

    const regions = buildCompareRegions(crs);
    expect(regions).toHaveLength(1);
    expect(regions[0]).toEqual({
      id: 'cr-1',
      label: 'R1',
      kind: 'Resolved',
      box: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 },
    });
  });
});
