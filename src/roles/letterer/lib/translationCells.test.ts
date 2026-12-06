import { describe, expect, it } from 'vitest';
import {
  balloonRequestsByCell,
  layerZIndex,
  measureCell,
  planOverflowFix,
  SFX_MAX_BOX_GROWTH,
  submitBlockOf,
} from './translationCells';
import { MIN_LETTERING_FONT_PX } from '@/shared/lib/lettering/letteringPrimitives';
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
describe('planOverflowFix (LTD-19 sửa lố)', () => {
  const el = (elementType: string, width: number, height: number, fontSize = 40) => ({
    elementType,
    x: 100,
    y: 100,
    width,
    height,
    style: { fontFamily: 'Comic Neue', fontSize },
  });
  const long = 'MỘT CÂU THOẠI RẤT DÀI KHÔNG THỂ NẰM GỌN TRONG BÓNG NHỎ NÀY ĐƯỢC ĐÂU';

  it('bóng thoại: thu cỡ chữ cho vừa, giữ khung', () => {
    const speech = el('SPEECH_BALLOON', 320, 200);
    expect(measureCell(long, speech).overflow).toBe(true);
    const fix = planOverflowFix(long, speech, false);
    expect(fix.overflow).toBe(false);
    expect(fix.box).toBeUndefined();
    expect(fix.fontSize).toBeLessThan(40);
  });

  it('bóng thoại quá nhỏ: cỡ sàn vẫn lố thì báo còn lố, không nới khung', () => {
    const fix = planOverflowFix(long + long, el('SPEECH_BALLOON', 60, 40), false);
    expect(fix).toMatchObject({ overflow: true, fontSize: MIN_LETTERING_FONT_PX });
    expect(fix.box).toBeUndefined();
  });

  it('SFX: cỡ sàn vẫn lố thì nới khung quanh tâm, tối đa 40%', () => {
    const sfx = el('SFX', 90, 50);
    const text = 'BÙM BÙM BÙM';
    const fix = planOverflowFix(text, sfx, true);
    expect(fix.box).toBeDefined();
    const box = fix.box!;
    expect(box.width).toBeGreaterThan(90);
    expect(box.width).toBeLessThanOrEqual(Math.round(90 * SFX_MAX_BOX_GROWTH));
    expect(box.x + box.width / 2).toBeCloseTo(100 + 90 / 2, 0);
    expect(box.y + box.height / 2).toBeCloseTo(100 + 50 / 2, 0);
  });

  it('SFX không thể vừa dù nới 40%: báo còn lố với khung lớn nhất', () => {
    const fix = planOverflowFix(long + long, el('SFX', 40, 30), true);
    expect(fix.overflow).toBe(true);
    expect(fix.box?.width).toBe(Math.round(40 * SFX_MAX_BOX_GROWTH));
  });
});

describe('layerZIndex (TASK-14.1 đổi thứ tự lớp SFX)', () => {
  const cells = [
    { key: 'a', element: { zIndex: 1 } },
    { key: 'sfx', element: { zIndex: 2 } },
    { key: 'b', element: { zIndex: 3 } },
  ] as never;

  it('Lên trên: vượt bóng cao nhất', () => {
    expect(layerZIndex(cells, 'sfx', 'front')).toBe(4);
  });

  it('Xuống dưới: dưới bóng thấp nhất, không âm', () => {
    expect(layerZIndex(cells, 'sfx', 'back')).toBe(0);
    expect(
      layerZIndex(
        [
          { key: 'a', element: { zIndex: 0 } },
          { key: 'sfx', element: { zIndex: 2 } },
        ] as never,
        'sfx',
        'back',
      ),
    ).toBeNull();
  });

  it('đã ở trên cùng / dưới cùng thì không đổi', () => {
    expect(layerZIndex(cells, 'b', 'front')).toBeNull();
    expect(layerZIndex(cells, 'a', 'back')).toBeNull();
  });

  it('trang chỉ có một bóng thì không đổi', () => {
    const single = [{ key: 'sfx', element: { zIndex: 1 } }] as never;
    expect(layerZIndex(single, 'sfx', 'front')).toBeNull();
  });
});
