import { describe, expect, it } from 'vitest';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import {
  defaultAssignee,
  eligibleAssignees,
  isAssignConflict,
  planTaskAssignment,
  seriesAssignableMembers,
  startedHolders,
} from './taskGridSelection';

const ws = (userId: string, role: string, status = 'Active') => ({ userId, role, status });

describe('seriesAssignableMembers', () => {
  it('lấy vai theo series; chỉ Producer của Studio được nhận khi chưa có vai trong series', () => {
    const members = seriesAssignableMembers(
      [
        ws('producer', 'Producer'),
        ws('letterer', 'Member'),
        ws('legacy-artist', 'Artist'),
        ws('member', 'Member'),
      ],
      [
        { userId: 'letterer', seriesRole: 'Letterer' },
        { userId: 'left', seriesRole: 'Artist', status: 'Rejected' },
      ],
    );

    expect(members.map((m) => [m.userId, m.role])).toEqual([
      ['producer', 'Producer'],
      ['letterer', 'Letterer'],
    ]);
  });

  it('người có vai Artist cũ ở Workspace nhưng không ở series không được giao Pencil', () => {
    const members = seriesAssignableMembers([ws('legacy-artist', 'Artist')], []);
    const stages = [{ id: 'pencil', allowedRole: 'Artist' }];

    expect(eligibleAssignees(['pencil'], stages, members)).toEqual([]);
  });
});

describe('eligibleAssignees nhiều công đoạn', () => {
  it('chọn cột Pencil và Letter: chỉ người giữ được cả hai (Artist), không lấy Letterer', () => {
    const members = seriesAssignableMembers(
      [ws('artist', 'Member'), ws('letterer', 'Member'), ws('editor', 'Member')],
      [
        { userId: 'artist', seriesRole: 'Artist' },
        { userId: 'letterer', seriesRole: 'Letterer' },
        { userId: 'editor', seriesRole: 'Editor' },
      ],
    );
    const stages = [
      { id: 'pencil', allowedRole: 'Artist' },
      { id: 'letter', allowedRole: 'Letterer' },
    ];

    expect(eligibleAssignees(['pencil', 'letter'], stages, members).map((m) => m.userId)).toEqual([
      'artist',
    ]);
    expect(eligibleAssignees(['letter'], stages, members).map((m) => m.userId)).toEqual([
      'artist',
      'letterer',
    ]);
  });
});

describe('startedHolders', () => {
  it('chỉ người đang làm hoặc đang sửa, không trùng', () => {
    const cell = (id: string, status: string, assigneeUserId: string | null) =>
      ({ id, status, assigneeUserId }) as StageTaskDto;

    expect(
      startedHolders([
        cell('1', 'InProgress', 'an'),
        cell('2', 'ReworkRequired', 'an'),
        cell('3', 'ReworkRequired', 'binh'),
        cell('4', 'Assigned', 'chi'),
        cell('5', 'Unassigned', null),
      ]),
    ).toEqual(['an', 'binh']);
  });
});

describe('defaultAssignee', () => {
  it('ô chưa có ai thì để trống; giữ người đang giữ chung nếu còn đủ vai', () => {
    expect(defaultAssignee(null, '', ['u-1', 'u-2'])).toBe('');
    expect(defaultAssignee(null, 'u-2', ['u-1', 'u-2'])).toBe('u-2');
    expect(defaultAssignee(null, 'gone', ['u-1'])).toBe('');
    expect(defaultAssignee('u-1', 'u-2', ['u-1', 'u-2'])).toBe('u-1');
  });
});

describe('isAssignConflict', () => {
  it('chỉ 409/CONFLICT là xung đột', () => {
    expect(isAssignConflict({ status: 409 })).toBe(true);
    expect(isAssignConflict({ code: 'CONFLICT' })).toBe(true);
    expect(isAssignConflict({ status: 403 })).toBe(false);
    expect(isAssignConflict({ status: 500 })).toBe(false);
  });
});

describe('planTaskAssignment', () => {
  const lotDue = new Date(2026, 11, 9, 23, 59, 59).toISOString();
  const grid = { lots: [{ id: 'lot-1', dueDate: lotDue }] } as Pick<TaskGridDto, 'lots'>;
  const task = (over: Partial<StageTaskDto>): StageTaskDto => ({
    id: 't',
    pipelineStageId: 'pencil',
    pageId: 'p-1',
    status: 'Assigned',
    isInputOutdated: false,
    isStartable: true,
    rowVersion: 1,
    ...over,
  });
  const held = task({ id: 'held', assigneeUserId: 'u-1', lotId: 'lot-1' });
  const open = task({ id: 'open', pipelineStageId: 'letter', status: 'Unassigned' });

  it('bỏ ô đã thuộc người này với cùng hạn; ô chưa giao không cần reassign', () => {
    const plan = planTaskAssignment(grid, [held, open], 'u-1', '2026-12-09');

    expect(plan.tasks.map((t) => t.id)).toEqual(['open']);
    expect(plan.reassign).toBe(false);
    expect(plan.lots).toEqual([
      expect.objectContaining({ pipelineStageId: 'letter', taskIds: ['open'] }),
    ]);
  });

  it('đổi hạn hoặc đổi người thì gửi lại với reassign', () => {
    expect(planTaskAssignment(grid, [held], 'u-1', '2026-12-10')).toMatchObject({
      reassign: true,
      tasks: [held],
    });
    expect(planTaskAssignment(grid, [held], 'u-2', '2026-12-09').tasks).toEqual([held]);
  });

  it('không có gì thay đổi thì không có lô nào', () => {
    expect(planTaskAssignment(grid, [held], 'u-1', '2026-12-09')).toEqual({
      tasks: [],
      reassign: false,
      lots: [],
    });
  });
});
