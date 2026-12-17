import { isWorkspaceProducer } from '@/types/workspace';
import { buildStudioOverviewUrl } from './routePaths';

/**
 * Plan 17 Q1 (Kiên, 05/12) và spec V3 §13 cấp 1 (RDS-V03): ai thuộc đúng 1 Studio, kể cả Producer,
 * vào thẳng tổng quan Studio đó. Từ 2 Studio: Producer giữ màn chọn Studio, vai khác vào `/my-work`.
 * Chưa thuộc Studio nào thì ở màn chọn Studio (spec §5.3 Bước 2).
 */
export const resolveMemberLanding = (
  workspaces: ReadonlyArray<{
    id: string;
    isOwner?: boolean;
    kind?: string | null;
    currentUserRole?: unknown;
  }>,
): string => {
  if (workspaces.length === 0) return '/workspaces';
  if (workspaces.length === 1) return buildStudioOverviewUrl(workspaces[0].id);
  // Chủ không gian viết riêng là Writer (COL-01), không tính là Producer.
  const isProducerSomewhere = workspaces.some(isWorkspaceProducer);
  return isProducerSomewhere ? '/workspaces' : '/my-work';
};
