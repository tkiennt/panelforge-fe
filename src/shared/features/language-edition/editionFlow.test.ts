import { describe, expect, it } from 'vitest';
import { isTranslationAssigneeRole } from './editionFlow';

describe('isTranslationAssigneeRole', () => {
  it('series thường: chỉ Letterer được giao dịch (Quyết định 11)', () => {
    expect(isTranslationAssigneeRole('Letterer')).toBe(true);
    expect(isTranslationAssigneeRole('Editor')).toBe(false);
  });

  it('series ảnh AI: Editor cũng được giao dịch (Plan 19 §6.7)', () => {
    expect(isTranslationAssigneeRole('Editor', true)).toBe(true);
    expect(isTranslationAssigneeRole('Artist', true)).toBe(false);
  });
});
