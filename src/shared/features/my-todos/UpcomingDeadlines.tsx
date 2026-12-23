import React, { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Panel } from '@/shared/ui';
import { cn } from '@/lib/utils';
import { upcomingTodos, type MyTodo } from '@/shared/lib/myTodos';
import { formatWorkDeadline, workDaysRemaining, workRoleLabel } from '@/shared/lib/workDisplay';
import { useNavigate } from 'react-router-dom';

const dotTone = (todo: MyTodo) =>
  todo.bucket === 'rework'
    ? 'bg-studio-danger'
    : todo.waitingReview
      ? 'bg-studio-warning'
      : todo.isInProgress
        ? 'bg-studio-info'
        : 'bg-studio-ink-faint';

export interface UpcomingDeadlinesProps {
  todos: readonly MyTodo[];
  /** Số ngày tới tính từ hôm nay. */
  days?: number;
  /** Số dòng tối đa dưới dải ngày. */
  limit?: number;
  /** Có dải ngày (cấp 1); cấp 2 chỉ hiện danh sách. */
  showStrip?: boolean;
  showStudio?: boolean;
  title: string;
  loading?: boolean;
  testId?: string;
}

/** CTR-03: hạn sắp tới của tôi; ẩn khi không có hạn nào trong khoảng. */
export const UpcomingDeadlines: React.FC<UpcomingDeadlinesProps> = ({
  todos,
  days = 14,
  limit = 5,
  showStrip = false,
  showStudio = false,
  title,
  loading = false,
  testId = 'upcoming-deadlines',
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [now] = React.useState(() => new Date());
  const upcoming = useMemo(() => upcomingTodos(todos, days, now), [todos, days, now]);

  const byDay = useMemo(() => {
    const map = new Map<number, MyTodo[]>();
    for (const todo of upcoming) {
      const d = workDaysRemaining(new Date(todo.dueDate!), now);
      map.set(d, [...(map.get(d) ?? []), todo]);
    }
    return map;
  }, [upcoming, now]);

  if (!loading && upcoming.length === 0) return null;
  const dayFmt = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' });

  return (
    <Panel
      title={title}
      icon={CalendarClock}
      count={loading ? undefined : upcoming.length}
      loading={loading}
      data-testid={testId}
    >
      {showStrip && (
        <ol
          className='mb-3 grid grid-cols-[repeat(15,minmax(0,1fr))] gap-0.5'
          aria-label={title}
          data-testid={`${testId}-strip`}
        >
          {Array.from({ length: days + 1 }, (_, d) => {
            const items = byDay.get(d) ?? [];
            const date = new Date(now.getTime() + d * 86_400_000);
            const label = dayFmt.format(date);
            return (
              <li
                key={d}
                className={cn(
                  'flex min-h-10 flex-col items-center gap-1 rounded py-1',
                  d === 0 ? 'bg-studio-accent-soft' : items.length > 0 && 'bg-studio-hover',
                )}
                title={
                  items.length > 0
                    ? `${label}: ${items.map((i) => `${i.seriesTitle} ${t('workspace.myWorkHub.chapter', { n: i.chapterNumber })}`).join(', ')}`
                    : label
                }
              >
                <span className='text-xs tabular-nums text-studio-ink-subtle'>
                  {date.getDate()}
                </span>
                <span className='flex flex-wrap justify-center gap-0.5'>
                  {items.slice(0, 3).map((i) => (
                    <span key={i.key} className={cn('h-1.5 w-1.5 rounded-full', dotTone(i))} />
                  ))}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <ul className='space-y-1.5'>
        {upcoming.slice(0, limit).map((todo) => (
          <li key={todo.key}>
            <button
              type='button'
              onClick={() => navigate(todo.href)}
              className='focus-ring flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs hover:bg-studio-hover cursor-pointer'
              data-testid={`${testId}-item-${todo.key}`}
            >
              <span className={cn('h-2 w-2 shrink-0 rounded-full', dotTone(todo))} />
              <span className='w-20 shrink-0 tabular-nums font-semibold text-studio-ink'>
                {formatWorkDeadline(todo.dueDate, lang)}
              </span>
              <span className='min-w-0 flex-1 truncate text-studio-ink-muted'>
                {showStudio && todo.workspaceName ? `${todo.workspaceName} · ` : ''}
                {todo.seriesTitle} · {t('workspace.myWorkHub.chapter', { n: todo.chapterNumber })}
              </span>
              <span className='shrink-0 text-studio-ink-subtle'>
                {workRoleLabel(todo.role, lang)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
};
