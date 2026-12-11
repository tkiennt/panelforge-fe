// src/services/admin.service.ts
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';

export interface AdminUserItem {
  id: string;
  email: string;
  fullName: string | null;
  phoneNumber: string | null;
  role: string;
  canCreateStudio?: boolean;
  isActive: boolean;
  isEmailConfirmed: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  currentPlanName?: string | null;
  projectRoles?: { projectId: string; roles: string[] }[];
}

export interface AdminUsersResponse {
  total: number;
  page: number;
  pageSize: number;
  items: AdminUserItem[];
}

export interface AssignRoleRequest {
  userId: string;
  newRole: string | number;
}

export interface AssignRoleResponse {
  message: string;
  userId: string;
  newRole: string;
  canCreateStudio?: boolean;
}

export interface OperationsWeek {
  start: string;
  users: number;
  studios: number;
  retainedBytes: number;
  aiCalls: number;
  aiUnsuccessful: number;
  translationFailures: number;
  characters: number;
  tokens: number;
  emailsSent: number;
  emailsFailed: number;
}

export interface SystemStatsResponse {
  weeks?: OperationsWeek[];
  forecasts?: { workspaceId: string; name: string; daysLeft: number }[];
  planSales?: { name: string; purchases: number }[];
  totalUsers: number;
  admins: number;
  registeredUsers: number;
  totalWorkspaces: number;
  totalWorkspaceMembers: number;
  serverTimeUtc: string;
}

export interface CreateUserPayload {
  email: string;
  fullName: string;
  password: string;
  phoneNumber?: string;
  role: 'Admin' | 'User';
  isActive?: boolean;
}

export interface UpdateUserPayload {
  fullName: string;
  phoneNumber?: string;
  role: 'Admin' | 'User';
  isActive: boolean;
}

export interface AuditLogDto {
  id: string;
  workspaceId?: string | null;
  workspaceName?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  entityName: string;
  entityId: string;
  details?: string | null;
  changesJson?: string | null;
  ipAddress?: string | null;
  /** BE trả timestampUtc; createdAt giữ cho tương thích. */
  timestampUtc?: string;
  createdAt?: string;
}

export interface AuditLogsPagedResponse {
  totalCount: number;
  page: number;
  pageSize: number;
  items: AuditLogDto[];
}

export interface AuditLogFilterParams {
  hideSystemLogs?: boolean;
  workspaceId?: string;
  userId?: string;
  userEmail?: string;
  entityName?: string;
  entityId?: string;
  action?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface ExportResult {
  blob: Blob;
  fileName: string;
  rowCount: number;
  isTruncated: boolean;
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

export interface AiUsageFeatureSummary {
  feature: string;
  callCount: number;
  totalTokens: number;
}

export interface AiUsageReportItemDto {
  workspaceId: string;
  workspaceName: string;
  provider?: string | null;
  monthlyTokenQuota: number;
  usedTokensCurrentMonth: number;
  usagePercent: number;
  periodFrom: string;
  periodTo: string;
  callCount: number;
  succeededCount: number;
  failedCount: number;
  blockedCount: number;
  totalTokens: number;
  totalCostUsd: number;
  byFeature: AiUsageFeatureSummary[];
}

export interface AiUsageRecordDto {
  id: string;
  workspaceId: string;
  userId?: string | null;
  feature: string;
  provider: string;
  model?: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd?: number | null;
  status: 'Succeeded' | 'Failed' | 'QuotaExceeded' | 'ProviderUnavailable' | 'Disabled' | string;
  errorMessage?: string | null;
  durationMs?: number | null;
  occurredAtUtc: string;
}

export interface AiUsageRecordsFilterParams {
  workspaceId?: string;
  userId?: string;
  feature?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface AiUsageRecordsPagedResponse {
  totalCount: number;
  page: number;
  pageSize: number;
  items: AiUsageRecordDto[];
}

export interface WorkspaceSessionPolicyDto {
  workspaceId: string;
  sessionLifetimeMinutes: number | null;
  idleTimeoutMinutes: number | null;
  maxConcurrentSessions: number | null;
}

export interface UpdateWorkspaceSessionPolicyRequest {
  sessionLifetimeMinutes?: number | null;
  idleTimeoutMinutes?: number | null;
  maxConcurrentSessions?: number | null;
}

export type AiProviderType = 'Gemini' | 'OpenAI';

export type AiCapability = 'Text' | 'Image' | 'Translation';
export type AiKeyDataUse = 'Unknown' | 'FreeMayTrain' | 'PaidNoTraining';

/** Tuyến đang dùng một API (plan 24). API còn trong tuyến thì không tắt hay xoá được. */
export interface AiRouteUseDto {
  capability: AiCapability;
  isFallback: boolean;
}

export interface AiProviderCredentialDto {
  id: string;
  name: string;
  providerType: AiProviderType | string;
  keyHint: string;
  textModel: string;
  imageModel?: string | null;
  isEnabled: boolean;
  routeUses: AiRouteUseDto[];
  createdAt: string;
  updatedAt?: string | null;
  keyDecryptable?: boolean;
  /** TASK-425.33: loại gói & số ngày lưu log. */
  dataUse?: AiKeyDataUse;
  logRetentionDays?: number | null;
  /** TASK-425.34: model ảnh dự phòng cùng nhà cung cấp. */
  imageFallbackModel?: string | null;
}

/** Một API trong tuyến, không có key. Model là model chữ (Chữ, Dịch) hoặc model ảnh (Ảnh). */
export interface AiRouteApiDto {
  id: string;
  name: string;
  providerType: AiProviderType | string;
  model?: string | null;
  fallbackModel?: string | null;
  isEnabled: boolean;
  dataUse: AiKeyDataUse;
  logRetentionDays?: number | null;
}

/** Tuyến của một loại việc AI. primary null = chưa đặt, gọi AI loại này trả AI_NOT_CONFIGURED. */
export interface AiRouteDto {
  capability: AiCapability;
  primary: AiRouteApiDto | null;
  fallback: AiRouteApiDto | null;
  lastFallbackAt?: string | null;
  fallbackCount24h: number;
  /** xmin; gửi lại khi đổi tuyến, lệch thì BE trả 409. */
  version?: number | null;
  updatedAtUtc?: string | null;
  /** Admin tắt loại việc này cho mọi Studio mà vẫn giữ API. Tắt thì gọi AI loại này trả 403 AI_DISABLED. */
  isEnabled?: boolean;
}

export interface UpdateAiRouteRequest {
  primaryCredentialId: string;
  fallbackCredentialId: string | null;
  version: number | null;
}

/** Lỗi lưu tuyến; status 409 nghĩa là tuyến vừa bị Admin khác đổi. */
export class AiRouteSaveError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'AiRouteSaveError';
  }
}

export interface CreateAiProviderCredentialRequest {
  name: string;
  providerType: AiProviderType;
  apiKey: string;
  textModel: string;
  imageModel?: string | null;
  dataUse?: AiKeyDataUse;
  logRetentionDays?: number | null;
  imageFallbackModel?: string | null;
}

export interface UpdateAiProviderCredentialRequest {
  name: string;
  apiKey?: string | null;
  textModel: string;
  imageModel?: string | null;
  isEnabled: boolean;
  dataUse?: AiKeyDataUse | null;
  logRetentionDays?: number | null;
  imageFallbackModel?: string | null;
}

/** Cấu hình AI của Studio: hạn mức, từ cấm. API theo tuyến nền tảng, Studio chỉ xem `routes`. */
export interface WorkspaceAiConfigDto {
  id: string;
  workspaceId: string;
  monthlyTokenQuota: number;
  usedTokensCurrentMonth: number;
  lastResetAt?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  monthlyImageQuota: number;
  usedImagesCurrentMonth: number;
  /** Hạn mức ảnh AI mỗi ngày UTC (0 = không giới hạn, TASK-425.17). */
  dailyImageQuota?: number;
  usedImagesToday?: number;
  /** Đã dùng từ 80% hạn mức ảnh tháng hoặc ngày. */
  imageQuotaWarning?: boolean;
  /** TASK-425.32: danh sách từ cấm cho prompt sinh ảnh của Studio. */
  imageBlockedTerms?: string[] | null;
  /** Plan 24: tuyến Chữ, Ảnh, Dịch đang nhận dữ liệu của Studio (kèm khai báo dữ liệu từng API). */
  routes: AiRouteDto[];
}

export interface AdminWorkspaceDto {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  memberCount: number;
  seriesCount: number;
  createdAt: string;
}

export interface UpdateWorkspaceQuotaRequest {
  storageQuotaBytes: number;
}

function extractError(error: any, defaultMsg: string): string {
  const data = error.response?.data;
  if (data?.message) return data.message;
  if (data?.error) return data.error;
  if (error.response?.status === 401) return translate('errors.services.admin.unauthorized');
  if (error.response?.status === 403) return translate('errors.services.admin.forbidden');
  return defaultMsg;
}

/** Gói mở Studio (spec D11) cho Admin: giá hiện hành (null = chưa bán) và số lượt đã mua. */
/** D12: đơn giá tài nguyên Studio Admin bán cho Producer (null = chưa bán). */
export interface AdminStudioResourcePriceDto {
  pricePerGbVnd: number | null;
  pricePerMillionTokensVnd: number | null;
  changedAt: string | null;
  changedByName: string | null;
  minPriceVnd: number;
  maxPriceVnd: number;
}

/** OPS-43: gói mở Studio (có thể 0đ, kèm số Studio) hoặc gói mua thêm token AI + dung lượng. */
export type StudioPlanKind = 'OpenStudio' | 'TopUp';

/** Gói Studio (D13) cho màn Admin: cả gói đã ẩn, kèm số lượt mua (gồm lượt nhận gói Miễn phí). */
export interface AdminStudioPlanDto {
  id: string;
  kind: StudioPlanKind;
  /** Số Studio tối đa; chỉ gói mở Studio có, gói mua thêm là null. */
  maxStudios: number | null;
  name: string;
  description: string | null;
  priceVnd: number;
  storageBytes: number;
  aiTokens: number;
  isHighlighted: boolean;
  sortOrder: number;
  isActive: boolean;
  purchaseCount: number;
  updatedAt: string;
  changedByName: string | null;
}

export interface AdminStudioPlansDto {
  plans: AdminStudioPlanDto[];
  minPriceVnd: number;
  maxPriceVnd: number;
  nameMaxLength: number;
  descriptionMaxLength: number;
  maxStudiosLimit: number;
}

export interface SaveStudioPlanRequest {
  /** Chỉ dùng khi tạo; loại gói đã có không đổi được. */
  kind: StudioPlanKind;
  maxStudios: number | null;
  name: string;
  description: string | null;
  priceVnd: number;
  storageBytes: number;
  aiTokens: number;
  isHighlighted: boolean;
  sortOrder: number;
  isActive: boolean;
}

/**
 * Cấu hình SMTP gửi email hệ thống. API không bao giờ trả mật khẩu; `hasPassword` cho biết đã lưu chưa.
 * `isConfigured = false`: chưa lưu trong app, Backend dùng EmailConfiguration của appsettings / biến môi trường.
 */
export interface AdminEmailSettingsDto {
  isConfigured: boolean;
  smtpServer: string | null;
  smtpPort: number | null;
  senderName: string | null;
  senderEmail: string | null;
  hasPassword: boolean;
  changedAt: string | null;
  changedByName: string | null;
}

/**
 * Một loại email hệ thống. Bố cục và ô mã OTP (`hasCode`) do hệ thống dựng; Admin chỉ sửa chữ.
 * `isCustomized = false`: đang dùng nội dung mặc định.
 */
export interface AdminEmailTemplateDto {
  key: string;
  content: EmailTemplateContent;
  defaultContent: EmailTemplateContent;
  placeholders: string[];
  hasCode: boolean;
  isCustomized: boolean;
  changedAt: string | null;
  changedByName: string | null;
}

/** Phần chữ Admin sửa được của một email: chữ thường, xuống dòng bằng Enter, chèn biến dạng `{{name}}`. */
export interface EmailTemplateContent {
  subject: string;
  greeting: string;
  intro: string;
  note: string;
  signature: string;
}

/** Một phiên bản trong lịch sử cấu hình SMTP (append-only), không kèm mật khẩu. */
export interface AdminEmailSettingsVersionDto {
  id: string;
  smtpServer: string;
  smtpPort: number;
  senderName: string;
  senderEmail: string;
  changedAt: string;
  changedByName: string | null;
  isCurrent: boolean;
}

/** Mã lỗi gửi mail của Backend (EmailFailureReasons). */
export type EmailFailureReason =
  | 'NOT_CONFIGURED'
  | 'PASSWORD_UNREADABLE'
  | 'AUTH_FAILED'
  | 'CONNECTION_FAILED'
  | 'TLS_FAILED'
  | 'TIMEOUT'
  | 'SENDER_REJECTED'
  | 'RECIPIENT_REJECTED'
  | 'INVALID_ADDRESS'
  | 'SMTP_ERROR';

/** Loại thư hệ thống gửi (EmailMailTypes). */
export type EmailMailType =
  | 'VERIFICATION'
  | 'PASSWORD_RESET'
  | 'CHANGE_PASSWORD_OTP'
  | 'WORKSPACE_INVITATION'
  | 'WORKSPACE_ADDED'
  | 'TEST'
  | 'OTHER';

/** TanStack Query key gốc của nhật ký gửi email; gửi thử xong thì làm mới. */
export const EMAIL_LOGS_QUERY_KEY = ['adminEmailLogs'];

/** GET /api/admin/email-health — trạng thái gửi email cho thẻ cảnh báo trên Tổng quan Admin. */
export interface AdminEmailHealthDto {
  status: 'OK' | 'NOT_CONFIGURED' | 'LAST_SEND_FAILED';
  isConfigured: boolean;
  /** NOT_CONFIGURED | PASSWORD_UNREADABLE khi chưa gửi được. */
  problem: string | null;
  lastSentAt: string | null;
  lastSucceeded: boolean | null;
  lastFailureReason: EmailFailureReason | null;
  recentTotal: number;
  recentFailed: number;
  windowHours: number;
}

export const EMAIL_MAIL_TYPES: EmailMailType[] = [
  'VERIFICATION',
  'PASSWORD_RESET',
  'CHANGE_PASSWORD_OTP',
  'WORKSPACE_INVITATION',
  'WORKSPACE_ADDED',
  'TEST',
  'OTHER',
];

/** Gửi email thử thất bại: `detail` là thông báo gốc của máy chủ SMTP. */
export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    public readonly reason: EmailFailureReason,
    public readonly detail: string | null,
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
  }
}

export interface EmailDeliveryLogDto {
  id: string;
  createdAt: string;
  toEmail: string;
  mailType: EmailMailType;
  subject: string;
  succeeded: boolean;
  failureReason: EmailFailureReason | null;
  errorDetail: string | null;
  smtpServer: string | null;
  smtpPort: number | null;
}

export interface EmailDeliveryLogsPageDto {
  items: EmailDeliveryLogDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  failedLast24h: number;
}

export interface EmailLogsQuery {
  succeeded?: boolean;
  mailType?: EmailMailType;
  search?: string;
  /** ISO 8601 UTC, tính cả mốc này. */
  from?: string;
  /** ISO 8601 UTC, tính cả mốc này. */
  to?: string;
  page: number;
  pageSize: number;
}

/** `password` để trống = giữ mật khẩu đã lưu (bắt buộc ở lần lưu đầu). */
export interface UpdateEmailSettingsRequest {
  smtpServer: string;
  smtpPort: number;
  senderName: string;
  senderEmail: string;
  password: string | null;
}

export const adminService = {
  getAllUsers: async (page = 1, pageSize = 20): Promise<AdminUsersResponse> => {
    const currentRole = localStorage.getItem('userRole');
    if (
      currentRole &&
      currentRole.toUpperCase() !== 'ADMINISTRATOR' &&
      currentRole.toUpperCase() !== 'ADMIN'
    ) {
      return { total: 0, page, pageSize, items: [] };
    }

    try {
      const response = await axiosClient.get('/Admin/users', { params: { page, pageSize } });
      return response.data;
    } catch (error: any) {
      console.warn('adminService.getAllUsers error:', error.message);
      return { total: 0, page, pageSize, items: [] };
    }
  },

  assignProducer: async (request: AssignRoleRequest): Promise<AssignRoleResponse> => {
    try {
      const response = await axiosClient.post('/Admin/assign-producer', request);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.assignRoleFailed')));
    }
  },

  assignRole: async (request: AssignRoleRequest): Promise<AssignRoleResponse> => {
    try {
      const response = await axiosClient.post('/Admin/assign-role', request);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.assignRoleFailed')));
    }
  },

  createUser: async (payload: CreateUserPayload): Promise<AdminUserItem> => {
    try {
      const response = await axiosClient.post('/Admin/users', payload);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.createUserFailed')));
    }
  },

  updateUser: async (id: string, payload: UpdateUserPayload): Promise<AdminUserItem> => {
    try {
      const response = await axiosClient.put(`/Admin/users/${id}`, payload);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.updateUserFailed')));
    }
  },

  fetchSystemStats: async (range?: {
    start: string;
    end: string;
  }): Promise<SystemStatsResponse> => {
    const response = await axiosClient.get<SystemStatsResponse>('/Admin/system-stats', {
      params: range,
    });
    return response.data;
  },

  getSystemStats: async (): Promise<SystemStatsResponse> => {
    const currentRole = localStorage.getItem('userRole');
    if (
      currentRole &&
      currentRole.toUpperCase() !== 'ADMINISTRATOR' &&
      currentRole.toUpperCase() !== 'ADMIN'
    ) {
      return {
        totalUsers: 0,
        admins: 0,
        registeredUsers: 0,
        totalWorkspaces: 0,
        totalWorkspaceMembers: 0,
        serverTimeUtc: new Date().toISOString(),
      };
    }

    try {
      return await adminService.fetchSystemStats();
    } catch (error: any) {
      console.warn('adminService.getSystemStats error:', error.message);
      return {
        totalUsers: 0,
        admins: 0,
        registeredUsers: 0,
        totalWorkspaces: 0,
        totalWorkspaceMembers: 0,
        serverTimeUtc: new Date().toISOString(),
      };
    }
  },

  getAuditLogs: async (
    workspaceIdOrParams?: string | AuditLogFilterParams,
    action?: string,
    page = 1,
    pageSize = 30,
  ): Promise<AuditLogsPagedResponse> => {
    let params: AuditLogFilterParams = {};
    if (typeof workspaceIdOrParams === 'object' && workspaceIdOrParams !== null) {
      params = workspaceIdOrParams;
    } else {
      params = {
        workspaceId: typeof workspaceIdOrParams === 'string' ? workspaceIdOrParams : undefined,
        action,
        page,
        pageSize,
      };
    }

    try {
      const response = await axiosClient.get('/Admin/audit-logs', { params });
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.getAuditLogsFailed')));
    }
  },

  exportAuditLogs: async (params: AuditLogFilterParams = {}): Promise<ExportResult> => {
    try {
      const response = await axiosClient.get('/Admin/audit-logs/export', {
        params,
        responseType: 'blob',
      });

      const rowCountHeader = response.headers['x-export-row-count'];
      const truncatedHeader = response.headers['x-export-truncated'];
      const contentDisposition = response.headers['content-disposition'] || '';

      let fileName = 'audit-logs.csv';
      const match = contentDisposition.match(/filename\*?=['"]?(?:UTF-8'')?([^"';]+)['"]?/i);
      if (match && match[1]) {
        fileName = decodeURIComponent(match[1]);
      }

      return {
        blob: response.data,
        fileName,
        rowCount: rowCountHeader ? parseInt(rowCountHeader, 10) : 0,
        isTruncated: truncatedHeader === 'true',
      };
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.exportAuditLogsFailed')),
      );
    }
  },

  getAiUsage: async (
    params: { workspaceId?: string; from?: string; to?: string } = {},
  ): Promise<AiUsageReportItemDto[]> => {
    try {
      const response = await axiosClient.get('/Admin/ai-usage', { params });
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.getAiUsageFailed')));
    }
  },

  getAiUsageRecords: async (
    params: AiUsageRecordsFilterParams = {},
  ): Promise<AiUsageRecordsPagedResponse> => {
    try {
      const response = await axiosClient.get('/Admin/ai-usage/records', { params });
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.getAiUsageRecordsFailed')),
      );
    }
  },

  exportAiUsage: async (params: AiUsageRecordsFilterParams = {}): Promise<ExportResult> => {
    try {
      const response = await axiosClient.get('/Admin/ai-usage/export', {
        params,
        responseType: 'blob',
      });

      const rowCountHeader = response.headers['x-export-row-count'];
      const truncatedHeader = response.headers['x-export-truncated'];
      const contentDisposition = response.headers['content-disposition'] || '';

      let fileName = 'ai-usage-records.csv';
      const match = contentDisposition.match(/filename\*?=['"]?(?:UTF-8'')?([^"';]+)['"]?/i);
      if (match && match[1]) {
        fileName = decodeURIComponent(match[1]);
      }

      return {
        blob: response.data,
        fileName,
        rowCount: rowCountHeader ? parseInt(rowCountHeader, 10) : 0,
        isTruncated: truncatedHeader === 'true',
      };
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.exportAiUsageFailed')));
    }
  },

  getWorkspaceAiConfig: async (workspaceId: string): Promise<WorkspaceAiConfigDto> => {
    try {
      const response = await axiosClient.get(`/Admin/workspaces/${workspaceId}/ai-config`);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.getWorkspaceAiConfigFailed')),
      );
    }
  },

  getAiProviders: async (): Promise<AiProviderCredentialDto[]> => {
    try {
      const response = await axiosClient.get('/Admin/ai-providers');
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.getAiProvidersFailed')));
    }
  },

  createAiProvider: async (
    data: CreateAiProviderCredentialRequest,
  ): Promise<AiProviderCredentialDto> => {
    try {
      const response = await axiosClient.post('/Admin/ai-providers', data);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.createAiProviderFailed')),
      );
    }
  },

  updateAiProvider: async (
    id: string,
    data: UpdateAiProviderCredentialRequest,
  ): Promise<AiProviderCredentialDto> => {
    try {
      const response = await axiosClient.put(`/Admin/ai-providers/${id}`, data);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.updateAiProviderFailed')),
      );
    }
  },

  deleteAiProvider: async (id: string): Promise<void> => {
    try {
      await axiosClient.delete(`/Admin/ai-providers/${id}`);
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.deleteAiProviderFailed')),
      );
    }
  },

  testAiProvider: async (id: string): Promise<{ ok: boolean }> => {
    try {
      const response = await axiosClient.post(`/Admin/ai-providers/${id}/test`);
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.testAiProviderFailed')));
    }
  },

  /** GET /api/admin/ai-routes: ba tuyến Chữ, Ảnh, Dịch kèm số lần dùng API dự phòng 24 giờ. */
  getAiRoutes: async (): Promise<AiRouteDto[]> => {
    try {
      const response = await axiosClient.get<AiRouteDto[]>('/Admin/ai-routes');
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.getAiRoutesFailed')));
    }
  },

  /** PUT /api/admin/ai-routes/{capability}: 400 khi API không hợp lệ cho tuyến, 409 khi version cũ. */
  updateAiRoute: async (
    capability: AiCapability,
    data: UpdateAiRouteRequest,
  ): Promise<AiRouteDto> => {
    try {
      const response = await axiosClient.put<AiRouteDto>(`/Admin/ai-routes/${capability}`, data);
      return response.data;
    } catch (error: any) {
      throw new AiRouteSaveError(
        extractError(error, translate('errors.services.admin.updateAiRouteFailed')),
        error?.response?.status,
      );
    }
  },

  /** PUT /api/admin/ai-routes/{capability}/enabled: bật/tắt loại việc AI, giữ API đã chọn. 409 khi version cũ. */
  setAiRouteEnabled: async (
    capability: AiCapability,
    data: { isEnabled: boolean; version: number | null },
  ): Promise<AiRouteDto> => {
    try {
      const response = await axiosClient.put<AiRouteDto>(
        `/Admin/ai-routes/${capability}/enabled`,
        data,
      );
      return response.data;
    } catch (error: any) {
      throw new AiRouteSaveError(
        extractError(error, translate('errors.services.admin.updateAiRouteFailed')),
        error?.response?.status,
      );
    }
  },

  /** GET /api/workspaces/{id}/ai-config: Producer xem cấu hình AI Studio, từ cấm và tuyến đang dùng. */
  getProducerWorkspaceAiConfig: async (workspaceId: string): Promise<WorkspaceAiConfigDto> => {
    try {
      const response = await axiosClient.get<WorkspaceAiConfigDto>(
        `/workspaces/${workspaceId}/ai-config`,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.getWorkspaceAiConfigFailed')),
      );
    }
  },

  /** PUT /api/workspaces/{id}/ai-image-blocked-terms — Producer đặt danh sách từ cấm cho prompt sinh ảnh (TASK-425.32). */
  setWorkspaceAiImageBlockedTerms: async (
    workspaceId: string,
    terms: string[],
  ): Promise<string[]> => {
    try {
      const response = await axiosClient.put<string[]>(
        `/workspaces/${workspaceId}/ai-image-blocked-terms`,
        { terms },
      );
      return response.data || [];
    } catch (error) {
      throw new Error(extractError(error, 'Không thể lưu danh sách từ cấm cho prompt sinh ảnh.'));
    }
  },

  getWorkspaceSessionPolicy: async (workspaceId: string): Promise<WorkspaceSessionPolicyDto> => {
    try {
      const response = await axiosClient.get(`/Admin/workspaces/${workspaceId}/session-policy`);
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.getSessionPolicyFailed')),
      );
    }
  },

  updateWorkspaceSessionPolicy: async (
    workspaceId: string,
    data: UpdateWorkspaceSessionPolicyRequest,
  ): Promise<WorkspaceSessionPolicyDto> => {
    try {
      // Đảm bảo luôn gửi đủ 3 field (null nếu không đặt giới hạn) vì PUT thay thế toàn bộ policy
      const payload: UpdateWorkspaceSessionPolicyRequest = {
        sessionLifetimeMinutes: data.sessionLifetimeMinutes ?? null,
        idleTimeoutMinutes: data.idleTimeoutMinutes ?? null,
        maxConcurrentSessions: data.maxConcurrentSessions ?? null,
      };
      const response = await axiosClient.put(
        `/Admin/workspaces/${workspaceId}/session-policy`,
        payload,
      );
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.updateSessionPolicyFailed')),
      );
    }
  },

  /** GET /api/admin/studio-plans */
  getStudioPlans: async (): Promise<AdminStudioPlansDto> => {
    try {
      const { data } = await axiosClient.get('/admin/studio-plans');
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.studioPackageLoadFailed')),
      );
    }
  },

  /** POST /api/admin/studio-plans (id trống) hoặc PUT /api/admin/studio-plans/{id} — có audit. */
  saveStudioPlan: async (
    id: string | null,
    plan: SaveStudioPlanRequest,
  ): Promise<AdminStudioPlansDto> => {
    try {
      const { data } = id
        ? await axiosClient.put(`/admin/studio-plans/${encodeURIComponent(id)}`, plan)
        : await axiosClient.post('/admin/studio-plans', plan);
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.studioPackageSaveFailed')),
      );
    }
  },

  /** GET /api/admin/studio-resources/price */
  getStudioResourcePrice: async (): Promise<AdminStudioResourcePriceDto> => {
    try {
      const { data } = await axiosClient.get('/admin/studio-resources/price');
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.studioResourcePriceLoadFailed')),
      );
    }
  },

  /** PUT /api/admin/studio-resources/price — thêm một mức đơn giá mới (append-only, có audit). */
  setStudioResourcePrice: async (
    pricePerGbVnd: number,
    pricePerMillionTokensVnd: number,
  ): Promise<AdminStudioResourcePriceDto> => {
    try {
      const { data } = await axiosClient.put('/admin/studio-resources/price', {
        pricePerGbVnd,
        pricePerMillionTokensVnd,
      });
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.studioResourcePriceSaveFailed')),
      );
    }
  },

  getWorkspaces: async (): Promise<AdminWorkspaceDto[]> => {
    try {
      const response = await axiosClient.get('/Admin/workspaces');
      return response.data;
    } catch (error) {
      throw new Error(extractError(error, translate('errors.services.admin.getWorkspacesFailed')));
    }
  },

  updateWorkspaceQuota: async (
    workspaceId: string,
    storageQuotaBytes: number,
  ): Promise<AdminWorkspaceDto> => {
    try {
      const response = await axiosClient.put(`/Admin/workspaces/${workspaceId}/quota`, {
        storageQuotaBytes,
      });
      return response.data;
    } catch (error) {
      throw new Error(
        extractError(error, translate('errors.services.admin.updateWorkspaceQuotaFailed')),
      );
    }
  },
  /** GET /api/admin/email-settings */
  getEmailSettings: async (): Promise<AdminEmailSettingsDto> => {
    try {
      const { data } = await axiosClient.get('/admin/email-settings');
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailSettingsLoadFailed')),
      );
    }
  },

  /** PUT /api/admin/email-settings — thêm một bản cấu hình mới (append-only, có audit). */
  updateEmailSettings: async (
    request: UpdateEmailSettingsRequest,
  ): Promise<AdminEmailSettingsDto> => {
    try {
      const { data } = await axiosClient.put('/admin/email-settings', request);
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailSettingsSaveFailed')),
      );
    }
  },

  /**
   * POST /api/admin/email-settings/test — gửi email thử tới chính Admin.
   * 503 khi SMTP không gửi được: ném {@link EmailDeliveryError} kèm mã lý do và thông báo gốc của SMTP.
   */
  sendTestEmail: async (): Promise<{ sentTo: string }> => {
    try {
      const { data } = await axiosClient.post('/admin/email-settings/test');
      return data;
    } catch (error: any) {
      const message = extractError(error, translate('errors.services.admin.emailTestFailed'));
      const details = error.response?.data?.details;
      if (details?.reason) {
        throw new EmailDeliveryError(message, details.reason, details.detail ?? null);
      }
      throw new Error(message);
    }
  },

  /** GET /api/admin/email-logs — nhật ký gửi email, mới nhất trước. */
  getEmailLogs: async (params: EmailLogsQuery): Promise<EmailDeliveryLogsPageDto> => {
    try {
      const { data } = await axiosClient.get('/admin/email-logs', { params });
      return data;
    } catch (error: any) {
      throw new Error(extractError(error, translate('errors.services.admin.emailLogsLoadFailed')));
    }
  },

  /** GET /api/admin/email-health */
  getEmailHealth: async (): Promise<AdminEmailHealthDto> => {
    try {
      const { data } = await axiosClient.get('/admin/email-health');
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailHealthLoadFailed')),
      );
    }
  },

  /** GET /api/admin/email-settings/history — các phiên bản cấu hình SMTP, mới nhất trước. */
  getEmailSettingsHistory: async (): Promise<AdminEmailSettingsVersionDto[]> => {
    try {
      const { data } = await axiosClient.get('/admin/email-settings/history');
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailSettingsHistoryFailed')),
      );
    }
  },

  /** POST /api/admin/email-settings/history/{id}/restore — dùng lại phiên bản cũ (thêm bản mới, có audit). */
  restoreEmailSettings: async (versionId: string): Promise<AdminEmailSettingsDto> => {
    try {
      const { data } = await axiosClient.post(`/admin/email-settings/history/${versionId}/restore`);
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailSettingsRestoreFailed')),
      );
    }
  },

  /** GET /api/admin/email-templates — mẫu đang dùng của từng loại email hệ thống. */
  getEmailTemplates: async (): Promise<AdminEmailTemplateDto[]> => {
    try {
      const { data } = await axiosClient.get('/admin/email-templates');
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailTemplatesLoadFailed')),
      );
    }
  },

  /** PUT /api/admin/email-templates/{key} — lưu nội dung (append-only, có audit). */
  updateEmailTemplate: async (
    key: string,
    content: EmailTemplateContent,
  ): Promise<AdminEmailTemplateDto> => {
    try {
      const { data } = await axiosClient.put(
        `/admin/email-templates/${encodeURIComponent(key)}`,
        content,
      );
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailTemplateSaveFailed')),
      );
    }
  },

  /** POST /api/admin/email-templates/{key}/preview — email dựng từ nội dung đang soạn với dữ liệu mẫu (không lưu). */
  previewEmailTemplate: async (
    key: string,
    content: EmailTemplateContent,
  ): Promise<{ subject: string; bodyHtml: string }> => {
    try {
      const { data } = await axiosClient.post(
        `/admin/email-templates/${encodeURIComponent(key)}/preview`,
        content,
      );
      return data;
    } catch (error: any) {
      throw new Error(
        extractError(error, translate('errors.services.admin.emailTemplatePreviewFailed')),
      );
    }
  },

  /** POST /api/admin/email-templates/{key}/test — gửi nội dung đang soạn tới chính Admin; 503 khi SMTP lỗi. */
  sendTestEmailTemplate: async (
    key: string,
    content: EmailTemplateContent,
  ): Promise<{ sentTo: string }> => {
    try {
      const { data } = await axiosClient.post(
        `/admin/email-templates/${encodeURIComponent(key)}/test`,
        content,
      );
      return data;
    } catch (error: any) {
      throw new Error(extractError(error, translate('errors.services.admin.emailTestFailed')));
    }
  },

  getPlatformMonthlyRevenue: async (months = 12): Promise<PlatformMonthlyRevenueDto[]> => {
    const { data } = await axiosClient.get('/platform/payments/monthly', { params: { months } });
    return data;
  },

  exportPlatformPaymentsCsv: async (params: {
    type?: string;
    status?: string;
    search?: string;
    from?: string;
    to?: string;
  }): Promise<Blob> => {
    const { data } = await axiosClient.get('/platform/payments/export', {
      params,
      responseType: 'blob',
    });
    return data;
  },

  getPaymentExceptions: async (status?: string): Promise<PaymentExceptionDto[]> => {
    const { data } = await axiosClient.get('/admin/payment-exceptions', {
      params: status ? { status } : undefined,
    });
    return data;
  },

  resolvePaymentException: async (id: string, note?: string): Promise<{ message: string }> => {
    const { data } = await axiosClient.post(`/admin/payment-exceptions/${id}/resolve`, {
      note: note ?? null,
    });
    return data;
  },

  refundUserWallet: async (
    userId: string,
    body: {
      amountVnd: number;
      reason: string;
      referenceOrderCode?: string;
      paymentExceptionId?: string;
    },
  ): Promise<{ refundOrderCode: string; newBalanceVnd: number; message: string }> => {
    const { data } = await axiosClient.post(`/admin/users/${userId}/wallet-refund`, body);
    return data;
  },

  getAdminStudioRevenue: async (
    month?: string,
    ownerId?: string,
  ): Promise<AdminStudioRevenueResponseDto> => {
    const { data } = await axiosClient.get('/admin/studio-revenue', {
      params: { month: month || undefined, ownerId: ownerId || undefined },
    });
    return data;
  },

  exportAdminStudioRevenueCsv: async (month?: string, ownerId?: string): Promise<Blob> => {
    const { data } = await axiosClient.get('/admin/studio-revenue/export', {
      params: { month: month || undefined, ownerId: ownerId || undefined },
      responseType: 'blob',
    });
    return data;
  },

  getStorageUsage: async (): Promise<StorageUsageDto> => {
    const { data } = await axiosClient.get('/admin/storage/usage');
    return data;
  },

  refreshStorageUsage: async (): Promise<StorageUsageDto> => {
    const { data } = await axiosClient.post('/admin/storage/usage/refresh');
    return data;
  },

  getPaymentReconciliation: async (
    from?: string,
    to?: string,
  ): Promise<SepayReconciliationDayDto[]> => {
    const { data } = await axiosClient.get('/admin/payment-reconciliation', {
      params: { from: from || undefined, to: to || undefined },
    });
    return data;
  },

  runPaymentReconciliation: async (date?: string): Promise<SepayReconciliationDayDto> => {
    const { data } = await axiosClient.post('/admin/payment-reconciliation/run', null, {
      params: date ? { date } : undefined,
    });
    return data;
  },
};

export interface PlatformMonthlyRevenueDto {
  month: string;
  topupsVnd: number;
  packagesVnd: number;
  unlocksVnd: number;
  isCurrentMonth: boolean;
}

export interface PaymentExceptionDto {
  id: string;
  orderCode: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  amountVnd: number;
  reason:
    'PaidTwice' | 'AccountMismatch' | 'AmountTooLow' | 'ReaderDispute' | 'SePayMissingInSystem';
  providerReference: string;
  bankReferenceCode: string | null;
  bankAccountNo: string | null;
  details: string | null;
  status: 'Open' | 'Resolved';
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  refundOrderCode: string | null;
}

export interface AdminStudioRevenueRowDto {
  workspaceId: string;
  workspaceName: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  unlockCount: number;
  revenueVnd: number;
  byLanguage: { language: string; unlockCount: number; revenueVnd: number }[];
}

export interface AdminStudioRevenueResponseDto {
  month: string;
  totalUnlocks: number;
  totalRevenueVnd: number;
  studios: AdminStudioRevenueRowDto[];
}

export interface StorageUsageWorkspaceRowDto {
  workspaceId: string;
  workspaceName: string;
  r2Bytes: number;
  dbBytes: number;
  orphanBytes: number;
  diffBytes: number;
}

export interface StorageUsageDto {
  measuredAtUtc: string | null;
  totalBytes: number;
  objectCount: number;
  orphanBytes: number;
  unattributedBytes: number;
  lastError: string | null;
  isRefreshing: boolean;
  workspaces: StorageUsageWorkspaceRowDto[];
}

export interface SepayDiscrepancyDto {
  source: string;
  orderCode: string;
  bankReferenceCode: string | null;
  amountVnd: number;
  userId: string | null;
  note: string;
}

export interface SepayReconciliationDayDto {
  id: string;
  date: string;
  systemTotalVnd: number;
  sepayTotalVnd: number;
  differenceVnd: number;
  status: 'Matched' | 'Mismatch' | 'FetchError';
  errorMessage: string | null;
  checkedAtUtc: string;
  discrepancies: SepayDiscrepancyDto[];
}
