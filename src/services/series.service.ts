// src/services/series.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import type { MemberWorkReassignment, MemberWorkResultDto } from './memberWork.service';
import type { ChapterStatus } from './chapter.service';

// axiosClient mặc định Content-Type JSON → axios 1.x đổi FormData thành JSON (415). Upload file phải ghi rõ multipart (axios tự thêm boundary).
const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } };

export type SeriesImageKind = 'avatar' | 'banner';

/** Mức AI sinh ảnh Producer chọn cho từng Series (KE_HOACH_AI_SINH_ANH mục 5). */
export type AiImageLevel = 'Off' | 'SuggestOnly' | 'DraftPerStep';

export type SeriesColorMode = 'Monochrome' | 'FullColor' | 'ColorFirstPages';

/** Chế độ duyệt bài nộp có ảnh AI ở bước không cổng duyệt (TASK-425.22 / TASK-425.40). */
export type AiReviewMode = 'HoldForReview' | 'PassWithMark';

/** Loại gói dữ liệu của khoá API sinh ảnh (TASK-425.33). */
export type AiKeyDataUse = 'Unknown' | 'FreeMayTrain' | 'PaidNoTraining';

/** CTR-01 `GET /api/me/series`: ô của tôi theo 5 trạng thái (BE `MyCellCountsDto`). */
export interface MyCellCounts {
  done: number;
  pendingReview: number;
  inProgress: number;
  rework: number;
  notStarted: number;
  total: number;
}

/** CTR-01 (BE `MySeriesDto`): một series tôi tham gia, kèm vai của tôi trong series (D10). */
export interface MySeriesDto {
  workspaceId: string;
  workspaceName: string;
  seriesId: string;
  title: string;
  coverUrl: string | null;
  /** Chuỗi enum BE: Producer | Writer | Artist | Letterer | Editor. */
  myRole: string;
  isCompleted: boolean;
  chaptersInProduction: number;
  myCells: MyCellCounts;
  nextDueDate: string | null;
}

export type ReaderLayout = 'Paged' | 'VerticalScroll';

export interface SeriesDto {
  id: string;
  workspaceId: string;
  /** COL-04: `CoProduced` là Series Studio nhập từ nguyên tác của một Writer. */
  ownershipMode?: 'Studio' | 'CoProduced';
  sourceSeriesId?: string | null;
  /** COL-07: tên Writer nguyên tác, hiện "Nguyên tác: …". */
  originAuthorName?: string | null;
  /** COL-16: được sửa tên, mô tả, ảnh bìa (Producer; Writer ở không gian riêng hoặc nguyên tác). */
  canEditBasics?: boolean;
  /** Caller role supplied by the access-filtered workspace series list. */
  currentUserRole?: string | number | null;
  title: string;
  synopsis?: string | null;
  storyArc?: string | null;
  readingDirection: number | string;
  /** Kiểu hiển thị cho người đọc, tách khỏi hướng sản xuất (2026-12-09). */
  readerLayout?: ReaderLayout;
  pipelineDefinitionId?: string | null;
  genre: string;
  format: string;
  colorMode?: SeriesColorMode;
  colorFirstPageCount?: number | null;
  releaseScheduleJson?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  createdBy?: string | null;
  chaptersCount: number;
  /** Hướng đọc đã khoá (COL-19); BE tính vì Series nhập từ Writer khoá muộn hơn. */
  readingDirectionLocked?: boolean;
  /** `/api/series/{id}/cover?v=…` (cần Bearer → hiển thị qua AuthenticatedImage); null = chưa có bìa. */
  coverUrl?: string | null;
  /** Avatar vuông của Series (GET cần Bearer, dùng AuthenticatedImage); null = dùng fallback. */
  avatarUrl?: string | null;
  /** Banner ngang ~3:1 đầu Series Dashboard; null = dùng fallback. */
  bannerUrl?: string | null;
  /** Producer đánh dấu bộ truyện đã hoàn thành (Reader thấy "Hoàn thành"). */
  isCompleted?: boolean;
  /** BR-34: Ngôn ngữ gốc của bộ truyện (mặc định 'vi') */
  originalLanguage?: string;
  /** BR-34: Các ngôn ngữ phát hành (mặc định ['vi', 'en']) */
  releaseLanguages?: string[];
  allowSoloCreatorReview?: boolean;
  /** Mức AI sinh ảnh của Series (mặc định Off). */
  aiImageLevel?: AiImageLevel;
  /** Chế độ duyệt bài AI ở bước không cổng (mặc định HoldForReview). */
  aiReviewMode?: AiReviewMode;
  /** TASK-425.33: loại gói & số ngày lưu log của khoá sinh ảnh Studio đang dùng. */
  aiImageKeyDataUse?: AiKeyDataUse;
  aiImageKeyLogRetentionDays?: number | null;
  /** Plan 24: Administrator đã tắt sinh ảnh AI cho mọi Studio. */
  aiImageDisabledByAdmin?: boolean;
  /** TASK-425.34: model ảnh đã ghim cho Series (null = chưa ghim). */
  aiImageProvider?: string | null;
  aiImageModel?: string | null;
  aiImageFallbackModel?: string | null;
  /** Plan 28 AIU-11: Producer bật/tắt AI (viết, rút gọn, dịch, SFX) cho Series; BE mặc định true. */
  aiEnabled?: boolean;
  /** Giới hạn lượt AI vẽ cho mỗi trang ở mỗi công đoạn (1..50). */
  aiTriesPerPageStage?: number;
}

export interface SeriesDetailDto extends SeriesDto {
  bibleId?: string | null;
  chapters: Array<{
    id: string;
    chapterNumber: number;
    title?: string | null;
    targetReleaseDate?: string | null;
    versionVector: number;
    createdAt: string;
  }>;
}

export interface CreateSeriesRequest {
  title: string;
  format?: string;
  readingDirection?: number | string;
  readerLayout?: ReaderLayout;
  synopsis?: string | null;
  genre?: string;
  storyArc?: string;
  colorMode?: SeriesColorMode;
  colorFirstPageCount?: number;
  /** Q45: bật AI sinh ảnh ngay khi tạo (BE từ chối AI_DISABLED nếu Studio chưa bật AI). */
  aiImageLevel?: AiImageLevel;
}

export interface UpdateSeriesRequest {
  title: string;
  synopsis?: string | null;
  storyArc?: string;
  readingDirection: number | string;
  /** undefined = giữ nguyên kiểu hiển thị. */
  readerLayout?: ReaderLayout;
  genre?: string;
  format?: string;
  releaseScheduleJson?: string;
  /** null/undefined = giữ nguyên trạng thái hiện tại. */
  isCompleted?: boolean;
  allowSoloCreatorReview?: boolean;
  /** Mức AI sinh ảnh của Series (Off | SuggestOnly | DraftPerStep); null/undefined = giữ nguyên. */
  aiImageLevel?: AiImageLevel | null;
  /** Chế độ duyệt bài AI ở bước không cổng (HoldForReview | PassWithMark); null/undefined = giữ nguyên. */
  aiReviewMode?: AiReviewMode | null;
  /** TASK-425.34: true = bỏ ghim model ảnh của Series. */
  resetAiImageModelPin?: boolean;
  /** TASK-36: kiểu màu mới; undefined = giữ nguyên. ColorFirstPages cần colorFirstPageCount 1..100. */
  colorMode?: SeriesColorMode;
  colorFirstPageCount?: number;
  /** Plan 28 AIU-11: bật/tắt AI cho Series; undefined = giữ nguyên. */
  aiEnabled?: boolean;
  /** Giới hạn lượt AI vẽ mỗi trang ở mỗi công đoạn (1..50); null/undefined = giữ nguyên. */
  aiTriesPerPageStage?: number | null;
}

export const AI_TRIES_MIN = 1;
export const AI_TRIES_MAX = 50;
export const DEFAULT_AI_TRIES_PER_PAGE_STAGE = 5;

/** Kiểm tra và phân tích giới hạn lượt AI mỗi trang ở mỗi công đoạn (số nguyên 1..50). */
export function parseAiTriesPerPageStage(raw: string | number | undefined): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= AI_TRIES_MIN && raw <= AI_TRIES_MAX ? raw : null;
  }
  const trimmed = (raw ?? '').trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed >= AI_TRIES_MIN && parsed <= AI_TRIES_MAX
    ? parsed
    : null;
}

// Series Progress (UC-16)
export interface StageBreakdownDto {
  stageId: string;
  name: string;
  stageOrder: number;
  notStarted: number;
  inProgress: number;
  submitted: number;
  inReview: number;
  changesRequested: number;
  approved: number;
}

export interface ChapterProgressDto {
  chapterId: string;
  chapterNumber: number;
  title: string | null;
  status: ChapterStatus | string;
  targetReleaseDate: string | null;
  pageCount: number;
  panelCount: number;
  percentComplete: number;
  stages: StageBreakdownDto[];
  assignmentsByStatus: Record<string, number>;
  overdueAssignments: number;
  overdueChangeRequests?: number;
}

export interface WorkloadDto {
  userId: string;
  fullName: string;
  role: string;
  open: number;
  overdue: number;
  waitingReview: number;
  done: number;
}

export interface OverdueAssignmentDto {
  assignmentId: string;
  chapterId: string;
  assigneeUserId: string;
  assigneeName: string;
  status: string;
  dueDate: string;
  brief: string;
}

export interface OverdueChangeRequestDto {
  changeRequestId: string;
  assignmentId: string;
  chapterId: string;
  responsibleUserId: string;
  responsibleUserName: string;
  status: string;
  dueDate: string;
  description: string;
}

export interface BurndownPointDto {
  date: string;
  remaining: number;
  createdToday?: number;
  approvedToday?: number;
}

export interface SeriesProgressDto {
  seriesId: string;
  generatedAt: string;
  chapters: ChapterProgressDto[];
  workload: WorkloadDto[];
  overdue: OverdueAssignmentDto[];
  overdueChangeRequests?: OverdueChangeRequestDto[];
  burndown: BurndownPointDto[];
}

// Series Members (UC-04 / RBAC)
export interface SeriesMemberDto {
  id: string;
  seriesId: string;
  userId: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  studioRole?: string;
  seriesRole: string;
  joinedAt: string;
  status?: 'Active' | 'Pending' | 'Rejected' | string;
}

export interface SeriesCandidateDto {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  workspaceRole: string;
  isAlreadyMember: boolean;
  currentSeriesRole?: string | null;
}

export interface AddSeriesMemberRequest {
  userId: string;
  seriesRole: string;
}

export interface UpdateSeriesMemberRequest {
  seriesRole: string;
}

function extractError(err: any, defaultMsg: string): string {
  return err.response?.data?.error || err.response?.data?.message || defaultMsg;
}

/** Lỗi gọi API series còn giữ mã HTTP để màn hình phân biệt 403 (không có quyền) với lỗi khác. */
export class SeriesRequestError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
    this.name = 'SeriesRequestError';
  }
}

export const isForbiddenError = (error: unknown): boolean =>
  error instanceof SeriesRequestError && error.status === 403;

/** Không thử lại khi bị 403: quyền không đổi giữa các lần gọi. */
export const retryUnlessForbidden = (failureCount: number, error: unknown): boolean =>
  !isForbiddenError(error) && failureCount < 3;

export const seriesService = {
  /** GET /workspaces/{workspaceId}/series — ném lỗi khi thất bại (dùng cho ProducerStudioOverview) */
  async fetchSeriesList(workspaceId: string, search?: string): Promise<SeriesDto[]> {
    const res = await axiosClient.get(`/workspaces/${workspaceId}/series`, {
      params: search ? { search } : undefined,
    });
    return res.data;
  },

  /** CTR-01: series của tôi xuyên studio; `workspaceId` lọc một studio (ngoài phạm vi → 403). */
  async getMySeries(workspaceId?: string): Promise<MySeriesDto[]> {
    const res = await axiosClient.get('/me/series', {
      params: workspaceId ? { workspaceId } : undefined,
    });
    return res.data ?? [];
  },

  async getSeriesList(workspaceId: string, search?: string): Promise<SeriesDto[]> {
    try {
      const res = await axiosClient.get(`/workspaces/${workspaceId}/series`, {
        params: search ? { search } : undefined,
      });
      return res.data;
    } catch {
      return [];
    }
  },

  async getSeriesById(seriesId: string): Promise<SeriesDetailDto> {
    try {
      const res = await axiosClient.get(`/series/${seriesId}`);
      return res.data;
    } catch (err: any) {
      throw new SeriesRequestError(
        extractError(err, translate('errors.services.series.getByIdFailed')),
        err.response?.status,
      );
    }
  },

  /** PUT /api/series/{id}/cover (Producer) — trả coverUrl mới. */
  async setCover(seriesId: string, file: File): Promise<string | null> {
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await axiosClient.put(`/series/${seriesId}/cover`, form, MULTIPART);
      return res.data?.value ?? null;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.setCoverFailed')));
    }
  },

  /** PUT /api/series/{id}/{avatar|banner} (Producer, multipart file PNG/JPEG/WebP ≤ 5 MB) — trả URL mới. Lưu lên kho asset (R2). */
  async setSeriesImage(
    seriesId: string,
    kind: SeriesImageKind,
    file: File,
  ): Promise<string | null> {
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await axiosClient.put(`/series/${seriesId}/${kind}`, form, MULTIPART);
      return res.data?.value ?? null;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.setImageFailed')));
    }
  },

  /** PUT /api/series/{id}/{avatar|banner}/preset { presetId } — Backend lấy file mẫu có kiểm soát rồi lưu lên R2. */
  async setSeriesImagePreset(
    seriesId: string,
    kind: SeriesImageKind,
    presetId: string,
  ): Promise<string | null> {
    try {
      const res = await axiosClient.put(`/series/${seriesId}/${kind}/preset`, { presetId });
      return res.data?.value ?? null;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.setImagePresetFailed')));
    }
  },

  /** DELETE /api/series/{id}/{avatar|banner} — gỡ ảnh, FE về fallback (file cũ vẫn giữ trên kho). */
  async clearSeriesImage(seriesId: string, kind: SeriesImageKind): Promise<void> {
    try {
      await axiosClient.delete(`/series/${seriesId}/${kind}`);
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.clearImageFailed')));
    }
  },

  /** DELETE /api/series/{id}/cover (Producer). */
  async clearCover(seriesId: string): Promise<void> {
    try {
      await axiosClient.delete(`/series/${seriesId}/cover`);
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.clearCoverFailed')));
    }
  },

  async updateStoryArc(
    seriesId: string,
    storyArc: string | null,
  ): Promise<{ value: string | null }> {
    try {
      const res = await axiosClient.put(`/series/${seriesId}/story-arc`, { storyArc });
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.updateStoryArcFailed')));
    }
  },

  async getSeriesProgress(seriesId: string): Promise<SeriesProgressDto> {
    try {
      const res = await axiosClient.get(`/series/${seriesId}/progress`);
      return res.data;
    } catch (err: any) {
      throw new SeriesRequestError(
        extractError(err, translate('errors.services.series.getProgressFailed')),
        err?.response?.status,
      );
    }
  },

  async createSeries(workspaceId: string, data: CreateSeriesRequest): Promise<SeriesDto> {
    try {
      const res = await axiosClient.post(`/workspaces/${workspaceId}/series`, data);
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.createFailed')));
    }
  },

  async updateSeries(seriesId: string, data: UpdateSeriesRequest): Promise<SeriesDto> {
    try {
      const res = await axiosClient.put(`/series/${seriesId}`, data);
      return res.data;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.updateFailed')));
    }
  },

  async deleteSeries(seriesId: string): Promise<void> {
    try {
      await axiosClient.delete(`/series/${seriesId}`);
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.deleteFailed')));
    }
  },

  // Series Members APIs (UC-04 / RBAC)
  async getSeriesMembers(_workspaceId: string, seriesId: string): Promise<SeriesMemberDto[]> {
    if (!seriesId) return [];
    try {
      const res = await axiosClient.get(`/series/${seriesId}/members`);
      const list = res.data || [];
      return list.map((item: any) => {
        const rawRole = item.seriesRole ?? item.role ?? item.studioRole ?? 'Artist';
        const roleStr =
          typeof rawRole === 'number'
            ? ['Producer', 'Writer', 'Artist', 'Letterer', 'Editor', 'Publisher'][rawRole] ||
              'Artist'
            : String(rawRole || 'Artist');
        return {
          ...item,
          seriesRole: roleStr,
          role: roleStr,
          joinedAt: item.joinedAt || item.assignedAt || new Date().toISOString(),
        };
      });
    } catch (err: any) {
      if (err.response?.status === 404) return [];
      throw new Error(extractError(err, translate('errors.services.series.getMembersFailed')));
    }
  },

  async addSeriesMember(
    _workspaceId: string,
    seriesId: string,
    req: AddSeriesMemberRequest,
  ): Promise<SeriesMemberDto> {
    try {
      const res = await axiosClient.post(`/series/${seriesId}/members`, {
        userId: req.userId,
        role: req.seriesRole,
      });
      const item = res.data || {};
      const rawRole = item.seriesRole ?? item.role ?? req.seriesRole ?? 'Artist';
      const roleStr =
        typeof rawRole === 'number'
          ? ['Producer', 'Writer', 'Artist', 'Letterer', 'Editor', 'Publisher'][rawRole] || 'Artist'
          : String(rawRole || 'Artist');
      return {
        ...item,
        seriesRole: roleStr,
        role: roleStr,
        joinedAt: item.joinedAt || item.assignedAt || new Date().toISOString(),
      };
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.addMemberFailed')));
    }
  },

  async updateSeriesMember(
    _workspaceId: string,
    seriesId: string,
    userId: string,
    req: UpdateSeriesMemberRequest,
  ): Promise<SeriesMemberDto> {
    try {
      const res = await axiosClient.put(`/series/${seriesId}/members/${userId}`, {
        role: req.seriesRole,
      });
      const item = res.data || {};
      const rawRole = item.seriesRole ?? item.role ?? req.seriesRole ?? 'Artist';
      const roleStr =
        typeof rawRole === 'number'
          ? ['Producer', 'Writer', 'Artist', 'Letterer', 'Editor', 'Publisher'][rawRole] || 'Artist'
          : String(rawRole || 'Artist');
      return {
        ...item,
        seriesRole: roleStr,
        role: roleStr,
        joinedAt: item.joinedAt || item.assignedAt || new Date().toISOString(),
      };
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.updateMemberFailed')));
    }
  },

  /** UHC-07: reassignments giao việc dở trong cùng transaction; dòng không gửi về Chưa giao. */
  async removeSeriesMember(
    _workspaceId: string,
    seriesId: string,
    userId: string,
    reassignments?: MemberWorkReassignment[],
  ): Promise<MemberWorkResultDto | undefined> {
    try {
      const res = await axiosClient.delete(
        `/series/${seriesId}/members/${userId}`,
        reassignments?.length ? { data: { reassignments } } : undefined,
      );
      return res?.data || undefined;
    } catch (err: any) {
      throw new Error(extractError(err, translate('errors.services.series.removeMemberFailed')));
    }
  },

  async getSeriesCandidates(seriesId: string): Promise<SeriesCandidateDto[]> {
    if (!seriesId) return [];
    try {
      const res = await axiosClient.get(`/series/${seriesId}/members/candidates`);
      return res.data || [];
    } catch (err: any) {
      if (err.response?.status === 404) return [];
      throw new Error(extractError(err, translate('errors.services.series.getCandidatesFailed')));
    }
  },
};
