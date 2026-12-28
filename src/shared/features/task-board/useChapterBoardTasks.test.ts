import { describe, expect, it } from 'vitest';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import type { BoardTask } from './taskBoardModel';
import { mapGridToBoardTasks, mergeChapterTasks } from './useChapterBoardTasks';

const series = { id: 'ser-1', title: 'Dragonball', colorClass: 'bg-orange-500' };
const chapter = { id: 'c-1', chapterNumber: 4, title: 'Khởi đầu' };

const task = (over: Partial<StageTaskDto>): StageTaskDto => ({
  id: 't',
  pipelineStageId: 'pencil',
  pageId: 'p-1',
  status: 'Unassigned',
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
  ...over,
});

const grid: TaskGridDto = {
  chapterId: 'c-1',
  stages: [
    {
      id: 'pencil',
      name: 'Pencil',
      stageOrder: 1,
      allowedRole: 'Artist',
      isApprovalGate: false,
      granularity: 'Page',
      isEnabled: true,
      prerequisiteStageIds: [],
    },
    {
      id: 'letter',
      name: 'Letter',
      stageOrder: 2,
      allowedRole: 'Letterer',
      isApprovalGate: true,
      granularity: 'Page',
      isEnabled: true,
      prerequisiteStageIds: ['pencil'],
    },
  ],
  pages: [{ id: 'p-1', pageNumber: 3 }],
  tasks: [
    task({ id: 'unassigned' }),
    task({
      id: 'assigned',
      pipelineStageId: 'letter',
      status: 'Assigned',
      assigneeUserId: 'u-1',
      lotId: 'lot-1',
      upstreamDelayDays: 2,
    }),
    task({ id: 'approved', status: 'Approved' }),
    task({ id: 'cancelled', status: 'Cancelled' }),
  ],
  lots: [
    {
      id: 'lot-1',
      pipelineStageId: 'letter',
      assigneeUserId: 'u-1',
      assignedRole: 'Letterer',
      dueDate: '2026-12-09T23:59:59Z',
      status: 'Active',
      isOverdue: false,
      taskCount: 1,
      approvedCount: 0,
      rowVersion: 1,
    },
  ],
};

const members = [
  {
    userId: 'u-1',
    fullName: 'David Letterer',
    email: 'd@x.vn',
    role: 'Letterer',
    status: 'Active',
  },
];

describe('useChapterBoardTasks', () => {
  it('lấy cả ô chưa giao từ lưới, bỏ ô đã duyệt/huỷ, gắn hạn từ lô và tên người làm', () => {
    const tasks = mapGridToBoardTasks(grid, chapter, series, members as never, Date.now());

    expect(tasks.map((t) => t.taskId)).toEqual(['unassigned', 'assigned']);
    const [unassigned, assigned] = tasks;
    expect(unassigned).toMatchObject({ columnId: 'pencil', pageNumber: 3, chapterNumber: 4 });
    expect(unassigned.gridTask?.id).toBe('unassigned');
    expect(assigned).toMatchObject({
      columnId: 'letter',
      assigneeName: 'David Letterer',
      dueDate: '2026-12-09T23:59:59Z',
      upstreamDelayDays: 2,
    });
  });

  it('ghép với việc đang hoạt động: giữ dữ liệu giàu hơn, giữ ô lưới, thêm việc dịch của chương', () => {
    const gridTasks = mapGridToBoardTasks(grid, chapter, series, [], Date.now());
    const active = [
      { ...gridTasks[1], openChangeRequests: 2, gridTask: undefined },
      { ...gridTasks[1], taskId: 'ed:p-1', languageCode: 'en', columnId: 'translate' },
      { ...gridTasks[1], taskId: 'other-chapter', chapterId: 'c-2' },
    ] as BoardTask[];

    const merged = mergeChapterTasks(active, gridTasks, 'c-1');

    expect(merged.map((t) => t.taskId)).toEqual(['unassigned', 'assigned', 'ed:p-1']);
    expect(merged[1].openChangeRequests).toBe(2);
    expect(merged[1].gridTask?.id).toBe('assigned');
  });

  it('bỏ qua công đoạn đã tắt khi tìm cổng bố cục: Pencil không chờ Script, Letter chờ Pencil', () => {
    const withScript: TaskGridDto = {
      ...grid,
      stages: [
        { ...grid.stages[0], id: 'script', name: 'Script', stageOrder: 0, isEnabled: false },
        ...grid.stages,
      ],
      tasks: [task({ id: 'pencil-1' }), task({ id: 'letter-1', pipelineStageId: 'letter' })],
    };

    const [pencil, letter] = mapGridToBoardTasks(withScript, chapter, series, [], Date.now());

    expect(pencil.awaitingStageName).toBeNull();
    expect(letter.awaitingStageName).toBe('Pencil');
  });
});

it('chapter work keeps approved grid cells and work outside the grid only for this chapter', () => {
  const cells = mapGridToBoardTasks(grid, chapter, series, [], Date.now(), true);
  const merged = mergeChapterTasks(
    [
      { ...cells[0], taskId: 'missing', gridTask: undefined },
      { ...cells[0], taskId: 'other', chapterId: 'other' },
    ],
    cells,
    chapter.id,
    true,
  );
  expect(merged.map((t) => t.taskId)).toEqual(['unassigned', 'assigned', 'approved', 'missing']);
});
