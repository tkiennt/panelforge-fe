import { describe, expect, it } from 'vitest';
import { bibleCell } from '@/test/bibleCells';
import type { MyTaskLotDto, MyWorkStudioDto } from '@/types/pipeline';
import type { EditionTaskDto } from '@/services/chapter-edition.service';
import {
  todosFromBibleCells,
  countTodoKpis,
  filterTodos,
  groupTodosByDue,
  matchesTodoKpi,
  upcomingTodos,
  todoDueGroup,
  todosFromEditions,
  todosFromMyWork,
} from './myTodos';

const now = new Date('2026-12-10T03:00:00Z');
const cell = (
  id: string,
  pageNumber: number,
  status: MyTaskLotDto['tasks'][number]['status'],
  isStartable = false,
) => ({ id, pageNumber, status, isStartable, isInputOutdated: false });

const lot = (over: Partial<MyTaskLotDto>): MyTaskLotDto => ({
  id: 'lot-a',
  seriesId: 's1',
  seriesTitle: 'Sông Đà',
  chapterId: 'c1',
  chapterNumber: 1,
  pipelineStageId: 'ink',
  stageName: 'Ink',
  stageOrder: 2,
  assignedRole: 'Artist',
  status: 'Active',
  isOverdue: false,
  tasks: [cell('t1', 1, 'InProgress'), cell('t2', 2, 'Assigned', true)],
  ...over,
});

const studios: MyWorkStudioDto[] = [
  {
    workspaceId: 'ws1',
    workspaceName: 'Studio Mực',
    lots: [
      lot({ dueDate: '2026-12-08' }),
      lot({
        id: 'lot-b',
        assignedRole: 'Letterer',
        stageName: 'Letter',
        chapterId: 'c2',
        chapterNumber: 2,
        dueDate: '2026-12-10',
        tasks: [cell('t3', 3, 'ReworkRequired'), cell('t4', 4, 'Submitted')],
      }),
      lot({ id: 'closed', status: 'Completed' }),
    ],
    reviewQueue: [
      {
        taskId: 'r1',
        seriesId: 's2',
        seriesTitle: 'Gió Bấc',
        chapterId: 'c9',
        chapterNumber: 9,
        pipelineStageId: 'review',
        stageName: 'Review',
        pageNumber: 5,
        status: 'Submitted',
      },
    ],
    scriptChapters: [
      {
        seriesId: 's1',
        seriesTitle: 'Sông Đà',
        chapterId: 'c3',
        chapterNumber: 3,
        dueDate: '2026-12-15',
        status: 'Draft',
      },
    ],
  },
  {
    workspaceId: 'ws2',
    workspaceName: 'Studio Giấy',
    lots: [lot({ id: 'lot-c', seriesId: 's3', chapterId: 'c7', dueDate: '2027-02-01' })],
    reviewQueue: [],
  },
];

const edition = (over: Partial<EditionTaskDto>): EditionTaskDto => ({
  editionId: 'e1',
  chapterId: 'c2',
  chapterNumber: 2,
  seriesId: 's1',
  seriesTitle: 'Sông Đà',
  workspaceId: 'ws1',
  languageCode: 'en',
  originalLanguage: 'vi',
  status: 'Draft',
  isSourceOutdated: false,
  pageCount: 12,
  isLead: true,
  myPageNumbers: [1, 2],
  ...over,
});

describe('myTodos (CTR-02)', () => {
  it('merges open grid lots, Writer script chapters, review queue and editions', () => {
    const todos = [
      ...todosFromMyWork(studios, now),
      ...todosFromEditions([edition({})], { ws1: 'Studio Mực' }, now),
    ];
    expect(todos.map((t) => t.key)).toEqual([
      'lot-lot-a',
      'lot-lot-b',
      'script-c3',
      'review-r1',
      'lot-lot-c',
      'edition-e1',
    ]);
    const letter = todos.find((t) => t.key === 'lot-lot-b')!;
    expect(letter.bucket).toBe('rework');
    expect(letter.pagesByState).toEqual({ rework: [3], inProgress: [], ready: [], review: [4] });
    expect(letter.href).toContain('/letterer/desk?chapter=c2&page=3');
    expect(todos.find((t) => t.key === 'edition-e1')).toMatchObject({
      workspaceName: 'Studio Mực',
      role: 'LETTERER',
      href: '/workspaces/ws1/series/s1/chapters/c2/translate/en',
    });
  });

  it('filters by studio, series, chapter, role and kind', () => {
    const todos = todosFromMyWork(studios, now);
    expect(filterTodos(todos, { workspaceId: 'ws2' }).map((t) => t.key)).toEqual(['lot-lot-c']);
    expect(filterTodos(todos, { seriesId: 's1' })).toHaveLength(3);
    expect(filterTodos(todos, { chapterId: 'c2' }).map((t) => t.key)).toEqual(['lot-lot-b']);
    expect(filterTodos(todos, { role: 'letterer' }).map((t) => t.key)).toEqual(['lot-lot-b']);
    expect(filterTodos(todos, { kind: ['script', 'review'] })).toHaveLength(2);
  });

  it('groups by due date and keeps undated translation work in the no-due group', () => {
    expect(todoDueGroup('2026-12-09', now)).toBe('overdue');
    expect(todoDueGroup('2026-12-10', now)).toBe('today');
    expect(todoDueGroup('2026-12-17', now)).toBe('week');
    expect(todoDueGroup('2026-12-18', now)).toBe('later');
    expect(todoDueGroup(undefined, now)).toBe('none');

    const todos = [
      ...todosFromMyWork(studios, now),
      ...todosFromEditions(
        [edition({}), edition({ editionId: 'e2', dueDate: '2026-12-12' })],
        {},
        now,
      ),
    ];
    const groups = groupTodosByDue(todos);
    expect(groups.map((g) => [g.group, g.items.map((t) => t.key)])).toEqual([
      ['overdue', ['lot-lot-a']],
      ['today', ['lot-lot-b']],
      ['week', ['edition-e2', 'script-c3']],
      ['later', ['lot-lot-c']],
      ['none', ['edition-e1', 'review-r1']],
    ]);
    expect(todos.find((t) => t.key === 'edition-e1')?.dueDate).toBeNull();
  });
});

describe('myTodos KPI (CTR-03)', () => {
  it('counts the four KPI tiles from the same todos the sidebar counts', () => {
    const extra: MyWorkStudioDto = {
      workspaceId: 'ws3',
      workspaceName: 'Studio Trăng',
      lots: [
        lot({
          id: 'lot-ready',
          isOverdue: true,
          tasks: [cell('t9', 9, 'Assigned', true)],
        }),
      ],
      reviewQueue: [],
    };
    const todos = todosFromMyWork([...studios, extra], now);
    expect(countTodoKpis(todos)).toEqual({ rework: 1, inProgress: 3, startable: 1, overdue: 1 });
    expect(todos.filter((t) => matchesTodoKpi(t, 'rework')).map((t) => t.key)).toEqual([
      'lot-lot-b',
    ]);
    expect(todos.filter((t) => matchesTodoKpi(t, 'startable')).map((t) => t.key)).toEqual([
      'lot-lot-ready',
    ]);
    // Editor review rows are open work but none of the four tiles.
    const review = todos.find((t) => t.key === 'review-r1')!;
    expect(
      ['rework', 'inProgress', 'startable', 'overdue'].some((k) =>
        matchesTodoKpi(review, k as never),
      ),
    ).toBe(false);
  });

  it('lists deadlines from today up to N days ahead, earliest first', () => {
    const todos = todosFromMyWork(studios, now);
    expect(upcomingTodos(todos, 14, now).map((t) => t.key)).toEqual(['lot-lot-b', 'script-c3']);
    expect(upcomingTodos(todos, 3, now).map((t) => t.key)).toEqual(['lot-lot-b']);
  });

  it('TASK-44.3: ô việc Bible thành việc của 3 vai, không có GateBlock và mở đúng mục/thời kỳ', () => {
    const now = new Date('2026-12-05T08:00:00Z');
    const todos = todosFromBibleCells(
      'Studio',
      [
        bibleCell({ status: 'ReworkRequired', reworkFeedback: 'Tóc sai', stageName: 'Thiếu niên' }),
        bibleCell({
          kind: 'EditorLock',
          entryId: 'e2',
          revisionId: 'r2',
          status: 'ConceptSubmitted',
        }),
        bibleCell({ kind: 'WriterComplete', entryId: 'e3', revisionId: null, status: null }),
        bibleCell({ kind: 'GateBlock', entryId: null, revisionId: null, isMine: false }),
        bibleCell({ entryId: 'e4', isMine: false }),
      ],
      now,
    );
    expect(todos.map((t) => [t.role, t.bucket, t.kind])).toEqual([
      ['ARTIST', 'rework', 'bible'],
      ['EDITOR', 'toReview', 'bible'],
      ['WRITER', 'inProgress', 'bible'],
    ]);
    expect(todos[0].note).toBe('Tóc sai');
    expect(todos[0].chapterId).toBe('');
    expect(todos[0].href).toBe('/workspaces/ws1/series/s1/bible?workbench=b1&revisionId=r1');
    expect(todos[2].href).toBe('/workspaces/ws1/series/s1/bible?workbench=e3');
  });

  it('TASK-44.3: hạn của ô Bible lấy hạn Editor giao trước, rồi ngày phát hành chương chờ', () => {
    const now = new Date('2026-12-01T08:00:00Z');
    const [assigned, waiting] = todosFromBibleCells(
      'Studio',
      [
        bibleCell({ assignmentDueDate: '2026-12-03', earliestWaitingDueDate: '2026-12-20' }),
        bibleCell({ entryId: 'e2', earliestWaitingDueDate: '2026-12-20' }),
      ],
      now,
    );
    expect(assigned.dueDate).toBe('2026-12-03');
    expect(waiting.dueDate).toBe('2026-12-20');
  });

  it('TASK-44.2: todosFromMyWork gộp bibleCells của từng studio', () => {
    const todos = todosFromMyWork([
      {
        workspaceId: 'ws1',
        workspaceName: 'Studio',
        lots: [],
        reviewQueue: [],
        bibleCells: [bibleCell()],
      },
    ]);
    expect(todos).toHaveLength(1);
    expect(todos[0].workspaceName).toBe('Studio');
  });
});
