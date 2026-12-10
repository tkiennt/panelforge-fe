import type { EditorProcessedByDay } from '@/types/editorDashboard';

export interface PendingEditorDashboardFields {
  openChangeRequests: number | null;
  resubmittedCount: number | null;
  disputedCount: number | null;
  avgReviewHours: number | null;
  avgReviewHoursPrevWeek: number | null;
  processedByDay: EditorProcessedByDay[] | null;
}

/**
 * GET /api/workspaces/{workspaceId}/editor-dashboard (C1)
 * Số liệu riêng theo Editor đang xem. Khi có số (khác null), hook ưu tiên số này hơn số tính
 * từ review-stats (tính cho cả series). Mặc định trả null. Khi VITE_PENDING_API_MOCK === 'true',
 * trả dữ liệu mẫu từ mock editor.html.
 */
export async function getPendingEditorDashboardFields(
  _workspaceId: string,
): Promise<PendingEditorDashboardFields> {
  const isMock = import.meta.env.VITE_PENDING_API_MOCK === 'true';

  if (!isMock) {
    return {
      openChangeRequests: null,
      resubmittedCount: null,
      disputedCount: null,
      avgReviewHours: null,
      avgReviewHoursPrevWeek: null,
      processedByDay: null,
    };
  }

  const now = new Date();
  const formatYmd = (d: Date) => d.toISOString().split('T')[0];

  const processedByDay: EditorProcessedByDay[] = [];
  const mockApproved = [4, 6, 5, 8, 7, 9, 6];
  const mockRequested = [1, 2, 0, 1, 2, 1, 1];

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400 * 1000);
    processedByDay.push({
      date: formatYmd(d),
      approved: mockApproved[6 - i] ?? 4,
      changesRequested: mockRequested[6 - i] ?? 1,
    });
  }

  return {
    openChangeRequests: 4,
    resubmittedCount: 1,
    disputedCount: 1,
    avgReviewHours: 3.2,
    avgReviewHoursPrevWeek: 4.1,
    processedByDay,
  };
}
