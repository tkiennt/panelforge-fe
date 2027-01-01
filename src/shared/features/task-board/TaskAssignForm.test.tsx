import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import { assignmentService } from '@/services/assignment.service';
import { seriesService } from '@/services/series.service';
import { seriesWorkService, type AssignableMemberDto } from '@/services/seriesWork.service';
import { TaskAssignForm } from './TaskAssignForm';

const member = (
  userId: string,
  displayName: string,
  over: Partial<AssignableMemberDto> = {},
): AssignableMemberDto => ({
  userId,
  displayName,
  heldWorkTypes: [],
  openTaskCount: 0,
  isEligible: true,
  blockedReason: null,
  ...over,
});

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

const renderForm = (members = [member('an', 'An'), member('binh', 'Bình')]) => {
  vi.spyOn(seriesWorkService, 'getAssignableMembers').mockResolvedValue(members);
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

    fireEvent.change(screen.getByTestId('task-assign-reason'), { target: { value: 'Absent' } });
    fireEvent.submit(screen.getByTestId('task-assign-form'));

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm.mock.calls[0][0]).toContain('An');
    expect(assign).not.toHaveBeenCalled();
  });

  it('ASG-11: chưa chọn lý do thì không gửi; chọn Khác phải có ghi chú', async () => {
    const assign = renderForm();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    await pickBinhAndSubmit();
    expect(screen.getByTestId('task-assign-submit')).toBeDisabled();
    fireEvent.change(screen.getByTestId('task-assign-reason'), { target: { value: 'Other' } });
    fireEvent.submit(screen.getByTestId('task-assign-form'));

    expect(confirm).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('xác nhận thì gửi đổi người kèm cờ việc đang làm, phiên bản ô, lý do và cách tiếp nhận', async () => {
    const assign = renderForm();
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    await pickBinhAndSubmit();
    fireEvent.change(screen.getByTestId('task-assign-reason'), { target: { value: 'Slow' } });
    fireEvent.change(screen.getByTestId('task-assign-takeover'), { target: { value: 'Restart' } });
    fireEvent.change(screen.getByTestId('task-assign-note'), {
      target: { value: 'Làm tiếp khung 3' },
    });
    fireEvent.submit(screen.getByTestId('task-assign-form'));

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign.mock.calls[0][1]).toMatchObject({
      reassign: true,
      confirmStartedWork: true,
      expectedRowVersions: { 'cell-1': 7 },
      lots: [{ pipelineStageId: 'pencil', assigneeUserId: 'binh', taskIds: ['cell-1'] }],
      reason: 'Slow',
      takeover: 'Restart',
      note: 'Làm tiếp khung 3',
    });
  });

  it('giữ người đang làm, chỉ đổi hạn: không hỏi lý do, không cờ việc đang làm', async () => {
    const assign = renderForm();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const select = await screen.findByTestId('task-assign-assignee');
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(3));
    fireEvent.change(select, { target: { value: 'an' } });
    fireEvent.change(screen.getByTestId('task-assign-due'), { target: { value: '2026-12-20' } });

    expect(screen.queryByTestId('task-assign-handover')).toBeNull();
    fireEvent.submit(screen.getByTestId('task-assign-form'));

    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(assign.mock.calls[0][1]).toMatchObject({ confirmStartedWork: false });
    expect(assign.mock.calls[0][1]).not.toHaveProperty('reason');
  });

  it('ASG-11: bỏ ô đã nộp khỏi việc giao và báo số ô bỏ qua', async () => {
    vi.spyOn(seriesWorkService, 'getAssignableMembers').mockResolvedValue([member('binh', 'Bình')]);
    vi.spyOn(seriesService, 'getSeriesProgress').mockResolvedValue({ workload: [] } as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <TaskAssignForm
          workspaceId='ws-1'
          seriesId='s-1'
          grid={grid}
          tasks={[{ ...cell, id: 'cell-2', status: 'Submitted' }]}
        />
      </QueryClientProvider>,
    );

    expect((await screen.findByTestId('task-assign-skipped')).textContent).toMatch(/1/);
    expect(screen.getByTestId('task-assign-submit')).toBeDisabled();
  });
});

describe('TaskAssignForm luật xung đột việc (plan 41)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('hỏi danh sách theo loại việc của công đoạn; người bị chặn hiện mờ kèm lý do', async () => {
    renderForm([
      member('an', 'An'),
      member('binh', 'Bình', { isEligible: false, blockedReason: 'REVIEWER_LOCKED' }),
    ]);
    const select = await screen.findByTestId('task-assign-assignee');
    await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(3));

    expect(seriesWorkService.getAssignableMembers).toHaveBeenCalledWith('s-1', 'Artwork', grid.chapterId);
    const blocked = select.querySelector<HTMLOptionElement>('option[value="binh"]')!;
    expect(blocked.disabled).toBe(true);
    expect(blocked.textContent).toMatch(/duyệt|review/i);
  });

  it('409 WORK_CONFLICT: báo lỗi và tải lại danh sách người nhận', async () => {
    const assign = renderForm([member('an', 'An'), member('binh', 'Bình')]);
    assign.mockRejectedValue(
      Object.assign(new Error('blocked'), {
        status: 409,
        code: 'WORK_CONFLICT',
        data: { code: 'WORK_CONFLICT', errorDetails: { blockedReason: 'REVIEWER_LOCKED' } },
      }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    await pickBinhAndSubmit();
    fireEvent.change(screen.getByTestId('task-assign-reason'), { target: { value: 'Absent' } });
    fireEvent.submit(screen.getByTestId('task-assign-form'));

    await waitFor(() => expect(seriesWorkService.getAssignableMembers).toHaveBeenCalledTimes(2));
  });
});
