import type { MySeriesDto } from '@/services/series.service';
import type { MyTodo } from '@/shared/lib/myTodos';

export interface RoleCount {
  role: string;
  count: number;
}

const ROLE_ORDER = ['Producer', 'Editor', 'Writer', 'Artist', 'Letterer'];

/** Vai gộp của tôi theo số series ("Artist ×2 · Letterer ×1"), theo thứ tự vai cố định. */
export const summarizeRoles = (rows: readonly MySeriesDto[]): RoleCount[] => {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.myRole, (counts.get(row.myRole) ?? 0) + 1);
  return [...counts.entries()]
    .map(([role, count]) => ({ role, count }))
    .sort(
      (a, b) =>
        (ROLE_ORDER.indexOf(a.role) + 1 || 99) - (ROLE_ORDER.indexOf(b.role) + 1 || 99) ||
        a.role.localeCompare(b.role),
    );
};

export interface MyStudioSummary {
  workspaceId: string;
  workspaceName: string;
  roles: RoleCount[];
  openTodos: number;
  nextDueDate: string | null;
}

/**
 * Mỗi studio một dòng: vai gộp từ `me/series`, số việc mở từ `myTodos` (cùng nguồn đếm với sidebar),
 * hạn gần nhất từ cả hai nguồn.
 */
export const summarizeStudios = (
  series: readonly MySeriesDto[],
  todos: readonly MyTodo[],
): MyStudioSummary[] => {
  const ids = new Map<string, string>();
  for (const s of series) ids.set(s.workspaceId, s.workspaceName);
  for (const t of todos) if (!ids.has(t.workspaceId)) ids.set(t.workspaceId, t.workspaceName);
  return [...ids.entries()]
    .map(([workspaceId, workspaceName]) => {
      const rows = series.filter((s) => s.workspaceId === workspaceId);
      const mine = todos.filter((t) => t.workspaceId === workspaceId);
      const dues = [...rows.map((r) => r.nextDueDate), ...mine.map((t) => t.dueDate)].filter(
        (d): d is string => Boolean(d),
      );
      return {
        workspaceId,
        workspaceName,
        roles: summarizeRoles(rows),
        openTodos: mine.length,
        nextDueDate: dues.sort()[0] ?? null,
      };
    })
    .sort((a, b) => a.workspaceName.localeCompare(b.workspaceName));
};
