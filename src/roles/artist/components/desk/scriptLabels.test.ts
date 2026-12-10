import { describe, expect, it } from 'vitest';
import { displaySceneTitle, isDefaultVariant } from './scriptLabels';

describe('scriptLabels', () => {
  it('hides the placeholder scene title the backend gives unsplit chapters', () => {
    expect(displaySceneTitle('Default Scene')).toBeNull();
    expect(displaySceneTitle('  default scene ')).toBeNull();
    expect(displaySceneTitle('')).toBeNull();
    expect(displaySceneTitle('Sân trường')).toBe('Sân trường');
  });

  it('treats the default character variant as needing no tag', () => {
    expect(isDefaultVariant('Mặc định')).toBe(true);
    expect(isDefaultVariant('default')).toBe(true);
    expect(isDefaultVariant(null)).toBe(true);
    expect(isDefaultVariant('Bị thương')).toBe(false);
  });
});
