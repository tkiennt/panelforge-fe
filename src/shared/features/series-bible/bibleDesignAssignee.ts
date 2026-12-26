import { useEffect, useMemo, useState } from 'react';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import {
  seriesWorkService,
  type AssignableMemberDto,
  type WorkSlotDto,
} from '@/services/seriesWork.service';
import type { MemberOption } from '@/shared/ui';
import { toMemberOptions } from '@/shared/features/series-work/assignableMembers';

/**
 * Người nhận vẽ thiết kế Bible (việc Artwork, plan 41). Producer có danh sách `assignable-members` kèm cờ chặn;
 * Editor không gọi được API đó (chỉ Producer) nên dùng người đang giữ khe Vẽ. BE vẫn chặn 409 khi giao sai.
 */
export function useSeriesArtists(seriesId?: string | null, enabled = true) {
  // Không dùng React Query: modal chi tiết Bible còn được render ngoài QueryClientProvider.
  const [members, setMembers] = useState<AssignableMemberDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  useEffect(() => {
    if (!seriesId || !enabled) return;
    let active = true;
    setIsLoading(true);
    const fromSlots = (slots: WorkSlotDto[]): AssignableMemberDto[] =>
      (slots.find((s) => s.workType === 'Artwork')?.holders ?? []).map((h) => ({
        userId: h.userId,
        displayName: h.displayName,
        avatarUrl: h.avatarUrl,
        heldWorkTypes: ['Artwork'],
        openTaskCount: 0,
        isEligible: true,
        blockedReason: null,
      }));
    seriesWorkService
      .getAssignableMembers(seriesId, 'Artwork')
      .catch(() => seriesWorkService.getWorkSlots(seriesId).then(fromSlots))
      .then((list) => {
        if (active) setMembers(list ?? []);
      })
      .catch(() => {
        if (active) setMembers([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [seriesId, enabled]);
  const artists = useMemo<MemberOption[]>(() => toMemberOptions(members), [members]);
  const nameOf = (userId?: string | null) =>
    userId ? members.find((m) => m.userId === userId)?.displayName : undefined;
  return { artists, nameOf, isLoading };
}

/** Hàng chờ vẽ của Series (design-queue); cùng lý do không dùng React Query như `useSeriesArtists`. */
export function useBibleDesignQueue(seriesId?: string | null, enabled = true) {
  const [items, setItems] = useState<BibleDesignQueueItemDto[]>([]);
  useEffect(() => {
    if (!seriesId || !enabled) return;
    let active = true;
    Promise.resolve()
      .then(() => bibleService.getBibleDesignQueue(seriesId))
      .then((list) => {
        if (active) setItems(list ?? []);
      })
      .catch(() => {
        if (active) setItems([]);
      });
    return () => {
      active = false;
    };
  }, [seriesId, enabled]);
  return items;
}

/**
 * Q-c (plan 18): khi đặt hạn vẽ, Editor xem các chương đang chờ những mục/thời kỳ này
 * và hạn sớm nhất của chúng. Ngày dạng yyyy-MM-dd nên so chuỗi là đúng thứ tự.
 */
export function chapterDueReference(
  items: ReadonlyArray<
    Pick<BibleDesignQueueItemDto, 'waitingChapterNumbers' | 'earliestWaitingDueDate'>
  >,
): { chapterNumbers: number[]; earliestDueDate: string | null } {
  const chapters = new Set<number>();
  let earliestDueDate: string | null = null;
  for (const item of items) {
    for (const n of item.waitingChapterNumbers ?? []) chapters.add(n);
    const due = item.earliestWaitingDueDate;
    if (due && (!earliestDueDate || due < earliestDueDate)) earliestDueDate = due;
  }
  return { chapterNumbers: [...chapters].sort((a, b) => a - b), earliestDueDate };
}

/** Người phụ trách thật của một thời kỳ, kèm nguồn (giao riêng thời kỳ hay theo cả mục). */
export function effectiveDesignAssignee(
  entry?: { assignedArtistUserId?: string | null; assignmentDueDate?: string | null } | null,
  revision?: { assignedArtistUserId?: string | null; assignmentDueDate?: string | null } | null,
): { userId: string; dueDate: string | null; fromEntry: boolean } | null {
  if (revision?.assignedArtistUserId)
    return {
      userId: revision.assignedArtistUserId,
      dueDate: revision.assignmentDueDate ?? null,
      fromEntry: false,
    };
  if (entry?.assignedArtistUserId)
    return {
      userId: entry.assignedArtistUserId,
      dueDate: entry.assignmentDueDate ?? null,
      fromEntry: true,
    };
  return null;
}
