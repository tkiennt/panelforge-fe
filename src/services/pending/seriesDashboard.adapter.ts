/**
 * Số liệu cấp series mà backend chưa có endpoint (C1: GET /api/series/{id}/dashboard).
 * Yêu cầu sửa đang mở và tranh luận đã lấy từ review-stats / change-requests thật.
 */
export interface PendingSeriesDashboard {
  avgRevisionRound: number | null;
}

const isMock = () => import.meta.env.VITE_PENDING_API_MOCK === 'true';

/**
 * GET /api/series/{seriesId}/dashboard (C1)
 * Mặc định trả null (chưa có số liệu); dữ liệu mẫu chỉ khi VITE_PENDING_API_MOCK=true.
 */
export async function getSeriesDashboard(_seriesId: string): Promise<PendingSeriesDashboard> {
  if (!isMock()) return { avgRevisionRound: null };
  return { avgRevisionRound: 1.5 };
}
