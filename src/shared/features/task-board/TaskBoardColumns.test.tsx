import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@/lib/i18n';
import { TaskBoardColumns } from './TaskBoardColumns';
import { boardTaskFromBibleCell, columnOf, groupTasks, type BoardTask } from './taskBoardModel';
import { bibleCell } from '@/test/bibleCells';

const makeTask = (over: Partial<BoardTask>): BoardTask => {
  const status = over.status ?? 'InProgress';
  const task: BoardTask = {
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
    columnId: 'pencil',
    ...over,
  };
  return { ...task, columnId: columnOf(task) };
};

const renderBoard = (tasks: BoardTask[], chapterWork = false, compact = false) =>
  render(
    <I18nProvider>
      <TaskBoardColumns
        chapterWork={chapterWork}
        compact={compact}
        tasks={tasks}
        lanes={groupTasks(tasks, 'chapter')}
        laneLabel={(lane) => `Ch.${lane.task.chapterNumber}`}
        collapsedLanes={new Set()}
        onToggleLane={vi.fn()}
        isLoading={false}
        now={Date.now()}
        showSeries={false}
        onOpen={vi.fn()}
      />
    </I18nProvider>,
  );

describe('TaskBoardColumns', () => {
  it('hides empty columns only in chapter work', () => {
    renderBoard([makeTask({ stageName: 'Ink' })], true);
    expect(screen.getAllByTestId(/^task-board-column-/)).toHaveLength(1);
    expect(screen.getByTestId('task-board-count-ink')).toHaveTextContent('1');
  });

  it('bảng studio gom cột trống thành một dòng, vẫn hiện trạng thái và công đoạn trên thẻ', () => {
    renderBoard(
      [
        makeTask({ taskId: 't-1', stageName: 'Ink', status: 'Assigned' }),
        makeTask({ taskId: 't-2', stageName: 'Letter', status: 'Submitted' }),
      ],
      false,
      true,
    );
    expect(
      screen.getAllByTestId(/^task-board-column-/).map((el) => el.getAttribute('data-testid')),
    ).toEqual(['task-board-column-ink', 'task-board-column-review']);
    expect(screen.getByTestId('task-board-empty-columns')).toHaveTextContent(
      'Chưa có việc: Phác thảo, Lên màu, Đặt chữ, Dịch, Duyệt chương',
    );
    expect(screen.getByTestId('task-card-status-t-1')).toHaveTextContent('Đã giao');
    expect(screen.getByTestId('task-card-t-2')).toHaveTextContent('Ch.1 · Tr.1 · Đặt chữ');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('thẻ việc hiện trạng thái gọn; ẩn badge công đoạn ở cột đơn công đoạn và giữ ở cột gộp', () => {
    renderBoard([
      makeTask({ taskId: 't-1', stageName: 'Pencil', status: 'InProgress' }),
      makeTask({ taskId: 't-2', stageName: 'Letter', status: 'Submitted' }),
    ]);

    const pencil = screen.getByTestId('task-card-t-1');
    expect(within(pencil).getByTestId('task-card-status-t-1')).toHaveTextContent('Đang làm');
    expect(within(pencil).queryByText('Pencil')).not.toBeInTheDocument();

    const letter = screen.getByTestId('task-card-t-2');
    expect(within(letter).getByTestId('task-card-status-t-2')).toHaveTextContent('Đã nộp');
    expect(within(letter).getByText('Đặt chữ').closest('[data-stage-kind]')).toHaveAttribute(
      'data-stage-kind',
      'letter',
    );
  });

  it('ASG-12: thẻ việc đang sửa hiện "Sửa lần N · số yêu cầu mở · hạn sửa"', () => {
    renderBoard([
      makeTask({
        taskId: 't-1',
        status: 'ReworkRequired',
        reworkRound: 2,
        openChangeRequests: 3,
        reworkDueDate: '2026-12-05T16:59:59Z',
      }),
    ]);
    expect(screen.getByTestId('task-card-rework-t-1')).toHaveTextContent(
      /Sửa lần 2 · 3 yêu cầu sửa · hạn sửa \d{2}\D\d{2}/,
    );
  });

  it('cột là công đoạn; việc đã nộp vào Kiểm duyệt, việc dịch vào Translate', () => {
    renderBoard([
      makeTask({ taskId: 't-1', stageName: 'Ink', status: 'InProgress' }),
      makeTask({ taskId: 't-2', stageName: 'Color', status: 'Submitted' }),
      makeTask({
        taskId: 't-3',
        stageName: 'Translate · EN',
        status: 'Assigned',
        languageCode: 'en',
      }),
    ]);

    const headers = screen.getAllByTestId(/^task-board-column-/).map((el) => el.textContent);
    expect(headers.map((h) => h?.replace(/\d+$/, ''))).toEqual([
      'Phác thảo',
      'Đi nét',
      'Lên màu',
      'Đặt chữ',
      'Dịch',
      'Duyệt trang',
      'Duyệt chương',
    ]);
    expect(screen.getByTestId('task-board-count-ink')).toHaveTextContent('1');
    expect(screen.getByTestId('task-board-count-color')).toHaveTextContent('0');
    expect(screen.getByTestId('task-board-count-review')).toHaveTextContent('1');
    expect(screen.getByTestId('task-board-count-translate')).toHaveTextContent('1');
    expect(
      within(screen.getByTestId('task-card-t-3')).getByText('EN').closest('[data-stage-kind]'),
    ).toHaveAttribute('data-stage-kind', 'translate');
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
    expect(within(ch4).getByRole('list')).toHaveTextContent('1Đã nộp');
    expect(within(ch4).getAllByTestId(/^task-card-t-/)).toHaveLength(1);
  });

  it('bấm tên công đoạn chọn mọi thẻ còn giao được trong cột', () => {
    const gridTask = (id: string) =>
      ({
        id,
        pipelineStageId: 's-1',
        status: 'Unassigned',
        isInputOutdated: false,
        isStartable: false,
        rowVersion: 1,
      }) as const;
    const tasks = [
      makeTask({
        taskId: 'u-1',
        status: 'Unassigned',
        assigneeUserId: null,
        gridTask: gridTask('u-1'),
      }),
      makeTask({
        taskId: 'u-2',
        status: 'Unassigned',
        assigneeUserId: null,
        gridTask: gridTask('u-2'),
      }),
      makeTask({ taskId: 'a-1', status: 'Assigned' }),
      makeTask({ taskId: 'r-1', stageName: 'Letter', status: 'Submitted' }),
    ];
    const onSelectColumn = vi.fn();
    render(
      <I18nProvider>
        <TaskBoardColumns
          tasks={tasks}
          lanes={null}
          laneLabel={() => null}
          collapsedLanes={new Set()}
          onToggleLane={vi.fn()}
          isLoading={false}
          now={Date.now()}
          showSeries={false}
          onOpen={vi.fn()}
          onSelectColumn={onSelectColumn}
          selectedIds={new Set(['u-1'])}
        />
      </I18nProvider>,
    );

    expect(screen.queryByTestId('task-board-select-review')).not.toBeInTheDocument();
    expect(screen.queryByTestId('task-board-select-letter')).not.toBeInTheDocument();
    expect(screen.getByTestId('task-board-column-pencil')).toHaveTextContent('Đã chọn 1/2');
    screen.getByTestId('task-board-select-pencil').click();
    expect(onSelectColumn).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ taskId: 'u-1' }),
        expect.objectContaining({ taskId: 'u-2' }),
      ]),
    );
    expect(onSelectColumn.mock.calls[0][0]).toHaveLength(2);
  });

  it('duyệt cả chương có cột riêng, tách khỏi cột duyệt từng trang', () => {
    expect(columnOf({ status: 'Unassigned', stageName: 'Review' })).toBe('chapterReview');
    expect(columnOf({ status: 'Assigned', stageName: 'Kiểm duyệt chương' })).toBe('chapterReview');
    expect(columnOf({ status: 'Submitted', stageName: 'Color' })).toBe('review');
    expect(columnOf({ status: 'InProgress', stageName: 'Kịch bản' })).toBe('other');
  });

  it('thẻ còn giao được có ô chọn, thẻ đã nộp thì không', () => {
    const gridTask = {
      id: 'g',
      pipelineStageId: 's-1',
      status: 'Assigned',
      isInputOutdated: false,
      isStartable: false,
      rowVersion: 1,
    } as const;
    const onToggleSelect = vi.fn();
    render(
      <I18nProvider>
        <TaskBoardColumns
          tasks={[
            makeTask({ taskId: 'a-1', status: 'Assigned', gridTask }),
            makeTask({ taskId: 's-1', status: 'Submitted', gridTask }),
          ]}
          lanes={null}
          laneLabel={() => null}
          collapsedLanes={new Set()}
          onToggleLane={vi.fn()}
          isLoading={false}
          now={Date.now()}
          showSeries={false}
          onOpen={vi.fn()}
          selectedIds={new Set()}
          onToggleSelect={onToggleSelect}
        />
      </I18nProvider>,
    );

    expect(screen.queryByTestId('task-card-select-s-1')).not.toBeInTheDocument();
    screen.getByTestId('task-card-select-a-1').click();
    expect(onToggleSelect).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'a-1' }));
  });
});

describe('TaskBoardColumns · cột Bible (TASK-44.4)', () => {
  it('hides empty columns and renders square status cards for contributors', () => {
    render(
      <I18nProvider>
        <TaskBoardColumns
          contributor
          tasks={[
            makeTask({ taskId: 't-1', stageName: 'Ink', status: 'Assigned' }),
            makeTask({ taskId: 't-2', stageName: 'Letter', status: 'Submitted' }),
          ]}
          lanes={groupTasks(
            [
              makeTask({ taskId: 't-1', stageName: 'Ink', status: 'Assigned' }),
              makeTask({ taskId: 't-2', stageName: 'Letter', status: 'Submitted' }),
            ],
            'status',
          )}
          laneLabel={(lane) => lane.key}
          collapsedLanes={new Set()}
          onToggleLane={vi.fn()}
          isLoading={false}
          now={Date.now()}
          showSeries={false}
          onOpen={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(
      screen.getAllByTestId(/^task-board-column-/).map((el) => el.getAttribute('data-testid')),
    ).toEqual(['task-board-column-ink', 'task-board-column-review']);
    expect(screen.queryByTestId('task-board-empty-columns')).not.toBeInTheDocument();
    expect(screen.getByTestId('task-card-status-t-1')).toHaveTextContent('Đã giao');
  });

  it('hiện cột Bible đầu bảng khi có thẻ Bible, thẻ ghi loại việc và không có ô chọn giao', () => {
    const card = boardTaskFromBibleCell(bibleCell({ stageName: 'Thiếu niên' }), {
      id: 'ser-1',
      title: 'Dragonball',
      colorClass: 'bg-orange-500',
    });
    render(
      <I18nProvider>
        <TaskBoardColumns
          tasks={[card, makeTask({ taskId: 't-1' })]}
          lanes={null}
          laneLabel={() => ''}
          collapsedLanes={new Set()}
          onToggleLane={vi.fn()}
          isLoading={false}
          now={Date.now()}
          showSeries={false}
          onOpen={vi.fn()}
          onToggleSelect={vi.fn()}
          selectedIds={new Set()}
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId('task-board-count-bible')).toHaveTextContent('1');
    const bible = screen.getByTestId(`task-card-${card.taskId}`);
    expect(bible).toHaveTextContent('Goku · Thiếu niên');
    expect(bible).toHaveTextContent('Cần vẽ concept');
    expect(screen.queryByTestId(`task-card-select-${card.taskId}`)).not.toBeInTheDocument();
  });

  it('C2: hiện badge Trễ do khâu trước khi upstreamDelayDays > 0 và tooltip số ngày khi rê chuột', async () => {
    const user = userEvent.setup();
    renderBoard([
      makeTask({ taskId: 't-late', upstreamDelayDays: 3 }),
      makeTask({ taskId: 't-ontime', upstreamDelayDays: 0 }),
      makeTask({ taskId: 't-null', upstreamDelayDays: null }),
    ]);

    const lateBadge = screen.getByTestId('task-card-upstream-late-t-late');
    expect(lateBadge).toHaveAttribute('data-tone', 'warning');
    expect(lateBadge).toHaveTextContent('Trễ do khâu trước');
    expect(screen.queryByTestId('task-card-upstream-late-t-ontime')).not.toBeInTheDocument();
    expect(screen.queryByTestId('task-card-upstream-late-t-null')).not.toBeInTheDocument();

    await user.hover(lateBadge);
    await waitFor(() => expect(screen.getByText('Khâu trước trễ 3 ngày')).toBeInTheDocument());
  });

  it('C2: tooltip dùng tên khâu trước khi dữ liệu ô có awaitingStageName', async () => {
    const user = userEvent.setup();
    renderBoard([
      makeTask({
        taskId: 't-stage-late',
        status: 'InProgress',
        awaitingStageName: 'Pencil',
        upstreamDelayDays: 2,
      }),
    ]);

    const lateBadge = screen.getByTestId('task-card-upstream-late-t-stage-late');
    await user.hover(lateBadge);
    await waitFor(() => expect(screen.getByText('Phác thảo trễ 2 ngày')).toBeInTheDocument());
  });
});
