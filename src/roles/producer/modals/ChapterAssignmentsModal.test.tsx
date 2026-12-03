import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChapterAssignmentsModal } from './ChapterAssignmentsModal';

vi.mock('@/services/workspace.service', () => ({
  workspaceService: { getWorkspaceById: vi.fn().mockResolvedValue(null) },
}));
vi.mock('@/shared/features/pipeline-board/TaskGridBoard', () => ({
  TaskGridBoard: () => <div data-testid='mock-task-grid-board' />,
}));

describe('ChapterAssignmentsModal', () => {
  it('chỉ có một tiêu đề (của Modal) kèm tên chương, không còn nhãn kỹ thuật', async () => {
    render(
      <ChapterAssignmentsModal
        isOpen
        workspaceId='ws-1'
        seriesId='ser-1'
        chapterId='chap-3'
        chapterNumber={3}
        chapterTitle='Trận chiến'
        onClose={() => {}}
      />,
    );

    expect(await screen.findByTestId('mock-task-grid-board')).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2, hidden: true });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Trận chiến');
    expect(screen.queryByText(/UC-05/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Đóng/, hidden: true })).toHaveLength(1);
  });
});
