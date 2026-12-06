import { describe, expect, it } from 'vitest';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import {
  boardTaskFromBibleCell,
  isAssignable,
  selectedVisibleTasks,
  type BoardTask,
} from './taskBoardModel';
import { bibleCell } from '@/test/bibleCells';
import { initialDueDate } from '@/shared/lib/taskGridSelection';

const gridTask = (over: Partial<StageTaskDto> = {}): StageTaskDto => ({
  id: 't',
  pipelineStageId: 'pencil',
  pageId: 'p-1',
  status: 'Assigned',
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
  ...over,
});

const boardTask = (task: StageTaskDto) => ({ status: task.status, gridTask: task }) as BoardTask;

const lot = (id: string, dueDate: string | null) => ({
  id,
  pipelineStageId: 'pencil',
  assigneeUserId: 'u-1',
  assignedRole: 'Artist',
  dueDate,
  status: 'Active',
  isOverdue: false,
  taskCount: 1,
  approvedCount: 0,
  rowVersion: 1,
});

const grid = (lots: ReturnType<typeof lot>[]) =>
  ({ chapterId: 'c-1', stages: [], pages: [], tasks: [], lots }) as unknown as TaskGridDto;

describe('isAssignable', () => {
  it('bỏ ô lỗi thời vì backend từ chối đổi người trước Impact Review', () => {
    expect(isAssignable(boardTask(gridTask()))).toBe(true);
    expect(isAssignable(boardTask(gridTask({ isInputOutdated: true })))).toBe(false);
    expect(isAssignable(boardTask(gridTask({ status: 'Submitted' })))).toBe(false);
  });
});

describe('initialDueDate', () => {
  const lotDue = new Date(2026, 11, 9, 23, 59, 59).toISOString();

  it('giữ hạn chung của các lô khi giao lại nhiều ô', () => {
    const tasks = [gridTask({ id: 'a', lotId: 'l-1' }), gridTask({ id: 'b', lotId: 'l-2' })];
    expect(initialDueDate(grid([lot('l-1', lotDue), lot('l-2', lotDue)]), tasks)).toBe(
      '2026-12-09',
    );
  });

  it('mặc định 7 ngày theo ngày địa phương, kể cả sáng sớm', () => {
    const earlyMorning = new Date(2026, 11, 3, 0, 30).getTime();
    const tasks = [gridTask({ lotId: null }), gridTask({ id: 'b', lotId: 'l-1' })];
    expect(initialDueDate(grid([lot('l-1', lotDue)]), tasks, earlyMorning)).toBe('2026-12-10');
  });
});

describe('selectedVisibleTasks', () => {
  it('chỉ giữ thẻ đã tích còn hiện sau bộ lọc', () => {
    const shown = { ...boardTask(gridTask({ id: 'shown' })), taskId: 'shown' } as BoardTask;
    const selected = new Set(['shown', 'filtered-out']);

    expect(selectedVisibleTasks([shown], selected).map((t) => t.taskId)).toEqual(['shown']);
  });
});

describe('TASK-44.4 thẻ Bible không bao giờ giao được', () => {
  it('isAssignable và selectedVisibleTasks bỏ thẻ Bible', () => {
    const card = boardTaskFromBibleCell(bibleCell(), { id: 's1', title: 'S', colorClass: '' });
    expect(isAssignable(card)).toBe(false);
    expect(selectedVisibleTasks([card], new Set([card.taskId]))).toEqual([]);
  });
});
