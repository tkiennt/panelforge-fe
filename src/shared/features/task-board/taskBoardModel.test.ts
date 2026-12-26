import { describe, expect, it } from 'vitest';
import { bibleCell } from '@/test/bibleCells';
import {
  chapterWorkGroups,
  chapterWorkRows,
  applySelectFilters,
  boardTaskFromBibleCell,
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
    expect(producer.view).toBe('board');
    expect(readBoardParams(empty, 'studio', undefined, { defaultWho: 'me' }, 'list').view).toBe(
      'list',
    );
    expect(
      readBoardParams(
        new URLSearchParams('view=board'),
        'studio',
        undefined,
        { defaultWho: 'me' },
        'list',
      ).view,
    ).toBe('board');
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

describe('TASK-44.4 thẻ Bible', () => {
  const series = { id: 's1', title: 'Kiếm Sĩ Mực', colorClass: 'bg-x' };

  it('vào cột Bible, đúng làn theo trạng thái và mở mục Bible hoặc Tiền sản xuất', () => {
    const draft = boardTaskFromBibleCell(bibleCell(), series);
    const rework = boardTaskFromBibleCell(bibleCell({ status: 'ReworkRequired' }), series);
    const lock = boardTaskFromBibleCell(
      bibleCell({ kind: 'EditorLock', status: 'ConceptSubmitted', isMine: false }),
      series,
    );
    const gate = boardTaskFromBibleCell(
      bibleCell({
        kind: 'GateBlock',
        entryId: null,
        revisionId: null,
        isMine: false,
        chapterId: 'c3',
        chapterNumber: 3,
        blockerCount: 2,
      }),
      series,
    );
    expect([draft, rework, lock, gate].map((t) => t.columnId)).toEqual([
      'bible',
      'bible',
      'bible',
      'bible',
    ]);
    expect([draft, rework, lock, gate].map(statusLaneOf)).toEqual([
      'todo',
      'fix',
      'review',
      'todo',
    ]);
    expect(matchesFlag(gate, 'waiting', Date.now())).toBe(true);
    expect(draft.href).toBe('/workspaces/ws1/series/s1/bible?workbench=b1&revisionId=r1');
    expect(gate.href).toBe('/workspaces/ws1/series/s1/production?chapter=c3&tab=pre');
    expect(gate.chapterId).toBe('c3');
    expect(draft.chapterId).toBe('');
  });

  it('TASK-44.8 (Q-c): hạn thẻ Bible ưu tiên hạn Editor giao, chưa giao thì lấy hạn chương', () => {
    const assigned = boardTaskFromBibleCell(
      bibleCell({ assignmentDueDate: '2026-12-03', earliestWaitingDueDate: '2026-12-20' }),
      series,
    );
    const waiting = boardTaskFromBibleCell(
      bibleCell({ entryId: 'b2', earliestWaitingDueDate: '2026-12-20' }),
      series,
    );
    const none = boardTaskFromBibleCell(bibleCell({ entryId: 'b3' }), series);
    expect([assigned.dueDate, waiting.dueDate, none.dueDate]).toEqual([
      '2026-12-03',
      '2026-12-20',
      null,
    ]);
  });

  it('lọc who=me/others theo isMine của ô Bible và lọc được theo series', () => {
    const mine = boardTaskFromBibleCell(bibleCell(), series);
    const others = boardTaskFromBibleCell(bibleCell({ entryId: 'b2', isMine: false }), series);
    const otherSeries = boardTaskFromBibleCell(bibleCell({ entryId: 'b3', seriesId: 's2' }), {
      id: 's2',
      title: 'Khác',
      colorClass: 'bg-y',
    });
    const tasks = [mine, others, otherSeries];
    const base = readBoardParams(new URLSearchParams(), 'studio', undefined, {
      defaultWho: 'me',
    }).filters;
    expect(applySelectFilters(tasks, base, 'viewer').map((t) => t.taskId)).toEqual([
      mine.taskId,
      otherSeries.taskId,
    ]);
    expect(
      applySelectFilters(tasks, { ...base, who: 'others' }, 'viewer').map((t) => t.taskId),
    ).toEqual([others.taskId]);
    expect(
      applySelectFilters(tasks, { ...base, who: 'all', seriesId: 's2' }, 'viewer').map(
        (t) => t.taskId,
      ),
    ).toEqual([otherSeries.taskId]);
  });
});

describe('chapter work', () => {
  const gridTask = {
    id: 't1',
    pipelineStageId: 's1',
    isStartable: true,
    status: 'Unassigned',
    rowVersion: 1,
    isInputOutdated: false,
  } as const;
  it('puts every task in one lane, including blocked work without an assignee', () => {
    const unassigned = task({ status: 'Unassigned', assigneeUserId: null, gridTask });
    const items = [
      task({ taskId: 'done', status: 'Approved' }),
      task({ taskId: 'wait', status: 'Submitted' }),
      task({ taskId: 'fix', openChangeRequests: 2 }),
      unassigned,
      { ...unassigned, taskId: 'stale', gridTask: { ...gridTask, isInputOutdated: true } },
      { ...unassigned, taskId: 'outside', gridTask: undefined },
    ];
    const groups = chapterWorkGroups(items, 'need');
    expect(groups.map((g) => g.key)).toEqual(['assign', 'fix', 'review', 'doing', 'done']);
    expect(groups[0].tasks).toEqual([unassigned]);
    expect(groups.flatMap((g) => g.tasks)).toHaveLength(items.length);
    expect(chapterWorkGroups(items, 'stage').map((g) => g.key)).toEqual(['stage:s1', 'done']);
  });
  it('merges page work but separates deadlines, statuses, assignees and chapter-level work', () => {
    const pages = [task({}), task({ taskId: 't2', pageNumber: 2 })];
    const rows = chapterWorkRows([
      ...pages,
      task({ taskId: 'late', isOverdue: true, dueDate: '2025-01-01' }),
      task({ taskId: 'other', assigneeUserId: 'other' }),
      task({ taskId: 'submitted', status: 'Submitted' }),
      task({ taskId: 'chapter', pageNumber: null }),
      task({ taskId: 'chapter2', pageNumber: null }),
    ]);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual(pages);
  });
});
