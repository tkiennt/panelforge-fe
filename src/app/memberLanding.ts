import { normalizeWorkspaceRole } from '@/types/auth';
import { buildStudioOverviewUrl } from './routePaths';

/**
 * Plan 17 Q1 (Kiên, 05/12): sau đăng nhập, người không phải Producer làm ở ≥2 studio vào `/my-work`,
 * chỉ 1 studio thì vào thẳng tổng quan studio đó. Producer (chủ hoặc vai Producer ở studio nào đó)
 * và người chưa thuộc studio nào giữ màn chọn Studio (spec §5.3 Bước 2).
 */
export const resolveMemberLanding = (
  workspaces: ReadonlyArray<{ id: string; isOwner?: boolean; currentUserRole?: unknown }>,
): string => {
  const isProducerSomewhere = workspaces.some(
    (ws) => ws.isOwner || normalizeWorkspaceRole(ws.currentUserRole) === 'PRODUCER',
  );
  if (isProducerSomewhere || workspaces.length === 0) return '/workspaces';
  return workspaces.length === 1 ? buildStudioOverviewUrl(workspaces[0].id) : '/my-work';
};
