import { describe, expect, it } from 'vitest';
import type { ChapterDto } from '@/services/chapter.service';
import type { BoardTask } from '@/shared/features/task-board/taskBoardModel';
import { todosFromEditions, todosFromLots, todosFromScriptChapters } from '@/shared/lib/myTodos';
import { buildChapterQueue } from './contributorChapterQueue';
import {
  buildChapterRows,
  buildLettererPages,
  buildStageProgress,
  othersOpenTasks,
} from './contributorSeriesModel';

const chapter = (over: Partial<ChapterDto>): ChapterDto => ({
  id: 'c1',
  seriesId: 's1',
  chapterNumber: 1,
  title: null,
  versionVector: 1,
  createdAt: '2026-11-01T00:00:00Z',
  pagesCount: 4,
  status: 'InProduction',
  targetReleaseDate: '2026-12-20',
  ...over,
});

const task = (over: Partial<BoardTask>): BoardTask => ({
  taskId: 't',
  chapterId: 'c1',
  chapterNumber: 1,
  pageId: 'p1',
  pageNumber: 1,
  pipelineStageId: 'pencil',
  stageName: 'Pencil',
  stageOrder: 1,
  isApprovalGate: false,
  status: 'InProgress',
  assigneeUserId: 'other',
  assigneeName: 'Lan',
  isOverdue: false,
  openChangeRequests: 0,
  isInputOutdated: false,
  seriesId: 's1',
  seriesTitle: 'S',
  seriesColorClass: '',
  columnId: 'pencil',
  ...over,
});

const NOW = new Date('2026-12-05T00:00:00Z').getTime();
const queueOptions = { workspaceId: 'ws', seriesId: 's1', viewerId: 'me', now: NOW };

describe('chapter queue next action', () => {
  it('opens the Writer desk with the script deadline, then switches to script preview on review', () => {
    const todos = todosFromScriptChapters(
      'ws',
      'Studio',
      [
        {
          seriesId: 's1',
          seriesTitle: 'S',
          chapterId: 'c1',
          chapterNumber: 1,
          status: 'Draft',
          dueDate: '2026-12-04',
        },
      ],
      new Date(NOW),
    );
    const getRow = (scriptStatus: ChapterDto['scriptStatus']) =>
      buildChapterQueue([chapter({ status: 'PreProduction', scriptStatus })], [], todos, {
        ...queueOptions,
        role: 'WRITER',
      })[0];

    expect(getRow('Draft')).toMatchObject({
      waiting: { kind: 'mine' },
      action: { kind: 'write', href: '/workspaces/ws/series/s1/script/editor?chapterId=c1' },
      dueDate: '2026-12-04',
      dueIsMine: true,
      isOverdue: true,
    });
    expect(getRow('InReview')).toMatchObject({
      waiting: { kind: 'review' },
      action: {
        kind: 'viewScript',
        href: '/workspaces/ws/series/s1/production?chapter=c1&tab=script',
      },
    });
  });

  it('W2: keeps a writer script todo as my turn after the chapter enters production', () => {
    const todos = todosFromScriptChapters(
      'ws',
      'Studio',
      [
        {
          seriesId: 's1',
          seriesTitle: 'S',
          chapterId: 'c1',
          chapterNumber: 1,
          status: 'Draft',
          dueDate: '2026-12-04',
        },
      ],
      new Date(NOW),
    );
    const [row] = buildChapterQueue(
      [chapter({ status: 'InProduction', scriptStatus: 'Draft' })],
      [],
      todos,
      { ...queueOptions, role: 'WRITER' },
    );
    expect(row).toMatchObject({
      waiting: { kind: 'mine' },
      action: { kind: 'write', href: '/workspaces/ws/series/s1/script/editor?chapterId=c1' },
    });
  });

  it.each([
    ['ARTIST', 'Pencil', 'draw', 'chapterId'],
    ['LETTERER', 'Letter', 'letter', 'chapter'],
  ] as const)('opens the next eligible page for %s', (role, stageName, action, chapterParam) => {
    const todos = todosFromLots('ws', 'Studio', [
      {
        id: 'lot',
        seriesId: 's1',
        seriesTitle: 'S',
        chapterId: 'c1',
        chapterNumber: 1,
        pipelineStageId: 'stage',
        stageName,
        stageOrder: 2,
        assignedRole: role,
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'p1',
            pageNumber: 1,
            status: 'ReworkRequired',
            isStartable: false,
            isInputOutdated: false,
          },
          {
            id: 'p2',
            pageNumber: 2,
            status: 'Assigned',
            isStartable: true,
            isInputOutdated: false,
          },
        ],
      },
    ]);
    const [row] = buildChapterQueue(
      [chapter({ isScriptFrozen: true })],
      [
        task({
          taskId: 'blocked',
          pipelineStageId: 'stage',
          awaitingStageName: 'Layout',
          assigneeUserId: 'me',
        }),
      ],
      todos,
      { ...queueOptions, role },
    );
    expect(row.waiting).toEqual({ kind: 'mine' });
    expect(row.action.kind).toBe(action);
    const url = new URL(row.action.href, 'http://local.test');
    expect(url.pathname).toBe(`/workspaces/ws/series/s1/${role.toLowerCase()}/desk`);
    expect(url.searchParams.get(chapterParam)).toBe('c1');
    expect(url.searchParams.get('page')).toBe('2');
    if (role === 'ARTIST') expect(url.searchParams.get('stage')).toBe('stage');
  });

  it('keeps a published source chapter with an open edition and routes locked pages to edition status', () => {
    const todos = todosFromEditions([
      {
        editionId: 'ed',
        chapterId: 'c1',
        chapterNumber: 1,
        seriesId: 's1',
        seriesTitle: 'S',
        workspaceId: 'ws',
        languageCode: 'en',
        originalLanguage: 'vi',
        status: 'Draft',
        pageCount: 1,
        isSourceOutdated: false,
        isLead: true,
        myPageNumbers: [1],
        dueDate: '2026-12-12',
      },
    ]);
    const getRow = (awaitingStageName?: string) =>
      buildChapterQueue(
        [chapter({ status: 'HandedOffAndPublished' })],
        [task({ assigneeUserId: 'me', languageCode: 'en', awaitingStageName })],
        todos,
        { ...queueOptions, role: 'LETTERER' },
      )[0];
    expect(getRow('Pencil')).toMatchObject({
      waiting: { kind: 'stage', stage: 'Pencil' },
      action: {
        kind: 'viewEditions',
        href: '/workspaces/ws/series/s1/production?chapter=c1&tab=loc',
      },
      dueDate: '2026-12-12',
      dueIsMine: true,
    });
    expect(getRow().action).toEqual({
      kind: 'translate',
      href: '/workspaces/ws/series/s1/chapters/c1/translate/en',
    });
  });
});

describe('contributorSeriesModel (CTR-04)', () => {
  it('waits on the upstream stage and names who holds it for my blocked cells', () => {
    const tasks = [
      task({ taskId: 'a', assigneeName: 'Lan' }),
      task({
        taskId: 'b',
        pipelineStageId: 'ink',
        stageName: 'Ink',
        stageOrder: 2,
        status: 'Assigned',
        assigneeUserId: 'me',
        awaitingStageName: 'Pencil',
        dueDate: '2026-12-10T00:00:00Z',
      }),
    ];
    const [row] = buildChapterRows([chapter({})], tasks, 'me', NOW);
    expect(row.waiting).toEqual({
      kind: 'stage',
      stage: 'Pencil',
      holders: ['Lan'],
      unassigned: false,
    });
    expect(row.myTotal).toBe(1);
    expect(row.mine.doing).toBe(1);
    expect(row.dueDate).toBe('2026-12-10T00:00:00Z');
    expect(row.dueIsMine).toBe(true);
  });

  it('says it is my turn, falls back to release date and hides published chapters', () => {
    const rows = buildChapterRows(
      [
        chapter({ id: 'c2', chapterNumber: 2, status: 'PreProduction', targetReleaseDate: null }),
        chapter({}),
        chapter({ id: 'c0', chapterNumber: 0, status: 'HandedOffAndPublished' }),
      ],
      [task({ assigneeUserId: 'me', dueDate: null })],
      'me',
      NOW,
    );
    expect(rows.map((r) => r.chapterId)).toEqual(['c1', 'c2']);
    expect(rows[0].waiting).toEqual({ kind: 'mine' });
    expect(rows[0].dueDate).toBe('2026-12-20');
    expect(rows[0].dueIsMine).toBe(false);
    expect(rows[1].waiting).toEqual({ kind: 'script' });
  });

  it('shows the current stage when none of my cells are open', () => {
    const tasks = [
      task({ taskId: 'mine', assigneeUserId: 'me', status: 'Approved' }),
      task({
        taskId: 'ink',
        stageName: 'Ink',
        stageOrder: 2,
        status: 'Unassigned',
        assigneeUserId: null,
        assigneeName: null,
      }),
    ];
    const [row] = buildChapterRows([chapter({})], tasks, 'me', NOW);
    expect(row.waiting).toEqual({ kind: 'stage', stage: 'Ink', holders: [], unassigned: true });
    expect(row.mine.done).toBe(1);
  });

  it('names the reviewer when the current stage is awaiting review', () => {
    const [row] = buildChapterRows(
      [chapter({})],
      [task({ status: 'UnderReview', assigneeName: 'Lan', reviewerName: 'Mai' })],
      'me',
      NOW,
    );
    expect(row.waiting).toEqual({ kind: 'review', reviewers: ['Mai'] });
  });

  it('builds series progress per stage without translation work and lists others read-only', () => {
    const tasks = [
      task({ taskId: '1', status: 'Approved' }),
      task({ taskId: '2', status: 'Submitted' }),
      task({
        taskId: '3',
        pipelineStageId: 'ink',
        stageName: 'Ink',
        stageOrder: 2,
        assigneeUserId: 'me',
      }),
      task({
        taskId: '4',
        pipelineStageId: 'translate:en',
        stageName: 'Translate · EN',
        stageOrder: 1000,
        languageCode: 'en',
      }),
    ];
    const progress = buildStageProgress(tasks);
    expect(progress.map((p) => p.stageId)).toEqual(['pencil', 'ink']);
    expect(progress[0].counts).toMatchObject({ done: 1, review: 1 });
    expect(othersOpenTasks(tasks, 'me').map((t) => t.taskId)).toEqual(['2', '4']);
    expect(buildStageProgress([])).toEqual([]);
  });

  it('groups my lettering and translation pages, keeping locked pages apart', () => {
    const groups = buildLettererPages(
      [
        task({
          taskId: 'l1',
          stageName: 'Letter',
          assigneeUserId: 'me',
          pageNumber: 2,
          status: 'ReworkRequired',
        }),
        task({ taskId: 'l2', stageName: 'Letter', assigneeUserId: 'me', pageNumber: 1 }),
        task({
          taskId: 'l3',
          stageName: 'Letter',
          assigneeUserId: 'me',
          pageNumber: 3,
          status: 'Submitted',
        }),
        task({
          taskId: 'tr',
          stageName: 'Translate · EN',
          languageCode: 'en',
          assigneeUserId: 'me',
          pageNumber: 4,
          status: 'Assigned',
          awaitingStageName: 'Letter',
        }),
        task({ taskId: 'x', stageName: 'Ink', assigneeUserId: 'me' }),
      ],
      'me',
    );
    expect(groups).toEqual([
      expect.objectContaining({ kind: 'letter', ready: [1, 2], rework: 1, locked: [] }),
      expect.objectContaining({
        kind: 'translate',
        languageCode: 'en',
        ready: [],
        locked: [{ page: 4, stage: 'Letter' }],
      }),
    ]);
  });
});
