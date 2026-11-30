/** Số liệu cấp series mà backend chưa có endpoint (C1: GET /api/series/{id}/dashboard). */
export interface PendingSeriesDashboard {
  openChangeRequests: number | null;
  disputedCount: number | null;
  avgRevisionRound: number | null;
}

export interface WeeklyThroughputPoint {
  /** Số tuần ISO. */
  week: number;
  pages: number;
}

const isMock = () => import.meta.env.VITE_PENDING_API_MOCK === 'true';

/**
 * GET /api/series/{seriesId}/dashboard (C1)
 * Mặc định trả null (chưa có số liệu); dữ liệu mẫu chỉ khi VITE_PENDING_API_MOCK=true.
 */
export async function getSeriesDashboard(_seriesId: string): Promise<PendingSeriesDashboard> {
  if (!isMock()) return { openChangeRequests: null, disputedCount: null, avgRevisionRound: null };
  return { openChangeRequests: 3, disputedCount: 1, avgRevisionRound: 1.5 };
}

/**
 * GET /api/workspaces/{workspaceId}/throughput?weeks=8&seriesId= (C1)
 * Mặc định trả [] (chưa có số liệu); dữ liệu mẫu chỉ khi VITE_PENDING_API_MOCK=true.
 */
export async function getWeeklyThroughput(
  _workspaceId: string,
  _seriesId: string,
  _weeks = 8,
): Promise<WeeklyThroughputPoint[]> {
  if (!isMock()) return [];
  return [41, 42, 43, 44, 45, 46, 47, 48].map((week, i) => ({
    week,
    pages: [6, 8, 5, 9, 7, 10, 8, 11][i],
  }));
}
