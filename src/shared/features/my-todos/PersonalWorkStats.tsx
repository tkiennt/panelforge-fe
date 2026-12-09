import { useTranslation } from '@/lib/i18n';
import type { MyTodo } from '@/shared/lib/myTodos';
import { workDaysRemaining, workRoleLabel } from '@/shared/lib/workDisplay';
import { HBarList, Panel } from '@/shared/ui/dashboard';
import { MY_WORK_COLUMNS, todoColumn, todoProgress } from './myWorkBoard';

export function PersonalWorkStats({ todos }: { todos: MyTodo[] }) {
  const { t, lang } = useTranslation();
  const vi = lang === 'vi';
  if (!todos.length) return null;
  const now = new Date();
  const due = todos.filter((todo) => {
    if (!todo.dueDate || todo.isOverdue) return false;
    const deadline = new Date(todo.dueDate);
    return deadline >= now && workDaysRemaining(deadline, now) < 7;
  });
  const roles = [...new Set(todos.map((todo) => todo.role))].sort();
  return (
    <Panel
      title={vi ? 'Tiến độ việc đang mở' : 'Open work progress'}
      note={
        due.length +
        (vi ? ' việc đến hạn trong 7 ngày kể từ hôm nay' : ' due over seven days including today')
      }
    >
      <div className='grid gap-4 md:grid-cols-2'>
        <HBarList
          items={MY_WORK_COLUMNS.map((column) => ({
            label: t('workspace.myTodos.column.' + column),
            value: todos.filter((todo) => todoColumn(todo) === column).length,
            max: todos.length,
          }))}
        />
        <ul className='space-y-2 text-sm'>
          {roles.map((role) => {
            const assigned = todos.filter((todo) => todo.role === role);
            const progress = todoProgress(assigned);
            const scripts = assigned.filter((todo) => todo.kind === 'script');
            const editions = assigned.filter((todo) => todo.kind === 'edition');
            const waiting = scripts.filter((todo) => todo.waitingReview).length;
            const revisions = assigned.filter((todo) => todoColumn(todo) === 'fix').length;
            const pages = editions.reduce(
              (sum, todo) => sum + (todo.edition?.myPageNumbers?.length ?? 0),
              0,
            );
            const details = [
              progress.total
                ? progress.done + '/' + progress.total + (vi ? ' ô đã duyệt' : ' tasks approved')
                : '',
              scripts.length
                ? waiting +
                  '/' +
                  scripts.length +
                  (vi ? ' kịch bản chờ duyệt' : ' scripts in review')
                : '',
              editions.length
                ? pages + (vi ? ' trang cần dịch' : ' translation pages assigned')
                : '',
              revisions ? revisions + (vi ? ' việc cần sửa' : ' need changes') : '',
              due.filter((todo) => todo.role === role).length + (vi ? ' đến hạn' : ' due'),
            ].filter(Boolean);
            return (
              <li key={role}>
                <strong>
                  {workRoleLabel(role, lang)} · {assigned.length}
                </strong>
                <p className='text-xs text-studio-ink-muted'>{details.join(' · ')}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
