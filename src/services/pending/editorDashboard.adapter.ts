import type { EditorProcessedByDay, EditorQueueItem } from '@/types/editorDashboard';

export interface PendingEditorDashboardFields {
  openChangeRequests: number;
  resubmittedCount: number;
  disputedCount: number | null;
  avgReviewHours: number | null;
  avgReviewHoursPrevWeek: number | null;
  processedByDay: EditorProcessedByDay[];
  disputeQueueItems: EditorQueueItem[];
  resubmittedQueueItems: EditorQueueItem[];
}

export interface ChangeRequestReasonStat {
  label: string;
  value: number;
}

/**
 * GET /api/workspaces/{workspaceId}/change-requests/reasons?from=<startOfMonth>&editorId=<me> (C2a)
 * Thống kê lý do yêu cầu sửa theo loại trong tháng hiện tại của Editor.
 * Mặc định trả [] (rỗng). Khi VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu từ mock editor.html.
 */
export async function getChangeRequestReasons(
  _workspaceId: string,
  _editorId?: string | null,
  _from?: string,
  _seriesId?: string | null,
): Promise<ChangeRequestReasonStat[]> {
  const isMock = import.meta.env.VITE_PENDING_API_MOCK === 'true';

  if (!isMock) {
    return [];
  }

  return [
    { label: 'Sai thiết lập Bible', value: 4 },
    { label: 'Bố cục chưa rõ thứ tự đọc', value: 3 },
    { label: 'Nét vẽ chưa đạt chuẩn', value: 2 },
    { label: 'Sai sót thoại / chính tả', value: 1 },
  ];
}

/**
 * GET /api/workspaces/{workspaceId}/editor-dashboard (C1)
 * Adapter cung cấp các trường dữ liệu chỉ có ở backend C1 khi backend chưa hoàn thiện.
 * Mặc định trả dữ liệu rỗng (null / [] / 0). Khi VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu từ mock editor.html.
 */
export async function getPendingEditorDashboardFields(
  _workspaceId: string,
): Promise<PendingEditorDashboardFields> {
  const isMock = import.meta.env.VITE_PENDING_API_MOCK === 'true';

  if (!isMock) {
    return {
      openChangeRequests: 0,
      resubmittedCount: 0,
      disputedCount: null,
      avgReviewHours: null,
      avgReviewHoursPrevWeek: null,
      processedByDay: [],
      disputeQueueItems: [],
      resubmittedQueueItems: [],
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

  const disputeQueueItems: EditorQueueItem[] = [
    {
      id: 'mock-dispute-1',
      kind: 'Dispute',
      phase: 'Production',
      seriesId: 'series-mock-ksg',
      seriesTitle: 'Kiếm Sĩ Gió',
      chapterId: 'ch-mock-12',
      chapterNumber: 12,
      pageNumbers: [7],
      pageCount: 1,
      disputeReason: 'Thiếu vết sẹo má trái · Minh Anh: sẹo chỉ có từ Ch.12',
      fromUserId: 'user-mock-minhanh',
      fromUserName: 'Minh Anh',
      waitingSince: new Date(now.getTime() - 30 * 3600 * 1000).toISOString(),
      target: {
        screen: 'E11',
        chapterId: 'ch-mock-12',
        page: 7,
      },
    },
  ];

  return {
    openChangeRequests: 4,
    resubmittedCount: 1,
    disputedCount: 1,
    avgReviewHours: 3.2,
    avgReviewHoursPrevWeek: 4.1,
    processedByDay,
    disputeQueueItems,
    resubmittedQueueItems: [],
  };
}
