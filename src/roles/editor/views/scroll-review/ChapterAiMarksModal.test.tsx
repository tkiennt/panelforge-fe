import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { assignmentService, type AiMarkDto } from '@/services/assignment.service';
import { ChapterAiMarksModal, isAiMarksBlockingConflict } from './ChapterAiMarksModal';

const MOCK_MARKS: AiMarkDto[] = [
  {
    submissionId: 'sub-1',
    taskId: 'task-1',
    pageId: 'pg-1',
    pageNumber: 1,
    pipelineStageId: 'stg-ink',
    stageName: 'Ink',
    submittedByUserId: 'u-artist',
    submittedAt: '2026-12-04T02:00:00Z',
    artworkReferenceIds: ['art-1'],
  },
  {
    submissionId: 'sub-2',
    taskId: 'task-2',
    pageId: 'pg-2',
    pageNumber: 2,
    pipelineStageId: 'stg-color',
    stageName: 'Color',
    submittedByUserId: 'u-artist',
    submittedAt: '2026-12-04T02:05:00Z',
    artworkReferenceIds: ['art-2', 'art-3'],
  },
];

describe('ChapterAiMarksModal (TASK-425.40)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads AI marks, acknowledges one mark, acknowledges all marks, and reopens a task with reason', async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const getSpy = vi
      .spyOn(assignmentService, 'getChapterAiMarks')
      .mockResolvedValue([...MOCK_MARKS]);
    const ackSpy = vi
      .spyOn(assignmentService, 'acknowledgeAiMarks')
      .mockResolvedValueOnce(['sub-1']);
    const reopenSpy = vi
      .spyOn(assignmentService, 'reopenStageTask')
      .mockResolvedValueOnce({ task: { id: 'task-2' } as any, outdatedTaskIds: [] });

    render(
      <ChapterAiMarksModal
        isOpen={true}
        onClose={vi.fn()}
        chapterId='ch-1'
        chapterLabel='Chương 1'
        memberNames={{ 'u-artist': 'Hoạ sĩ A' }}
        onChanged={onChanged}
      />,
    );

    expect(await screen.findByTestId('ai-mark-row-sub-1')).toBeInTheDocument();
    expect(screen.getByTestId('ai-mark-row-sub-2')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('ch-1');

    // Xác nhận từng bản
    fireEvent.click(screen.getByTestId('ai-mark-ack-sub-1'));
    await waitFor(() => {
      expect(ackSpy).toHaveBeenCalledWith('ch-1', ['sub-1']);
      expect(screen.queryByTestId('ai-mark-row-sub-1')).not.toBeInTheDocument();
    });

    // Mở lại ô cần sửa
    fireEvent.click(screen.getByTestId('ai-mark-reopen-toggle-task-2'));
    fireEvent.change(screen.getByLabelText(/Lý do mở lại/i), {
      target: { value: 'Sửa lại nét tay nhân vật' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận mở lại/i }));
    await waitFor(() => {
      expect(reopenSpy).toHaveBeenCalledWith('ch-1', 'task-2', 'Sửa lại nét tay nhân vật');
    });
    expect(await screen.findByTestId('ai-marks-empty')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('acknowledges all AI marks in chapter in one click', async () => {
    vi.spyOn(assignmentService, 'getChapterAiMarks').mockResolvedValue([...MOCK_MARKS]);
    const ackSpy = vi
      .spyOn(assignmentService, 'acknowledgeAiMarks')
      .mockResolvedValueOnce(['sub-1', 'sub-2']);

    render(<ChapterAiMarksModal isOpen={true} onClose={vi.fn()} chapterId='ch-1' />);

    const btn = await screen.findByTestId('ai-marks-acknowledge-all-btn');
    fireEvent.click(btn);
    await waitFor(() => {
      expect(ackSpy).toHaveBeenCalledWith('ch-1', ['sub-1', 'sub-2']);
    });
    expect(await screen.findByTestId('ai-marks-empty')).toBeInTheDocument();
  });

  it('isAiMarksBlockingConflict detects 409 unreviewed AI mark errors only', () => {
    expect(
      isAiMarksBlockingConflict({
        status: 409,
        message: 'Chưa duyệt được: trang còn 1 dấu AI chưa xác nhận.',
      }),
    ).toBe(true);
    expect(
      isAiMarksBlockingConflict({
        status: 409,
        message: 'Trang còn 2 phiếu sửa chưa xử lý.',
      }),
    ).toBe(false);
    expect(
      isAiMarksBlockingConflict({
        status: 403,
        message: 'Không được tự duyệt dấu AI.',
      }),
    ).toBe(false);
  });
});
