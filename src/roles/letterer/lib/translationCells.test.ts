import { describe, expect, it } from 'vitest';
import { balloonRequestsByCell, submitBlockOf } from './translationCells';
import type { TranslationWorkspacePageDto } from '@/services/chapter-edition.service';

const clean = { saveKind: 'saved' as const, conflicts: 0, untranslated: 0, overflow: 0 };

describe('submitBlockOf (L12 chặn nộp trang dịch)', () => {
  it('không chặn khi trang đã lưu, không xung đột, đủ câu, không tràn, không lệch nguồn', () => {
    expect(submitBlockOf(clean)).toBeNull();
    expect(submitBlockOf({ ...clean, saveKind: 'idle' })).toBeNull();
  });

  it('xét theo thứ tự: đang lưu > lỗi lưu > xung đột > câu trống > tràn > lệch nguồn', () => {
    const all = { conflicts: 1, untranslated: 2, overflow: 1 };
    expect(submitBlockOf({ ...all, saveKind: 'saving' })).toBe('saving');
    expect(submitBlockOf({ ...all, saveKind: 'error' })).toBe('saveError');
    expect(submitBlockOf({ ...all, saveKind: 'saved' })).toBe('conflict');
    expect(submitBlockOf({ ...all, saveKind: 'saved', conflicts: 0 })).toBe('untranslated');
    expect(submitBlockOf({ ...clean, overflow: 1 })).toBe('overflow');
  });
});

describe('balloonRequestsByCell (IMP-8.5)', () => {
  const request = (id: string, elementId: string | null, sourceElementId: string | null) => ({
    id,
    pageId: 'p-1',
    elementId,
    sourceElementId,
    comment: id,
    requestedByUserId: 'editor-1',
    requestedAt: '2026-12-03T00:00:00Z',
  });
  const page = {
    pageId: 'p-1',
    elements: [
      { elementId: 'tr-1', sourceElementId: 'src-1' },
      { elementId: 'tr-extra', sourceElementId: null },
    ],
    balloonRequests: [
      request('a', 'tr-1', null),
      request('b', null, 'src-2'),
      request('c', 'tr-extra', null),
      request('d', 'tr-1', null),
    ],
  } as unknown as TranslationWorkspacePageDto;

  it('gom yêu cầu theo khoá ô dịch: bóng dịch theo bóng gốc, bóng thêm theo id của nó', () => {
    const byCell = balloonRequestsByCell(page);
    expect(byCell.get('src-1')?.map((r) => r.id)).toEqual(['a', 'd']);
    expect(byCell.get('src-2')?.map((r) => r.id)).toEqual(['b']);
    expect(byCell.get('tr-extra')?.map((r) => r.id)).toEqual(['c']);
  });

  it('trang không có yêu cầu trả về map rỗng', () => {
    expect(balloonRequestsByCell({ ...page, balloonRequests: undefined }).size).toBe(0);
  });
});