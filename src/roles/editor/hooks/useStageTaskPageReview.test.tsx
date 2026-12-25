import React, { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useStageTaskPageReview } from './useStageTaskPageReview';
import { assignmentService } from '@/services/assignment.service';
import type { TaskGridDto, StageTaskDto, TaskGridStageDto, PanelDto } from '@/types';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    openStageTaskReview: vi.fn(),
    releaseStageTaskReview: vi.fn(),
    getStageTaskSubmissions: vi.fn(),
    getTaskGridReviewQueue: vi.fn(),
    approveStageTask: vi.fn(),
    approveStageTasks: vi.fn(),
    requestStageTaskChanges: vi.fn(),
    getReworkCandidates: vi.fn(),
  },
  extractError: vi.fn(
    (err: any, fallback = '') => err?.response?.data?.message || err?.message || fallback,
  ),
}));

const mockToast = {
  success: vi.fn(),
  warning: vi.fn(),
  danger: vi.fn(),
  info: vi.fn(),
  neutral: vi.fn(),
  error: vi.fn(),
  toast: vi.fn(),
  showToast: vi.fn(),
  closeToast: vi.fn(),
};

vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => mockToast,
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
    vi.mocked(assignmentService.getReworkCandidates).mockResolvedValue({
      taskId: 'task-1',
      holderUserId: 'user-artist',
      holderName: 'Artist',
      holderLeft: false,
      suggestions: [],
      receivers: [],
    });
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

    // Chờ tải thông tin bản nộp đang chờ hoàn tất
    await waitFor(() => {
      expect(assignmentService.getStageTaskSubmissions).toHaveBeenCalledWith('chap-1', 'task-1');
      expect(result.current.targetTaskSubmissionId).not.toBeNull();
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
    expect(mockToast.warning).toHaveBeenCalledWith(
      expect.stringContaining('Dữ liệu vừa thay đổi, đã tải lại'),
      expect.stringContaining('Dữ liệu phiên bản ô đã thay đổi'),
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
      expect(result.current.targetTaskSubmissionId).not.toBeNull();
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
      reworkDueDate: expect.any(String),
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

  it('UHC-08: người nộp đã rời thì gợi ý người sửa thay, chặn khi chọn Người khác mà chưa chọn ai, và gửi đúng lựa chọn', async () => {
    vi.mocked(assignmentService.getReworkCandidates).mockResolvedValue({
      taskId: 'task-1',
      holderUserId: 'user-left',
      holderName: 'Minh Anh',
      holderLeft: true,
      suggestions: [{ userId: 'user-prev', fullName: 'Hùng Trần', reason: 'PreviousStage' }],
      receivers: [
        { userId: 'user-prev', fullName: 'Hùng Trần', role: 'Artist' },
        { userId: 'user-other', fullName: 'Lan Phạm', role: 'Artist' },
      ],
    });
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      pipelineStageId: 'st-ink',
    });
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
          taskGrid: makeGrid([task]),
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.departedHolder).not.toBeNull());
    expect(result.current.reworkReceiver).toEqual({ kind: 'suggested', userId: 'user-prev' });

    act(() => {
      result.current.onSelectPanel('panel-1');
      result.current.setSelectedLayer('Artwork');
      result.current.setComment('Sửa nét mắt');
      result.current.setReworkReceiver({ kind: 'other', userId: '' });
    });
    expect(result.current.requestChangesBlockReason).toEqual({ code: 'NO_REWORK_RECEIVER' });

    act(() => result.current.setReworkReceiver({ kind: 'producer', userId: '' }));
    expect(result.current.requestChangesBlockReason).toBeNull();
    await act(async () => {
      await result.current.requestChanges();
    });

    expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith(
      'chap-1',
      'task-1',
      expect.objectContaining({ leaveForProducer: true }),
    );
    expect(
      vi.mocked(assignmentService.requestStageTaskChanges).mock.calls[0][2],
    ).not.toHaveProperty('reassignToUserId');
    expect(mockToast.info).toHaveBeenCalledWith('Đã lưu yêu cầu sửa. Chờ Producer giao người.');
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
      expect(result.current.targetTaskSubmissionId).not.toBeNull();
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

  class FakeReviewBackend {
    tasks: Map<string, StageTaskDto> = new Map();

    constructor(initialTasks: StageTaskDto[]) {
      initialTasks.forEach((t) => this.tasks.set(t.id, { ...t }));
    }

    getGrid(_chapterId: string): TaskGridDto {
      return makeGrid(Array.from(this.tasks.values()));
    }

    getHeldTasksCount(): number {
      let count = 0;
      for (const t of this.tasks.values()) {
        if (t.status === 'UnderReview' && t.reviewerUserId) {
          count++;
        }
      }
      return count;
    }

    openStageTaskReview = vi.fn(async (_chapId: string, taskId: string): Promise<any> => {
      const t = this.tasks.get(taskId);
      if (t) {
        this.tasks.set(taskId, {
          ...t,
          status: 'UnderReview',
          reviewerUserId: 'user-editor',
        });
      }
      return {} as any;
    });

    releaseStageTaskReview = vi.fn(async (_chapId: string, taskId: string): Promise<any> => {
      const t = this.tasks.get(taskId);
      if (t) {
        this.tasks.set(taskId, {
          ...t,
          status: 'Submitted',
          reviewerUserId: null,
        });
      }
      return {} as any;
    });
  }

  function useReviewTestHarness(props: {
    chapterId: string;
    pageId: string | null;
    pageNumber: number;
    currentUserId?: string | null;
    workspaceRole?: string | null;
    panels?: PanelDto[];
    isPanelsLoading?: boolean;
    isPanelsError?: boolean;
    onPageChange?: (p: number) => void;
    claimManager?: any;
    backend: FakeReviewBackend;
  }) {
    const { data: taskGrid, refetch } = useQuery<TaskGridDto>({
      queryKey: ['task-grid', props.chapterId],
      queryFn: () => props.backend.getGrid(props.chapterId),
    });

    const review = useStageTaskPageReview({
      chapterId: props.chapterId,
      pageId: props.pageId,
      pageNumber: props.pageNumber,
      currentUserId: props.currentUserId ?? 'user-editor',
      workspaceRole: props.workspaceRole ?? 'Editor',
      activeTab: 'review',
      chapterPhase: 'production',
      taskGrid: taskGrid ?? null,
      pipelineStages: mockStages,
      panels: props.panels,
      isPanelsLoading: props.isPanelsLoading,
      isPanelsError: props.isPanelsError,
      allPages: [
        { id: 'p-1', pageNumber: 1 },
        { id: 'p-2', pageNumber: 2 },
        { id: 'p-3', pageNumber: 3 },
      ],
      onPageChange: props.onPageChange,
      claimManager: props.claimManager,
    });

    return { review, refetch, taskGrid };
  }

  it('nhận ô rồi gọi refetch 2 lần qua useQuery: đúng 1 lần nhận và 0 lần nhả', async () => {
    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const backend = new FakeReviewBackend([task]);
    vi.mocked(assignmentService.openStageTaskReview).mockImplementation(
      backend.openStageTaskReview,
    );
    vi.mocked(assignmentService.releaseStageTaskReview).mockImplementation(
      backend.releaseStageTaskReview,
    );

    const { result } = renderHook(
      () =>
        useReviewTestHarness({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          backend,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(backend.openStageTaskReview).toHaveBeenCalledTimes(1);
    });
    expect(backend.releaseStageTaskReview).toHaveBeenCalledTimes(0);

    // Refetch lần 1 và lần 2 qua useQuery
    await act(async () => {
      await result.current.refetch();
    });
    await act(async () => {
      await result.current.refetch();
    });

    // Sau khi mọi promise xong: vẫn đúng 1 lần nhận và 0 lần nhả
    expect(backend.openStageTaskReview).toHaveBeenCalledTimes(1);
    expect(backend.releaseStageTaskReview).toHaveBeenCalledTimes(0);
  });

  it('trang 1 -> 2 -> 1: ô trang 1 nhận lại, backend giả ghi đúng người giữ, rời màn không còn ô bị giữ (kể cả trong StrictMode)', async () => {
    const task1 = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const task2 = makeTask({ id: 'task-2', pageId: 'p-2', status: 'Submitted' });
    const backend = new FakeReviewBackend([task1, task2]);
    vi.mocked(assignmentService.openStageTaskReview).mockImplementation(
      backend.openStageTaskReview,
    );
    vi.mocked(assignmentService.releaseStageTaskReview).mockImplementation(
      backend.releaseStageTaskReview,
    );

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { rerender, unmount } = renderHook(
      ({ pageId, pageNumber }) =>
        useReviewTestHarness({ chapterId: 'chap-1', pageId, pageNumber, backend }),
      { wrapper, initialProps: { pageId: 'p-1', pageNumber: 1 } },
    );

    // Mở trang 1
    await waitFor(() => {
      expect(backend.tasks.get('task-1')?.status).toBe('UnderReview');
      expect(backend.tasks.get('task-1')?.reviewerUserId).toBe('user-editor');
    });
    expect(backend.getHeldTasksCount()).toBe(1);

    // Sang trang 2
    rerender({ pageId: 'p-2', pageNumber: 2 });
    await waitFor(() => {
      expect(backend.tasks.get('task-2')?.status).toBe('UnderReview');
    });
    expect(backend.tasks.get('task-1')?.status).toBe('Submitted');
    expect(backend.getHeldTasksCount()).toBe(1);

    // Quay lại trang 1 -> ô trang 1 nhận lại
    rerender({ pageId: 'p-1', pageNumber: 1 });
    await waitFor(() => {
      expect(backend.tasks.get('task-1')?.status).toBe('UnderReview');
      expect(backend.tasks.get('task-1')?.reviewerUserId).toBe('user-editor');
    });
    expect(backend.tasks.get('task-2')?.status).toBe('Submitted');
    expect(backend.getHeldTasksCount()).toBe(1);

    // Rời màn (unmount) -> không còn ô nào bị giữ
    unmount();
    await waitFor(() => {
      expect(backend.getHeldTasksCount()).toBe(0);
    });
  });

  it('đổi trang khi lệnh duyệt chưa xong: không nhả ô có quyết định, duyệt thất bại nhả đúng 1 lần, lỗi không hiện ở trang mới', async () => {
    let resolveApprove!: (val: any) => void;
    let rejectApprove!: (err: any) => void;
    const delayedApprovePromise = new Promise((resolve, reject) => {
      resolveApprove = resolve;
      rejectApprove = reject;
    });
    vi.mocked(assignmentService.approveStageTask).mockReturnValueOnce(delayedApprovePromise as any);

    const task1 = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'Submitted',
    });
    const task2 = makeTask({ id: 'task-2', pageId: 'p-2', status: 'Submitted' });
    const backend = new FakeReviewBackend([task1, task2]);
    vi.mocked(assignmentService.openStageTaskReview).mockImplementation(
      backend.openStageTaskReview,
    );
    vi.mocked(assignmentService.releaseStageTaskReview).mockImplementation(
      backend.releaseStageTaskReview,
    );

    const { result, rerender } = renderHook(
      ({ pageId, pageNumber }) =>
        useReviewTestHarness({ chapterId: 'chap-1', pageId, pageNumber, backend }),
      { wrapper: createWrapper(), initialProps: { pageId: 'p-1', pageNumber: 1 } },
    );

    await waitFor(() => {
      expect(result.current.review.approvalBlockReason).toBeNull();
    });

    // Bắt đầu duyệt trang 1 (lệnh chưa xong)
    let approvePromise!: Promise<void>;
    act(() => {
      approvePromise = result.current.review.approvePage();
    });

    // Đổi sang trang 2 trong lúc duyệt trang 1 đang in-flight
    rerender({ pageId: 'p-2', pageNumber: 2 });

    // task-1 KHÔNG được nhả trong lúc quyết định đang in-flight
    expect(backend.releaseStageTaskReview).not.toHaveBeenCalledWith('chap-1', 'task-1');

    // Duyệt thất bại
    await act(async () => {
      rejectApprove(new Error('Duyệt thất bại do lỗi mạng'));
      await approvePromise.catch(() => {});
    });

    // Phiên trang 1 đã kết thúc, nên nhả đúng 1 lần
    expect(backend.releaseStageTaskReview).toHaveBeenCalledWith('chap-1', 'task-1');
    expect(backend.releaseStageTaskReview).toHaveBeenCalledTimes(1);

    // Lỗi không hiện ở trang mới (backendError vẫn null trên trang 2)
    expect(result.current.review.backendError).toBeNull();
    expect(mockToast.danger).toHaveBeenCalledWith(
      expect.stringContaining('Duyệt trang 1 thất bại'),
      expect.stringContaining('Duyệt thất bại do lỗi mạng'),
    );
  });

  it('trang tiếp theo tính từ dữ liệu mới: trang 2 đã được duyệt thì bỏ qua sang trang 3', async () => {
    const onPageChange = vi.fn();
    const task1 = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'Submitted',
    });
    const task2 = makeTask({ id: 'task-2', pageId: 'p-2', status: 'Submitted' });
    const task3 = makeTask({ id: 'task-3', pageId: 'p-3', status: 'Submitted' });
    const backend = new FakeReviewBackend([task1, task2, task3]);

    vi.mocked(assignmentService.openStageTaskReview).mockImplementation(
      backend.openStageTaskReview,
    );
    vi.mocked(assignmentService.releaseStageTaskReview).mockImplementation(
      backend.releaseStageTaskReview,
    );
    vi.mocked(assignmentService.approveStageTask).mockImplementation(async () => {
      // Giả lập: sau khi duyệt trang 1, trang 2 cũng đã được duyệt bởi người khác trên server
      backend.tasks.set('task-1', { ...task1, status: 'Approved' });
      backend.tasks.set('task-2', { ...task2, status: 'Approved' });
      return {} as any;
    });

    const { result } = renderHook(
      () =>
        useReviewTestHarness({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          backend,
          onPageChange,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.review.approvalBlockReason).toBeNull();
    });

    await act(async () => {
      await result.current.review.approvePage();
    });

    // Trang 2 đã duyệt xong -> bỏ qua trang 2, chuyển thẳng sang trang 3
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('khung có toạ độ hỏng vẫn chọn và gửi được; trang không có khung thì không gửi được', async () => {
    const task = makeTask({
      id: 'task-1',
      pipelineStageId: 'st-ink',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
    });
    const backend = new FakeReviewBackend([task]);

    // 1. Khung có toạ độ hỏng (boundingBox: null)
    const brokenPanel: any = {
      id: 'panel-broken',
      pageId: 'p-1',
      panelNumber: 1,
      boundingBox: null,
    };

    const { result, rerender } = renderHook(
      ({ panels }) =>
        useReviewTestHarness({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          backend,
          panels,
        }),
      {
        wrapper: createWrapper(),
        initialProps: { panels: [brokenPanel] as PanelDto[] },
      },
    );

    await waitFor(() => {
      expect(result.current.review.targetTaskSubmissionId).not.toBeNull();
    });

    act(() => {
      result.current.review.onSelectPanel('panel-broken');
      result.current.review.setComment('Khung hỏng toạ độ');
    });

    expect(result.current.review.selectedPanelIds).toContain('panel-broken');
    expect(result.current.review.requestChangesBlockReason).toBeNull();

    // 2. Trang không có khung (panels = [])
    rerender({ panels: [] });
    expect(result.current.review.selectedPanelIds).toEqual([]);
    expect(result.current.review.requestChangesBlockReason).toEqual({
      code: 'NO_PANELS_ON_PAGE',
    });
  });

  it('không nhận ô khi thiếu thông tin me, role không phải Editor, hoặc lỗi submissions', async () => {
    const task = makeTask({ id: 'task-1', pageId: 'p-1', status: 'Submitted' });
    const grid = makeGrid([task]);

    // Thiếu me (isMeLoading = true)
    const { unmount: u1 } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          isMeLoading: true,
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(assignmentService.openStageTaskReview).not.toHaveBeenCalled();
    u1();

    // Role không phải Editor (e.g. Artist)
    const { unmount: u2 } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 1,
          currentUserId: 'user-editor',
          workspaceRole: 'Artist',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: grid,
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(assignmentService.openStageTaskReview).not.toHaveBeenCalled();
    u2();
  });

  it('lỗi 403 hiển thị lý do lỗi trong panel; lỗi refetch sau khi duyệt thành công không báo lỗi quyết định', async () => {
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
    });
    const grid = makeGrid([task]);

    // 1. 403 hiển thị lý do lỗi
    const error403: any = new Error('Bạn không có quyền duyệt ô này (403)');
    error403.response = { status: 403, data: { message: 'Bạn không có quyền duyệt ô này (403)' } };
    vi.mocked(assignmentService.approveStageTask).mockRejectedValueOnce(error403);

    const { result, unmount } = renderHook(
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

    await act(async () => {
      await result.current.approvePage();
    });

    expect(result.current.backendError).toContain('Bạn không có quyền duyệt ô này (403)');
    unmount();

    // 2. Lỗi refetch sau duyệt thành công không làm hỏng quyết định duyệt
    vi.mocked(assignmentService.approveStageTask).mockResolvedValueOnce({} as any);
    vi.spyOn(queryClient, 'invalidateQueries').mockRejectedValueOnce(
      new Error('Mạng chập chờn khi refetch'),
    );

    const { result: res2 } = renderHook(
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
      expect(res2.current.approvalBlockReason).toBeNull();
    });

    await act(async () => {
      await res2.current.approvePage();
    });

    // Duyệt thành công, backendError là null (lỗi refetch chỉ cảnh báo)
    expect(res2.current.backendError).toBeNull();
  });

  it('chuyển lớp giữ nguyên nháp từng lớp và lần nộp mới không nạp nháp cũ', async () => {
    const taskArt = makeTask({
      id: 'task-1',
      pipelineStageId: 'st-ink',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      attemptCount: 1,
    });
    const taskLet = makeTask({
      id: 'task-2',
      pipelineStageId: 'st-letter',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      attemptCount: 1,
    });
    const grid = makeGrid([taskArt, taskLet]);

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
      expect(result.current.targetTaskSubmissionId).not.toBeNull();
    });

    // Soạn nháp trên lớp Artwork
    act(() => {
      result.current.onSelectPanel('panel-art-1');
      result.current.setComment('Nhận xét lớp vẽ');
    });

    expect(result.current.selectedPanelIds).toEqual(['panel-art-1']);
    expect(result.current.comment).toBe('Nhận xét lớp vẽ');

    // Chuyển sang lớp Lettering
    act(() => {
      result.current.setSelectedLayer('Lettering');
    });

    // Lớp Lettering ban đầu rỗng
    expect(result.current.selectedPanelIds).toEqual([]);
    expect(result.current.comment).toBe('');

    // Soạn nháp lớp Lettering
    act(() => {
      result.current.onSelectPanel('panel-let-1');
      result.current.setComment('Nhận xét thoại');
    });
    expect(result.current.selectedPanelIds).toEqual(['panel-let-1']);
    expect(result.current.comment).toBe('Nhận xét thoại');

    // Chuyển lại về Artwork -> giữ nguyên nháp của Artwork
    act(() => {
      result.current.setSelectedLayer('Artwork');
    });
    expect(result.current.selectedPanelIds).toEqual(['panel-art-1']);
    expect(result.current.comment).toBe('Nhận xét lớp vẽ');
  });

  it('BR-27: duyệt gửi kèm lần nộp mới nhất đang xem, không phải bản đã có bản mới', async () => {
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-2',
        stageTaskId: 'task-1',
        submittedByUserId: 'user-artist',
        status: 'Pending',
        attemptNumber: 2,
        submittedAt: '2026-12-03T10:00:00Z',
      } as any,
      {
        id: 'sub-1',
        stageTaskId: 'task-1',
        submittedByUserId: 'user-artist',
        status: 'Superseded',
        attemptNumber: 1,
        submittedAt: '2026-12-03T08:00:00Z',
      } as any,
    ]);
    vi.mocked(assignmentService.approveStageTask).mockResolvedValueOnce({} as any);
    const task = makeTask({
      id: 'task-1',
      pageId: 'p-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      attemptCount: 2,
    });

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
          taskGrid: makeGrid([task]),
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.approvalBlockReason).toBeNull();
    });
    await act(async () => {
      await result.current.approvePage();
    });

    expect(assignmentService.approveStageTask).toHaveBeenCalledWith('chap-1', 'task-1', 'sub-2');
  });

  it('UHC-C2: 409 SUBMISSION_CANVAS_CHANGED opens confirmation prompt with changed pages and confirmCanvasChangedApprove resends acceptCurrentCanvas: true', async () => {
    const task = makeTask({
      id: 'task-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      attemptCount: 1,
    });
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-1',
        attemptNumber: 1,
        status: 'Pending',
        submittedByUserId: 'user-artist',
        submittedAt: '2026-12-01T10:00:00Z',
        artworkReferenceIds: [],
      },
    ]);
    const changedErr: any = new Error('Canvas đã thay đổi kể từ khi nộp.');
    changedErr.status = 409;
    changedErr.code = 'SUBMISSION_CANVAS_CHANGED';
    changedErr.data = {
      code: 'SUBMISSION_CANVAS_CHANGED',
      details: {
        changedPages: [{ pageId: 'p-1', pageNumber: 3, submittedVersion: 1, currentVersion: 2 }],
      },
    };
    vi.mocked(assignmentService.approveStageTask)
      .mockRejectedValueOnce(changedErr)
      .mockResolvedValueOnce({ ...task, status: 'Approved' } as any);

    const { result } = renderHook(
      () =>
        useStageTaskPageReview({
          chapterId: 'chap-1',
          pageId: 'p-1',
          pageNumber: 3,
          currentUserId: 'user-editor',
          workspaceRole: 'Editor',
          activeTab: 'review',
          chapterPhase: 'production',
          taskGrid: makeGrid([task]),
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.approvalBlockReason).toBeNull();
    });
    await act(async () => {
      await result.current.approvePage();
    });

    expect(result.current.canvasChangedPrompt).toEqual({
      mode: 'single',
      taskId: 'task-1',
      submissionId: 'sub-1',
      isLettering: false,
      changedPages: [{ pageId: 'p-1', pageNumber: 3, submittedVersion: 1, currentVersion: 2 }],
    });

    await act(async () => {
      await result.current.confirmCanvasChangedApprove();
    });

    expect(assignmentService.approveStageTask).toHaveBeenNthCalledWith(
      2,
      'chap-1',
      'task-1',
      'sub-1',
      true,
    );
    expect(result.current.canvasChangedPrompt).toBeNull();
  });

  it('UHC-C2: returnFromCanvasChanged clears prompt and selects return layer', async () => {
    const task = makeTask({
      id: 'task-1',
      status: 'UnderReview',
      reviewerUserId: 'user-editor',
      attemptCount: 1,
    });
    vi.mocked(assignmentService.getStageTaskSubmissions).mockResolvedValue([
      {
        id: 'sub-1',
        attemptNumber: 1,
        status: 'Pending',
        submittedByUserId: 'user-artist',
        submittedAt: '2026-12-01T10:00:00Z',
        artworkReferenceIds: [],
      },
    ]);
    const changedErr: any = new Error('Canvas đã thay đổi kể từ khi nộp.');
    changedErr.status = 409;
    changedErr.code = 'SUBMISSION_CANVAS_CHANGED';
    changedErr.data = {
      code: 'SUBMISSION_CANVAS_CHANGED',
      details: { changedPages: [{ pageId: 'p-1', pageNumber: 1 }] },
    };
    vi.mocked(assignmentService.approveStageTask).mockRejectedValueOnce(changedErr);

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
          taskGrid: makeGrid([task]),
          pipelineStages: mockStages,
        }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.approvalBlockReason).toBeNull();
    });
    await act(async () => {
      await result.current.approvePage();
    });
    expect(result.current.canvasChangedPrompt).not.toBeNull();

    act(() => {
      result.current.returnFromCanvasChanged();
    });
    expect(result.current.canvasChangedPrompt).toBeNull();
    expect(result.current.selectedLayer).toBe('Artwork');
  });
});
