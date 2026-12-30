import { isWorkspaceProducer, isWriterSomewhere } from '@/types/workspace';
import { buildSeriesEntryUrl, buildStudioOverviewUrl } from './routePaths';

/**
 * Plan 17 Q1 (Kiên, 05/12) và spec V3 §13 cấp 1 (RDS-V03): ai thuộc đúng 1 Studio, kể cả Producer,
 * vào thẳng tổng quan Studio đó. Từ 2 Studio: Producer giữ màn chọn Studio, vai khác vào `/my-work`.
 * Writer ở ít nhất một nơi, kể cả chỉ có không gian viết riêng, luôn vào dashboard riêng `/writer` (Kiên, 22/12).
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
  if (isWriterSomewhere(workspaces)) return '/writer';
  if (workspaces.length === 1) return buildStudioOverviewUrl(workspaces[0].id);
  const isProducerSomewhere = workspaces.some(isWorkspaceProducer);
  return isProducerSomewhere ? '/workspaces' : '/my-work';
};

const LAST_CONTEXT_KEY = 'pf_last_context';
const CONTEXT_PATH = /^\/workspaces\/([^/]+)(?:\/series\/([^/]+))?/;
const NOT_A_STUDIO = new Set(['resources', 'new']);

export interface LastContext {
  userId: string;
  workspaceId: string;
  seriesId?: string;
}

/** B2 (b) (Kiên 29/12): nhớ studio, hoặc series, người dùng mở gần nhất để lần đăng nhập sau vào lại đó. */
export const rememberLastContext = (userId: string | null | undefined, pathname: string): void => {
  const match = CONTEXT_PATH.exec(pathname);
  if (!userId || !match || NOT_A_STUDIO.has(match[1])) return;
  const context: LastContext = { userId, workspaceId: match[1], seriesId: match[2] };
  localStorage.setItem(LAST_CONTEXT_KEY, JSON.stringify(context));
};

export const readLastContext = (userId: string | null | undefined): LastContext | null => {
  try {
    const context = JSON.parse(localStorage.getItem(LAST_CONTEXT_KEY) ?? 'null') as LastContext | null;
    return context && context.userId === userId && context.workspaceId ? context : null;
  } catch {
    return null;
  }
};

export const clearLastContext = (): void => localStorage.removeItem(LAST_CONTEXT_KEY);

/**
 * Ngữ cảnh đã nhớ chỉ dùng khi người dùng vẫn thuộc studio đó, và vẫn có việc ở series đó, để không
 * đăng nhập thẳng vào trang 403. Series bị thu hồi thì về studio; studio bị gỡ thì bỏ hẳn.
 */
export const resolveLastContextPath = (
  context: LastContext | null,
  workspaceIds: ReadonlyArray<string>,
  mySeries: ReadonlyArray<{ workspaceId: string; seriesId: string }> | null,
): string | null => {
  if (!context || !workspaceIds.includes(context.workspaceId)) return null;
  const seriesStillMine =
    context.seriesId &&
    mySeries?.some((s) => s.workspaceId === context.workspaceId && s.seriesId === context.seriesId);
  return seriesStillMine
    ? buildSeriesEntryUrl(context.workspaceId, context.seriesId!)
    : buildStudioOverviewUrl(context.workspaceId);
};
