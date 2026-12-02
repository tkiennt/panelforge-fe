import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LettererKanbanBoard } from './LettererKanbanBoard';

const lot = (tasks: any[]) =>
  ({
    id: 'lot-1',
    seriesId: 'ser-1',
    seriesTitle: 'Kiếm Sĩ',
    chapterId: 'c2',
    chapterNumber: 2,
    pipelineStageId: 'st-letter',
    stageName: 'Letter',
    stageOrder: 3,
    assignedRole: 'LETTERER',
    status: 'Active',
    isOverdue: false,
    tasks,
  }) as any;

describe('LettererKanbanBoard', () => {
  it('đặt mỗi trang vào cột theo trạng thái ô Chữ và chỉ cho mở trang không bị khoá', () => {
    render(
      <MemoryRouter>
        <LettererKanbanBoard
          workspaceId='ws-1'
          isLoading={false}
          isError={false}
          onRetry={() => {}}
          lots={[
            lot([
              {
                id: 'a',
                pageNumber: 1,
                status: 'ReworkRequired',
                isStartable: true,
                lastDecisionComment: 'Bóng thoại lệch',
              },
              { id: 'b', pageNumber: 2, status: 'Assigned', isStartable: true },
              { id: 'c', pageNumber: 3, status: 'Assigned', isStartable: false },
              { id: 'd', pageNumber: 4, status: 'Approved', isStartable: true },
            ]),
          ]}
        />
      </MemoryRouter>,
    );

    const fix = screen.getByRole('region', { name: 'Cần sửa' });
    expect(within(fix).getByText('Bóng thoại lệch')).toBeInTheDocument();
    expect(within(fix).getByRole('link')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/letterer/desk?chapter=c2&page=1',
    );
    expect(
      within(screen.getByRole('region', { name: 'Làm được' })).getByText(/Tr\.2/),
    ).toBeInTheDocument();
    const locked = screen.getByRole('region', { name: 'Chờ duyệt bố cục' });
    expect(within(locked).getByText(/Tr\.3/)).toBeInTheDocument();
    expect(within(locked).queryByRole('link')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Đã duyệt' })).getByText(/Tr\.4/),
    ).toBeInTheDocument();
  });
});
