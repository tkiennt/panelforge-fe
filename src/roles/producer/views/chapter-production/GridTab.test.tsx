import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { GridTab } from './GridTab';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import type { TaskGridDto } from '@/types/pipeline';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
    assignTaskGridLots: vi.fn(),
    getStageTaskSubmissions: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesProgress: vi.fn(),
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

  const mockSeriesProgress = {
    seriesId: 'ser-1',
    workload: [
      { userId: 'u-artist', open: 3, overdue: 1 },
      { userId: 'u-letterer', open: 2, overdue: 0 },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(mockGrid);
    vi.mocked(workspaceService.getMembers).mockResolvedValue(mockMembers as any);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(mockSeriesProgress as any);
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
            onShowToast={vi.fn()}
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
    const blockedCell = screen.getByLabelText('Trang 2 Đi nét Chưa làm · chờ duyệt bố cục');
    expect(blockedCell).toBeInTheDocument();
    expect(blockedCell).toHaveAttribute('title', 'Chờ Editor duyệt bố cục (phác thảo)');
    expect(blockedCell.getAttribute('style')).toContain('repeating-linear-gradient');

    // Page 1, Stage 2 (Đi nét) should NOT be blocked (since Page 1 Stage 1 is Approved)
    const page1InkCell = screen.getByLabelText('Trang 1 Đi nét Xong');
    expect(page1InkCell).toBeInTheDocument();
    expect(page1InkCell.getAttribute('style') || '').not.toContain('repeating-linear-gradient');
  });

  it('selects whole column when clicking stage header', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByTitle('Chọn cả cột Phác thảo')).toBeInTheDocument();
    });

    const sketchHeaderBtn = screen.getByTitle('Chọn cả cột Phác thảo');
    fireEvent.click(sketchHeaderBtn);

    // Both Page 1 and Page 2 in Phác thảo column should be pressed/selected
    const p1Sketch = screen.getByLabelText('Trang 1 Phác thảo Xong');
    const p2Sketch = screen.getByLabelText('Trang 2 Phác thảo Đang làm');
    expect(p1Sketch).toHaveAttribute('aria-pressed', 'true');
    expect(p2Sketch).toHaveAttribute('aria-pressed', 'true');

    // Panel shows multi-cell selection
    expect(screen.getByText('Đã chọn 2 ô')).toBeInTheDocument();
  });

  it('renders 1 cell in panel with disabled "Lưu" button when task is Done', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByLabelText('Trang 1 Đi nét Xong')).toBeInTheDocument();
    });

    // Click on Done cell (Page 1, Đi nét)
    const doneCell = screen.getByLabelText('Trang 1 Đi nét Xong');
    fireEvent.click(doneCell);

    // Right panel shows title
    expect(screen.getByText('Trang 1 · Đi nét')).toBeInTheDocument();

    // "Lưu" button must be disabled with title "Việc đã xong"
    const saveBtn = screen.getByRole('button', { name: 'Lưu' });
    expect(saveBtn).toBeDisabled();
    expect(saveBtn).toHaveAttribute('title', 'Việc đã xong');

    // "Đọc trang" button is present
    expect(screen.getByRole('button', { name: 'Đọc trang' })).toBeInTheDocument();
  });

  it('renders multi-cell selection with candidate list and "Giao n việc" button', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByLabelText('Trang 1 Phác thảo Xong')).toBeInTheDocument();
    });

    // Select Page 1 Stage 1 (Done) and Page 2 Stage 1 (InProgress) -> 2 cells, 1 done, 1 assignable
    fireEvent.click(screen.getByLabelText('Trang 1 Phác thảo Xong'));
    fireEvent.click(screen.getByLabelText('Trang 2 Phác thảo Đang làm'));

    expect(screen.getByText('Đã chọn 2 ô')).toBeInTheDocument();
    expect(screen.getByText('1 ô đã xong sẽ được giữ nguyên.')).toBeInTheDocument();

    // Giao 1 việc button
    const assignBtn = screen.getByRole('button', { name: 'Giao 1 việc' });
    expect(assignBtn).toBeInTheDocument();
    expect(assignBtn).not.toBeDisabled();
  });

  it('displays error in multi-cell selection when no member can do all selected stages', async () => {
    // Add an incompatible stage (e.g. Writer stage at order 4) to the grid
    const gridWithWriter: TaskGridDto = {
      ...mockGrid,
      stages: [
        ...mockGrid.stages,
        { id: 's-script', name: 'Kịch bản', stageOrder: 4, allowedRole: 'Writer' } as any,
      ],
      tasks: [
        ...mockGrid.tasks,
        { id: 't-1-0', pageId: 'p-1', pipelineStageId: 's-script', status: 'InProgress' } as any,
      ],
    };
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(gridWithWriter);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Kịch bản')).toBeInTheDocument();
    });

    // Select Stage 1 (Artist) and Stage 4 (Writer)
    fireEvent.click(screen.getByLabelText('Trang 1 Phác thảo Xong'));
    fireEvent.click(screen.getByLabelText('Trang 1 Kịch bản Đang làm'));

    expect(screen.getByText('Đã chọn 2 ô')).toBeInTheDocument();
    expect(
      screen.getByText('Không ai làm được cả 2 công đoạn đã chọn — hãy chọn theo từng công đoạn.'),
    ).toBeInTheDocument();
  });
});
