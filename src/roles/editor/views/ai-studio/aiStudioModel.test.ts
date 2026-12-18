import { describe, expect, it } from 'vitest';
import type { AiImageDraftDto } from '@/services/aiImageDrafts.service';
import type { ScriptVersionRow } from '@/services/chapter.service';
import {
  chosenCount,
  panelStateOf,
  scriptRowsForPanel,
  sortDraftsNewestFirst,
} from './aiStudioModel';

const draft = (status: AiImageDraftDto['status'], createdAt = '2026-12-01T00:00:00Z') =>
  ({ id: `${status}-${createdAt}`, status, createdAt }) as AiImageDraftDto;

describe('aiStudioModel', () => {
  it('panelStateOf: ảnh chính thắng mọi trạng thái, nháp đã bỏ không tính', () => {
    expect(panelStateOf(undefined)).toBe('empty');
    expect(panelStateOf([draft('Discarded')])).toBe('empty');
    expect(panelStateOf([draft('Failed')])).toBe('failed');
    expect(panelStateOf([draft('Failed'), draft('Ready')])).toBe('ready');
    expect(panelStateOf([draft('Ready'), draft('Running')])).toBe('running');
    expect(panelStateOf([draft('Queued'), draft('Used')])).toBe('chosen');
  });

  it('sortDraftsNewestFirst xếp nháp mới nhất lên trước, không đổi mảng gốc', () => {
    const list = [draft('Ready', '2026-12-01T00:00:00Z'), draft('Ready', '2026-12-03T00:00:00Z')];
    const sorted = sortDraftsNewestFirst(list);
    expect(sorted[0].createdAt).toBe('2026-12-03T00:00:00Z');
    expect(list[0].createdAt).toBe('2026-12-01T00:00:00Z');
  });

  it('scriptRowsForPanel lấy đúng dòng của panel, bỏ hàng tiêu đề và dòng trống', () => {
    const row = (type: string, page: number, panel: number, text = 'x') =>
      ({ key: `${type}-${page}-${panel}-${text}`, type, page, panel, text }) as ScriptVersionRow;
    const rows = [
      row('page', 1, 0),
      row('panel', 1, 2),
      row('Action', 1, 2, 'Kiếm rơi'),
      row('Dialogue', 1, 2, '  '),
      row('Dialogue', 1, 3, 'Khác panel'),
      row('Action', 2, 2, 'Khác trang'),
    ];
    expect(scriptRowsForPanel(rows, 1, 2).map((r) => r.text)).toEqual(['Kiếm rơi']);
  });

  it('chosenCount đếm panel đã chốt', () => {
    expect(chosenCount(['chosen', 'ready', 'chosen', 'empty'])).toBe(2);
  });
});
