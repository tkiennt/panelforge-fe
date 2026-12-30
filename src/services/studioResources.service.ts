// src/services/studioResources.service.ts
// D12 (sửa 2026-12-09): kho tài nguyên của Producer. Dung lượng chia cho từng Studio; token AI mua một lần
// thì mọi Studio của chủ dùng chung, không chia.
import axiosClient from '../api/axiosClient';
import { translate } from '@/lib/i18n';
import { WalletApiError } from './wallet.service';
import { getServiceErrorMessage } from '@/lib/api-error';

export interface ResourceBudgetDto {
  total: number;
  allocated: number;
  remaining: number;
}

/** Kho token chung của chủ Studio: tổng đã mua, đã dùng (cả phần đang giữ cho lượt AI đang chạy), còn lại. */
export interface TokenPoolDto {
  total: number;
  used: number;
  remaining: number;
}

/** Phần dung lượng một Studio được chia. Quota 0 = không giới hạn (Studio tạo trước khi có kho). */
export interface StudioAllocationDto {
  workspaceId: string;
  name: string;
  storageQuotaBytes: number;
  usedStorageBytes: number;
  /** Token Studio này đã dùng từ kho chung. */
  usedTokens: number;
}

/** GET /api/workspaces/resources. `hasPool` false: Producer cũ, Studio mới nhận hạn mức mặc định như trước. */
export interface StudioResourcesDto {
  hasPool: boolean;
  storage: ResourceBudgetDto | null;
  tokens: TokenPoolDto | null;
  studios: StudioAllocationDto[];
  suggestedStorageBytes: number;
  /** null = Admin chưa mở bán tài nguyên. */
  pricePerGbVnd: number | null;
  pricePerMillionTokensVnd: number | null;
  /** OPS-43: số Studio được tạo theo gói mở Studio cao nhất đã có; null = không giới hạn. */
  maxStudios?: number | null;
}

export interface PurchaseStudioResourcesResponseDto {
  totalVnd: number;
  remainingBalanceVnd: number;
  orderCode: string;
  resources: StudioResourcesDto;
}

export const BYTES_PER_GB = 1024 ** 3;
export const TOKENS_PER_UNIT = 1_000_000;
export const STUDIO_RESOURCES_QUERY_KEY = ['studioResources'];
export const INSUFFICIENT_STUDIO_RESOURCES = 'INSUFFICIENT_STUDIO_RESOURCES';
/** OPS-43: đã tạo đủ số Studio của gói mở Studio cao nhất (409). */
export const STUDIO_LIMIT_REACHED = 'STUDIO_LIMIT_REACHED';

function toError(error: any, fallbackKey: string): WalletApiError {
  const data = error?.response?.data;
  return new WalletApiError(
    getServiceErrorMessage(error, translate(fallbackKey)),
    error?.response?.status,
    data?.code,
  );
}

const normalize = (data: any): StudioResourcesDto => ({
  hasPool: !!data?.hasPool,
  storage: data?.storage ?? null,
  tokens: data?.tokens ?? null,
  studios: data?.studios ?? [],
  suggestedStorageBytes: data?.suggestedStorageBytes ?? 0,
  pricePerGbVnd: data?.pricePerGbVnd ?? null,
  pricePerMillionTokensVnd: data?.pricePerMillionTokensVnd ?? null,
  maxStudios: data?.maxStudios ?? null,
});

export const studioResourcesService = {
  /** GET /api/workspaces/resources */
  getMine: async (): Promise<StudioResourcesDto> => {
    try {
      const { data } = await axiosClient.get('/workspaces/resources');
      return normalize(data);
    } catch (error) {
      throw toError(error, 'errors.services.studioResources.loadFailed');
    }
  },

  /** PUT /api/workspaces/{id}/resources — chỉ chủ Studio, chỉ dung lượng; 409 INSUFFICIENT_STUDIO_RESOURCES khi kho không đủ. */
  allocate: async (workspaceId: string, storageQuotaBytes: number): Promise<StudioResourcesDto> => {
    try {
      const { data } = await axiosClient.put(
        `/workspaces/${encodeURIComponent(workspaceId)}/resources`,
        { storageQuotaBytes },
      );
      return normalize(data);
    } catch (error) {
      throw toError(error, 'errors.services.studioResources.allocateFailed');
    }
  },

  /** POST /api/wallet/studio-resources — mua thêm bằng Ví; 409 PRICE_CHANGED khi Admin vừa đổi đơn giá. */
  purchase: async (params: {
    storageGb: number;
    tokenMillions: number;
    expectedTotalVnd: number;
  }): Promise<PurchaseStudioResourcesResponseDto> => {
    try {
      const { data } = await axiosClient.post('/wallet/studio-resources', params);
      return { ...data, resources: normalize(data?.resources) };
    } catch (error) {
      throw toError(error, 'errors.services.studioResources.purchaseFailed');
    }
  },
};
