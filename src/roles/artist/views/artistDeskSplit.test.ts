import { describe, expect, it, vi } from 'vitest';
import {
  ASPECT_RATIO_CONFIRM_TOLERANCE,
  canApplyDetectedPanels,
  fetchSketchFile,
  hasPanelCountChanged,
  isAspectRatioMismatched,
  isPanelImageAspectRatioMismatched,
  preflightPanelArtworkBlobs,
  resolveArtistReadingDirection,
  resolveRecutStrategy,
  shouldFallbackToBackendSplit,
  shouldUseBackendSplitResult,
  splitResultToDetectedPanels,
} from './artistDeskSplit';

describe('artistDeskSplit - canApplyDetectedPanels', () => {
  it('returns false when 0 panels are detected to keep page layout unchanged and avoid cropping', () => {
    expect(canApplyDetectedPanels([])).toBe(false);
  });

  it('returns true when at least 1 panel is detected', () => {
    expect(canApplyDetectedPanels([{ panelNumber: 1 }])).toBe(true);
  });
});

describe('artistDeskSplit - isAspectRatioMismatched', () => {
  it('does not warn when aspect ratio matches target page (1200x1800 vs 1200x1800)', () => {
    expect(isAspectRatioMismatched(1200, 1800, 1200, 1800)).toBe(false);
  });

  it('warns when aspect ratio differs > 2% from target page (1200x1700 vs 1200x1800)', () => {
    expect(isAspectRatioMismatched(1200, 1700, 1200, 1800)).toBe(true);
  });

  it('tolerates small variations <= 2%', () => {
    // 1200 / 1800 = 0.66667; 1200 / 1820 = 0.65934 (diff = 1.1%)
    expect(isAspectRatioMismatched(1200, 1820, 1200, 1800)).toBe(false);
  });

  it('supports custom 5% confirm tolerance threshold', () => {
    // 1200/1750 vs 1200/1800 -> ~2.86% diff (> 2%, <= 5%)
    expect(isAspectRatioMismatched(1200, 1750, 1200, 1800)).toBe(true);
    expect(isAspectRatioMismatched(1200, 1750, 1200, 1800, ASPECT_RATIO_CONFIRM_TOLERANCE)).toBe(
      false,
    );
    // 1200/1700 vs 1200/1800 -> ~5.88% diff (> 5%)
    expect(isAspectRatioMismatched(1200, 1700, 1200, 1800, ASPECT_RATIO_CONFIRM_TOLERANCE)).toBe(
      true,
    );
  });
});

describe('artistDeskSplit - isPanelImageAspectRatioMismatched', () => {
  it('accepts an image with the same ratio as its panel frame', () => {
    expect(isPanelImageAspectRatioMismatched(750, 1000, 900, 1200)).toBe(false);
  });

  it('detects an image that is wider than its panel frame', () => {
    expect(isPanelImageAspectRatioMismatched(1000, 1000, 900, 1200)).toBe(true);
  });

  it('detects an image that is taller than its panel frame', () => {
    expect(isPanelImageAspectRatioMismatched(500, 1000, 900, 1200)).toBe(true);
  });
});

describe('artistDeskSplit - hasPanelCountChanged', () => {
  it('warns when panel count changes on resplit (4 -> 3)', () => {
    expect(hasPanelCountChanged(4, 3)).toBe(true);
  });

  it('does not warn when panel count stays the same on resplit (4 -> 4)', () => {
    expect(hasPanelCountChanged(4, 4)).toBe(false);
  });

  it('does not warn when splitting for the first time (0 -> 4)', () => {
    expect(hasPanelCountChanged(0, 4)).toBe(false);
  });
});

describe('artistDeskSplit - preflightPanelArtworkBlobs', () => {
  it('returns validated File map when all pending blobs are non-empty and within limit', async () => {
    const result = await preflightPanelArtworkBlobs(
      [
        { panelId: 'p1', panelNumber: 1, imageUrl: 'blob:p1', fileName: 'panel-1.webp' },
        { panelId: 'p2', panelNumber: 2, imageUrl: 'blob:p2', fileName: 'panel-2.png' },
      ],
      1024,
      async (url) =>
        new Blob([url === 'blob:p1' ? 'abc' : 'defg'], {
          type: url === 'blob:p1' ? 'image/webp' : 'image/png',
        }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filesByPanelId.get('p1')?.name).toBe('panel-1.webp');
    expect(result.filesByPanelId.get('p1')?.type).toBe('image/webp');
    expect(result.filesByPanelId.get('p2')?.size).toBe(4);
  });

  it('detects empty, oversized, and unreadable blobs before layout replacement', async () => {
    const result = await preflightPanelArtworkBlobs(
      [
        { panelId: 'p1', panelNumber: 1, imageUrl: 'blob:empty', fileName: 'panel-1.png' },
        { panelId: 'p2', panelNumber: 2, imageUrl: 'blob:big', fileName: 'panel-2.png' },
        { panelId: 'p3', panelNumber: 3, imageUrl: 'blob:broken', fileName: 'panel-3.png' },
      ],
      5,
      async (url) => {
        if (url === 'blob:empty') return new Blob([], { type: 'image/png' });
        if (url === 'blob:big') return new Blob(['12345678'], { type: 'image/png' });
        throw new Error('revoked blob');
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures).toEqual([
      { panelId: 'p1', panelNumber: 1, reason: 'empty', sizeBytes: 0 },
      { panelId: 'p2', panelNumber: 2, reason: 'oversized', sizeBytes: 8 },
      { panelId: 'p3', panelNumber: 3, reason: 'fetch-failed' },
    ]);
  });
});

describe('artistDeskSplit - resolveArtistReadingDirection', () => {
  it('supports RightToLeft, LeftToRight, and Vertical enum values and strings', () => {
    expect(resolveArtistReadingDirection(0)).toBe('rtl');
    expect(resolveArtistReadingDirection('RightToLeft')).toBe('rtl');
    expect(resolveArtistReadingDirection(1)).toBe('ltr');
    expect(resolveArtistReadingDirection('LeftToRight')).toBe('ltr');
    expect(resolveArtistReadingDirection(2)).toBe('vertical');
    expect(resolveArtistReadingDirection('Vertical')).toBe('vertical');
    expect(resolveArtistReadingDirection('vertical')).toBe('vertical');
  });

  it('infers vertical for Webtoon format when readingDirection is absent and defaults to rtl', () => {
    expect(resolveArtistReadingDirection(null, 'Webtoon')).toBe('vertical');
    expect(resolveArtistReadingDirection(undefined, 'Manga')).toBe('rtl');
    expect(resolveArtistReadingDirection(undefined)).toBe('rtl');
  });
});

describe('artistDeskSplit - 2-tier fallback and re-cut routing', () => {
  it('triggers BE fallback only when FE returns <= 1 panel on a persisted GUID page', () => {
    expect(shouldFallbackToBackendSplit(0, true)).toBe(true);
    expect(shouldFallbackToBackendSplit(1, true)).toBe(true);
    expect(shouldFallbackToBackendSplit(2, true)).toBe(false);
    expect(shouldFallbackToBackendSplit(1, false)).toBe(false);
  });

  it('uses BE result only when BE finds strictly more panels than FE', () => {
    expect(shouldUseBackendSplitResult(1, 4)).toBe(true);
    expect(shouldUseBackendSplitResult(0, 1)).toBe(true);
    expect(shouldUseBackendSplitResult(1, 1)).toBe(false);
    expect(shouldUseBackendSplitResult(2, 1)).toBe(false);
  });

  it('routes Re-cut to crop-existing-panels when in Ink/Color or manually edited in Pencil', () => {
    expect(resolveRecutStrategy({ isInkOrColorStage: true, manuallyEdited: false })).toBe(
      'crop-existing-panels',
    );
    expect(resolveRecutStrategy({ isInkOrColorStage: true, manuallyEdited: true })).toBe(
      'crop-existing-panels',
    );
    expect(resolveRecutStrategy({ isInkOrColorStage: false, manuallyEdited: true })).toBe(
      'crop-existing-panels',
    );
  });

  it('routes Re-cut to backend-opencv in Pencil when layout was not manually edited', () => {
    expect(resolveRecutStrategy({ isInkOrColorStage: false, manuallyEdited: false })).toBe(
      'backend-opencv',
    );
  });
});

describe('artistDeskSplit - splitResultToDetectedPanels', () => {
  it('converts PanelSplitResult with diagonal polygons into normalized DetectedPanelBox[] with corners', () => {
    const converted = splitResultToDetectedPanels({
      width: 1000,
      height: 1500,
      panels: [
        {
          order: 2,
          bbox: [100, 750, 800, 600],
          polygon: [
            [100, 750],
            [900, 750],
            [700, 1350],
            [100, 1350],
          ],
        },
        {
          order: 1,
          bbox: [100, 150, 800, 450],
          polygon: [
            [100, 150],
            [900, 150],
            [900, 600],
            [100, 600],
          ],
        },
      ],
      bubbles: [],
    });

    expect(converted.imageWidth).toBe(1000);
    expect(converted.imageHeight).toBe(1500);
    expect(converted.panels).toHaveLength(2);
    expect(converted.panels[0]).toEqual({
      panelNumber: 1,
      readingOrder: 1,
      x: 0.1,
      y: 0.1,
      w: 0.8,
      h: 0.3,
      corners: undefined,
      borderless: false,
    });
    expect(converted.panels[1]).toEqual({
      panelNumber: 2,
      readingOrder: 2,
      x: 0.1,
      y: 0.5,
      w: 0.8,
      h: 0.4,
      corners: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0.75, y: 1 },
        { x: 0, y: 1 },
      ],
      borderless: false,
    });
  });

  it('filters degenerate zero-sized bboxes and returns empty array for invalid dimensions', () => {
    expect(
      splitResultToDetectedPanels({
        width: 0,
        height: 1000,
        panels: [{ order: 1, bbox: [0, 0, 100, 100] }],
        bubbles: [],
      }).panels,
    ).toEqual([]);

    expect(
      splitResultToDetectedPanels({
        width: 1000,
        height: 1000,
        panels: [
          { order: 1, bbox: [10, 10, 0, 100] },
          { order: 2, bbox: [50, 50, 200, 300] },
        ],
        bubbles: [],
      }).panels,
    ).toHaveLength(1);
  });
});

describe('artistDeskSplit - fetchSketchFile', () => {
  it('fetches image URL into a File preserving MIME type and filename', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['img'], { type: 'image/webp' }),
    })) as unknown as typeof fetch;

    const file = await fetchSketchFile('blob:sketch-1', 'page-1.webp', fetchMock);
    expect(file.name).toBe('page-1.webp');
    expect(file.type).toBe('image/webp');
    expect(file.size).toBe(3);
  });

  it('throws when fetching sketch URL fails', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
    await expect(fetchSketchFile('blob:missing', 'page.png', fetchMock)).rejects.toThrow(
      'HTTP 404',
    );
  });
});
