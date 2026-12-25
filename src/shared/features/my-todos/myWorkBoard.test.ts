import { describe, expect, it } from 'vitest';
import type { MyTodo } from '@/shared/lib/myTodos';
import type { MyTaskLotDto } from '@/types';
import {
  describeTodoDeadline,
  formatBibleEntryName,
  pickFocusTodo,
  todoActionKey,
  todoColumn,
  todoProgress,
  todoTitle,
} from './myWorkBoard';

const todo = (over: Partial<MyTodo>): MyTodo => ({
  key: 'k',
  kind: 'lot',
  bucket: 'inProgress',
  workspaceId: 'w',
  workspaceName: 'W',
  role: 'ARTIST',
  seriesId: 's',
  seriesTitle: 'S',
  chapterId: 'c',
  chapterNumber: 1,
  stageName: 'Ink',
  dueDate: null,
  dueGroup: 'none',
  isOverdue: false,
  pages: [],
  pagesByState: { rework: [], inProgress: [], ready: [], review: [] },
  flaggedTargets: [],
  href: '/x',
  ...over,
});

describe('myWorkBoard', () => {
  it('puts each todo in one Kanban column', () => {
    expect(todoColumn(todo({ bucket: 'rework', isInProgress: true }))).toBe('fix');
    expect(todoColumn(todo({ waitingReview: true }))).toBe('review');
    expect(todoColumn(todo({ isInProgress: true }))).toBe('doing');
    expect(todoColumn(todo({ isStartable: true }))).toBe('todo');
  });

  it('counts approved cells over all cells of my lots', () => {
    const lot = {
      tasks: [
        { status: 'Approved' },
        { status: 'InProgress' },
        { status: 'Approved' },
        { status: 'Assigned' },
      ],
    } as unknown as MyTaskLotDto;
    expect(todoProgress([todo({ lot }), todo({ kind: 'script' })])).toEqual({
      done: 2,
      total: 4,
      percent: 50,
    });
    expect(todoProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
  });

  it('focuses overdue first, then rework, then nearest deadline; skips work only waiting on others', () => {
    const waiting = todo({ key: 'waiting', waitingReview: true, isOverdue: true });
    const due = todo({ key: 'due', dueDate: '2026-12-20T00:00:00Z' });
    const sooner = todo({ key: 'sooner', dueDate: '2026-12-10T00:00:00Z' });
    const rework = todo({ key: 'rework', bucket: 'rework' });
    const late = todo({ key: 'late', isOverdue: true, dueDate: '2026-12-01T00:00:00Z' });
    expect(pickFocusTodo([waiting, due, sooner, rework, late])?.key).toBe('late');
    expect(pickFocusTodo([waiting, due, sooner, rework])?.key).toBe('rework');
    expect(pickFocusTodo([waiting, due, sooner])?.key).toBe('sooner');
    expect(pickFocusTodo([waiting])).toBeNull();
  });

  it('describes deadlines relative to now', () => {
    const now = new Date('2026-12-08T03:00:00Z'); // 10:00 giờ Việt Nam
    expect(describeTodoDeadline(null, now)).toEqual({ kind: 'none' });
    expect(describeTodoDeadline('2026-12-08T11:00:00Z', now)).toEqual({ kind: 'today' });
    expect(describeTodoDeadline('2026-12-08T01:00:00Z', now)).toEqual({ kind: 'overdue', days: 0 });
    expect(describeTodoDeadline('2026-12-05T03:00:00Z', now)).toEqual({ kind: 'overdue', days: 3 });
    expect(describeTodoDeadline('2026-12-10T03:00:00Z', now)).toEqual({ kind: 'left', days: 2 });
  });

  it('TASK-77.2: distinguishes startable vs waitingPrevStage lots for action labels', () => {
    const startable = todo({
      key: 'ready',
      isInProgress: false,
      isStartable: true,
      waitingPrevStage: false,
    });
    const locked = todo({
      key: 'locked',
      isInProgress: false,
      isStartable: false,
      waitingPrevStage: true,
    });
    expect(todoActionKey(startable)).toBe('start');
    expect(todoActionKey(locked)).toBe('view');
  });

  it('omits default Bible appearance names while preserving custom ones', () => {
    expect(formatBibleEntryName({ entryName: 'Hana', stageName: 'Mặc định' })).toBe('Hana');
    expect(formatBibleEntryName({ entryName: 'Hana', stageName: 'Default' })).toBe('Hana');
    expect(formatBibleEntryName({ entryName: 'Goku', stageName: 'Trưởng thành' })).toBe(
      'Goku (Trưởng thành)',
    );
    expect(
      todoTitle(
        todo({
          seriesTitle: 'Dragon Ball',
          bibleCell: { entryName: 'Hana', stageName: 'Mặc định' } as MyTodo['bibleCell'],
        }),
        (n) => `Chương ${n}`,
      ),
    ).toBe('Dragon Ball · Hana');
  });
});
