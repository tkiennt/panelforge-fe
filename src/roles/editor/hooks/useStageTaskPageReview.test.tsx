import React, { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useStageTaskPageReview } from './useStageTaskPageReview';
import { assignmentService } from '@/services/assignment.service';
import type { TaskGridDto, StageTaskDto, TaskGridStageDto } from '@/types';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    openStageTaskReview: vi.fn(),
    releaseStageTaskReview: vi.fn(),
    getStageTaskSubmissions: vi.fn(),
    getTaskGridReviewQueue: vi.fn(),
    approveStageTask: vi.fn(),
    approveStageTasks: vi.fn(),
    requestStageTaskChanges: vi.fn(),
  },
}));

describe('useStageTaskPageReview', () => {
  let queryClient: QueryClient;

  const mockStages: TaskGridStageDto[] = [
    {
      id: 'st-ink',
      name: 'Đi nét',
      stageOrder: 1,
      isApprovalGate: false,
      granularity: 'Page',
      isEnabled: true,
      allowedRole: 'Artist',
      prerequisiteStageIds: [],
    },
    {
      id: 'st-letter',
      name: 'Chữ',
      stageOrder: 2,
      isApprovalGate: false,
      granularity: 'Page',
      isEnabled: true,
      allowedRole: 'Letterer',
      prerequisiteStageIds: ['st-ink'],
    },
  ];

  const makeTask = (overrides: Partial<StageTaskDto>): StageTaskDto => ({
    id: 'task-1',
    pipelineStageId: 'st-ink',
    pageId: 'p-1',
    status: 'Submitted',
    lotId: 'lot-1',
    assigneeUserId: null,
    isInputOutdated: false,
    isStartable: false,
    rowVersion: 1,
    ...overrides,
  });

  const makeGrid = (tasks: StageTaskDto[]): TaskGridDto => ({
    chapterId: 'chap-1',
    tasks,
    stages: mockStages,
    lots: [
      {
        id: 'lot-1',
        pipelineStageId: 'st-ink',
        assigneeUserId: 'user-artist',
        assignedRole: 'Artist' as any,
        status: 'Active' as any,
        isOverdue: false,
        taskCount: 1,
        approvedCount: 0,
        rowVersion: 1,
      },
    ],
    pages: [
      { id: 'p-1', pageNumber: 1 },
      { id: 'p-2', pageNumber: 2 },
    ],
  });

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-1',
        stageTaskId: 'task-1',
        submittedByUserId: 'user-artist',
        status: 'Pending',
        attemptNumber: 1,
        submittedAt: '2026-11-20',
      } as any,
    ]);
    vi.mocked(assignmentService.getTaskGridReviewQueue).mockResolvedValue([]);
    vi.mocked(assignmentService.openStageTaskReview).mockResolvedValue({} as any);
    vi.mocked(assignmentService.releaseStageTaskReview).mockResolvedValue({} as any);
  });

  const createWrapper = () => {
    return ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };

  it('nhận một lần và nhả khi đổi trang', async () => {
    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const grid = makeGrid([task]);

    const { rerender, unmount } = renderHook(
      ({ pageId, pageNumber }) =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId,
          pageNumber,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      {
        wrapper: createWrapper(),
        initialProps: { pageId: 'p-1', pageNumber: 1 },
      },
    );

    // Tự động nhận ô task-1 khi mở trang 1
    await waitFor(() => {
      expect(assignmentService.openStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    });
    expect(assignmentService.openStageTaskReview).toHaveBeenCalledTimes(1);

    // Đổi sang trang 2 -> nhả ô task-1
    rerender({ pageId: 'p-2', pageNumber: 2 });
    await waitFor(() => {
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    });

    unmount();
  });

  it('rời trang khi đang nhận thì vẫn nhả ngay sau khi nhận xong', async () => {
    let resolveOpen!: (val: any) => void;
    const delayedOpenPromise = new Promise((resolve) => {
      resolveOpen = resolve;
    });
    vi.mocked(assignmentService.openStageTaskReview).mockReturnValueOnce(delayedOpenPromise as any);

    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const grid = makeGrid([task]);

    const { unmount } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(assignmentService.openStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    });

    // Rời trang khi openStageTaskReview vẫn đang in-flight
    unmount();

    // openStageTaskReview hoàn tất sau khi đã unmount
    act(() => {
      resolveOpen({ id: 'task-1', status: 'UnderReview' });
    });

    // Phải gọi releaseStageTaskReview ngay lập tức
    await waitFor(() => {
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    });
  });

  it('không nhận ô tự làm (do mình giữ lô hoặc mình nộp)', async () => {
    // Current user là user-artist (người làm của ô)
    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const grid = makeGrid([task]);

    renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-artist',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    // Chờ một lúc để đảm bảo không có lời gọi nhận ô
    await new Promise((r) => setTimeout(r, 50));
    expect(assignmentService.openStageTaskReview).not.toHaveBeenCalled();
  });

  it('không nhả ô đã giữ từ trước khi mở trang', async () => {
    // Ô đã ở UnderReview do chính user-editor giữ từ trước
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
    });
    const grid = makeGrid([task]);

    const { unmount } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    unmount();

    // Không được gọi releaseStageTaskReview vì ô này do user giữ từ trước ở nơi khác
    expect(assignmentService.releaseStageTaskReview).not.toHaveBeenCalled();
  });

  it('không nhận ô khi chương ở Hậu kỳ (postProduction)', async () => {
    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const grid = makeGrid([task]);

    renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'postProduction',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));
    expect(assignmentService.openStageTaskReview).not.toHaveBeenCalled();
  });

  it('409 tải lại và giữ nháp, không nhận lại liên tục', async () => {
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
    });
    const grid = makeGrid([task]);
    const mockToast = vi.fn();

    const { result } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
          onShowToast: mockToast,
        }),
      { wrapper: createWrapper() },
    );

    // Chờ tải thông tin bản nộp đang chờ hoàn tất
    await waitFor(() => {
      expect(assignmentService.getStageTaskSubmissions).toHaveBeenCalledWith('chap-1', 'task-1');
      expect(result.current.targetTask).not.toBeNull();
    });

    // Gõ nháp nhận xét và chọn khung
    act(() => {
      result.current.onSelectPanel('panel-1');
      result.current.setComment('Nháp sửa nét vẽ');
    });

    expect(result.current.selectedPanelIds).toContain('panel-1');
    expect(result.current.comment).toBe('Nháp sửa nét vẽ');

    // Giả lập lỗi 409 khi gửi yêu cầu sửa
    const conflictError: any = new Error('Dữ liệu phiên bản ô đã thay đổi.');
    conflictError.status = 409;
    vi.mocked(assignmentService.requestStageTaskChanges).mockRejectedValueOnce(conflictError);

    await act(async () => {
      await result.current.requestChanges();
    });

    // Toast cảnh báo 409
    expect(mockToast).toHaveBeenCalledWith(
      expect.stringContaining('Dữ liệu vừa thay đổi, đã tải lại'),
      expect.stringContaining('Dữ liệu phiên bản ô đã thay đổi'),
      'warning',
    );

    // Giữ nguyên nháp
    expect(result.current.selectedPanelIds).toContain('panel-1');
    expect(result.current.comment).toBe('Nháp sửa nét vẽ');

    // Không tự nhận lại liên tục
    expect(assignmentService.openStageTaskReview).not.toHaveBeenCalled();
  });

  it('chạy trong StrictMode không sót ô bị giữ', async () => {
    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const grid = makeGrid([task]);

    const { unmount } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      {
        wrapper: ({ children }) => (
          <StrictMode>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
          </StrictMode>
        ),
      },
    );

    await waitFor(() => {
      expect(assignmentService.openStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    });

    unmount();

    // Khi unmount hoàn toàn, số lần nhả bằng số lần nhận thành công (không sót khoá)
    await waitFor(() => {
      expect(assignmentService.releaseStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    });
  });

  it('gửi 2 khung thì payload có đúng 2 mục, đúng panelId và layer', async () => {
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      pipelineStageId: 'st-ink',
    });
    const grid = makeGrid([task]);

    const { result } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.targetTask).not.toBeNull();
    });

    act(() => {
      result.current.onSelectPanel('panel-1');
      result.current.onSelectPanel('panel-2');
      result.current.setSelectedLayer('Artwork');
      result.current.setComment('Chỉnh sửa mắt và nét viền');
    });

    expect(result.current.selectedPanelIds).toEqual(['panel-1', 'panel-2']);
    expect(result.current.requestChangesBlockReason).toBeNull();

    await act(async () => {
      await result.current.requestChanges();
    });

    expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith('chap-1', 'task-1', {
      comment: 'Chỉnh sửa mắt và nét viền',
      items: [
        {
          panelId: 'panel-1',
          layer: 'Artwork',
          comment: 'Chỉnh sửa mắt và nét viền',
        },
        {
          panelId: 'panel-2',
          layer: 'Artwork',
          comment: 'Chỉnh sửa mắt và nét viền',
        },
      ],
    });
  });

  it('chưa chọn khung thì không gọi API', async () => {
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      pipelineStageId: 'st-ink',
    });
    const grid = makeGrid([task]);

    const { result } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.targetTask).not.toBeNull();
    });

    act(() => {
      result.current.setComment('Nhận xét nhưng chưa chọn khung');
    });

    expect(result.current.selectedPanelIds).toHaveLength(0);
    expect(result.current.requestChangesBlockReason).toEqual({
      code: 'NO_PANELS_SELECTED',
    });

    await act(async () => {
      await result.current.requestChanges();
    });

    expect(assignmentService.requestStageTaskChanges).not.toHaveBeenCalled();
  });

  it('bấm duyệt hai lần chỉ gọi API một lần', async () => {
    let resolveApprove: (val?: any) => void;
    const approvePromise = new Promise((resolve) => {
      resolveApprove = resolve;
    });
    vi.mocked(assignmentService.approveStageTask).mockReturnValueOnce(approvePromise as any);

    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      pipelineStageId: 'st-ink',
    });
    const grid = makeGrid([task]);

    const { result } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.approvalBlockReason).toBeNull();
    });

    // Bấm duyệt hai lần đồng thời
    let p1: Promise<void>;
    let p2: Promise<void>;
    act(() => {
      p1 = result.current.approvePage();
      p2 = result.current.approvePage();
    });

    expect(result.current.isSubmitting).toBe(true);
    expect(assignmentService.approveStageTask).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveApprove!({});
      await Promise.all([p1, p2]);
    });

    expect(assignmentService.approveStageTask).toHaveBeenCalledTimes(1);
  });
});
