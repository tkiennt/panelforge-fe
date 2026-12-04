import { describe, expect, it } from 'vitest';
import {
  applySelectFilters,
  applyStatusLanes,
  columnOf,
  matchesFlag,
  readBoardParams,
  statusLaneOf,
  type BoardTask,
} from './taskBoardModel';

const task = (over: Partial<BoardTask>): BoardTask => ({
  taskId: 't1',
  chapterId: 'c1',
  chapterNumber: 1,
  chapterTitle: 'Khởi đầu',
  pageId: 'p1',
  pageNumber: 1,
  pipelineStageId: 's1',
  stageName: 'Pencil',
  stageOrder: 1,
  isApprovalGate: false,
  status: 'InProgress',
  assigneeUserId: 'u-artist',
  assigneeName: 'Chloe Artist',
  isOverdue: false,
  openChangeRequests: 0,
  isInputOutdated: false,
  awaitingStageName: null,
  seriesId: 'ser-1',
  seriesTitle: 'Dragonball',
  seriesColorClass: 'bg-orange-500',
  columnId: 'pencil',
  ...over,
});

describe('creator board model', () => {
  it('puts each status in its lane, open change requests count as needs changes', () => {
    expect(statusLaneOf(task({ status: 'Assigned' }))).toBe('doing');
    expect(statusLaneOf(task({ status: 'InProgress', openChangeRequests: 1 }))).toBe('fix');
    expect(statusLaneOf(task({ status: 'UnderReview', openChangeRequests: 1 }))).toBe('review');
    expect(statusLaneOf(task({ status: 'ReworkRequired' }))).toBe('fix');
    expect(statusLaneOf(task({ status: 'Approved' }))).toBe('done');
    expect(statusLaneOf(task({ status: 'Unassigned' }))).toBe('todo');
  });

  it('keeps submitted work in its stage column only when asked', () => {
    expect(columnOf({ status: 'Submitted', stageName: 'Ink' })).toBe('review');
    expect(columnOf({ status: 'Submitted', stageName: 'Ink' }, { reviewByStatus: false })).toBe(
      'ink',
    );
    expect(
      columnOf({ status: 'Assigned', stageName: 'Kiểm duyệt chương' }, { reviewByStatus: false }),
    ).toBe('chapterReview');
  });

  it('reads creator params with role default and status lanes for every board', () => {
    const empty = new URLSearchParams();
    const producer = readBoardParams(empty, 'series', 'ser-1');
    expect(producer.group).toBe('chapter');
    expect(producer.filters.who).toBe('all');
    expect(producer.filters.statuses).toEqual([]);
    // KPI Chờ duyệt mở bảng Producer với ?st=review.
    expect(
      readBoardParams(new URLSearchParams('st=review'), 'series', 'ser-1').filters.statuses,
    ).toEqual(['review']);
    expect(readBoardParams(new URLSearchParams('flags=waiting'), 'studio').filters.flags).toEqual(
      [],
    );

    const artist = readBoardParams(empty, 'series', 'ser-1', { defaultWho: 'me' });
    expect(artist.group).toBe('status');
    expect(artist.filters.who).toBe('me');

    const shared = readBoardParams(
      new URLSearchParams('who=others&st=fix,done,bogus&flags=waiting'),
      'studio',
      undefined,
      { defaultWho: 'me' },
    );
    expect(shared.filters.who).toBe('others');
    expect(shared.filters.statuses).toEqual(['fix', 'done']);
    expect(shared.filters.flags).toEqual(['waiting']);
  });

  it('filters mine (as worker or reviewer) versus others', () => {
    const mine = task({ taskId: 'a' });
    const reviewing = task({ taskId: 'b', assigneeUserId: 'u-2', reviewerUserId: 'u-artist' });
    const other = task({ taskId: 'c', assigneeUserId: 'u-2' });
    const base = readBoardParams(new URLSearchParams(), 'studio').filters;
    const ids = (who: 'me' | 'others') =>
      applySelectFilters([mine, reviewing, other], { ...base, who }, 'u-artist').map(
        (t) => t.taskId,
      );
    expect(ids('me')).toEqual(['a', 'b']);
    expect(ids('others')).toEqual(['c']);
  });

  it('turns status lanes on and off and flags work blocked by an earlier stage', () => {
    const tasks = [task({ taskId: 'a' }), task({ taskId: 'b', status: 'Approved' })];
    expect(applyStatusLanes(tasks, ['done']).map((t) => t.taskId)).toEqual(['b']);
    expect(applyStatusLanes(tasks, [])).toHaveLength(2);
    expect(matchesFlag(task({ awaitingStageName: 'Pencil' }), 'waiting', 0)).toBe(true);
    expect(matchesFlag(task({ awaitingStageName: null }), 'waiting', 0)).toBe(false);
  });
});
