import axiosClient from '../api/axiosClient';
import { getApiErrorMessage } from '@/lib/api-error';

/** UHC-05: tình huống đang mở do bộ quét nền phát hiện (BE `AttentionRowDto`). */
export type AttentionKind =
  | 'ChangeRequestDue'
  | 'ChangeRequestOverdue'
  | 'LotDue'
  | 'LotOverdue'
  | 'CellsStale'
  | 'ThreadOverdue'
  | 'ReviewLockHeld'
  | 'ReviewQueueStale'
  | 'ReleaseAtRisk'
  | 'EditionDue'
  | 'EditionOverdue'
  | 'BibleDesignDue'
  | 'PreProductionIdle'
  | 'PaymentUnmatched'
  | 'WalletDrift'
  | 'OrphanWork'
  | 'DownstreamSqueezed'
  | 'DownstreamOverdue';

export type AttentionSeverity = 'Info' | 'Warning' | 'Critical';

export interface AttentionRowDto {
  /** null: bộ quét nền chưa ghi mục này, chưa đánh dấu xử lý được. */
  itemId: string | null;
  kind: AttentionKind;
  severity: AttentionSeverity;
  subjectType: string;
  subjectId: string;
  workspaceId: string;
  seriesId: string | null;
  seriesTitle: string | null;
  chapterId: string | null;
  chapterNumber: number | null;
  title: string;
  /** Chỉ có khi người xem là người nhận báo. */
  message: string | null;
  detectedAt: string;
  notifyCount: number;
  isMine: boolean;
}

const fail = (error: unknown, key: string): never => {
  throw new Error(getApiErrorMessage(error, `errors.services.attention.${key}`));
};

export const attentionService = {
  async getForWorkspace(workspaceId: string, seriesId?: string): Promise<AttentionRowDto[]> {
    try {
      const res = await axiosClient.get(`/workspaces/${workspaceId}/attention`, {
        params: seriesId ? { seriesId } : undefined,
      });
      return res.data ?? [];
    } catch (error) {
      return fail(error, 'loadFailed');
    }
  },

  async getMine(): Promise<AttentionRowDto[]> {
    try {
      const res = await axiosClient.get('/me/attention');
      return res.data ?? [];
    } catch (error) {
      return fail(error, 'loadFailed');
    }
  },

  async resolve(itemId: string, resolution: string): Promise<void> {
    try {
      await axiosClient.post(`/attention/${itemId}/resolve`, { resolution });
    } catch (error) {
      return fail(error, 'resolveFailed');
    }
  },

  async nudge(itemId: string): Promise<number> {
    try {
      const res = await axiosClient.post(`/attention/${itemId}/nudge`);
      return res.data;
    } catch (error) {
      return fail(error, 'nudgeFailed');
    }
  },
};
