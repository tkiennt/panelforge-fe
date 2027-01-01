import { useMemo } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { translate } from '@/lib/i18n';
import {
  seriesWorkService,
  type AssignableMemberDto,
  type WorkBlockedReason,
  type WorkType,
} from '@/services/seriesWork.service';
import type { MemberOption } from '@/shared/ui';

export const assignableMembersQueryKey = (
  seriesId: string,
  workType?: WorkType,
  chapterId?: string,
) =>
  workType
    ? chapterId
      ? ['series', seriesId, 'assignable-members', workType, chapterId]
      : ['series', seriesId, 'assignable-members', workType]
    : ['series', seriesId, 'assignable-members'];

export const workSlotsQueryKey = (seriesId: string) => ['series', seriesId, 'work-slots'];

/** Câu dễ hiểu cho người bị chặn (SWS-D4, SWS-D5, SWS-D15). */
export const blockedReasonLabel = (reason: WorkBlockedReason | null) => {
  if (reason === 'REVIEWER_LOCKED') {
    return translate('production.seriesWork.blocked.REVIEWER_LOCKED');
  }
  if (reason === 'REVIEWER_LOCKED_CHAPTER') {
    return translate('production.seriesWork.blocked.REVIEWER_LOCKED_CHAPTER');
  }
  return translate('production.seriesWork.blocked.HOLDS_PRODUCTION_WORK');
};

export const workTypeLabel = (workType: WorkType) =>
  translate(`production.seriesWork.workTypes.${workType}`);

/**
 * Người nhận được mọi loại việc trong `workTypes` (giao nhiều công đoạn một lúc thì phải qua hết).
 * Người bị chặn ở bất kỳ loại nào vẫn có trong danh sách, kèm `isEligible=false` và lý do đầu tiên,
 * để ô chọn hiện mờ thay vì giấu. Danh sách và cờ chặn lấy từ BE (`assignable-members`), không tự suy.
 */
export function useAssignableMembers(
  seriesId: string,
  workTypes: readonly WorkType[],
  chapterId?: string,
) {
  const types = useMemo(() => [...new Set(workTypes)].sort(), [workTypes]);
  const lists = useQueries({
    queries: types.map((workType) => ({
      queryKey: assignableMembersQueryKey(seriesId, workType, chapterId),
      queryFn: () => seriesWorkService.getAssignableMembers(seriesId, workType, chapterId),
      enabled: Boolean(seriesId),
    })),
    combine: (results) => ({
      data: results.map((r) => r.data),
      isSuccess: results.every((r) => r.isSuccess),
      isLoading: results.some((r) => r.isLoading),
      error: results.find((r) => r.error)?.error ?? null,
    }),
  });
  const { isSuccess, isLoading, error } = lists;
  const members = useMemo(() => {
    if (!lists.isSuccess) return [];
    const [first = [], ...rest] = lists.data as AssignableMemberDto[][];
    return first.flatMap((member) => {
      const others = rest.map((list) => list.find((m) => m.userId === member.userId));
      if (others.some((m) => !m)) return [];
      const blocked = [member, ...others].find((m) => m && !m.isEligible);
      return [
        blocked ? { ...member, isEligible: false, blockedReason: blocked.blockedReason } : member,
      ];
    });
  }, [lists.isSuccess, lists.data]);
  return { members, isSuccess, isLoading, error };
}

/** Sau 409 `WORK_CONFLICT` hay sau khi đổi khe: cờ chặn của mọi loại việc có thể đã đổi. */
export function useRefreshAssignableMembers() {
  const queryClient = useQueryClient();
  return (seriesId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: assignableMembersQueryKey(seriesId) }),
      queryClient.invalidateQueries({ queryKey: workSlotsQueryKey(seriesId) }),
    ]);
}

/** Lựa chọn cho `MemberSelect`: người bị chặn hiện mờ, dòng phụ là lý do. */
export const toMemberOptions = (
  members: AssignableMemberDto[],
  describe?: (member: AssignableMemberDto) => string | undefined,
): MemberOption[] =>
  members.map((m) => ({
    userId: m.userId,
    fullName: m.displayName,
    role: m.isEligible ? describe?.(m) : blockedReasonLabel(m.blockedReason),
    disabled: !m.isEligible,
  }));
