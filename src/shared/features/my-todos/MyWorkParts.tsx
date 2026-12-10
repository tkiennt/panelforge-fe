import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Timer } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadlineTime, workStageLabel } from '@/shared/lib/workDisplay';
import type { MyTodo } from '@/shared/lib/myTodos';
import { Badge, Button, Panel, ProgressBar } from '@/shared/ui';
import {
  describeTodoDeadline,
  todoActionKey,
  todoTitle,
  MY_WORK_COLUMNS,
  todoColumn,
  type MyWorkColumn,
} from './myWorkBoard';

/** Hạn tương đối: "Quá hạn 2 ngày", "Hạn: 18:00 hôm nay", "Còn 3 ngày", "Chưa có hạn". */
export const TodoDeadlineText: React.FC<{ todo: MyTodo; className?: string }> = ({
  todo,
  className,
}) => {
  const { t, lang } = useTranslation();
  const d = describeTodoDeadline(todo.dueDate);
  const text =
    d.kind === 'none'
      ? t('workspace.myTodos.deadline.none')
      : d.kind === 'overdue'
        ? d.days === 0
          ? t('workspace.myTodos.deadline.overdueToday')
          : t('workspace.myTodos.deadline.overdue', { count: d.days })
        : d.kind === 'today'
          ? t('workspace.myTodos.deadline.todayAt', {
              time: formatWorkDeadlineTime(todo.dueDate, lang),
            })
          : t('workspace.myTodos.deadline.left', { count: d.days });
  const tone =
    d.kind === 'overdue'
      ? 'text-rose-700 font-semibold'
      : d.kind === 'today' || (d.kind === 'left' && d.days <= 2)
        ? 'text-amber-800 font-semibold'
        : 'text-studio-ink-subtle';
  return (
    <span
      className={cn('whitespace-nowrap text-xs', tone, className)}
      data-testid={`my-todo-deadline-${todo.key}`}
    >
      {text}
    </span>
  );
};

/** Badge công đoạn (Concept, Lineart, Color, Lettering…) kèm màu công đoạn của pipeline. */
export const StageBadge: React.FC<{ todo: MyTodo }> = ({ todo }) => {
  const { t, lang } = useTranslation();
  const label = todo.bibleCell
    ? t(`workspace.myTodos.bible.kind.${todo.bibleCell.kind}`)
    : todo.edition
      ? `${todo.edition.originalLanguage.toUpperCase()} → ${todo.edition.languageCode.toUpperCase()}`
      : workStageLabel(todo.stageName, lang);
  if (!label) return null;
  const color = todo.lot?.stageColorCode;
  return (
    <Badge
      tone='neutral'
      size='sm'
      className='max-w-[12rem]'
      data-testid={`my-todo-stage-${todo.key}`}
    >
      <span
        className='size-2 shrink-0 rounded-full bg-studio-ink-subtle'
        style={color ? { backgroundColor: color } : undefined}
        aria-hidden='true'
      />
      <span className='truncate'>{label}</span>
    </Badge>
  );
};

/** Thanh tiến độ tổng: ô đã duyệt / tổng ô trong các lô đang giao. */
export const MyWorkProgress: React.FC<{
  done: number;
  total: number;
  percent: number;
  loading?: boolean;
}> = ({ done, total, percent, loading }) => {
  const { t } = useTranslation();
  // Không có ô lưới nào (vd. chỉ việc Bible/kịch bản): thanh 0% chỉ gây hiểu nhầm.
  if (loading || total === 0) return null;
  return (
    <div
      className='flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-studio-line-soft bg-studio-paper-pure px-4 py-3 shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
      data-testid='my-work-progress'
    >
      <span className='text-xs font-semibold text-studio-ink'>
        {t('workspace.myTodos.progress.title')}
      </span>
      <ProgressBar
        value={done}
        max={total}
        tone='success'
        label={t('workspace.myTodos.progress.title')}
        className='min-w-[10rem] flex-1'
      />
      <span className='whitespace-nowrap text-xs text-studio-ink-muted'>
        <strong className='font-mono text-sm text-emerald-700'>{percent}%</strong> ·{' '}
        {t('workspace.myTodos.progress.summary', { done, total })}
      </span>
    </div>
  );
};

/** Thời gian còn lại tới hạn, cập nhật mỗi phút. */
const useCountdown = (dueDate: string | null) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!dueDate) return;
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [dueDate]);
  if (!dueDate) return null;
  const due = Date.parse(dueDate);
  if (Number.isNaN(due)) return null;
  const diff = due - now;
  const mins = Math.floor(Math.abs(diff) / 60_000);
  return {
    late: diff < 0,
    d: Math.floor(mins / 1440),
    h: Math.floor((mins % 1440) / 60),
    m: mins % 60,
  };
};

/** Focus mode: một việc quan trọng nhất cần làm ngay kèm đếm ngược tới hạn. */
export const FocusTaskCard: React.FC<{ todo: MyTodo | null; loading?: boolean }> = ({
  todo,
  loading,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const countdown = useCountdown(todo?.dueDate ?? null);
  if (loading) return null;
  const countdownText = countdown
    ? countdown.d > 0
      ? t('workspace.myTodos.countdown.dhm', { d: countdown.d, h: countdown.h })
      : countdown.h > 0
        ? t('workspace.myTodos.countdown.hm', { h: countdown.h, m: countdown.m })
        : t('workspace.myTodos.countdown.m', { m: countdown.m })
    : null;
  return (
    <section
      aria-label={t('workspace.myTodos.focus.title')}
      data-testid='my-work-focus'
      className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-studio-accent-border bg-studio-accent-soft/35 px-4 py-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
    >
      {!todo ? (
        <div className='flex items-center gap-2 text-xs text-studio-ink-subtle'>
          <Flame className='size-4 shrink-0 text-accent-dark' aria-hidden='true' />
          <span className='font-semibold text-studio-ink'>{t('workspace.myTodos.focus.title')}:</span>
          <span>{t('workspace.myTodos.focus.empty')}</span>
        </div>
      ) : (
        <>
          <div className='flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1'>
            <span className='inline-flex items-center gap-1.5 text-xs font-bold text-accent-dark'>
              <Flame className='size-4 shrink-0' aria-hidden='true' />
              {t('workspace.myTodos.focus.title')}
            </span>
            <StageBadge todo={todo} />
            <span className='min-w-0 truncate text-sm font-bold text-studio-ink'>
              {todoTitle(todo, (n) => t('workspace.myWorkHub.chapter', { n }))}
            </span>
            {todo.pages.length > 0 && (
              <span className='text-xs text-studio-ink-subtle'>
                · {t('workspace.myWorkHub.pages', { pages: formatPageRanges(todo.pages, '') })}
              </span>
            )}
          </div>
          <div className='flex shrink-0 items-center gap-2.5'>
            <div
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
                countdown?.late
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted',
              )}
              data-testid='my-work-focus-countdown'
            >
              <Timer className='size-3.5 shrink-0' aria-hidden='true' />
              <span>
                {countdown
                  ? countdown.late
                    ? `${t('workspace.myTodos.focus.overdueBy')} ${countdownText}`
                    : `${t('workspace.myTodos.focus.timeLeft')} ${countdownText}`
                  : t('workspace.myTodos.focus.noDeadline')}
              </span>
            </div>
            <Button
              size='sm'
              variant='primary'
              onClick={() => navigate(todo.href)}
              data-testid='my-work-focus-open'
            >
              {t(`workspace.myTodos.action.${todoActionKey(todo)}`)}
            </Button>
          </div>
        </>
      )}
    </section>
  );
};

const COLUMN_TONE: Record<MyWorkColumn, string> = {
  todo: 'bg-emerald-500',
  doing: 'bg-amber-500',
  review: 'bg-blue-500',
  fix: 'bg-rose-500',
};

/** Kanban: Cần làm → Đang làm → Chờ duyệt → Sửa chữa (chỉ việc còn mở). */
export const MyWorkBoard: React.FC<{ todos: readonly MyTodo[]; showStudio?: boolean }> = ({
  todos,
  showStudio,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4' data-testid='my-work-board'>
      {MY_WORK_COLUMNS.map((column) => {
        const items = todos.filter((todo) => todoColumn(todo) === column);
        return (
          <section
            key={column}
            aria-labelledby={`my-work-col-${column}`}
            className='flex min-w-0 flex-col gap-2 rounded-xl border border-studio-line-soft bg-studio-paper/70 p-2'
            data-testid={`my-work-column-${column}`}
          >
            <h3
              id={`my-work-col-${column}`}
              className='flex items-center gap-2 px-1 text-xs font-bold uppercase text-studio-ink'
            >
              <span className={cn('size-2 rounded-full', COLUMN_TONE[column])} aria-hidden='true' />
              {t(`workspace.myTodos.column.${column}`)}
              <Badge tone='neutral' size='sm'>
                {items.length}
              </Badge>
            </h3>
            {items.length === 0 ? (
              <p className='px-1 py-3 text-center text-xs text-studio-ink-faint'>
                {t('workspace.myTodos.boardEmpty')}
              </p>
            ) : (
              items.map((todo) => (
                <button
                  key={todo.key}
                  type='button'
                  onClick={() => navigate(todo.href)}
                  className='focus-ring w-full cursor-pointer space-y-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure p-2.5 text-left shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition-colors hover:border-studio-accent-border'
                  data-testid={`my-work-card-${todo.key}`}
                >
                  <StageBadge todo={todo} />
                  <p className='line-clamp-2 text-xs font-bold text-studio-ink'>
                    {todoTitle(todo, (n) => t('workspace.myWorkHub.chapter', { n }))}
                  </p>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    {showStudio && todo.workspaceName && (
                      <Badge tone='brand' size='sm'>
                        {todo.workspaceName}
                      </Badge>
                    )}
                    <TodoDeadlineText todo={todo} />
                  </div>
                </button>
              ))
            )}
          </section>
        );
      })}
    </div>
  );
};
