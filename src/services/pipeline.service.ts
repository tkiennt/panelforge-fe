// src/services/pipeline.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';

export type PipelineRole = 'Producer' | 'Writer' | 'Artist' | 'Letterer' | 'Editor';

/** Công cụ AI sinh ảnh Producer gắn cho từng bước trong pipeline (KE_HOACH_AI_SINH_ANH mục 4). */
export type AiImageTool = 'None' | 'TextToImage' | 'LineArt' | 'FlatColor';

export interface PipelineStageDto {
  id: string;
  name: string;
  slug: string;
  stageOrder: number; // 1..n
  /** Nhánh song song (BR-19): "A" = Ink → Color, "B" = Lettering, null = bước chung. */
  track?: string | null;
  colorCode?: string | null;
  allowedRole?: PipelineRole | null;
  isApprovalGate: boolean;
  isInitial: boolean;
  isTerminal: boolean;
  estimatedDurationDays?: number | null;
  isEnabled?: boolean;
  /** Công cụ AI sinh ảnh của bước (None = chỉ có ảnh tham khảo). */
  aiImageTool?: AiImageTool;
  /** Điểm ảnh của bước này đi vào bản phát hành cuối → góp vào cờ AI theo trang. */
  aiPixelsInFinal?: boolean;
}

export interface StageTransitionDto {
  id: string;
  fromStageId: string;
  toStageId: string;
  transitionName: string;
  requiredRole?: PipelineRole | null;
  requiresComment: boolean;
  isBackwardTransition: boolean;
}

export interface SeriesPipelineDto {
  id: string;
  seriesId: string;
  name: string;
  description?: string | null;
  stages: PipelineStageDto[];
  transitions: StageTransitionDto[];
  /** Các công cụ AI sinh ảnh đang bật và có thể gắn cho bước (bỏ qua None và các công cụ trong DisabledImageTools, TASK-425.21). */
  availableAiImageTools?: AiImageTool[] | null;
}

export interface PipelineTemplateStageDto {
  id: string;
  code: string;
  name: string;
  order: number;
  requiredRole?: string | null;
  gateType?: string | null;
  isRequired: boolean;
  configurationJson?: string | null;
}

export interface PipelineTemplateDto {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  isDefault: boolean;
  isActive: boolean;
  stages?: PipelineTemplateStageDto[];
  createdAt?: string;
  updatedAt?: string | null;
}

export interface AddPipelineStageRequest {
  name: string;
  slug?: string;
  position?: number | null; // 1-based, null = cuối
  colorCode?: string;
  allowedRole?: PipelineRole | null;
  isApprovalGate: boolean;
  estimatedDurationDays?: number | null;
  aiImageTool?: AiImageTool | null;
  aiPixelsInFinal?: boolean | null;
}

export interface UpdatePipelineStageRequest {
  name: string;
  colorCode?: string | null;
  allowedRole?: PipelineRole | null;
  isApprovalGate: boolean;
  estimatedDurationDays?: number | null;
  isEnabled?: boolean;
  /** null/undefined = giữ nguyên, "" = bỏ nhánh (bước chung), "A" | "B" = đặt nhánh song song. */
  track?: string | null;
  aiImageTool?: AiImageTool | null;
  aiPixelsInFinal?: boolean | null;
}

export interface ReorderPipelineStagesRequest {
  stageIds: string[];
}

function handlePipelineError(error: any, defaultError: string): never {
  const message = error.response?.data?.error || error.response?.data?.message || defaultError;
  const err: any = new Error(message);
  if (error.response?.status === 409 || error.response?.data?.code === 'CONFLICT') {
    err.code = 'CONFLICT';
  }
  err.status = error.response?.status;
  throw err;
}

export const pipelineService = {
  /**
   * Lấy cấu hình Pipeline của Series (GET /api/series/{seriesId}/pipeline)
   */
  getSeriesPipeline: async (seriesId: string): Promise<SeriesPipelineDto> => {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/pipeline`);
      return response.data;
    } catch (error) {
      handlePipelineError(error, translate('errors.services.pipeline.getFailed'));
    }
  },

  /**
   * Lấy danh sách công đoạn trong Pipeline của Series
   */
  getPipelineStages: async (seriesId: string): Promise<PipelineStageDto[]> => {
    try {
      const response = await axiosClient.get(`/series/${seriesId}/pipeline`);
      return response.data?.stages || [];
    } catch {
      return [];
    }
  },

  /**
   * Lấy danh sách công đoạn trong Pipeline mà không nuốt lỗi (strict mode cho ReadTab).
   */
  fetchPipelineStages: async (seriesId: string): Promise<PipelineStageDto[]> => {
    const response = await axiosClient.get(`/series/${seriesId}/pipeline`);
    return response.data?.stages || [];
  },

  /**
   * Thêm stage mới vào Pipeline (POST /api/series/{seriesId}/pipeline/stages)
   */
  addStage: async (seriesId: string, data: AddPipelineStageRequest): Promise<SeriesPipelineDto> => {
    try {
      const response = await axiosClient.post(`/series/${seriesId}/pipeline/stages`, data);
      return response.data;
    } catch (error) {
      handlePipelineError(error, translate('errors.services.pipeline.addStageFailed'));
    }
  },

  /**
   * Cập nhật stage (PUT /api/series/{seriesId}/pipeline/stages/{stageId})
   */
  updateStage: async (
    seriesId: string,
    stageId: string,
    data: UpdatePipelineStageRequest,
  ): Promise<SeriesPipelineDto> => {
    try {
      const response = await axiosClient.put(
        `/series/${seriesId}/pipeline/stages/${stageId}`,
        data,
      );
      return response.data;
    } catch (error) {
      handlePipelineError(error, translate('errors.services.pipeline.updateStageFailed'));
    }
  },

  /**
   * Đổi thứ tự các stage trong Pipeline (PUT /api/series/{seriesId}/pipeline/stages/order)
   */
  reorderStages: async (seriesId: string, stageIds: string[]): Promise<SeriesPipelineDto> => {
    try {
      const response = await axiosClient.put(`/series/${seriesId}/pipeline/stages/order`, {
        stageIds,
      });
      return response.data;
    } catch (error) {
      handlePipelineError(error, translate('errors.services.pipeline.reorderStagesFailed'));
    }
  },

  /**
   * Xóa stage khỏi Pipeline (DELETE /api/series/{seriesId}/pipeline/stages/{stageId})
   * Chú ý: Trả 409 CONFLICT nếu stage đang có Page/Panel hoặc Assignment chưa Approved
   */
  deleteStage: async (seriesId: string, stageId: string): Promise<SeriesPipelineDto> => {
    try {
      const response = await axiosClient.delete(`/series/${seriesId}/pipeline/stages/${stageId}`);
      return response.data;
    } catch (error) {
      handlePipelineError(error, translate('errors.services.pipeline.deleteStageFailed'));
    }
  },

  /**
   * Lấy danh sách PipelineTemplate đang hoạt động cho Producer (GET /api/pipeline-templates) (B1 / UC-03)
   */
  getActivePipelineTemplates: async (): Promise<PipelineTemplateDto[]> => {
    try {
      const response = await axiosClient.get(`/pipeline-templates`);
      return response.data;
    } catch (error) {
      handlePipelineError(error, translate('errors.services.pipeline.getTemplatesFailed'));
    }
  },
};
