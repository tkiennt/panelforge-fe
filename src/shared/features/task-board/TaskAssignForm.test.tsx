import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { TaskAssignForm } from './TaskAssignForm';

const member = (userId: string, fullName: string) =>
  ({ userId, fullName, email: `${userId}@x.vn`, role: 'Member', status: 'Active' }) as never;

const cell: StageTaskDto = {
  id: 'cell-1',
  pipelineStageId: 'pencil',
  pageId: 'page-1',
  status: 'InProgress',
  lotId: 'lot-an',
  assigneeUserId: 'an',
  isInputOutdated: false,
  isStartable: false,
  rowVersion: 7,
};

const grid = {
  chapterId: 'ch-1',
  stages: [{ id: 'pencil', name: 'Pencil', allowedRole: 'Artist' }],
  pages: [{ id: 'page-1', pageNumber: 1 }],
  tasks: [cell],
  lots: [{ id: 'lot-an', pipelineStageId: 'pencil', assigneeUserId: 'an', dueDate: null }],
} as unknown as TaskGridDto;

const renderForm = () => {
  vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([
    member('an', 'An'),
    member('binh', 'Bình'),
  ]);
  vi.spyOn(seriesService, 'getSeriesMembers').mockResolvedValue([
    { userId: 'an', seriesRole: 'Artist', status: 'Active' },
    { userId: 'binh', seriesRole: 'Artist', status: 'Active' },
  ] as never);
  vi.spyOn(seriesService, 'getSeriesProgress').mockResolvedValue({ workload: [] } as never);
  const assign = vi.spyOn(assignmentService, 'assignTaskGridLots').mockResolvedValue({} as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TaskAssignForm workspaceId='ws-1' seriesId='s-1' grid={grid} tasks={[cell]} />
    </QueryClientProvider>,
  );
  return assign;
};

const pickBinhAndSubmit = async () => {
  const select = await screen.findByTestId('task-assign-assignee');
  await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(3));
  fireEvent.change(select, { target: { value: 'binh' } });
  fireEvent.submit(screen.getByTestId('task-assign-form'));
};

describe('TaskAssignForm đổi người cho việc đang làm', () => {
  afterEach(() => vi.restoreAllMocks());

  it('hỏi xác nhận nêu tên người đang làm; huỷ thì không gửi', async () => {
    const assign = renderForm();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    await pickBinhAndSubmit();

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm.mock.calls[0][0]).toContain('An');
    expect(assign).not.toHaveBeenCalled();
  });

  it('xác nhận thì gửi đổi người kèm cờ việc đang làm và phiên bản ô', async () => {
    const assign = renderForm();
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    await pickBinhAndSubmit();

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign.mock.calls[0][1]).toMatchObject({
      reassign: true,
      confirmStartedWork: true,
      expectedRowVersions: { 'cell-1': 7 },
      lots: [{ pipelineStageId: 'pencil', assigneeUserId: 'binh', taskIds: ['cell-1'] }],
    });
  });
});
