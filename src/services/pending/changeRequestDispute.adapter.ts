import type { ChangeRequestDto } from '@/types/pipeline';

export interface ChangeRequestDisputeInfo {
  isDisputed: boolean;
  disputeReason?: string | null;
  disputedAt?: string | null;
  disputeRound?: number | null;
}

/**
 * GET /api/chapters/{chapterId}/change-requests/{changeRequestId}/dispute (C2b)
 * Lấy thông tin tranh luận trên yêu cầu sửa.
 * Mặc định trả không có tranh luận (trừ khi DTO đã có objectedAt/objectionReason từ backend).
 * Khi VITE_PENDING_API_MOCK === 'true', trả dữ liệu mẫu cho CR Open để kiểm tra giao diện.
 */
export function getDisputeInfo(cr: ChangeRequestDto): ChangeRequestDisputeInfo {
  const isMock = import.meta.env.VITE_PENDING_API_MOCK === 'true';

  if (isMock) {
    const s = String(cr.status);
    if (s === 'Open') {
      return {
        isDisputed: true,
        disputeReason:
          cr.objectionReason || 'Thiếu vết sẹo má trái · Minh Anh: sẹo chỉ có từ Ch.12',
        disputedAt: cr.objectedAt ?? cr.createdAt ?? null,
        disputeRound: 1,
      };
    }
  }

  const isRealDisputed = Boolean(cr.objectedAt || cr.objectionReason);
  return {
    isDisputed: isRealDisputed,
    disputeReason: cr.objectionReason ?? null,
    disputedAt: cr.objectedAt ?? null,
    disputeRound: cr.disputeRound ?? null,
  };
}
