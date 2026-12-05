import { describe, expect, it } from 'vitest';
import type { ChapterDto } from '@/services/chapter.service';
import type { BoardTask } from '@/shared/features/task-board/taskBoardModel';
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
  scenesCount: 0,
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
