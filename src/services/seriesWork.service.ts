import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';

/** Plan 41: loại việc trong Series. Quyền trong Series tính từ việc đang giữ (BE `WorkType`, serialize dạng chuỗi). */
export const WORK_TYPES = ['Script', 'Artwork', 'Lettering', 'Translation', 'Review'] as const;
export type WorkType = (typeof WORK_TYPES)[number];

/** SWS-D4: đang giữ Vẽ/Chữ/Dịch thì không nhận Duyệt. SWS-D5/D15: đã duyệt ở Series hoặc chương thì bị khoá. */
export type WorkBlockedReason =
  'HOLDS_PRODUCTION_WORK' | 'REVIEWER_LOCKED' | 'REVIEWER_LOCKED_CHAPTER';

export interface AssignableMemberDto {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  heldWorkTypes: WorkType[];
  openTaskCount: number;
  isEligible: boolean;
  blockedReason: WorkBlockedReason | null;
}

export interface WorkSlotHolderDto {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  startedAt: string;
}

export interface WorkSlotDto {
  workType: WorkType;
  holders: WorkSlotHolderDto[];
}

/** Vai nghề của công đoạn / lô (`PipelineStage.AllowedRole`) sang loại việc; Producer, Publisher không có. */
export function workTypeOfRole(role?: string | number | null): WorkType | null {
  switch (String(role ?? '').toUpperCase()) {
    case 'WRITER':
      return 'Script';
    case 'ARTIST':
      return 'Artwork';
    case 'LETTERER':
      return 'Lettering';
    case 'EDITOR':
      return 'Review';
    default:
      return null;
  }
}

const ROLE_OF_WORK: Record<WorkType, string> = {
  Script: 'WRITER',
  Artwork: 'ARTIST',
  Lettering: 'LETTERER',
  Translation: 'LETTERER',
  Review: 'EDITOR',
};

/**
 * Vai trong Series của người gọi, cho các cổng route còn đọc vai (`RequireWorkspaceRole`): vai chính trước
 * (`currentUserRole`: Producer, hoặc vai ưu tiên BE chọn), rồi mỗi loại việc đang giữ một vai, để người kiêm
 * Kịch bản và Vẽ vào được cả hai bàn.
 */
export function seriesRolesOf(
  primary: string | null,
  workTypes?: readonly WorkType[] | null,
): { role: string | null; roles: string[] } {
  const roles = [
    ...new Set([...(primary ? [primary] : []), ...(workTypes ?? []).map((w) => ROLE_OF_WORK[w])]),
  ];
  return { role: roles[0] ?? null, roles };
}

/** Lý do chặn của 409 `WORK_CONFLICT`, đọc được từ lỗi axios hoặc lỗi service đã gói (`err.data`). */
export function workConflictReason(error: unknown): WorkBlockedReason | null {
  const e = error as {
    code?: unknown;
    data?: { code?: unknown; errorDetails?: { blockedReason?: unknown } };
    response?: { data?: { code?: unknown; errorDetails?: { blockedReason?: unknown } } };
  } | null;
  const data = e?.response?.data ?? e?.data;
  if (data?.code === 'REVIEWER_LOCKED_CHAPTER' || e?.code === 'REVIEWER_LOCKED_CHAPTER') {
    return 'REVIEWER_LOCKED_CHAPTER';
  }
  if (data?.code !== 'WORK_CONFLICT' && e?.code !== 'WORK_CONFLICT') return null;
  const reason = data?.errorDetails?.blockedReason;
  return reason === 'HOLDS_PRODUCTION_WORK' ||
    reason === 'REVIEWER_LOCKED' ||
    reason === 'REVIEWER_LOCKED_CHAPTER'
    ? reason
    : 'HOLDS_PRODUCTION_WORK';
}

const fail = (error: unknown, key: string): never => {
  const err = new Error(getApiErrorMessage(error, `errors.services.seriesWork.${key}`)) as Error & {
    status?: number;
    data?: unknown;
  };
  const response = (error as { response?: { status?: number; data?: unknown } })?.response;
  err.status = response?.status;
  err.data = response?.data;
  throw err;
};

export const seriesWorkService = {
  async getAssignableMembers(
    seriesId: string,
    workType: WorkType,
    chapterId?: string,
  ): Promise<AssignableMemberDto[]> {
    try {
      const res = await axiosClient.get(API_ENDPOINTS.SERIES_WORK.ASSIGNABLE_MEMBERS(seriesId), {
        params: chapterId ? { workType, chapterId } : { workType },
      });
      return res.data ?? [];
    } catch (error) {
      return fail(error, 'assignableFailed');
    }
  },

  async getWorkSlots(seriesId: string): Promise<WorkSlotDto[]> {
    try {
      const res = await axiosClient.get(API_ENDPOINTS.SERIES_WORK.SLOTS(seriesId));
      return res.data ?? [];
    } catch (error) {
      return fail(error, 'slotsFailed');
    }
  },

  /** Thay cả khe mặc định; người bị luật xung đột chặn → 409 `WORK_CONFLICT`. */
  async setWorkSlot(
    seriesId: string,
    workType: WorkType,
    userIds: string[],
  ): Promise<WorkSlotDto[]> {
    try {
      const res = await axiosClient.put(API_ENDPOINTS.SERIES_WORK.SLOT(seriesId, workType), {
        userIds,
      });
      return res.data ?? [];
    } catch (error) {
      return fail(error, 'setSlotFailed');
    }
  },
};
