import { describe, expect, it } from 'vitest';
import {
  canApplyDetectedPanels,
  hasPanelCountChanged,
  isAspectRatioMismatched,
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
