// Hạn mức Studio (OPS-20..23): chính sách mặc định, yêu cầu tăng hạn mức, màn Tài nguyên của Admin.
import axiosClient from '../api/axiosClient';
import { getApiErrorMessage } from '@/lib/api-error';

export type QuotaResourceType = 'Storage' | 'AiTokens' | 'AiImages' | 'AiRequests';
export type QuotaIncreaseRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export interface QuotaPolicyDto {
  storageQuotaBytes: number;
  monthlyTokenQuota: number;
  monthlyImageQuota: number;
  /** Ngưỡng "Gần hết" (%) ở màn Tài nguyên, 1..99. */
  warningThresholdPercent: number;
  /** true khi Admin chưa lưu chính sách: đang dùng cấu hình server. */
  isFromSettings: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  /** OPS-24: số lượt gọi AI mỗi tháng / mỗi phút cấp cho Studio mới. */
  monthlyRequestQuota: number;
  requestsPerMinute: number;
}

export interface UpdateQuotaPolicyRequest {
  storageQuotaBytes: number;
  monthlyTokenQuota: number;
  monthlyImageQuota: number;
  warningThresholdPercent: number;
  monthlyRequestQuota: number;
  requestsPerMinute: number;
}

export interface QuotaIncreaseRequestDto {
  id: string;
  workspaceId: string;
  workspaceName: string;
  resourceType: QuotaResourceType;
  currentQuota: number;
  requestedQuota: number;
  reason: string;
  status: QuotaIncreaseRequestStatus;
  requestedByUserId: string;
  requestedByName: string;
  createdAt: string;
  reviewedByUserId: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  grantedQuota: number | null;
}

export interface SubmitQuotaIncreaseRequest {
  resourceType: QuotaResourceType;
  /** Mức mới muốn có (giá trị tuyệt đối). */
  requestedQuota: number;
  reason: string;
}

export type ResourceHealth = 'Ok' | 'NearLimit' | 'Exhausted';

/** quota 0 = không giới hạn (isUnlimited, percentUsed null). */
export interface UsageMeter {
  used: number;
  quota: number;
  isUnlimited: boolean;
  percentUsed: number | null;
}

export type TranslationMeterType = 'TranslationCharacters' | 'TranslationTokens';
/** Spec Q50: dịch chỉ qua Gemini/OpenAI của tuyến Dịch (bỏ Azure). */
export type TranslationProvider = 'Gemini' | 'OpenAI';

export interface TranslationMeterDto {
  used: number;
  reserved: number;
  quota: number | null;
  remaining: number | null;
  exhausted: boolean;
}

export interface TranslationProviderUsageDto {
  provider: TranslationProvider;
  meter: TranslationMeterType;
  used: number;
  reserved: number;
}

/** Một Studio ở màn Tài nguyên. aiTokens/aiImages null = Studio chưa có cấu hình AI. */
export interface AdminWorkspaceResourceDto {
  workspaceId: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  memberCount: number;
  seriesCount: number;
  createdAt: string;
  storage: UsageMeter;
  aiTokens: UsageMeter | null;
  aiImages: UsageMeter | null;
  /** Đầu tháng UTC kế tiếp, lúc bộ đếm AI về 0. */
  aiNextResetAt: string;
  pendingRequestCount: number;
  health: ResourceHealth;
  /** OPS-24: lượt gọi AI trong tháng; null = Studio chưa có cấu hình AI. */
  aiRequests: UsageMeter | null;
  /** Lượt gọi AI tối đa mỗi phút, 0 = không giới hạn; null = chưa có cấu hình AI. */
  requestsPerMinuteLimit: number | null;
  translationCharacters?: TranslationMeterDto | null;
  translationTokens?: TranslationMeterDto | null;
  translationNextResetAt?: string | null;
  translationProviderUsage?: TranslationProviderUsageDto[] | null;
  /** true: aiTokens là kho token chung của chủ Studio, không chỉnh được ở từng Studio. */
  sharedTokenPool?: boolean;
}

export interface AdminResourceOverviewDto {
  totalStudios: number;
  totalStorageUsedBytes: number;
  totalTokensUsedThisMonth: number;
  totalImagesThisMonth: number;
  nearLimitStudios: number;
  exhaustedStudios: number;
  pendingRequests: number;
  warningThresholdPercent: number;
  studios: AdminWorkspaceResourceDto[];
  totalRequestsThisMonth: number;
}

export interface AdminResourceSummaryDto {
  storageUsedBytes: number;
  storageEntitledBytes: number;
  tokensGranted: number;
  tokensUsedOrReserved: number;
  tokensRemaining: number;
}

/** null = giữ nguyên, 0 = không giới hạn. reason bắt buộc (ghi Nhật ký hệ thống). */
export interface UpdateWorkspaceResourcesRequest {
  storageQuotaBytes: number | null;
  monthlyTokenQuota: number | null;
  monthlyImageQuota: number | null;
  reason: string;
  monthlyRequestQuota?: number | null;
  requestsPerMinute?: number | null;
  monthlyTranslationCharacterQuota?: number;
  monthlyTranslationTokenQuota?: number;
}

export interface QuotaRequestFilter {
  status?: QuotaIncreaseRequestStatus;
  resourceType?: QuotaResourceType;
  search?: string;
}

/** OPS-22: báo cáo đối soát kho file. Không xoá file nào; applied = đã ghi dung lượng tính lại. */
export interface StorageReconcileWorkspaceDto {
  workspaceId: string;
  name: string;
  recordedBytes: number;
  /** Tổng file gốc còn được dùng (artwork, ảnh bìa, ảnh Bible). */
  computedBytes: number;
  orphanFiles: number;
  orphanBytes: number;
  /** Ảnh thu nhỏ và file xuất bản, không tính vào hạn mức. */
  derivedBytes: number;
  /** File DB còn trỏ tới nhưng kho không có. */
  missingFiles: number;
}

export interface StorageOrphanFileDto {
  key: string;
  sizeBytes: number;
  workspaceId: string | null;
  lastModifiedUtc: string;
}

/** Kết quả xoá file mồ côi: chỉ file cũ hơn minAgeDays của Studio đang hoạt động bị xoá. */
export interface DeleteOrphanFilesResultDto {
  deletedFiles: number;
  deletedBytes: number;
  skippedRecentFiles: number;
  skippedUnattributedFiles: number;
  skippedReferencedFiles: number;
  failedFiles: number;
  minAgeDays: number;
}

export interface StorageReconcileReportDto {
  scannedAt: string;
  applied: boolean;
  scannedFiles: number;
  scannedBytes: number;
  workspaces: StorageReconcileWorkspaceDto[];
  unattributedFiles: number;
  unattributedBytes: number;
  orphanSamples: StorageOrphanFileDto[];
  orphanSamplesTruncated: boolean;
}

const call = async <T>(request: () => Promise<{ data: T }>, fallbackKey: string): Promise<T> => {
  try {
    return (await request()).data;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, fallbackKey));
  }
};

export const quotaService = {
  // Producer
  getWorkspaceRequests: (workspaceId: string) =>
    call<QuotaIncreaseRequestDto[]>(
      () => axiosClient.get(`/workspaces/${workspaceId}/quota-requests`),
      'errors.services.quota.loadRequestsFailed',
    ),
  submitRequest: (workspaceId: string, body: SubmitQuotaIncreaseRequest) =>
    call<QuotaIncreaseRequestDto>(
      () => axiosClient.post(`/workspaces/${workspaceId}/quota-requests`, body),
      'errors.services.quota.submitFailed',
    ),

  // Admin
  getPolicy: () =>
    call<QuotaPolicyDto>(
      () => axiosClient.get('/Admin/quota-policy'),
      'errors.services.quota.loadPolicyFailed',
    ),
  updatePolicy: (body: UpdateQuotaPolicyRequest) =>
    call<QuotaPolicyDto>(
      () => axiosClient.put('/Admin/quota-policy', body),
      'errors.services.quota.savePolicyFailed',
    ),
  getRequests: (filter: QuotaRequestFilter = {}) =>
    call<QuotaIncreaseRequestDto[]>(
      () => axiosClient.get('/Admin/quota-requests', { params: filter }),
      'errors.services.quota.loadRequestsFailed',
    ),
  approveRequest: (id: string, grantedQuota: number | null, note: string | null) =>
    call<QuotaIncreaseRequestDto>(
      () => axiosClient.post(`/Admin/quota-requests/${id}/approve`, { grantedQuota, note }),
      'errors.services.quota.reviewFailed',
    ),
  rejectRequest: (id: string, note: string) =>
    call<QuotaIncreaseRequestDto>(
      () => axiosClient.post(`/Admin/quota-requests/${id}/reject`, { note }),
      'errors.services.quota.reviewFailed',
    ),
  getResources: () =>
    call<AdminResourceOverviewDto>(
      () => axiosClient.get('/Admin/resources'),
      'errors.services.quota.loadResourcesFailed',
    ),
  getResourceSummary: () =>
    call<AdminResourceSummaryDto>(
      () => axiosClient.get('/Admin/resources/summary'),
      'errors.services.quota.loadResourcesFailed',
    ),
  updateResources: (workspaceId: string, body: UpdateWorkspaceResourcesRequest) =>
    call<AdminWorkspaceResourceDto>(
      () => axiosClient.put(`/Admin/workspaces/${workspaceId}/resources`, body),
      'errors.services.quota.saveResourcesFailed',
    ),
  reconcileStorage: (apply: boolean) =>
    call<StorageReconcileReportDto>(
      () => axiosClient.post('/Admin/storage/reconcile', null, { params: { apply } }),
      'errors.services.quota.reconcileFailed',
    ),
  deleteOrphanFiles: () =>
    call<DeleteOrphanFilesResultDto>(
      () => axiosClient.post('/Admin/storage/orphans/delete'),
      'errors.services.quota.deleteOrphansFailed',
    ),
};

export const GB = 1024 * 1024 * 1024;

export function formatBytes(bytes: number, locale: string): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const n = bytes / Math.pow(1024, i);
  return `${n.toLocaleString(locale, { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`;
}
