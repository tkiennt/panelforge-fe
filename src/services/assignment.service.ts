import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import { workConflictText } from '@/lib/api-error';

import {
  ChangeRequestDto,
  ChangeRequestStatus,
  ChangeRequestItemRequest,
  ConsistencyCheckResultDto,
  ConsistencyFindingDto,
  ImageConsistencyResultDto,
  VisualDeviationDto,
  VisualConsistencyReportDto,
  StageTaskStatus,
  StageTaskLotStatus,
  TaskGridStageDto,
  TaskGridPageDto,
  StageTaskDto,
  StageTaskLotDto,
  TaskGridDto,
  GenerateStageTasksResultDto,
  StageTaskLotRequest,
  AssignStageTaskLotsRequest,
  AssignStageTaskLotsResultDto,
  AutoAssignPlanLotDto,
  AutoAssignPlanSkippedStageDto,
  AutoAssignPlanDto,
  UpdateStageTaskLotRequest,
  LotDueImpactDto,
  LotDueChangePreviewDto,
  SubmitStageTasksRequest,
  ApproveStageTasksRequest,
  UnassignStageTasksRequest,
  ReopenStageTaskRequest,
  ResolveStageTaskImpactRequest,
  ReopenStageTaskResultDto,
  RequestStageTaskChangesRequest,
  ReworkCandidatesDto,
  StageTaskChangeItemRequest,
  StageTaskSubmissionStatus,
  StageTaskSubmissionDto,
  AiMarkDto,
  SubmissionPanelDto,
  MyTaskCellDto,
  MyTaskLotDto,
  MyWorkStudioDto,
  TaskGridReviewItemDto,
  parseStageTaskPanelLayout,
  parseStageTaskCanvasVersions,
  pickLatestDecisionComment,
  resolveReworkDecisionComments,
  SeriesReviewStatsDto,
  SeriesActiveTaskDto,
} from '@/types';

export {
  parseStageTaskPanelLayout,
  parseStageTaskCanvasVersions,
  pickLatestDecisionComment,
  resolveReworkDecisionComments,
};

export type {
  StageTaskStatus,
  StageTaskLotStatus,
  TaskGridStageDto,
  TaskGridPageDto,
  StageTaskDto,
  StageTaskLotDto,
  TaskGridDto,
  GenerateStageTasksResultDto,
  StageTaskLotRequest,
  AssignStageTaskLotsRequest,
  AssignStageTaskLotsResultDto,
  AutoAssignPlanLotDto,
  AutoAssignPlanSkippedStageDto,
  AutoAssignPlanDto,
  UpdateStageTaskLotRequest,
  LotDueImpactDto,
  LotDueChangePreviewDto,
  SubmitStageTasksRequest,
  ApproveStageTasksRequest,
  UnassignStageTasksRequest,
  ReopenStageTaskRequest,
  ResolveStageTaskImpactRequest,
  ReopenStageTaskResultDto,
  RequestStageTaskChangesRequest,
  ReworkCandidatesDto,
  StageTaskSubmissionStatus,
  StageTaskSubmissionDto,
  AiMarkDto,
  SubmissionPanelDto,
  MyTaskCellDto,
  MyTaskLotDto,
  MyWorkStudioDto,
  TaskGridReviewItemDto,
  ChangeRequestDto,
  ChangeRequestStatus,
  ChangeRequestItemRequest,
  ConsistencyCheckResultDto,
  ConsistencyFindingDto,
  ImageConsistencyResultDto,
  VisualDeviationDto,
  VisualConsistencyReportDto,
};

export function extractError(error: any, defaultMsg: string): string {
  const data = error?.response?.data || error?.data;
  if (!data) return error?.message || defaultMsg;
  const workConflict = workConflictText(data);
  if (workConflict) return workConflict;

  if (error?.response?.status === 409 || data?.code === 'CONFLICT') {
    const detail = data?.message || data?.error || data?.detail;
    return detail || translate('errors.services.assignment.conflict');
  }

  if (typeof data === 'string' && data.trim()) return data;
  if (data.error && typeof data.error === 'string') return data.error;
  if (data.message && typeof data.message === 'string') return data.message;
  if (data.detail && typeof data.detail === 'string') return data.detail;

  // ASP.NET Core ModelState Validation / ProblemDetails
  if (data.errors && typeof data.errors === 'object') {
    const errorList: string[] = [];
    for (const key of Object.keys(data.errors)) {
      const fieldErrors = data.errors[key];
      if (Array.isArray(fieldErrors)) {
        errorList.push(...fieldErrors);
      } else if (typeof fieldErrors === 'string') {
        errorList.push(fieldErrors);
      }
    }
    if (errorList.length > 0) {
      return errorList.join('; ');
    }
  }

  if (data.title && typeof data.title === 'string') {
    return data.title;
  }

  return error?.message || defaultMsg;
}

export function extractBlockers<T = any>(error: any): T[] {
  const data = error?.response?.data || error?.data;
  if (Array.isArray(data?.blockers)) return data.blockers;
  if (Array.isArray(error?.blockers)) return error.blockers;
  return [];
}

export const assignmentService = {
  /**
   * Lấy danh sách yêu cầu sửa đổi ChangeRequests (GET /api/chapters/{chapterId}/change-requests)
   */
  getChangeRequests: async (
    chapterId: string,
    params?: {
      status?: ChangeRequestStatus;
      responsibleUserId?: string;
      stageTaskId?: string;
    },
  ): Promise<ChangeRequestDto[]> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/change-requests`, { params });
      return response.data || [];
    } catch (error: any) {
      console.warn('Không thể nạp danh sách ChangeRequest:', error);
      return [];
    }
  },

  /**
   * Lấy danh sách yêu cầu sửa đổi ChangeRequests không nuốt lỗi (để lỗi đi ra ngoài).
   */
  fetchChangeRequests: async (
    chapterId: string,
    params?: {
      status?: ChangeRequestStatus;
      responsibleUserId?: string;
    },
  ): Promise<ChangeRequestDto[]> => {
    const response = await axiosClient.get(`/chapters/${chapterId}/change-requests`, { params });
    return response.data || [];
  },

  /**
   * Đánh dấu đã sửa yêu cầu (POST /api/chapters/{chapterId}/change-requests/{changeRequestId}/resolve)
   * Chỉ người chịu trách nhiệm (assignee) mới có quyền gọi
   */
  resolveChangeRequest: async (
    chapterId: string,
    changeRequestId: string,
    note?: string,
  ): Promise<ChangeRequestDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/change-requests/${changeRequestId}/resolve`,
        note ? { note } : undefined,
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.resolveChangeRequestFailed')),
      );
    }
  },

  /**
   * Xác minh yêu cầu đã sửa xong (POST /api/chapters/{chapterId}/change-requests/{changeRequestId}/verify)
   * Editor hoặc Producer gọi; nhận comment tuỳ chọn (lý do xác minh đạt).
   */
  verifyChangeRequest: async (
    chapterId: string,
    changeRequestId: string,
    comment?: string,
  ): Promise<ChangeRequestDto> => {
    try {
      const response =
        comment !== undefined
          ? await axiosClient.post(
              `/chapters/${chapterId}/change-requests/${changeRequestId}/verify`,
              { comment },
            )
          : await axiosClient.post(
              `/chapters/${chapterId}/change-requests/${changeRequestId}/verify`,
            );
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.verifyChangeRequestFailed')),
      );
    }
  },

  /**
   * Mở lại yêu cầu sửa đổi (POST /api/chapters/{chapterId}/change-requests/{changeRequestId}/reopen)
   */
  reopenChangeRequest: async (
    chapterId: string,
    changeRequestId: string,
    comment: string,
  ): Promise<ChangeRequestDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/change-requests/${changeRequestId}/reopen`,
        { comment },
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.reopenChangeRequestFailed')),
      );
    }
  },

  /**
   * Từ chối yêu cầu sửa đổi (POST /api/chapters/{chapterId}/change-requests/{changeRequestId}/reject)
   */
  rejectChangeRequest: async (
    chapterId: string,
    changeRequestId: string,
    comment: string,
  ): Promise<ChangeRequestDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/change-requests/${changeRequestId}/reject`,
        { comment },
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.rejectChangeRequestFailed')),
      );
    }
  },

  /**
   * Bác phản đối, giữ yêu cầu sửa mở (POST /api/chapters/{chapterId}/change-requests/{changeRequestId}/keep)
   */
  keepChangeRequest: async (
    chapterId: string,
    changeRequestId: string,
    reason: string,
  ): Promise<ChangeRequestDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/change-requests/${changeRequestId}/keep`,
        { reason },
      );
      return response.data;
    } catch (error: unknown) {
      // Giữ status để màn duyệt xử lý riêng 409 (tải lại) và 403 (hiện lý do)
      const wrapped: Error & { status?: number; code?: string } = new Error(
        extractError(error, translate('errors.services.assignment.keepChangeRequestFailed')),
      );
      wrapped.status = (error as { response?: { status?: number } })?.response?.status;
      wrapped.code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
      throw wrapped;
    }
  },

  /**
   * B4 / BR-40: Người chịu trách nhiệm phản đối Change Request (POST /api/chapters/{chapterId}/change-requests/{changeRequestId}/object)
   */
  objectChangeRequest: async (
    chapterId: string,
    changeRequestId: string,
    reason: string,
  ): Promise<ChangeRequestDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/change-requests/${changeRequestId}/object`,
        { reason },
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(
          error,
          translate(
            'errors.services.assignment.objectChangeRequestFailed',
            'Không thể gửi phản đối yêu cầu sửa.',
          ),
        ),
      );
    }
  },

  /** CF3: chạy kiểm tra nhất quán bằng code cho chương (POST /api/chapters/{chapterId}/consistency-check) */
  runConsistencyCheck: async (chapterId: string): Promise<ConsistencyCheckResultDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/consistency-check`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.runConsistencyCheckFailed')),
      );
    }
  },

  /** CF3: như getConsistencyFindings nhưng để lỗi nổi lên (màn cần Alert + thử lại). */
  fetchConsistencyFindings: async (chapterId: string): Promise<ConsistencyFindingDto[]> => {
    const response = await axiosClient.get(`/chapters/${chapterId}/consistency-findings`);
    return response.data || [];
  },

  /** CF3: finding của chương (GET /api/chapters/{chapterId}/consistency-findings) */
  getConsistencyFindings: async (chapterId: string): Promise<ConsistencyFindingDto[]> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/consistency-findings`);
      return response.data || [];
    } catch (error: any) {
      console.warn('Không thể nạp kết quả kiểm tra nhất quán:', error);
      return [];
    }
  },

  /** CF3 (BR-21): phân loại finding; Rejected/Ignored/NeedsClarification yêu cầu note */
  triageConsistencyFinding: async (
    chapterId: string,
    findingId: string,
    decision: 'Confirmed' | 'Rejected' | 'Ignored' | 'NeedsClarification',
    note?: string,
  ): Promise<ConsistencyFindingDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/consistency-findings/${findingId}/triage`,
        { decision, note },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.triageFindingFailed')),
      );
      err.status = error?.response?.status;
      err.code =
        error?.response?.data?.code || (error?.response?.status === 409 ? 'CONFLICT' : undefined);
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** CF3 (V1.2): Lấy báo cáo nhất quán hình ảnh so với Character Sheet khóa (GET /api/chapters/{chapterId}/visual-consistency-report) */
  getVisualConsistencyReport: async (
    chapterId: string,
    threshold?: number,
  ): Promise<VisualConsistencyReportDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/visual-consistency-report`, {
        params: threshold !== undefined ? { threshold } : undefined,
      });
      return response.data;
    } catch (error: any) {
      console.warn('Không thể nạp báo cáo nhất quán hình ảnh:', error);
      throw new Error(
        extractError(error, translate('errors.services.assignment.getVisualReportFailed')),
      );
    }
  },

  /** CF3 (V1.2): Chạy kiểm tra nhất quán hình ảnh cho chương (POST /api/chapters/{chapterId}/visual-consistency-check) */
  runVisualConsistencyCheck: async (
    chapterId: string,
    threshold?: number,
  ): Promise<VisualConsistencyReportDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/visual-consistency-check`, {
        threshold,
      });
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.runVisualCheckFailed')),
      );
    }
  },

  /** TASK-420: Artist/Editor/Producer tự kiểm Vision cho một panel có ảnh riêng (POST /api/panels/{panelId}/check-image-consistency) */
  checkPanelImageConsistency: async (
    panelId: string,
    params?: { revisionRef?: string; threshold?: number },
  ): Promise<ImageConsistencyResultDto> => {
    try {
      const response = await axiosClient.post<ImageConsistencyResultDto>(
        `/panels/${panelId}/check-image-consistency`,
        undefined,
        { params },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.runVisualCheckFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      throw err;
    }
  },

  /** Tổng quan duyệt theo chương cho Editor (GET /api/series/{seriesId}/editor/review-stats) */
  getSeriesReviewStats: async (seriesId: string): Promise<SeriesReviewStatsDto> => {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/editor/review-stats`);
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.getSeriesReviewStatsFailed')),
      );
    }
  },

  // Assignment Grid V3 (StageTask × StageTaskLot)

  /** ART-06: gỡ cờ Check Balloon Fit của trang (POST /api/chapters/{chapterId}/task-grid/pages/{pageId}/balloon-check/ack) */
  acknowledgeBalloonCheck: async (
    chapterId: string,
    pageId: string,
    panelId?: string,
  ): Promise<{ cleared: number }> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/pages/${pageId}/balloon-check/ack`,
        { panelId: panelId ?? null },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('artist.deskView.balloonCheckAckError')),
      );
      err.status = error?.response?.status;
      throw err;
    }
  },

  /** Lấy lưới giao việc V3 của chương (GET /api/chapters/{chapterId}/task-grid) */
  getTaskGrid: async (chapterId: string): Promise<TaskGridDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/task-grid`);
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.getTaskGridFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Sinh / đồng bộ các ô StageTask cho chương (POST /api/chapters/{chapterId}/task-grid/generate) — chỉ Producer */
  generateTaskGrid: async (chapterId: string): Promise<GenerateStageTasksResultDto> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/task-grid/generate`);
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.generateTaskGridFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Lấy kế hoạch giao tự động các ô Unassigned trên lưới V3 (GET /api/chapters/{chapterId}/task-grid/auto-assign-plan) — chỉ xem trước, không ghi DB */
  getAutoAssignPlan: async (chapterId: string): Promise<AutoAssignPlanDto> => {
    try {
      const response = await axiosClient.get(`/chapters/${chapterId}/task-grid/auto-assign-plan`);
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.getAutoAssignPlanFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Giao việc theo lô trên lưới V3 (POST /api/chapters/{chapterId}/task-grid/lots) — chỉ Producer */
  assignTaskGridLots: async (
    chapterId: string,
    request: AssignStageTaskLotsRequest,
  ): Promise<AssignStageTaskLotsResultDto> => {
    try {
      const payload: AssignStageTaskLotsRequest = {
        lots: request.lots,
        dryRun: request.dryRun ?? false,
        ...(request.reassign !== undefined ? { reassign: request.reassign } : {}),
        ...(request.confirmStartedWork !== undefined
          ? { confirmStartedWork: request.confirmStartedWork }
          : {}),
        ...(request.expectedRowVersions !== undefined
          ? { expectedRowVersions: request.expectedRowVersions }
          : {}),
        ...(request.reason ? { reason: request.reason } : {}),
        ...(request.note ? { note: request.note } : {}),
        ...(request.takeover ? { takeover: request.takeover } : {}),
      };
      const response = await axiosClient.post(`/chapters/${chapterId}/task-grid/lots`, payload);
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.assignLotsFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Sửa brief / hạn hoàn thành của lô trên lưới V3 (PATCH /api/chapters/{chapterId}/task-grid/lots/{lotId}) — chỉ Producer */
  updateStageTaskLot: async (
    chapterId: string,
    lotId: string,
    request: UpdateStageTaskLotRequest,
  ): Promise<StageTaskLotDto> => {
    try {
      const response = await axiosClient.patch(`/chapters/${chapterId}/task-grid/lots/${lotId}`, {
        brief: request.brief ?? null,
        dueDate: request.dueDate ?? null,
        clearDueDate: request.clearDueDate ?? false,
        expectedRowVersion: request.expectedRowVersion ?? null,
        ...(request.shiftDownstream !== undefined
          ? { shiftDownstream: request.shiftDownstream }
          : {}),
      });
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.updateLotFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Plan 43 C3: xem trước ảnh hưởng các lô phía sau khi đổi hạn lô (GET /api/chapters/{chapterId}/task-grid/lots/{lotId}/due-change-preview) */
  previewLotDueChange: async (
    chapterId: string,
    lotId: string,
    newDueDate: string,
  ): Promise<LotDueChangePreviewDto> => {
    try {
      const response = await axiosClient.get<LotDueChangePreviewDto>(
        `/chapters/${chapterId}/task-grid/lots/${lotId}/due-change-preview`,
        { params: { newDueDate } },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.previewLotDueFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Bắt đầu một ô StageTask (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/start) */
  startStageTask: async (chapterId: string, taskId: string): Promise<StageTaskDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/start`,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.startStageTaskFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Nộp một hoặc nhiều ô StageTask (POST /api/chapters/{chapterId}/task-grid/tasks/submit) */
  submitStageTasks: async (chapterId: string, taskIds: string[]): Promise<StageTaskDto[]> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/task-grid/tasks/submit`, {
        taskIds,
      });
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.submitStageTasksFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Người giữ ô rút bài đã nộp khi ô còn Submitted (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/withdraw) */
  withdrawStageTask: async (chapterId: string, taskId: string): Promise<StageTaskDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/withdraw`,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.withdrawStageTaskFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Editor/Producer mở khoá duyệt một ô Submitted → UnderReview (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/open-review) */
  openStageTaskReview: async (chapterId: string, taskId: string): Promise<StageTaskDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/open-review`,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.openStageTaskReviewFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Người đang duyệt hoặc Producer nhả khoá duyệt UnderReview → Submitted (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/release-review) */
  releaseStageTaskReview: async (
    chapterId: string,
    taskId: string,
    reason?: string,
  ): Promise<StageTaskDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/release-review`,
        reason ? { reason } : undefined,
      );
      return response.data;
    } catch (error: any) {
      // Plan 43 A6 (C-08): BE trả 400 khi gỡ khoá của người khác mà thiếu lý do.
      const err: any = new Error(
        error?.response?.status === 400
          ? translate('errors.services.assignment.releaseReviewReasonRequired')
          : extractError(
              error,
              translate('errors.services.assignment.releaseStageTaskReviewFailed'),
            ),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Duyệt một ô StageTask (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/approve) — Editor/Producer khác người làm */
  /** `submissionId`: bắt buộc, lần nộp Editor đang xem; `acceptCurrentCanvas`: xác nhận duyệt bản canvas hiện tại nếu canvas đổi sau khi nộp (UHC-C2). */
  approveStageTask: async (
    chapterId: string,
    taskId: string,
    submissionId: string,
    acceptCurrentCanvas?: boolean,
  ): Promise<StageTaskDto> => {
    try {
      const payload: { submissionId: string; acceptCurrentCanvas?: boolean } = {
        submissionId,
        ...(acceptCurrentCanvas !== undefined ? { acceptCurrentCanvas } : {}),
      };
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/approve`,
        payload,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.approveStageTaskFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Q42: Editor đọc cả chương rồi xác nhận duyệt cấp chương (POST /api/chapters/{chapterId}/task-grid/chapter-review/confirm). */
  confirmChapterReview: async (chapterId: string): Promise<StageTaskDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/chapter-review/confirm`,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.confirmChapterReviewFailed')),
      );
      err.status = error?.response?.status;
      throw err;
    }
  },

  /** Duyệt nhiều ô StageTask một lần, tất cả hoặc không (POST /api/chapters/{chapterId}/task-grid/tasks/approve) — Editor/Producer */
  approveStageTasks: async (
    chapterId: string,
    taskIds: string[],
    submissionIds?: string[],
  ): Promise<StageTaskDto[]> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/task-grid/tasks/approve`, {
        taskIds,
        ...(submissionIds && submissionIds.length > 0 ? { submissionIds } : {}),
      });
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.approveStageTasksFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Danh sách bản AI đã cho qua bước không cổng của chương, chờ Editor xác nhận (GET /api/chapters/{chapterId}/task-grid/ai-marks, TASK-425.22). */
  getChapterAiMarks: async (chapterId: string): Promise<AiMarkDto[]> => {
    try {
      const response = await axiosClient.get<AiMarkDto[]>(
        `/chapters/${chapterId}/task-grid/ai-marks`,
      );
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.getAiMarksFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Xác nhận gộp các bản AI đã cho qua (POST /api/chapters/{chapterId}/task-grid/ai-marks/acknowledge, TASK-425.22) — Editor/Producer. */
  acknowledgeAiMarks: async (chapterId: string, submissionIds: string[]): Promise<string[]> => {
    try {
      const response = await axiosClient.post<string[]>(
        `/chapters/${chapterId}/task-grid/ai-marks/acknowledge`,
        { submissionIds },
      );
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.acknowledgeAiMarksFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Gỡ dấu tải AI theo từng panel khi duyệt (POST /api/chapters/{chapterId}/task-grid/ai-marks/clear-panels, TASK-425.28) — Editor/Producer. */
  clearPanelAiMarks: async (chapterId: string, assetReferenceIds: string[]): Promise<string[]> => {
    try {
      const response = await axiosClient.post<string[]>(
        `/chapters/${chapterId}/task-grid/ai-marks/clear-panels`,
        { assetReferenceIds },
      );
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(extractError(error, 'Không thể gỡ dấu AI cho panel đã chọn'));
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** UHC-08: người nộp ô đã rời chưa, gợi ý và danh sách người nhận sửa (GET .../rework-candidates?layer=). */
  getReworkCandidates: async (
    chapterId: string,
    taskId: string,
    layer: 'Artwork' | 'Lettering',
  ): Promise<ReworkCandidatesDto> => {
    try {
      const response = await axiosClient.get(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/rework-candidates`,
        { params: { layer } },
      );
      return response.data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.reworkCandidatesFailed')),
      );
    }
  },

  /** Yêu cầu sửa một ô StageTask kèm nhận xét bắt buộc (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/request-changes) — Editor/Producer khác người làm */
  requestStageTaskChanges: async (
    chapterId: string,
    taskId: string,
    commentOrRequest: string | RequestStageTaskChangesRequest,
    changes?: ChangeRequestItemRequest[],
  ): Promise<StageTaskDto> => {
    try {
      const payload: RequestStageTaskChangesRequest =
        typeof commentOrRequest === 'string'
          ? changes?.length
            ? { comment: commentOrRequest, changes }
            : { comment: commentOrRequest }
          : { ...commentOrRequest };

      // Q35 / BR-39: người duyệt phải tự chọn khung và nhận xét từng khung; không tự gắn cả trang.
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/request-changes`,
        payload,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.requestStageTaskChangesFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Lấy lịch sử lần nộp của một ô StageTask (GET /api/chapters/{chapterId}/task-grid/tasks/{taskId}/submissions) */
  getStageTaskSubmissions: async (
    chapterId: string,
    taskId: string,
  ): Promise<StageTaskSubmissionDto[]> => {
    try {
      const response = await axiosClient.get(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/submissions`,
      );
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.getStageTaskSubmissionsFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Mở lại một ô StageTask đã Approved (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/reopen) — Editor/Producer (REV-09) */
  reopenStageTask: async (
    chapterId: string,
    taskId: string,
    reason: string,
    panelIds?: string[] | null,
    items?: StageTaskChangeItemRequest[] | null,
  ): Promise<ReopenStageTaskResultDto> => {
    try {
      // TASK-16.13: vùng khoanh đi kèm thành yêu cầu sửa của ô được mở lại, người làm thấy lại đúng vùng đó
      const payload = {
        reason,
        ...(panelIds && panelIds.length > 0 ? { panelIds } : {}),
        ...(items && items.length > 0 ? { items } : {}),
      };
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/reopen`,
        payload,
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.reopenStageTaskFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** BR-27.1, TASK-74.1: Editor/Producer mở lại Pencil đã duyệt của một trang (POST .../task-grid/tasks/{taskId}/rollback-to-pencil) */
  rollbackToPencil: async (
    chapterId: string,
    taskId: string,
    reason: string,
  ): Promise<ReopenStageTaskResultDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/rollback-to-pencil`,
        { reason },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('artist.deskView.rollbackPencilError')),
      );
      err.status = error?.response?.status;
      throw err;
    }
  },

  /** Xử lý cờ lỗi thời trên ô StageTask (POST /api/chapters/{chapterId}/task-grid/tasks/{taskId}/resolve-impact) — chỉ Producer */
  resolveStageTaskImpact: async (
    chapterId: string,
    taskId: string,
    keep: boolean,
  ): Promise<StageTaskDto> => {
    try {
      const response = await axiosClient.post(
        `/chapters/${chapterId}/task-grid/tasks/${taskId}/resolve-impact`,
        { keep },
      );
      return response.data;
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.resolveStageTaskImpactFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Bỏ gán một hoặc nhiều ô StageTask (POST /api/chapters/{chapterId}/task-grid/tasks/unassign) — chỉ Producer */
  unassignStageTasks: async (chapterId: string, taskIds: string[]): Promise<StageTaskDto[]> => {
    try {
      const response = await axiosClient.post(`/chapters/${chapterId}/task-grid/tasks/unassign`, {
        taskIds,
      });
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.unassignStageTasksFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  // Assignment Grid V3 — Clean Cutover (Lát cắt 4)

  /** Lấy các lô công việc của người gọi xuyên chương (GET /api/workspaces/{workspaceId}/my-task-lots) */
  /** UIQ-11q: việc của tôi xuyên mọi Studio. */
  getMyWork: async (): Promise<MyWorkStudioDto[]> => {
    try {
      const response = await axiosClient.get('/me/work');
      return response.data || [];
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.assignment.getMyTaskLotsFailed')),
      );
    }
  },

  getMyTaskLots: async (
    workspaceId: string,
    params?: { seriesId?: string; includeCompleted?: boolean },
  ): Promise<MyTaskLotDto[]> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/my-task-lots`, {
        params,
      });
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.getMyTaskLotsFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** Lấy hàng đợi duyệt ô Lưới V3 trong Workspace (GET /api/workspaces/{workspaceId}/task-grid/review-queue) — Editor/Producer */
  getTaskGridReviewQueue: async (
    workspaceId: string,
    params?: { seriesId?: string },
  ): Promise<TaskGridReviewItemDto[]> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/task-grid/review-queue`, {
        params,
      });
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(error, translate('errors.services.assignment.getTaskGridReviewQueueFailed')),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },

  /** AG-16: Lấy các ô việc đang hoạt động trong series ở các chương InProduction (GET /api/series/{seriesId}/task-grid/active) — Producer/Editor */
  getSeriesActiveTasks: async (
    seriesId: string,
    options?: { includeApproved?: boolean },
  ): Promise<SeriesActiveTaskDto[]> => {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/task-grid/active`, {
        params: options?.includeApproved ? { includeApproved: true } : undefined,
      });
      return response.data || [];
    } catch (error: any) {
      const err: any = new Error(
        extractError(
          error,
          translate(
            'errors.services.assignment.getSeriesActiveTasksFailed',
            'Không thể tải danh sách việc đang làm.',
          ),
        ),
      );
      err.status = error?.response?.status;
      err.code = error?.response?.data?.code;
      err.data = error?.response?.data;
      throw err;
    }
  },
};
