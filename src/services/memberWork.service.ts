import axiosClient from '../api/axiosClient';
import { getApiErrorMessage } from '@/lib/api-error';

/** UHC-07 (spec V3 §12.1): việc một người để lại khi rời Studio hoặc Series. */
export type MemberWorkItemType =
  'StageTask' | 'ChangeRequest' | 'Edition' | 'TranslationPage' | 'BibleEntry' | 'BibleRevision';

export interface MemberWorkItemDto {
  itemType: MemberWorkItemType;
  itemId: string;
  holderUserId: string;
  seriesId: string;
  seriesTitle: string;
  chapterId: string | null;
  chapterNumber: number | null;
  pageNumber: number | null;
  stageName: string | null;
  languageCode: string | null;
  name: string | null;
  status: string;
  dueDate: string | null;
  /** false: việc đang chờ duyệt, lỗi thời hoặc chương đã khoá; giữ nguyên, không giao được. */
  canReassign: boolean;
  /** Vai trong Series được nhận việc này; rỗng = mọi vai. */
  receiverRoles: string[];
}

export interface MemberWorkCountsDto {
  stageTasks: number;
  changeRequests: number;
  editions: number;
  translationPages: number;
  bibleDesigns: number;
  total: number;
}

export interface MemberOpenWorkDto {
  userId: string;
  fullName: string;
  hasLeft: boolean;
  counts: MemberWorkCountsDto;
  stageTasks: MemberWorkItemDto[];
  changeRequests: MemberWorkItemDto[];
  translations: MemberWorkItemDto[];
  bibleDesigns: MemberWorkItemDto[];
}

export interface UnassignedMemberWorkDto {
  userId: string;
  fullName: string;
  counts: MemberWorkCountsDto;
}

export interface MemberWorkReassignment {
  itemType: MemberWorkItemType;
  itemId: string;
  newUserId: string;
}

export interface MemberWorkResultDto {
  reassignedCount: number;
  unassignedCount: number;
}

const fail = (error: unknown, key: string): never => {
  throw new Error(getApiErrorMessage(error, `errors.services.memberWork.${key}`));
};

export const memberWorkService = {
  /** seriesId: chỉ việc trong Series đó (gỡ khỏi Series); bỏ trống = mọi Series của Studio. */
  async getOpenWork(
    workspaceId: string,
    userId: string,
    seriesId?: string,
  ): Promise<MemberOpenWorkDto> {
    try {
      const res = await axiosClient.get(`/Workspaces/${workspaceId}/members/${userId}/open-work`, {
        params: seriesId ? { seriesId } : undefined,
      });
      return res.data;
    } catch (error) {
      return fail(error, 'openWorkFailed');
    }
  },

  /** Thẻ "Việc chưa giao": mỗi người đã rời một dòng kèm số việc. */
  async getUnassigned(workspaceId: string): Promise<UnassignedMemberWorkDto[]> {
    try {
      const res = await axiosClient.get(`/Workspaces/${workspaceId}/unassigned-work`);
      return res.data ?? [];
    } catch (error) {
      return fail(error, 'unassignedFailed');
    }
  },

  /** Giao việc còn lại của người đã rời; tất cả hoặc không (409 khi việc vừa có người nhận). */
  async reassign(
    workspaceId: string,
    userId: string,
    reassignments: MemberWorkReassignment[],
  ): Promise<MemberWorkResultDto> {
    try {
      const res = await axiosClient.post(
        `/Workspaces/${workspaceId}/members/${userId}/open-work/reassign`,
        { reassignments },
      );
      return res.data;
    } catch (error) {
      return fail(error, 'reassignFailed');
    }
  },
};
