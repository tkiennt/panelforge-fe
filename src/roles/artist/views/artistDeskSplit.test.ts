import { describe, expect, it } from 'vitest';
import { canApplyDetectedPanels } from './artistDeskSplit';

describe('artistDeskSplit - canApplyDetectedPanels', () => {
  it('returns false when 0 panels are detected to keep page layout unchanged and avoid cropping', () => {
    expect(canApplyDetectedPanels([])).toBe(false);
  });

  it('returns true when at least 1 panel is detected', () => {
    expect(canApplyDetectedPanels([{ panelNumber: 1 }])).toBe(true);
  });
});
