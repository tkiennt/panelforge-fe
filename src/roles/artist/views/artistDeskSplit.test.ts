import { describe, expect, it } from 'vitest';
import {
  ASPECT_RATIO_CONFIRM_TOLERANCE,
  canApplyDetectedPanels,
  hasPanelCountChanged,
  isAspectRatioMismatched,
  preflightPanelArtworkBlobs,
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
    expect(
      isAspectRatioMismatched(1200, 1750, 1200, 1800, ASPECT_RATIO_CONFIRM_TOLERANCE),
    ).toBe(false);
    // 1200/1700 vs 1200/1800 -> ~5.88% diff (> 5%)
    expect(
      isAspectRatioMismatched(1200, 1700, 1200, 1800, ASPECT_RATIO_CONFIRM_TOLERANCE),
    ).toBe(true);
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
