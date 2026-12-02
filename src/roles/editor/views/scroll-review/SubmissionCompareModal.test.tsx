import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AssignmentDto, ChangeRequestDto, SubmissionDto } from '@/types';
import { SubmissionCompareModal } from './SubmissionCompareModal';

const setPreviousIdMock = vi.fn();
const setCurrentIdMock = vi.fn();

vi.mock('../artwork-review/useSubmissionArtworks', () => ({
  useSubmissionArtworks: vi.fn(() => ({
    artworks: [
      { id: 'composite-sub-sub-1', versionNumber: 1 },
      { id: 'composite-sub-sub-2', versionNumber: 2 },
      { id: 'composite-sub-sub-3', versionNumber: 3 },
    ],
    panels: [],
    pageId: 'page-1',
    orphans: [],
    currentId: 'composite-sub-sub-3',
    setCurrentId: setCurrentIdMock,
    previousId: 'composite-sub-sub-2',
    setPreviousId: setPreviousIdMock,
    urls: {
      'composite-sub-sub-1': 'https://cdn.test/attempt-1.png',
      'composite-sub-sub-2': 'https://cdn.test/attempt-2.png',
      'composite-sub-sub-3': 'https://cdn.test/attempt-3.png',
    },
    loading: false,
    loadError: null,
  })),
}));

const baseAssignment: AssignmentDto = {
  id: 'task-1',
  seriesId: 'series-1',
  chapterId: 'ch-1',
  entityType: 'Page',
  targetEntityId: 'page-1',
  pipelineStageId: 'stage-pencil',
  stageName: 'Pencil',
  stageOrder: 1,
  assigneeUserId: 'artist-1',
  assignedRole: 'Artist' as AssignmentDto['assignedRole'],
  brief: 'Pencil Trang 1',
  priority: 'Medium' as AssignmentDto['priority'],
  status: 'Submitted' as AssignmentDto['status'],
  createdAt: '2026-11-28T00:00:00Z',
};

const submissions: SubmissionDto[] = [
  {
    id: 'sub-1',
    assignmentId: 'task-1',
    chapterId: 'ch-1',
    submittedByUserId: 'artist-1',
    attemptNumber: 1,
    status: 'Rejected',
    submittedAt: '2026-11-25T10:00:00Z',
    decisionComment: 'Chỉnh lại tay trái khung 2',
    artworkReferenceIds: ['panel-a1'],
  },
  {
    id: 'sub-2',
    assignmentId: 'task-1',
    chapterId: 'ch-1',
    submittedByUserId: 'artist-1',
    attemptNumber: 2,
    status: 'Rejected',
    submittedAt: '2026-11-26T10:00:00Z',
    decisionComment: 'Tỉ lệ đầu vẫn hơi to',
    artworkReferenceIds: ['panel-a2'],
  },
  {
    id: 'sub-3',
    assignmentId: 'task-1',
    chapterId: 'ch-1',
    submittedByUserId: 'artist-1',
    attemptNumber: 3,
    status: 'Pending',
    submittedAt: '2026-11-27T10:00:00Z',
    artworkReferenceIds: ['panel-a3'],
  },
];

const changeRequests: ChangeRequestDto[] = [
  {
    id: 'cr-1',
    assignmentId: 'task-1',
    chapterId: 'ch-1',
    responsibleUserId: 'artist-1',
    createdByUserId: 'editor-1',
    description: 'Sửa nét mặt',
    regionJson: JSON.stringify({ x: 0.15, y: 0.2, w: 0.3, h: 0.25 }),
    status: 'Resolved',
    createdAt: '2026-11-26T11:00:00Z',
  },
];

describe('SubmissionCompareModal (TASK-386)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('defaults to previous vs latest attempt and lets Editor pick any attempt pair', async () => {
    const user = userEvent.setup();
    render(
      <SubmissionCompareModal
        isOpen={true}
        onClose={vi.fn()}
        chapterId='ch-1'
        pageLabel='Trang 1'
        stageName='Pencil'
        assignment={baseAssignment}
        submissions={submissions}
        changeRequests={changeRequests}
      />,
    );

    const beforeSelect = screen.getByTestId('compare-before-select') as HTMLSelectElement;
    const afterSelect = screen.getByTestId('compare-after-select') as HTMLSelectElement;

    expect(beforeSelect.value).toBe('sub-2');
    expect(afterSelect.value).toBe('sub-3');
    expect((screen.getByTestId('compare-before-img') as HTMLImageElement).src).toContain(
      'attempt-2.png',
    );
    expect((screen.getByTestId('compare-after-img') as HTMLImageElement).src).toContain(
      'attempt-3.png',
    );
    expect(screen.getByText(/Tỉ lệ đầu vẫn hơi to/)).toBeInTheDocument();

    await waitFor(() => {
      expect(setPreviousIdMock).toHaveBeenCalledWith('composite-sub-sub-2');
      expect(setCurrentIdMock).toHaveBeenCalledWith('composite-sub-sub-3');
    });

    // Đổi lần trước sang Lần #1 và lần mới sang Lần #2
    await user.selectOptions(beforeSelect, 'sub-1');
    await user.selectOptions(afterSelect, 'sub-2');

    expect((screen.getByTestId('compare-before-img') as HTMLImageElement).src).toContain(
      'attempt-1.png',
    );
    expect((screen.getByTestId('compare-after-img') as HTMLImageElement).src).toContain(
      'attempt-2.png',
    );
    expect(screen.getByText(/Chỉnh lại tay trái khung 2/)).toBeInTheDocument();

    await waitFor(() => {
      expect(setPreviousIdMock).toHaveBeenCalledWith('composite-sub-sub-1');
      expect(setCurrentIdMock).toHaveBeenCalledWith('composite-sub-sub-2');
    });
  });

  it('switches between side-by-side and slider mode and toggles ChangeRequest regions on both images', async () => {
    const user = userEvent.setup();
    render(
      <SubmissionCompareModal
        isOpen={true}
        onClose={vi.fn()}
        chapterId='ch-1'
        pageLabel='Trang 1'
        stageName='Pencil'
        assignment={baseAssignment}
        submissions={submissions}
        changeRequests={changeRequests}
      />,
    );

    // Mặc định bật vùng sửa trên cả 2 ảnh (side-by-side)
    expect(screen.getByTestId('compare-before-regions')).toBeInTheDocument();
    expect(screen.getByTestId('compare-after-regions')).toBeInTheDocument();

    // Tắt vùng sửa → biến mất ở cả hai ảnh
    await user.click(screen.getByTestId('compare-toggle-regions'));
    expect(screen.queryByTestId('compare-before-regions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('compare-after-regions')).not.toBeInTheDocument();

    // Bật lại vùng sửa và chuyển sang chế độ thanh trượt
    await user.click(screen.getByTestId('compare-toggle-regions'));
    await user.click(screen.getByTestId('compare-mode-slider'));

    expect(screen.getByTestId('compare-slider-view')).toBeInTheDocument();
    expect(screen.getByTestId('compare-before-regions')).toBeInTheDocument();
    expect(screen.getByTestId('compare-after-regions')).toBeInTheDocument();

    const range = screen.getByTestId('compare-slider-range') as HTMLInputElement;
    fireEvent.change(range, { target: { value: '30' } });
    expect(screen.getByTestId('compare-slider-before-layer')).toHaveStyle({
      clipPath: 'inset(0 70% 0 0)',
    });
  });
});
