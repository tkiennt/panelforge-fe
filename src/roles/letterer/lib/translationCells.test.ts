import { describe, expect, it } from 'vitest';
import { submitBlockOf } from './translationCells';

const clean = { saveKind: 'saved' as const, conflicts: 0, untranslated: 0, overflow: 0, stale: 0 };

describe('submitBlockOf (L12 chặn nộp trang dịch)', () => {
  it('không chặn khi trang đã lưu, không xung đột, đủ câu, không tràn, không lệch nguồn', () => {
    expect(submitBlockOf(clean)).toBeNull();
    expect(submitBlockOf({ ...clean, saveKind: 'idle' })).toBeNull();
  });

  it('xét theo thứ tự: đang lưu > lỗi lưu > xung đột > câu trống > tràn > lệch nguồn', () => {
    const all = { conflicts: 1, untranslated: 2, overflow: 1, stale: 1 };
    expect(submitBlockOf({ ...all, saveKind: 'saving' })).toBe('saving');
    expect(submitBlockOf({ ...all, saveKind: 'error' })).toBe('saveError');
    expect(submitBlockOf({ ...all, saveKind: 'saved' })).toBe('conflict');
    expect(submitBlockOf({ ...all, saveKind: 'saved', conflicts: 0 })).toBe('untranslated');
    expect(submitBlockOf({ ...clean, overflow: 1, stale: 1 })).toBe('overflow');
    expect(submitBlockOf({ ...clean, stale: 1 })).toBe('stale');
  });
});
