import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { seriesWorkService } from '@/services/seriesWork.service';
import { assignmentService } from '@/services/assignment.service';
import { TaskBoard } from './TaskBoard';
import type { BoardTask } from './taskBoardModel';

vi.mock('./useTaskBoardData', () => ({
  useTaskBoardData: () => ({
    series: [{ id: 's', title: 'Demo', colorClass: '' }],
    tasks: [],
    isLoading: false,
    seriesListError: null,
    seriesErrors: [],
    forbiddenCount: 0,
  }),
}));
vi.mock('./TaskDetailDrawer', () => ({
  TaskDetailDrawer: ({ task }: { task: BoardTask | null }) =>
    task ? <div data-testid='drawer'>{task.taskId}</div> : null,
}));

function Location() {
  return <span data-testid='location'>{useLocation().search}</span>;
}
function renderWork(query = '', extraStage = false) {
  const pages = [2, 3, 4].map((pageNumber) => ({ id: 'p' + pageNumber, pageNumber }));
  const stages = ['Ink', 'Letter'].map((name, stageOrder) => ({
    id: name.toLowerCase(),
    stageOrder,
    name,
    isEnabled: true,
    allowedRole: 'Artist',
    granularity: 'Page',
    isApprovalGate: false,
    prerequisiteStageIds: [],
  }));
  const tasks = pages.map((p) => ({
    id: p.id,
    pipelineStageId: 'ink',
    pageId: p.id,
    status: 'Unassigned',
    isInputOutdated: false,
    isStartable: true,
    rowVersion: 1,
  }));
  vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
    chapterId: 'c',
    lots: [],
    pages,
    stages,
    tasks: [
      ...tasks,
      ...(extraStage ? [{ ...tasks[0], id: 'more', pipelineStageId: 'letter' }] : []),
      { ...tasks[0], id: 'old', status: 'Approved', pipelineStageId: 'letter' },
      { ...tasks[1], id: 'blocked', pipelineStageId: 'letter', isInputOutdated: true },
    ],
  } as never);
  vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
  vi.spyOn(seriesWorkService, 'getAssignableMembers').mockResolvedValue([]);
  vi.spyOn(seriesService, 'getSeriesProgress').mockResolvedValue({ workload: [] } as never);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/w/s?chapter=c&tab=grid' + query]}>
        <Location />
        <Routes>
          <Route
            path='/:workspaceId/:seriesId'
            element={
              <TaskBoard
                scope='series'
                viewerRole='PRODUCER'
                chapterWork
                lockedChapter={{ id: 'c', chapterNumber: 1 }}
              />
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('Producer chapter work', () => {
  afterEach(() => vi.restoreAllMocks());
  it('filters by pipeline id and clears the stage and status without losing the chapter', async () => {
    renderWork('&stage=ink&st=todo');
    await screen.findByTestId('chapter-work-assign');
    expect(screen.queryByTestId('chapter-work-doing')).toBeNull();
    expect(screen.getByTestId('task-board-stage')).toHaveValue('ink');
    fireEvent.click(screen.getByRole('button', { name: 'Xoá lọc' }));
    expect(await screen.findByTestId('chapter-work-doing')).toHaveTextContent('Đầu vào đã đổi');
    expect(screen.getByTestId('location').textContent).toBe('?chapter=c&tab=grid');
    expect(screen.getByRole('button', { name: /Đã xong/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });
  it('merges ranges, selects visible work, supports partial selection and opens one page', async () => {
    renderWork('&stage=unknown');
    const group = await screen.findByTestId('chapter-work-assign');
    const row = within(group).getByRole('button', { name: /Trang 2–4/ });
    const checkbox = within(group).getByRole('checkbox');
    fireEvent.click(within(group).getByRole('button', { name: 'Giao việc' }));
    expect(await screen.findByTestId('task-board-assign-bar')).toHaveTextContent(
      'Đi nét trang 2–4 (3 việc)',
    );
    expect(checkbox).toBeChecked();
    fireEvent.click(row);
    fireEvent.click(within(group).getByRole('checkbox', { name: /Trang 3/ }));
    expect(checkbox).toBePartiallyChecked();
    expect(screen.getByTestId('task-board-assign-bar')).toHaveTextContent(
      'Đi nét trang 2, 4 (2 việc)',
    );
    fireEvent.click(within(group).getByRole('button', { name: 'Trang 3' }));
    expect(screen.getByTestId('drawer')).toHaveTextContent('p3');
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn' }));
    expect(screen.queryByTestId('task-board-assign-bar')).toBeNull();
  });
  it('previews each stage with its own pages and excludes hidden work', async () => {
    renderWork('', true);
    const group = await screen.findByTestId('chapter-work-assign');
    fireEvent.click(within(group).getByRole('button', { name: 'Giao việc' }));
    expect(await screen.findByTestId('task-board-assign-bar')).toHaveTextContent(
      'Đi nét trang 2–4 + Đặt chữ trang 2 (4 việc)',
    );
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '4' } });
    await screen.findByText('Trang 4');
    expect(screen.getByTestId('task-board-assign-bar')).toHaveTextContent(
      'Đi nét trang 4 (1 việc)',
    );
  });
  it('accepts a bare page number and keeps the search when switching to columns', async () => {
    renderWork();
    await screen.findByTestId('chapter-work-assign');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '4' } });
    await screen.findByText('Trang 4');
    fireEvent.change(screen.getByTestId('task-board-group'), { target: { value: 'board' } });
    expect(await screen.findByTestId('task-board-count-ink')).toHaveTextContent('1');
    expect(screen.queryByTestId('task-board-count-letter')).toBeNull();
  });
});
