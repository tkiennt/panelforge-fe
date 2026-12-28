import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { dueInputToIso } from '@/shared/lib/taskGridSelection';
import type { LotDueChangePreviewDto, StageTaskLotDto } from '@/types/pipeline';
import { EditLotDueDialog, PREVIEW_DEBOUNCE_MS } from './EditLotDueDialog';

const makeLot = (over: Partial<StageTaskLotDto> = {}): StageTaskLotDto => ({
  id: 'lot-pencil',
  pipelineStageId: 'stage-pencil',
  assigneeUserId: 'user-1',
  assignedRole: 'Artist',
  brief: 'Giữ nét rõ',
  dueDate: dueInputToIso('2027-01-10'),
  status: 'Active',
  isOverdue: false,
  taskCount: 3,
  approvedCount: 0,
  rowVersion: 4,
  ...over,
});

const renderDialog = (lot = makeLot(), onClose = vi.fn()) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <I18nProvider>
      <QueryClientProvider client={client}>
        <EditLotDueDialog isOpen onClose={onClose} chapterId='ch-1' seriesId='ser-1' lot={lot} />
      </QueryClientProvider>
    </I18nProvider>,
  );
  return { onClose };
};

describe('EditLotDueDialog (Plan 43 C3)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gọi xem trước có debounce, hiện khâu sau bị ảnh hưởng, checkbox mặc định chưa tích và cảnh báo quá ngày phát hành', async () => {
    vi.useFakeTimers();
    const previewRes: LotDueChangePreviewDto = {
      downstream: [
        {
          lotId: 'lot-ink',
          stageName: 'Ink',
          currentDue: '2027-01-13T23:59:59.000Z',
          availableDaysAfter: 1,
          squeezed: true,
          pages: [1, 2, 3],
          needDays: 2,
        },
        {
          lotId: 'lot-letter',
          stageName: 'Letter',
          currentDue: '2027-01-16T23:59:59.000Z',
          availableDaysAfter: 3,
          squeezed: false,
          pages: [],
          needDays: 3,
        },
      ],
      projectedFinish: '2027-01-22',
      passesRelease: false,
    };
    const previewSpy = vi
      .spyOn(assignmentService, 'previewLotDueChange')
      .mockResolvedValue(previewRes);

    renderDialog();

    fireEvent.change(screen.getByTestId('edit-lot-due-input'), {
      target: { value: '2027-01-12' },
    });
    expect(previewSpy).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);
    });

    expect(previewSpy).toHaveBeenCalledWith('ch-1', 'lot-pencil', dueInputToIso('2027-01-12'));
    const previewBlock = screen.getByTestId('edit-lot-due-preview');
    expect(previewBlock).toHaveTextContent('Khâu sau bị ảnh hưởng');
    expect(screen.getByTestId('edit-lot-due-item-lot-ink')).toHaveTextContent(
      'Đi nét · Trang 1–3 · còn 1/2 ngày',
    );
    expect(screen.getByTestId('edit-lot-due-item-lot-letter')).toHaveTextContent(
      'Đặt chữ · Cả chương · còn 3/3 ngày',
    );

    const checkbox = screen.getByTestId('edit-lot-due-shift-downstream') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(checkbox).toHaveAccessibleName('Dời cả khâu sau 2 ngày');

    const alert = screen.getByTestId('edit-lot-due-release-alert');
    expect(alert).toHaveTextContent('Xong sau ngày phát hành 22/01/2027.');
  });

  it('không hiện khối xem trước khi downstream rỗng', async () => {
    vi.useFakeTimers();
    vi.spyOn(assignmentService, 'previewLotDueChange').mockResolvedValue({
      downstream: [],
      projectedFinish: null,
      passesRelease: true,
    });

    renderDialog();

    fireEvent.change(screen.getByTestId('edit-lot-due-input'), {
      target: { value: '2027-01-12' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);
    });

    expect(assignmentService.previewLotDueChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('edit-lot-due-preview')).not.toBeInTheDocument();
  });

  it('tích checkbox gửi shiftDownstream: true khi lưu hạn lô', async () => {
    vi.useFakeTimers();
    vi.spyOn(assignmentService, 'previewLotDueChange').mockResolvedValue({
      downstream: [
        {
          lotId: 'lot-ink',
          stageName: 'Ink',
          currentDue: '2027-01-13T23:59:59.000Z',
          availableDaysAfter: 1,
          squeezed: true,
          pages: [1, 2],
          needDays: 2,
        },
      ],
      projectedFinish: '2027-01-18',
      passesRelease: true,
    });
    const updateSpy = vi
      .spyOn(assignmentService, 'updateStageTaskLot')
      .mockResolvedValue(makeLot({ dueDate: '2027-01-12T23:59:59.000Z', rowVersion: 5 }));

    const { onClose } = renderDialog();

    fireEvent.change(screen.getByTestId('edit-lot-due-input'), {
      target: { value: '2027-01-12' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PREVIEW_DEBOUNCE_MS);
    });

    const checkbox = screen.getByTestId('edit-lot-due-shift-downstream');
    fireEvent.click(checkbox);
    expect((checkbox as HTMLInputElement).checked).toBe(true);

    vi.useRealTimers();
    fireEvent.click(screen.getByTestId('edit-lot-due-submit'));

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(1));
    expect(updateSpy).toHaveBeenCalledWith('ch-1', 'lot-pencil', {
      brief: 'Giữ nét rõ',
      dueDate: dueInputToIso('2027-01-12'),
      clearDueDate: false,
      expectedRowVersion: 4,
      shiftDownstream: true,
    });
    expect(onClose).toHaveBeenCalled();
  });
});
