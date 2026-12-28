import { describe, it, expect, vi, beforeEach } from 'vitest';
import { assignmentService, extractError } from './assignment.service';
import axiosClient from '../api/axiosClient';

vi.mock('../api/axiosClient');

describe('assignmentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolveChangeRequest gọi POST /resolve để đánh dấu đã sửa', async () => {
    const mockCR = { id: 'cr-1', status: 'Resolved', resolutionNote: 'Đã tỉa lại nét' };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockCR });

    const result = await assignmentService.resolveChangeRequest('chap-1', 'cr-1', 'Đã tỉa lại nét');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/change-requests/cr-1/resolve', {
      note: 'Đã tỉa lại nét',
    });
    expect(result).toEqual(mockCR);
  });

  it('fetchChangeRequests gọi GET /change-requests và trả về danh sách', async () => {
    const mockCrs = [{ id: 'cr-1', status: 'Open', description: 'Sửa mắt' }];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockCrs });

    const result = await assignmentService.fetchChangeRequests('chap-1', { status: 'Open' });
    expect(axiosClient.get).toHaveBeenCalledWith('/chapters/chap-1/change-requests', {
      params: { status: 'Open' },
    });
    expect(result).toEqual(mockCrs);
  });

  it('fetchChangeRequests ném lỗi ra ngoài khi API thất bại', async () => {
    vi.mocked(axiosClient.get).mockRejectedValueOnce(new Error('500 Internal Server Error'));

    await expect(assignmentService.fetchChangeRequests('chap-1')).rejects.toThrow(
      '500 Internal Server Error',
    );
  });

  it('getChangeRequests bắt lỗi và trả về mảng rỗng khi API thất bại', async () => {
    vi.mocked(axiosClient.get).mockRejectedValueOnce(new Error('Network error'));

    const result = await assignmentService.getChangeRequests('chap-1');
    expect(result).toEqual([]);
  });

  it('extractError trích xuất lỗi ASP.NET ProblemDetails errors (Point c)', () => {
    const errorWithProblemDetails = {
      response: {
        status: 400,
        data: {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: {
            targetEntityId: [
              'The JSON value could not be converted to System.Nullable`1[System.Guid].',
            ],
          },
        },
      },
    };

    const msg = extractError(errorWithProblemDetails, 'Lỗi mặc định');
    expect(msg).toContain('The JSON value could not be converted to System.Nullable');
  });

  it('extractError trích xuất lỗi nghiệp vụ role không khớp (Point c)', () => {
    const errorRoleMismatch = {
      response: {
        status: 400,
        data: {
          error: "Stage 'Script' dành cho vai trò Writer, người nhận là Artist.",
        },
      },
    };

    const msg = extractError(errorRoleMismatch, 'Lỗi mặc định');
    expect(msg).toBe("Stage 'Script' dành cho vai trò Writer, người nhận là Artist.");
  });

  it('getVisualConsistencyReport gọi GET /visual-consistency-report với threshold', async () => {
    const mockReport = {
      chapterId: 'chap-1',
      threshold: 0.75,
      totalEvaluated: 4,
      passedCount: 3,
      deviationCount: 1,
      blockingDeviationCount: 0,
      deviations: [],
    };
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockReport });

    const result = await assignmentService.getVisualConsistencyReport('chap-1', 0.8);
    expect(axiosClient.get).toHaveBeenCalledWith('/chapters/chap-1/visual-consistency-report', {
      params: { threshold: 0.8 },
    });
    expect(result).toEqual(mockReport);
  });

  it('runVisualConsistencyCheck gọi POST /visual-consistency-check thành công', async () => {
    const mockReport = {
      chapterId: 'chap-1',
      threshold: 0.75,
      totalEvaluated: 2,
      passedCount: 1,
      deviationCount: 1,
      blockingDeviationCount: 1,
      deviations: [],
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockReport });

    const result = await assignmentService.runVisualConsistencyCheck('chap-1', 0.75);
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/visual-consistency-check', {
      threshold: 0.75,
    });
    expect(result).toEqual(mockReport);
  });
  it('extractError giữ nguyên thông báo nghiệp vụ của BE khi gặp 409 CONFLICT', () => {
    const err = {
      response: {
        status: 409,
        data: { code: 'CONFLICT', message: 'Dữ liệu phân công đã thay đổi' },
      },
    };
    const msg = extractError(err, 'Lỗi thao tác');
    expect(msg).toBe('Dữ liệu phân công đã thay đổi');
  });

  // ==========================================
  // Assignment Grid V3 (Lát cắt 1)
  // ==========================================
  it('getTaskGrid gọi GET /chapters/{id}/task-grid và trả về TaskGridDto', async () => {
    const mockGrid = {
      chapterId: 'chap-1',
      stages: [],
      pages: [{ id: 'p-1', pageNumber: 1 }],
      tasks: [],
      lots: [],
    };
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockGrid });

    const result = await assignmentService.getTaskGrid('chap-1');
    expect(axiosClient.get).toHaveBeenCalledWith('/chapters/chap-1/task-grid');
    expect(result).toEqual(mockGrid);
  });

  it('generateTaskGrid gọi POST /chapters/{id}/task-grid/generate', async () => {
    const mockRes = { created: 10, cancelled: 0, total: 10 };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockRes });

    const result = await assignmentService.generateTaskGrid('chap-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/generate');
    expect(result).toEqual(mockRes);
  });

  it('assignTaskGridLots gọi POST /chapters/{id}/task-grid/lots kèm dryRun', async () => {
    const mockRes = { dryRun: true, taskCount: 2, lots: [] };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockRes });

    const result = await assignmentService.assignTaskGridLots('chap-1', {
      lots: [{ pipelineStageId: 'stg-1', assigneeUserId: 'u-1', taskIds: ['t-1', 't-2'] }],
      dryRun: true,
    });
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/lots', {
      lots: [{ pipelineStageId: 'stg-1', assigneeUserId: 'u-1', taskIds: ['t-1', 't-2'] }],
      dryRun: true,
    });
    expect(result).toEqual(mockRes);
  });

  it('startStageTask, submitStageTasks và approveStageTask gọi đúng các route Lát cắt 1', async () => {
    const mockTask = { id: 't-1', pipelineStageId: 'stg-1', status: 'InProgress' };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockTask });
    await assignmentService.startStageTask('chap-1', 't-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/t-1/start');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: [{ ...mockTask, status: 'Submitted' }],
    });
    const submitted = await assignmentService.submitStageTasks('chap-1', ['t-1']);
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/submit', {
      taskIds: ['t-1'],
    });
    expect(submitted[0].status).toBe('Submitted');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { ...mockTask, status: 'Approved' },
    });
    const approved = await assignmentService.approveStageTask('chap-1', 't-1', 'sub-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/t-1/approve', {
      submissionId: 'sub-1',
    });
    expect(approved.status).toBe('Approved');

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { ...mockTask, status: 'Approved' },
    });
    await assignmentService.approveStageTask('chap-1', 't-1', 'sub-1', true);
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/t-1/approve', {
      submissionId: 'sub-1',
      acceptCurrentCanvas: true,
    });
  });

  // ==========================================
  // Assignment Grid V3 (Lát cắt 2 & 2b)
  // ==========================================
  it('requestStageTaskChanges gửi kèm vùng khoanh theo khung và lớp lỗi (REV-01)', async () => {
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { id: 't-1', status: 'ReworkRequired' },
    });
    const changes = [
      {
        description: 'Thoại tràn bóng',
        regionJson: '{"x":0,"y":0,"w":0.1,"h":0.1}',
        panelId: 'p-1',
        layer: 'Lettering' as const,
      },
    ];
    await assignmentService.requestStageTaskChanges(
      'chap-1',
      't-1',
      'Xem vùng khoanh',
      changes as any,
    );
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-1/request-changes',
      {
        comment: 'Xem vùng khoanh',
        changes,
      },
    );
  });

  it('requestStageTaskChanges (kèm comment), getStageTaskSubmissions, reopenStageTask, resolveStageTaskImpact và unassignStageTasks gọi đúng các route Lát cắt 2/2b', async () => {
    const mockTask = { id: 't-1', pipelineStageId: 'stg-1', status: 'ReworkRequired' };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockTask });
    const reqChanges = await assignmentService.requestStageTaskChanges(
      'chap-1',
      't-1',
      'Sửa lại bố cục khung 2',
    );
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-1/request-changes',
      { comment: 'Sửa lại bố cục khung 2' },
    );
    expect(reqChanges.status).toBe('ReworkRequired');

    const mockSubs = [
      {
        id: 'sub-1',
        attemptNumber: 1,
        status: 'Rejected',
        submittedByUserId: 'u-1',
        submittedAt: '2026-11-14T09:00:00Z',
        artworkReferenceIds: ['art-1'],
        decidedByUserId: 'u-editor',
        decidedAt: '2026-11-14T09:30:00Z',
        decisionComment: 'Sửa lại bố cục khung 2',
      },
    ];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockSubs });
    const subs = await assignmentService.getStageTaskSubmissions('chap-1', 't-1');
    expect(axiosClient.get).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-1/submissions',
    );
    expect(subs).toEqual(mockSubs);

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { task: mockTask, outdatedTaskIds: ['t-2'] },
    });
    const reopened = await assignmentService.reopenStageTask('chap-1', 't-1', 'Sửa nét');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/t-1/reopen', {
      reason: 'Sửa nét',
    });
    expect(reopened.outdatedTaskIds).toEqual(['t-2']);

    // TASK-16.13: vùng khoanh gửi kèm khi mở lại
    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { task: mockTask, outdatedTaskIds: [] },
    });
    const region = { x: 0.1, y: 0.2, w: 0.3, h: 0.25 };
    await assignmentService.reopenStageTask(
      'chap-1',
      't-1',
      'Tay lệch',
      ['p-1'],
      [{ panelId: 'p-1', layer: 'Artwork', comment: 'Tay lệch', region }],
    );
    expect(axiosClient.post).toHaveBeenLastCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-1/reopen',
      {
        reason: 'Tay lệch',
        panelIds: ['p-1'],
        items: [{ panelId: 'p-1', layer: 'Artwork', comment: 'Tay lệch', region }],
      },
    );

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: { ...mockTask, status: 'InProgress', isInputOutdated: false },
    });
    const resolved = await assignmentService.resolveStageTaskImpact('chap-1', 't-2', true);
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-2/resolve-impact',
      { keep: true },
    );
    expect(resolved.isInputOutdated).toBe(false);

    vi.mocked(axiosClient.post).mockResolvedValueOnce({
      data: [{ ...mockTask, status: 'Unassigned', assigneeUserId: null }],
    });
    const unassigned = await assignmentService.unassignStageTasks('chap-1', ['t-1']);
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/unassign', {
      taskIds: ['t-1'],
    });
    expect(unassigned[0].status).toBe('Unassigned');
  });

  // ==========================================
  // Assignment Grid V3 – Lát cắt 4 (Clean Cutover)
  // ==========================================
  it('getMyTaskLots và getTaskGridReviewQueue gọi đúng các route Lát cắt 4', async () => {
    const mockLots = [
      {
        id: 'lot-1',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Khởi đầu',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        stageOrder: 1,
        assignedRole: 'Artist',
        status: 'Active',
        isOverdue: false,
        tasks: [
          {
            id: 'cell-1',
            pageId: 'page-1',
            pageNumber: 1,
            status: 'InProgress',
            isStartable: true,
            isInputOutdated: false,
          },
        ],
      },
    ];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockLots });
    const lots = await assignmentService.getMyTaskLots('ws-1', {
      seriesId: 'se-1',
      includeCompleted: true,
    });
    expect(axiosClient.get).toHaveBeenCalledWith('/workspaces/ws-1/my-task-lots', {
      params: { seriesId: 'se-1', includeCompleted: true },
    });
    expect(lots).toEqual(mockLots);

    const mockQueue = [
      {
        taskId: 'cell-2',
        seriesId: 'se-1',
        seriesTitle: 'Đốm Lửa Trường Sinh',
        chapterId: 'chap-1',
        chapterNumber: 1,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-2',
        pageNumber: 2,
        status: 'Submitted',
        assigneeUserId: 'u-artist',
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:00:00Z',
      },
    ];
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockQueue });
    const queue = await assignmentService.getTaskGridReviewQueue('ws-1', { seriesId: 'se-1' });
    expect(axiosClient.get).toHaveBeenCalledWith('/workspaces/ws-1/task-grid/review-queue', {
      params: { seriesId: 'se-1' },
    });
    expect(queue).toEqual(mockQueue);
  });

  // ==========================================
  // Assignment Grid V3 – Review Locks, Withdraw, Reassign & Update Lot
  // ==========================================
  it('withdrawStageTask gọi POST /chapters/{id}/task-grid/tasks/{taskId}/withdraw không body và giữ nguyên lỗi 409/403 từ BE', async () => {
    const mockWithdrawn = {
      id: 't-1',
      pipelineStageId: 'stg-pencil',
      status: 'InProgress',
      attemptCount: 1,
      rowVersion: 4,
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockWithdrawn });

    const res = await assignmentService.withdrawStageTask('chap-1', 't-1');
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/tasks/t-1/withdraw');
    expect(res).toEqual(mockWithdrawn);

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error:
            'Editor đang mở duyệt ô này nên không rút được; nhờ Editor trả bài hoặc nhả khoá duyệt.',
          code: 'CONFLICT',
        },
      },
    });
    await expect(assignmentService.withdrawStageTask('chap-1', 't-1')).rejects.toMatchObject({
      message:
        'Editor đang mở duyệt ô này nên không rút được; nhờ Editor trả bài hoặc nhả khoá duyệt.',
      status: 409,
      code: 'CONFLICT',
    });
  });

  it('openStageTaskReview và releaseStageTaskReview gọi đúng POST open-review / release-review và giữ lỗi 403', async () => {
    const mockOpened = {
      id: 't-2',
      pipelineStageId: 'stg-ink',
      status: 'UnderReview',
      reviewerUserId: 'editor-1',
      rowVersion: 2,
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockOpened });
    const opened = await assignmentService.openStageTaskReview('chap-1', 't-2');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-2/open-review',
    );
    expect(opened).toEqual(mockOpened);

    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          error: 'Không được tự duyệt ô mình làm (BR-06).',
          code: 'FORBIDDEN',
        },
      },
    });
    await expect(assignmentService.openStageTaskReview('chap-1', 't-self')).rejects.toMatchObject({
      message: 'Không được tự duyệt ô mình làm (BR-06).',
      status: 403,
      code: 'FORBIDDEN',
    });

    const mockReleased = {
      id: 't-2',
      pipelineStageId: 'stg-ink',
      status: 'Submitted',
      reviewerUserId: null,
      rowVersion: 3,
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockReleased });
    const released = await assignmentService.releaseStageTaskReview('chap-1', 't-2');
    expect(axiosClient.post).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/tasks/t-2/release-review',
      undefined,
    );
    expect(released).toEqual(mockReleased);
  });

  it('assignTaskGridLots gửi reassign: true khi đổi người và updateStageTaskLot gọi PATCH lots/{lotId}', async () => {
    const mockReassignRes = {
      dryRun: false,
      taskCount: 1,
      lots: [
        {
          id: 'lot-new',
          pipelineStageId: 'stg-pencil',
          assigneeUserId: 'artist-2',
          assignedRole: 'Artist',
          status: 'Active',
          isOverdue: false,
          taskCount: 1,
          approvedCount: 0,
          rowVersion: 1,
        },
      ],
    };
    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockReassignRes });
    const reassignRes = await assignmentService.assignTaskGridLots('chap-1', {
      lots: [{ pipelineStageId: 'stg-pencil', assigneeUserId: 'artist-2', taskIds: ['t-1'] }],
      reassign: true,
    });
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/lots', {
      lots: [{ pipelineStageId: 'stg-pencil', assigneeUserId: 'artist-2', taskIds: ['t-1'] }],
      dryRun: false,
      reassign: true,
    });
    expect(reassignRes).toEqual(mockReassignRes);

    vi.mocked(axiosClient.post).mockResolvedValueOnce({ data: mockReassignRes });
    await assignmentService.assignTaskGridLots('chap-1', {
      lots: [{ pipelineStageId: 'stg-pencil', assigneeUserId: 'artist-2', taskIds: ['t-1'] }],
      reassign: true,
      confirmStartedWork: true,
      expectedRowVersions: { 't-1': 5 },
    });
    expect(axiosClient.post).toHaveBeenCalledWith('/chapters/chap-1/task-grid/lots', {
      lots: [{ pipelineStageId: 'stg-pencil', assigneeUserId: 'artist-2', taskIds: ['t-1'] }],
      dryRun: false,
      reassign: true,
      confirmStartedWork: true,
      expectedRowVersions: { 't-1': 5 },
    });

    const mockUpdatedLot = {
      id: 'lot-1',
      pipelineStageId: 'stg-pencil',
      assigneeUserId: 'artist-1',
      assignedRole: 'Artist',
      brief: 'Gia hạn thêm 2 ngày',
      dueDate: '2026-11-25T23:59:59.000Z',
      status: 'Active',
      isOverdue: false,
      taskCount: 2,
      approvedCount: 0,
      rowVersion: 2,
    };
    vi.mocked(axiosClient.patch).mockResolvedValueOnce({ data: mockUpdatedLot });
    const updatedLot = await assignmentService.updateStageTaskLot('chap-1', 'lot-1', {
      brief: 'Gia hạn thêm 2 ngày',
      dueDate: '2026-11-25T23:59:59.000Z',
      clearDueDate: false,
      expectedRowVersion: 1,
    });
    expect(axiosClient.patch).toHaveBeenCalledWith('/chapters/chap-1/task-grid/lots/lot-1', {
      brief: 'Gia hạn thêm 2 ngày',
      dueDate: '2026-11-25T23:59:59.000Z',
      clearDueDate: false,
      expectedRowVersion: 1, // BR-11: BE trả 409 nếu lô đã đổi
    });
    expect(updatedLot).toEqual(mockUpdatedLot);

    vi.mocked(axiosClient.patch).mockRejectedValueOnce({
      response: {
        status: 400,
        data: { error: 'Hạn mới phải ở tương lai.' },
      },
    });
    await expect(
      assignmentService.updateStageTaskLot('chap-1', 'lot-1', {
        dueDate: '2020-01-01T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      message: 'Hạn mới phải ở tương lai.',
      status: 400,
    });

    vi.mocked(axiosClient.patch).mockResolvedValueOnce({ data: mockUpdatedLot });
    await assignmentService.updateStageTaskLot('chap-1', 'lot-1', {
      dueDate: '2026-11-27T23:59:59.000Z',
      clearDueDate: false,
      expectedRowVersion: 2,
      shiftDownstream: true,
    });
    expect(axiosClient.patch).toHaveBeenCalledWith('/chapters/chap-1/task-grid/lots/lot-1', {
      brief: null,
      dueDate: '2026-11-27T23:59:59.000Z',
      clearDueDate: false,
      expectedRowVersion: 2,
      shiftDownstream: true,
    });

    const mockPreview = {
      downstream: [
        {
          lotId: 'lot-2',
          stageName: 'Ink',
          currentDue: '2026-11-28T23:59:59.000Z',
          availableDaysAfter: 1,
          squeezed: true,
          pages: [1, 2],
        },
      ],
      projectedFinish: '2026-12-05',
      passesRelease: true,
    };
    vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockPreview });
    const preview = await assignmentService.previewLotDueChange(
      'chap-1',
      'lot-1',
      '2026-11-27T23:59:59.000Z',
    );
    expect(axiosClient.get).toHaveBeenCalledWith(
      '/chapters/chap-1/task-grid/lots/lot-1/due-change-preview',
      { params: { newDueDate: '2026-11-27T23:59:59.000Z' } },
    );
    expect(preview).toEqual(mockPreview);
  });

  it('triageConsistencyFinding giữ status 409 và code CONFLICT khi xảy ra xung đột đồng thời (BR-11)', async () => {
    vi.mocked(axiosClient.post).mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          error:
            'Finding vừa được cập nhật bởi lượt kiểm khác hoặc người khác. Tải lại rồi quyết định lại.',
          code: 'CONFLICT',
        },
      },
    });

    await expect(
      assignmentService.triageConsistencyFinding('chap-1', 'f-1', 'Rejected', 'Không phải lỗi'),
    ).rejects.toMatchObject({
      message:
        'Finding vừa được cập nhật bởi lượt kiểm khác hoặc người khác. Tải lại rồi quyết định lại.',
      status: 409,
      code: 'CONFLICT',
    });
  });

  describe('fetchChangeRequests', () => {
    it('gọi đúng endpoint và trả về dữ liệu khi thành công', async () => {
      const mockCrs = [
        { id: 'cr-1', chapterId: 'chap-1', status: 'Open', description: 'Sửa mắt nhân vật' },
      ];
      vi.mocked(axiosClient.get).mockResolvedValueOnce({ data: mockCrs });

      const result = await assignmentService.fetchChangeRequests('chap-1', { status: 'Open' });
      expect(axiosClient.get).toHaveBeenCalledWith('/chapters/chap-1/change-requests', {
        params: { status: 'Open' },
      });
      expect(result).toEqual(mockCrs);
    });

    it('ném lỗi ra ngoài khi API gặp lỗi (không nuốt lỗi thành mảng rỗng)', async () => {
      const error = new Error('Network error 500');
      vi.mocked(axiosClient.get).mockRejectedValueOnce(error);

      await expect(assignmentService.fetchChangeRequests('chap-1')).rejects.toThrow(
        'Network error 500',
      );
    });
  });
});
