import { matchesTodoKpi, type MyTodo } from '@/shared/lib/myTodos';
import { workDaysRemaining } from '@/shared/lib/workDisplay';

/** Cột Kanban của Bàn việc; chỉ có việc còn mở nên không có cột "Hoàn thành". */
export type MyWorkColumn = 'todo' | 'doing' | 'review' | 'fix';
export const MY_WORK_COLUMNS: readonly MyWorkColumn[] = ['todo', 'doing', 'review', 'fix'];

export const todoColumn = (todo: MyTodo): MyWorkColumn => {
  if (todo.bucket === 'rework') return 'fix';
  if (todo.bucket === 'toReview' || todo.waitingReview) return 'review';
  if (todo.isInProgress) return 'doing';
  return 'todo';
};

/** Tiến độ các lô đang giao: ô đã duyệt / tổng ô (bỏ việc không phải lô lưới). */
export const todoProgress = (todos: readonly MyTodo[]) => {
  let done = 0;
  let total = 0;
  for (const todo of todos) {
    for (const cell of todo.lot?.tasks ?? []) {
      total += 1;
      if (cell.status === 'Approved') done += 1;
    }
  }
  return { done, total, percent: total > 0 ? Math.round((done / total) * 100) : 0 };
};

/** Việc nên làm ngay: quá hạn → cần sửa → có hạn gần nhất → đang làm → có thể bắt đầu. Bỏ việc chỉ chờ người khác duyệt. */
export const pickFocusTodo = (todos: readonly MyTodo[]): MyTodo | null => {
  const actionable = todos.filter((t) => todoColumn(t) !== 'review' || t.kind === 'review');
  if (actionable.length === 0) return null;
  const rank = (t: MyTodo) =>
    t.isOverdue ? 0 : t.bucket === 'rework' ? 1 : t.dueDate ? 2 : t.isInProgress ? 3 : 4;
  return [...actionable].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.dueDate ?? '￿').localeCompare(b.dueDate ?? '￿') ||
      Number(matchesTodoKpi(b, 'startable')) - Number(matchesTodoKpi(a, 'startable')),
  )[0];
};

export type TodoDeadline =
  | { kind: 'none' }
  | { kind: 'overdue'; days: number }
  | { kind: 'today' }
  | { kind: 'left'; days: number };

/** Hạn tương đối theo ngày làm việc của studio: quá hạn N ngày / hôm nay / còn N ngày. */
export const describeTodoDeadline = (dueDate: string | null, now = new Date()): TodoDeadline => {
  if (!dueDate) return { kind: 'none' };
  const date = new Date(dueDate);
  if (Number.isNaN(date.getTime())) return { kind: 'none' };
  const days = workDaysRemaining(date, now);
  // days = 0 khi đã quá giờ hạn trong hôm nay.
  if (days < 0 || date.getTime() < now.getTime())
    return { kind: 'overdue', days: Math.max(0, -days) };
  return days === 0 ? { kind: 'today' } : { kind: 'left', days };
};

/** Số giờ đã trễ khi trễ chưa tới 24 giờ; `null` khi chưa trễ hoặc đã trễ từ 24 giờ. */
export const overdueHoursUnderDay = (dueDate: string | null, now = new Date()): number | null => {
  if (!dueDate) return null;
  const elapsed = now.getTime() - new Date(dueDate).getTime();
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed >= 24 * 3_600_000) return null;
  return Math.max(1, Math.floor(elapsed / 3_600_000));
};

const DEFAULT_BIBLE_APPEARANCES = new Set(['mặc định', 'mac dinh', 'default']);

/** Tên ngoại hình mặc định không lặp lại trên từng dòng việc Bible. */
export const isDefaultBibleStageName = (stageName?: string | null): boolean => {
  const trimmed = (stageName ?? '').trim().toLowerCase();
  return !trimmed || DEFAULT_BIBLE_APPEARANCES.has(trimmed);
};

export const formatBibleEntryName = (
  cell: Pick<NonNullable<MyTodo['bibleCell']>, 'entryName' | 'stageName'>,
): string => {
  const name = (cell.entryName ?? '').trim();
  const appearance = (cell.stageName ?? '').trim();
  if (!appearance || isDefaultBibleStageName(appearance)) return name;
  return name ? `${name} (${appearance})` : appearance;
};

/** Tiêu đề việc: series · chương (hoặc mục Bible). */
export const todoTitle = (todo: MyTodo, chapterLabel: (n: number) => string, showSeries = true) => {
  const prefix = showSeries ? `${todo.seriesTitle} · ` : '';
  const cell = todo.bibleCell;
  if (cell) return `${prefix}${formatBibleEntryName(cell)}`;
  const base = chapterLabel(todo.chapterNumber);
  const rawTitle = (todo.chapterTitle ?? '').trim();
  const strippedTitle = rawTitle
    .replace(
      new RegExp(`^(?:chương|chuong|chapter|ch\\.)\\s*${todo.chapterNumber}\\s*[:.\\-–]?\\s*`, 'i'),
      '',
    )
    .trim();
  return `${prefix}${base}${strippedTitle ? `: ${strippedTitle}` : ''}`;
};

/** Nhãn nút chính của một việc (khoá i18n workspace.myTodos.action.*). */
export const todoActionKey = (todo: MyTodo): string => {
  if (todo.kind === 'bible') return 'openBible';
  if (todo.kind === 'edition') return 'openTranslation';
  if (todo.kind === 'review') return 'review';
  if (todo.bucket === 'rework') return 'fix';
  if (todo.waitingReview || todo.waitingPrevStage) return 'view';
  return todo.isInProgress ? 'continue' : 'start';
};

/** Gộp các lô cùng chương của cùng người thành 1 dòng (giữ nguyên thứ tự đầu). */
export const groupTodosByChapterList = (
  items: readonly MyTodo[],
): Array<{ primary: MyTodo; extras: MyTodo[] }> => {
  const grouped: Array<{ primary: MyTodo; extras: MyTodo[] }> = [];
  const byKey = new Map<string, { primary: MyTodo; extras: MyTodo[] }>();
  for (const item of items) {
    if (item.kind !== 'lot') {
      grouped.push({ primary: item, extras: [] });
      continue;
    }
    const k = `${item.workspaceId}:${item.seriesId}:${item.chapterId}:${item.role}`;
    const existing = byKey.get(k);
    if (!existing) {
      const entry = { primary: item, extras: [] as MyTodo[] };
      byKey.set(k, entry);
      grouped.push(entry);
    } else {
      existing.extras.push(item);
    }
  }
  return grouped;
};
