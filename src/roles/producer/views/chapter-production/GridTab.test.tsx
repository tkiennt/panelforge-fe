import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { GridTab } from './GridTab';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import type { TaskGridDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
    assignTaskGridLots: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

describe('GridTab Component', () => {
  let queryClient: QueryClient;

  const mockChapterInfo: ProducerChapterInfo = {
    chapter: {
      id: 'ch-1',
      seriesId: 'ser-1',
      chapterNumber: 1,
      title: 'Khởi đầu',
      status: 'InProduction',
      pagesCount: 2,
    } as any,
    phase: 'production',
    locked: false,
    prog: [100, 50, 0],
    pageCount: 2,
  };

  const mockGrid: TaskGridDto = {
    chapterId: 'ch-1',
    stages: [
      { id: 's-sketch', name: 'Phác thảo', stageOrder: 1, allowedRole: 'Artist' } as any,
      { id: 's-ink', name: 'Đi nét', stageOrder: 2, allowedRole: 'Artist' } as any,
      { id: 's-letter', name: 'Chữ', stageOrder: 3, allowedRole: 'Letterer' } as any,
    ],
    pages: [{ id: 'p-1', pageNumber: 1 } as any, { id: 'p-2', pageNumber: 2 } as any],
    tasks: [
      // Page 1: Stage 1 is Approved -> Stage 2 is NOT layout blocked
      {
        id: 't-1-1',
        pageId: 'p-1',
        pipelineStageId: 's-sketch',
        status: 'Approved',
        assigneeUserId: 'u-artist',
      } as any,
      // Page 1: Stage 2 is Approved (Done)
      {
        id: 't-1-2',
        pageId: 'p-1',
        pipelineStageId: 's-ink',
        status: 'Approved',
        assigneeUserId: 'u-artist',
      } as any,
      // Page 1: Stage 3 is InProgress
      {
        id: 't-1-3',
        pageId: 'p-1',
        pipelineStageId: 's-letter',
        status: 'InProgress',
        assigneeUserId: 'u-letterer',
      } as any,
      // Page 2: Stage 1 is InProgress -> Stage 2 IS layout blocked (striped)
      {
        id: 't-2-1',
        pageId: 'p-2',
        pipelineStageId: 's-sketch',
        status: 'InProgress',
        assigneeUserId: 'u-artist',
      } as any,
      // Page 2: Stage 2 is Unassigned
      {
        id: 't-2-2',
        pageId: 'p-2',
        pipelineStageId: 's-ink',
        status: 'Unassigned',
      } as any,
      // Page 2: Stage 3 is ReworkRequired
      {
        id: 't-2-3',
        pageId: 'p-2',
        pipelineStageId: 's-letter',
        status: 'ReworkRequired',
        assigneeUserId: 'u-letterer',
        lastDecisionComment: 'Khung 2 · Kiếm sai bên tay',
      } as any,
    ],
    lots: [],
  };

  const mockMembers = [
    { userId: 'u-artist', fullName: 'Minh Anh', role: 'Artist', status: 'Active' },
    { userId: 'u-letterer', fullName: 'Lan Chi', role: 'Letterer', status: 'Active' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(mockGrid);
    vi.mocked(workspaceService.getMembers).mockResolvedValue(mockMembers as any);
  });

  const renderComponent = (props: Partial<React.ComponentProps<typeof GridTab>> = {}) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <GridTab
            chapterInfo={mockChapterInfo}
            workspaceId='ws-1'
            seriesId='ser-1'
            onNavigateTab={vi.fn()}
            {...props}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('renders pre-production empty state when phase is preProduction', () => {
    const preChapterInfo: ProducerChapterInfo = {
      ...mockChapterInfo,
      phase: 'preProduction',
    };

    renderComponent({ chapterInfo: preChapterInfo });

    expect(screen.getByText('Chương 1 chưa bắt đầu sản xuất.')).toBeInTheDocument();
    expect(screen.getByText('Xem tiền sản xuất')).toBeInTheDocument();
  });

  it('renders 5 status legend items and striped "Chờ duyệt bố cục" on top', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Chưa làm')).toBeInTheDocument();
    });

    expect(screen.getByText('Đang làm')).toBeInTheDocument();
    expect(screen.getByText('Chờ duyệt')).toBeInTheDocument();
    expect(screen.getByText('Cần sửa')).toBeInTheDocument();
    expect(screen.getByText('Xong')).toBeInTheDocument();
    expect(screen.getByText('Chờ duyệt bố cục')).toBeInTheDocument();
  });

  it('renders layout gate striped cell correctly for stage >= 2 when stage 1 is not done', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Phác thảo')).toBeInTheDocument();
    });

    // Page 2, Stage 2 (Đi nét) should be blocked by layout gate
    const blockedCell = screen.getByLabelText(/^Trang 2 Đi nét Chưa làm · chờ duyệt bố cục/);
    expect(blockedCell).toBeInTheDocument();
    expect(blockedCell.getAttribute('title')).toContain('Chờ Editor duyệt bố cục (phác thảo)');
    expect(blockedCell.getAttribute('style')).toContain('repeating-linear-gradient');

    // Page 1, Stage 2 (Đi nét) should NOT be blocked (since Page 1 Stage 1 is Approved)
    const page1InkCell = screen.getByLabelText(/^Trang 1 Đi nét Xong/);
    expect(page1InkCell).toBeInTheDocument();
    expect(page1InkCell.getAttribute('style') || '').not.toContain('repeating-linear-gradient');
  });

  it('shows stage assignees in the header and no assign controls', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Phác thảo')).toBeInTheDocument();
    });

    expect(screen.getAllByTitle('Minh Anh')).toHaveLength(2);
    expect(screen.getAllByTitle('Lan Chi')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Giao/ })).not.toBeInTheDocument();
    expect(assignmentService.assignTaskGridLots).not.toHaveBeenCalled();
  });

  it('opens the review page only for cells waiting for review', async () => {
    const onOpenReviewPage = vi.fn();
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      ...mockGrid,
      tasks: mockGrid.tasks.map((task) =>
        task.id === 't-2-1' ? { ...task, status: 'Submitted' } : task,
      ),
    });

    renderComponent({ onOpenReviewPage });

    const reviewCell = await screen.findByRole('button', { name: /^Trang 2 Phác thảo Chờ duyệt/ });
    fireEvent.click(reviewCell);
    expect(onOpenReviewPage).toHaveBeenCalledWith(2);
    expect(screen.getByRole('img', { name: /^Trang 1 Phác thảo Xong/ })).toBeInTheDocument();
  });
});
