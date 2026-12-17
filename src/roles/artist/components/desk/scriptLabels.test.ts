import { describe, expect, it } from 'vitest';
import { isDefaultVariant } from './scriptLabels';

describe('scriptLabels', () => {
  it('treats the default character variant as needing no tag', () => {
    expect(isDefaultVariant('Mặc định')).toBe(true);
    expect(isDefaultVariant('default')).toBe(true);
    expect(isDefaultVariant(null)).toBe(true);
    expect(isDefaultVariant('Bị thương')).toBe(false);
  });
});
