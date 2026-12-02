import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import { TaskBoardColumns } from './TaskBoardColumns';
import { columnOf, groupTasks, type BoardTask } from './taskBoardModel';

const makeTask = (over: Partial<BoardTask>): BoardTask => {
  const status = over.status ?? 'InProgress';
  return {
    taskId: 't-1',
    chapterId: 'c-1',
    chapterNumber: 1,
    chapterTitle: 'Khởi đầu',
    pageId: 'p-1',
    pageNumber: 1,
    pipelineStageId: 's-1',
    stageName: 'Pencil',
    stageOrder: 1,
    isApprovalGate: false,
    status,
    assigneeUserId: 'u-1',
    assigneeName: 'Chloe Artist',
    isOverdue: false,
    openChangeRequests: 0,
    isInputOutdated: false,
    seriesId: 'ser-1',
    seriesTitle: 'Dragonball',
    seriesColorClass: 'bg-orange-500',
    columnId: columnOf(status)!,
    ...over,
  };
};

const renderBoard = (tasks: BoardTask[]) =>
  render(
    <I18nProvider>
      <TaskBoardColumns
        tasks={tasks}
        lanes={groupTasks(tasks, 'chapter')}
        laneLabel={(lane) => `Ch.${lane.task.chapterNumber}`}
        collapsedLanes={new Set()}
        onToggleLane={vi.fn()}
        showApproved={false}
        onToggleApproved={vi.fn()}
        isLoading={false}
        now={Date.now()}
        showSeries={false}
        onOpen={vi.fn()}
      />
    </I18nProvider>,
  );

describe('TaskBoardColumns', () => {
  it('thẻ việc hiện badge trạng thái và badge công đoạn có màu theo loại công đoạn', () => {
    renderBoard([
      makeTask({ taskId: 't-1', stageName: 'Pencil', status: 'InProgress' }),
      makeTask({ taskId: 't-2', stageName: 'Letter', status: 'Submitted' }),
    ]);

    const pencil = screen.getByTestId('task-card-t-1');
    expect(within(pencil).getByTestId('task-card-status-t-1')).toHaveTextContent('Đang làm');
    expect(within(pencil).getByText('Pencil').closest('[data-stage-kind]')).toHaveAttribute(
      'data-stage-kind',
      'pencil',
    );

    const letter = screen.getByTestId('task-card-t-2');
    expect(within(letter).getByTestId('task-card-status-t-2')).toHaveTextContent('Đã nộp');
    expect(within(letter).getByText('Letter').closest('[data-stage-kind]')).toHaveAttribute(
      'data-stage-kind',
      'letter',
    );
  });

  it('mỗi chương là một khối riêng, có tóm tắt số việc theo trạng thái', () => {
    renderBoard([
      makeTask({ taskId: 't-1', chapterId: 'c-1', chapterNumber: 1, status: 'InProgress' }),
      makeTask({ taskId: 't-2', chapterId: 'c-1', chapterNumber: 1, status: 'InProgress' }),
      makeTask({ taskId: 't-3', chapterId: 'c-4', chapterNumber: 4, status: 'Submitted' }),
    ]);

    const ch1 = screen.getByTestId('task-board-lane-section-c-1');
    expect(within(ch1).getByText('2', { selector: 'li span' })).toBeInTheDocument();
    expect(within(ch1).getAllByTestId(/^task-card-t-/)).toHaveLength(2);

    const ch4 = screen.getByTestId('task-board-lane-section-c-4');
    expect(within(ch4).getByRole('list')).toHaveTextContent('1Chờ duyệt');
    expect(within(ch4).getAllByTestId(/^task-card-t-/)).toHaveLength(1);
  });
});
