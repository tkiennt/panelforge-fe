// src/services/workspace.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import { isPersonalWorkspace } from '@/types/workspace';
import type { MemberWorkReassignment } from './memberWork.service';

export interface CreateWorkspaceRequest {
  name: string;
  /** D12: dung lượng chia từ kho Producer; bỏ trống = hạn mức mặc định. Token AI dùng chung kho, không chia. */
  storageQuotaBytes?: number;
}

export interface UpdateWorkspaceRequest {
  name: string;
}

export interface WorkspaceMemberPreviewDto {
  userId: string;
  fullName: string;
  avatarUrl?: string | null;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  createdAt: string;
  isOwner: boolean;
  /** COL-01: `Personal` là không gian viết riêng, chủ là Writer. */
  kind?: 'Studio' | 'Personal';
  currentUserRole?: string | number | null;
  memberCount: number;
  pendingTasks?: number;
  coverUrl?: string | null;
  description?: string | null;
  memberPreviews?: WorkspaceMemberPreviewDto[] | null;
  seriesCount?: number;
  seriesPreviews?: any[] | null;
  lastActivityAt?: string | null;
  /** Plan 43 D4: múi giờ IANA, giờ gửi bản tin (0..23), bỏ cuối tuần khi tính hạn. */
  timeZone?: string;
  digestHour?: number;
  skipWeekends?: boolean;
}

export interface UsageMeterDto {
  used: number;
  quota: number;
  isUnlimited: boolean;
  percentUsed: number | null;
}

export interface WorkspaceUsageDto {
  workspaceId: string;
  storage: UsageMeterDto;
  aiTokens: UsageMeterDto | null;
  images: UsageMeterDto | null;
  activeSessions?: UsageMeterDto | null;
  activeMemberCount?: number | null;
  maxConcurrentSessionsPerUser?: number | null;
  /** OPS-24: lượt gọi AI trong tháng; null = chưa có cấu hình AI. */
  aiRequests?: UsageMeterDto | null;
  /** Lượt gọi AI tối đa mỗi phút, 0 = không giới hạn. */
  requestsPerMinuteLimit?: number | null;
  /** true: aiTokens là kho token chung của chủ Studio (D12 sửa 2026-12-09), không phải hạn mức riêng. */
  sharedTokenPool?: boolean;
}

export interface WorkspaceSessionDto {
  sessionId: string;
  userId: string;
  fullName: string;
  email: string;
  role: string;
  deviceName?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  sessionStartedAt: string;
  lastActiveAt: string;
  isCurrentSession: boolean;
}

export interface ChapterReaderStatsDto {
  chapterId: string;
  chapterNumber: number;
  title?: string | null;
  isPublished: boolean;
  views: number;
  uniqueReaders: number;
}

export interface SeriesReaderStatsDto {
  seriesId: string;
  title: string;
  views: number;
  uniqueReaders: number;
  chapters: ChapterReaderStatsDto[];
}

/** RDR-06 — khớp `ReadershipStatsDto` của Backend (GET /api/workspaces/{id}/readership-dashboard). */
export interface ReadershipStatsDto {
  views: number;
  uniqueReaders: number;
  /** Phiên đọc có gửi beacon — mẫu số của tỷ lệ đọc hết, thời gian đọc, Web/Mobile. */
  trackedSessions: number;
  completedReads: number;
  completionRate: number;
  avgReadingTimeSeconds: number;
  webSessions: number;
  mobileSessions: number;
  webShare: number;
  mobileShare: number;
  ratingAverage: number;
  ratingCount: number;
  unlocks: number;
  revenueVnd: number;
  /** Doanh thu (VNĐ) trên 1.000 lượt đọc. */
  rpm: number;
}

export interface ReadershipChapterDto {
  revenueByLanguage?: Record<string, number>;
  chapterId: string;
  chapterNumber: number;
  title?: string | null;
  isPublished: boolean;
  stats: ReadershipStatsDto;
}

export interface ReadershipSeriesDto {
  seriesId: string;
  title: string;
  stats: ReadershipStatsDto;
  chapters: ReadershipChapterDto[];
}

export interface ReadershipDashboardDto {
  from?: string | null;
  to?: string | null;
  language?: string | null;
  totals: ReadershipStatsDto;
  byLanguage: { language: string; stats: ReadershipStatsDto }[];
  series: ReadershipSeriesDto[];
}

export interface ReadershipDashboardParams {
  seriesId?: string;
  chapterId?: string;
  /** vi | en; bỏ trống = mọi ấn bản. */
  language?: string;
  from?: string;
  to?: string;
}

export interface WorkspaceReaderStatsDto {
  totalViews: number;
  totalUniqueReaders: number;
  series: SeriesReaderStatsDto[];
}

/** Khớp enum TimeseriesGranularity (BE GetReaderTimeseriesQuery). */
export type TimeseriesGranularity = 'Day' | 'Week' | 'Month';

export interface ReaderTimeseriesPointDto {
  /** Đầu kỳ (UTC, ISO); tuần bắt đầu thứ Hai. */
  periodStart: string;
  views: number;
  uniqueReaders: number;
  /** Luôn 0 ở endpoint Producer (doanh thu thuộc Publisher). */
  revenueVnd: number;
}

export interface ReaderTimeseriesDto {
  granularity: TimeseriesGranularity;
  from: string;
  to: string;
  points: ReaderTimeseriesPointDto[];
}

export interface ReaderTimeseriesParams {
  language?: string;
  /** ISO, bao gồm. */
  from: string;
  /** ISO, không bao gồm. */
  to: string;
  granularity: TimeseriesGranularity;
  seriesId?: string;
}

/** Plan 43 D4 — khớp `WorkspaceScheduleDto` (PUT /api/workspaces/{id}/schedule). */
export interface WorkspaceScheduleDto {
  timeZone: string;
  digestHour: number;
  skipWeekends: boolean;
}

/** Plan 43 D4 — khớp `StudioHolidayDto`; `date` dạng `yyyy-MM-dd`. */
export interface StudioHolidayDto {
  id: string;
  date: string;
  name: string;
}

export interface WorkspaceMemberDto {
  userId: string;
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  avatarUrl?: string | null;
  role: string | number;
  isOwner: boolean;
  joinedAt: string;
  isEmailConfirmed?: boolean;
  invitationEmailSent?: boolean;
  status?: 'Active' | 'Pending' | 'Rejected' | string;
}

export interface AddWorkspaceMemberRequest {
  email: string;
  role: string | number;
}

export interface UpdateMemberRoleRequest {
  newRole: string | number;
}

type ErrorResponse = { status?: number; data?: unknown };

// Đọc `response` theo hình dạng, không dựa vào cờ isAxiosError: lỗi giả lập trong
// test và lỗi được bọc lại vẫn mang `response` nhưng không có cờ đó.
function getErrorResponse(error: unknown): ErrorResponse | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined;
  const response = (error as { response?: unknown }).response;
  return typeof response === 'object' && response !== null
    ? (response as ErrorResponse)
    : undefined;
}

// Xử lý lỗi từ Axios
async function parseErrorResponse(error: unknown, defaultMsg: string): Promise<string> {
  const response = getErrorResponse(error);
  if (response) {
    const data = response.data as Record<string, unknown> | string | undefined;
    const status = response.status;
    if (typeof data === 'string' && data.trim()) return data;
    if (typeof data === 'object' && data !== null) {
      if (typeof data.message === 'string') return data.message;
      if (typeof data.error === 'string') return data.error;
      if (typeof data.detail === 'string') return data.detail;
    }

    if (status === 401) return translate('errors.services.workspace.unauthorized');
    if (status === 403) return translate('errors.services.workspace.forbidden');
    if (status === 404) return translate('errors.services.workspace.notFound');
    if (status === 409) return translate('errors.services.workspace.conflict');
  }
  return defaultMsg;
}

export const workspaceService = {
  createWorkspace: async (request: CreateWorkspaceRequest): Promise<WorkspaceDto> => {
    try {
      const response = await axiosClient.post('/Workspaces', request);
      return response.data;
    } catch (error: any) {
      const code = error?.response?.data?.code;
      if (code === 'INSUFFICIENT_STUDIO_RESOURCES' || code === 'STUDIO_LIMIT_REACHED') {
        throw Object.assign(new Error(error.response.data.message), { code });
      }
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.createFailed')),
      );
    }
  },

  /** COL-01: POST /api/workspaces/personal. 409 `PERSONAL_WORKSPACE_EXISTS` khi đã có. */
  createPersonalWorkspace: async (name?: string): Promise<WorkspaceDto> => {
    try {
      const response = await axiosClient.post<WorkspaceDto>('/workspaces/personal', { name });
      return response.data;
    } catch (error) {
      const err = new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.createFailed')),
      ) as Error & { code?: string };
      err.code = (getErrorResponse(error)?.data as { code?: string } | undefined)?.code;
      throw err;
    }
  },

  /** Tạo không gian viết riêng; đã có (409 `PERSONAL_WORKSPACE_EXISTS`) thì trả không gian cũ. */
  openPersonalWorkspace: async (): Promise<WorkspaceDto> => {
    try {
      return await workspaceService.createPersonalWorkspace();
    } catch (error) {
      if ((error as { code?: string }).code !== 'PERSONAL_WORKSPACE_EXISTS') throw error;
      const existing = (await workspaceService.getMyWorkspaces()).find(isPersonalWorkspace);
      if (!existing) throw error;
      return existing;
    }
  },

  fetchMyWorkspaces: async (): Promise<WorkspaceDto[]> => {
    // Luôn gọi API: phiên nằm ở cookie HttpOnly, localStorage 'user' có thể chưa kịp ghi lúc
    // App vừa khôi phục phiên (trước đây chặn ở đây làm danh sách Studio rỗng khi mới mở app).
    // 401 khi chưa đăng nhập không phát 'auth:unauthorized' (clearSession chỉ phát khi đã có phiên).
    const response = await axiosClient.get<WorkspaceDto[]>('/Workspaces');
    return response.data;
  },

  getMyWorkspaces: async (): Promise<WorkspaceDto[]> => {
    try {
      return await workspaceService.fetchMyWorkspaces();
    } catch (error) {
      console.warn('workspaceService.getMyWorkspaces error:', error);
      return [];
    }
  },

  getWorkspaceById: async (id: string): Promise<WorkspaceDto> => {
    try {
      const response = await axiosClient.get(`/Workspaces/${id}`);
      return response.data;
    } catch (error) {
      // Giữ mã HTTP: App phân biệt "bị gỡ quyền" (403/404) với mất mạng (TASK-98.12, N8)
      throw Object.assign(
        new Error(
          await parseErrorResponse(error, translate('errors.services.workspace.getByIdFailed')),
        ),
        { status: (error as { response?: { status?: number } })?.response?.status },
      );
    }
  },

  updateWorkspace: async (id: string, request: UpdateWorkspaceRequest): Promise<WorkspaceDto> => {
    try {
      const response = await axiosClient.put(`/Workspaces/${id}`, request);
      return response.data;
    } catch (error: unknown) {
      const message = await parseErrorResponse(
        error,
        translate('errors.services.workspace.updateFailed'),
      );
      const err = new Error(message) as Error & { status?: number; code?: string };
      const response = getErrorResponse(error);
      err.status = response?.status;
      err.code = (response?.data as { code?: string } | undefined)?.code;
      throw err;
    }
  },

  deleteWorkspace: async (id: string): Promise<{ message: string }> => {
    try {
      const response = await axiosClient.delete(`/Workspaces/${id}`);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.deleteFailed')),
      );
    }
  },

  getMembers: async (id: string): Promise<WorkspaceMemberDto[]> => {
    try {
      const response = await axiosClient.get(`/Workspaces/${id}/members`);
      return response.data;
    } catch (error) {
      console.warn('workspaceService.getMembers error:', error);
      return [];
    }
  },

  addMember: async (
    id: string,
    request: AddWorkspaceMemberRequest,
  ): Promise<WorkspaceMemberDto> => {
    try {
      const response = await axiosClient.post(`/Workspaces/${id}/members`, request);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.addMemberFailed')),
      );
    }
  },

  resendInvitation: async (id: string, userId: string): Promise<void> => {
    try {
      await axiosClient.post(`/Workspaces/${id}/members/${userId}/resend-invitation`);
    } catch (error) {
      throw new Error(
        await parseErrorResponse(
          error,
          translate('errors.services.workspace.resendInvitationFailed'),
        ),
      );
    }
  },

  updateMemberRole: async (
    id: string,
    userId: string,
    request: UpdateMemberRoleRequest,
  ): Promise<WorkspaceMemberDto> => {
    try {
      const response = await axiosClient.put(`/Workspaces/${id}/members/${userId}`, request);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(
          error,
          translate('errors.services.workspace.updateMemberRoleFailed'),
        ),
      );
    }
  },

  /** UHC-07: reassignments giao việc dở trong cùng transaction; dòng không gửi về Chưa giao. */
  removeMember: async (
    id: string,
    userId: string,
    reassignments?: MemberWorkReassignment[],
  ): Promise<{ message: string; reassignedCount?: number; unassignedCount?: number }> => {
    try {
      const response = await axiosClient.delete(
        `/Workspaces/${id}/members/${userId}`,
        reassignments?.length ? { data: { reassignments } } : undefined,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.removeMemberFailed')),
      );
    }
  },

  acceptInvitation: async (workspaceId: string): Promise<WorkspaceMemberDto> => {
    try {
      const response = await axiosClient.post(`/Workspaces/${workspaceId}/accept-invitation`);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(
          error,
          translate('errors.services.workspace.acceptInvitationFailed'),
        ),
      );
    }
  },

  rejectInvitation: async (workspaceId: string): Promise<void> => {
    try {
      await axiosClient.post(`/Workspaces/${workspaceId}/reject-invitation`);
    } catch (error) {
      throw new Error(
        await parseErrorResponse(
          error,
          translate('errors.services.workspace.rejectInvitationFailed'),
        ),
      );
    }
  },

  getPendingInvitations: async (): Promise<
    Array<{
      workspaceId: string;
      workspaceName: string;
      ownerName: string;
      ownerEmail: string;
      role: string;
      invitedAt: string;
    }>
  > => {
    try {
      const response = await axiosClient.get('/Workspaces/pending-invitations');
      return response.data;
    } catch (error) {
      console.warn('workspaceService.getPendingInvitations error:', error);
      return [];
    }
  },

  getWorkspaceAuditLogs: async (
    workspaceId: string,
    params?: Record<string, any>,
  ): Promise<any> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/audit-logs`, { params });
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.getAuditLogsFailed')),
      );
    }
  },

  /**
   * Lấy mức dùng Storage và AI Tokens so với giới hạn (GET /api/workspaces/{id}/usage)
   */
  getWorkspaceUsage: async (workspaceId: string): Promise<WorkspaceUsageDto> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/usage`);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.getUsageFailed')),
      );
    }
  },

  /**
   * Lấy danh sách thiết bị và phiên làm việc đồng thời trong Studio (GET /api/workspaces/{id}/sessions)
   */
  getActiveSessions: async (workspaceId: string): Promise<WorkspaceSessionDto[]> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/sessions`);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.getSessionsFailed')),
      );
    }
  },

  /**
   * Thu hồi phiên làm việc của một thiết bị (DELETE /api/workspaces/{id}/sessions/{sessionId})
   */
  revokeSession: async (workspaceId: string, sessionId: string): Promise<void> => {
    try {
      await axiosClient.delete(`/workspaces/${workspaceId}/sessions/${sessionId}`);
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.revokeSessionFailed')),
      );
    }
  },

  /** PUT /api/workspaces/{id}/schedule (Owner/Producer, plan 43 D4). */
  updateSchedule: async (
    workspaceId: string,
    request: WorkspaceScheduleDto,
  ): Promise<WorkspaceScheduleDto> => {
    try {
      const response = await axiosClient.put(`/workspaces/${workspaceId}/schedule`, request);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.updateFailed')),
      );
    }
  },

  /** GET /api/workspaces/{id}/holidays (Owner/Producer), sắp theo ngày. */
  getHolidays: async (workspaceId: string): Promise<StudioHolidayDto[]> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/holidays`);
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.getHolidaysFailed')),
      );
    }
  },

  /** POST /api/workspaces/{id}/holidays; ngày đã có → 409. */
  addHoliday: async (
    workspaceId: string,
    request: { date: string; name?: string },
  ): Promise<StudioHolidayDto> => {
    try {
      const response = await axiosClient.post(`/workspaces/${workspaceId}/holidays`, request);
      return response.data;
    } catch (error) {
      const err = new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.updateFailed')),
      ) as Error & { status?: number };
      err.status = getErrorResponse(error)?.status;
      throw err;
    }
  },

  deleteHoliday: async (workspaceId: string, holidayId: string): Promise<void> => {
    try {
      await axiosClient.delete(`/workspaces/${workspaceId}/holidays/${holidayId}`);
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.updateFailed')),
      );
    }
  },

  /** POST /api/workspaces/{id}/holidays/fill-vietnam?year= — trả danh sách sau khi điền. */
  fillVietnamHolidays: async (workspaceId: string, year: number): Promise<StudioHolidayDto[]> => {
    try {
      const response = await axiosClient.post(
        `/workspaces/${workspaceId}/holidays/fill-vietnam`,
        null,
        { params: { year } },
      );
      return response.data;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.updateFailed')),
      );
    }
  },

  /** GET /api/workspaces/{id}/reader-stats/timeseries (Producer, BR-32) — lượt đọc theo ngày/tuần/tháng. */
  getReaderTimeseries: async (
    workspaceId: string,
    params: ReaderTimeseriesParams,
  ): Promise<ReaderTimeseriesDto> => {
    const response = await axiosClient.get<ReaderTimeseriesDto>(
      `/workspaces/${workspaceId}/reader-stats/timeseries`,
      { params },
    );
    return response.data;
  },

  /** GET /api/workspaces/{id}/readership-dashboard (Producer; Publisher, Admin chỉ xem) — Owner 360° Dashboard (RDR-06, BR-32). */
  getReadershipDashboard: async (
    workspaceId: string,
    params: ReadershipDashboardParams = {},
  ): Promise<ReadershipDashboardDto> => {
    const response = await axiosClient.get<ReadershipDashboardDto>(
      `/workspaces/${workspaceId}/readership-dashboard`,
      { params },
    );
    return response.data;
  },

  /**
   * Lấy số liệu lượt đọc & độc giả thực tế của Studio (GET /api/workspaces/{id}/reader-stats)
   */
  getReaderStats: async (workspaceId: string): Promise<WorkspaceReaderStatsDto> => {
    try {
      const response = await axiosClient.get(`/workspaces/${workspaceId}/reader-stats`);
      return response.data;
    } catch (error) {
      console.warn('workspaceService.getReaderStats error:', error);
      return { totalViews: 0, totalUniqueReaders: 0, series: [] };
    }
  },

  /**
   * Đặt ảnh bìa Studio (PUT /api/workspaces/{id}/cover, multipart/form-data)
   * Backend lưu lên Cloudflare R2 và cập nhật DB, trả về URL ảnh kèm version hash.
   */
  setWorkspaceCover: async (id: string, file: File): Promise<string | null> => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await axiosClient.put<{ value?: string | null }>(
        `/workspaces/${id}/cover`,
        formData,
        {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        },
      );
      return response.data?.value ?? null;
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.setCoverFailed')),
      );
    }
  },

  /**
   * Xóa ảnh bìa Studio, quay về ảnh mặc định (DELETE /api/workspaces/{id}/cover)
   */
  clearWorkspaceCover: async (id: string): Promise<void> => {
    try {
      await axiosClient.delete(`/workspaces/${id}/cover`);
    } catch (error) {
      throw new Error(
        await parseErrorResponse(error, translate('errors.services.workspace.clearCoverFailed')),
      );
    }
  },
};
