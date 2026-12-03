import { describe, expect, it } from 'vitest';
import type { PipelineStageDto } from '@/services/pipeline.service';
import {
  buildGroups,
  gate1Stages,
  rangeIssue,
  splitEven,
  suggestDueDates,
  toStageAssignments,
  unassignedPages,
} from './gate1SplitPlan';
import { dueInputToIso } from './taskGridSelection';

const stage = (
  id: string,
  order: number,
  allowedRole: string,
  extra: Partial<PipelineStageDto> = {},
) =>
  ({
    id,
    name: id,
    slug: id,
    stageOrder: order,
    allowedRole,
    isApprovalGate: false,
    isInitial: false,
    isTerminal: false,
    ...extra,
  }) as PipelineStageDto;

const pencil = stage('pencil', 1, 'Artist');
const ink = stage('ink', 2, 'Artist');
const letter = stage('letter', 3, 'Letterer');
const pages = Array.from({ length: 10 }, (_, i) => i + 1);

describe('gate1SplitPlan', () => {
  it('chia 10 trang cho 3 người thành 4/3/3, dải liền nhau', () => {
    expect(splitEven(pages, ['a', 'b', 'c'])).toEqual([
      { assigneeId: 'a', pageFrom: 1, pageTo: 4 },
      { assigneeId: 'b', pageFrom: 5, pageTo: 7 },
      { assigneeId: 'c', pageFrom: 8, pageTo: 10 },
    ]);
  });

  it('người nhiều hơn trang thì người thừa không có dải; không ai thì rỗng', () => {
    expect(splitEven([1, 2], ['a', 'b', 'c']).map((r) => r.assigneeId)).toEqual(['a', 'b']);
    expect(splitEven(pages, [])).toEqual([]);
  });

  it('chỉ giữ công đoạn Artist/Letterer đang bật, theo thứ tự; nhận cả vai trò dạng số', () => {
    const review = stage('review', 4, 'Editor', { isApprovalGate: true });
    const off = stage('color', 5, 'Artist', { isEnabled: false });
    const numeric = stage('tone', 0, 2 as never);
    expect(gate1Stages([letter, review, off, pencil, numeric]).map((s) => s.id)).toEqual([
      'tone',
      'pencil',
      'letter',
    ]);
  });

  it('mode Theo trang gộp các công đoạn Artist, Letter là nhóm riêng', () => {
    expect(buildGroups('byPage', [pencil, ink, letter]).map((g) => g.stageIds)).toEqual([
      ['pencil', 'ink'],
      ['letter'],
    ]);
    expect(buildGroups('combined', [pencil, ink, letter]).map((g) => g.stageIds)).toEqual([
      ['pencil'],
      ['ink'],
      ['letter'],
    ]);
  });

  it('báo trang chưa có người và dải chồng lấn', () => {
    const ranges = [
      { assigneeId: 'a', pageFrom: 1, pageTo: 4 },
      { assigneeId: 'b', pageFrom: 4, pageTo: 6 },
    ];
    expect(unassignedPages(pages, ranges)).toEqual([7, 8, 9, 10]);
    expect(rangeIssue(pages, ranges)?.kind).toBe('overlap');
    expect(rangeIssue(pages, [{ assigneeId: 'a', pageFrom: 9, pageTo: 11 }])?.kind).toBe('outside');
  });

  it('hạn gợi ý co giãn để công đoạn cuối xong đúng ngày phát hành', () => {
    const today = new Date('2026-12-03T08:00:00Z');
    expect(suggestDueDates([pencil, ink, letter], today, '2026-12-15')).toEqual({
      pencil: '2026-12-07',
      ink: '2026-12-11',
      letter: '2026-12-15',
    });
    // Không có ngày phát hành: cộng dồn số ngày ước tính (mặc định 3).
    expect(suggestDueDates([pencil, { ...ink, estimatedDurationDays: 5 }], today, null)).toEqual({
      pencil: '2026-12-06',
      ink: '2026-12-11',
    });
  });

  it('nhóm Theo trang sinh dải cho mọi công đoạn, kể cả khi chỉ giao công đoạn đầu (BE lưu phần sau vào kế hoạch)', () => {
    const groups = [
      {
        key: 'artist',
        stageIds: ['pencil', 'ink'],
        people: ['a'],
        ranges: splitEven(pages, ['a']),
      },
      { key: 'letter', stageIds: ['letter'], people: ['l'], ranges: splitEven(pages, ['l']) },
    ];
    const due = { pencil: '2026-12-07', ink: '2026-12-11', letter: '2026-12-15' };
    expect(toStageAssignments(groups, due)).toEqual([
      {
        pipelineStageId: 'pencil',
        assigneeId: 'a',
        pageFrom: 1,
        pageTo: 10,
        dueDate: dueInputToIso('2026-12-07'),
      },
      {
        pipelineStageId: 'ink',
        assigneeId: 'a',
        pageFrom: 1,
        pageTo: 10,
        dueDate: dueInputToIso('2026-12-11'),
      },
      {
        pipelineStageId: 'letter',
        assigneeId: 'l',
        pageFrom: 1,
        pageTo: 10,
        dueDate: dueInputToIso('2026-12-15'),
      },
    ]);
    // Ô hạn bị xoá thì gửi null; Gate1SplitPlanner chặn gửi khi thiếu hạn.
    expect(toStageAssignments(groups, { ...due, ink: '' })[1].dueDate).toBeNull();
  });
});
