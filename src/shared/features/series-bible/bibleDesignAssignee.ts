import { useEffect, useMemo, useState } from 'react';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';
import type { MemberOption } from '@/shared/ui';

/** Artist của Series (chỉ người này mới được giao; BE trả 400 nếu không phải Artist). */
export function useSeriesArtists(seriesId?: string | null, enabled = true) {
  // Không dùng React Query: modal chi tiết Bible còn được render ngoài QueryClientProvider.
  const [members, setMembers] = useState<SeriesMemberDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  useEffect(() => {
    if (!seriesId || !enabled) return;
    let active = true;
    setIsLoading(true);
    Promise.resolve()
      .then(() => seriesService.getSeriesMembers('', seriesId))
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
  const artists = useMemo<MemberOption[]>(
    () =>
      members
        .filter(
          (m) =>
            String(m.seriesRole).toUpperCase() === 'ARTIST' && (!m.status || m.status === 'Active'),
        )
        .map((m) => ({ userId: m.userId, fullName: m.fullName })),
    [members],
  );
  const nameOf = (userId?: string | null) =>
    userId ? members.find((m) => m.userId === userId)?.fullName : undefined;
  return { artists, nameOf, isLoading };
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
