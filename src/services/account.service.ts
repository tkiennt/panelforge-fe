import axiosClient from '@/api/axiosClient';

/** Dữ liệu của chính tài khoản đang đăng nhập (GET /api/account/*). Thời gian là UTC; null = chưa có dữ liệu. */
export interface AccountOverviewDto {
  userId: string;
  security: {
    lastSuccessfulLoginAt: string | null;
    hasPassword: boolean;
    lastPasswordChangedAt: string | null;
    activeSessionCount: number;
  };
}

interface AccountEventDto {
  id: string;
  occurredAt: string;
  success: boolean;
  browser: string | null;
  operatingSystem: string | null;
  ipAddress: string | null;
}

export interface SecurityActivityDto extends AccountEventDto {
  eventType: string;
}

export interface LoginHistoryEntryDto extends AccountEventDto {
  method: string | null;
  failureReason: string | null;
}

export interface AccountPage<T> {
  items: T[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
}

export interface AccountStatisticsDto {
  producer: {
    managedStudios: number;
    managedSeries: number;
    chaptersInProduction: number;
    completedChapters: number;
  };
  writer: { submittedScripts: number; pendingReview: number; approved: number };
  tasks: Array<{
    role: string;
    assigned: number;
    inReview: number;
    approved: number;
    completedPages: number;
    contributedChapters: number;
  }>;
  reviews: { pending: number; completed: number; approved: number; changesRequested: number };
}

const get = async <T>(path: string, params?: Record<string, unknown>): Promise<T> =>
  (await axiosClient.get<T>(`/account/${path}`, { params })).data;

export const accountService = {
  getOverview: () => get<AccountOverviewDto>('me'),
  getActivities: (page: number, pageSize: number) =>
    get<AccountPage<SecurityActivityDto>>('security-activities', { page, pageSize }),
  getLoginHistory: (page: number, pageSize: number) =>
    get<AccountPage<LoginHistoryEntryDto>>('login-history', { page, pageSize }),
  getStatistics: (workspaceId: string) => get<AccountStatisticsDto>('statistics', { workspaceId }),

  revokeSession: async (sessionId: string) => {
    await axiosClient.delete(`/Auth/sessions/${sessionId}`);
  },
  /** Giữ lại phiên đang dùng. */
  revokeOtherSessions: async () => {
    await axiosClient.post('/Auth/sessions/revoke-others');
  },
  /** Kết thúc cả phiên đang dùng: gọi xong phải đăng xuất ở client. */
  revokeAllSessions: async () => {
    await axiosClient.post('/Auth/sessions/revoke-all');
  },
};
