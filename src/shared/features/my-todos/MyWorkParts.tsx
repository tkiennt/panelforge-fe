import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  formatWorkDeadline,
  formatWorkDeadlineTime,
  workStageLabel,
} from '@/shared/lib/workDisplay';
import type { MyTodo } from '@/shared/lib/myTodos';
import { Badge, Panel, ProgressBar, Pressable } from '@/shared/ui';
import {
  describeTodoDeadline,
  overdueHoursUnderDay,
  todoTitle,
  MY_WORK_COLUMNS,
  todoColumn,
  type MyWorkColumn,
} from './myWorkBoard';

/** Hạn tương đối: "Quá hạn 2 ngày", "Hạn: 18:00 hôm nay", "Còn 3 ngày", "Chưa có hạn". */
export const TodoDeadlineText: React.FC<{
  todo: MyTodo;
  className?: string;
  /** Dòng đã nằm dưới tiêu đề "Quá hạn": chỉ ghi số ngày trễ. */
  underOverdue?: boolean;
  /** `flat`: không tô cam/vàng cho hạn sắp tới, chỉ đỏ khi quá hạn. */
  flat?: boolean;
}> = ({ todo, className, underOverdue = false, flat = false }) => {
  const { t, lang } = useTranslation();
  const d = describeTodoDeadline(todo.dueDate);
  // Trễ dưới 24 giờ ghi theo giờ, từ 24 giờ ghi theo ngày: mọi nơi dùng cùng một cách ghi.
  const lateHours = d.kind === 'overdue' ? overdueHoursUnderDay(todo.dueDate) : null;
  const text =
    d.kind === 'none'
      ? t('workspace.myTodos.deadline.none')
      : d.kind === 'overdue'
        ? lateHours !== null
          ? t('workspace.myTodos.deadline.overdueHours', { count: lateHours })
          : t('workspace.myTodos.deadline.overdue', { count: Math.max(1, d.days) })
        : d.kind === 'today'
          ? t('workspace.myTodos.deadline.todayAt', {
              time: formatWorkDeadlineTime(todo.dueDate, lang),
            })
          : t('workspace.myTodos.deadline.left', { count: d.days });
  const tone =
    d.kind === 'overdue'
      ? 'text-studio-danger font-semibold'
      : !flat && (d.kind === 'today' || (d.kind === 'left' && d.days <= 2))
        ? 'text-studio-warning font-semibold'
        : flat
          ? 'text-studio-ink-muted'
          : 'text-studio-ink-subtle';
  return (
    <span
      className={cn('whitespace-nowrap text-xs', tone, className)}
      title={todo.dueDate ? formatWorkDeadline(todo.dueDate, lang) : undefined}
      data-testid={`my-todo-deadline-${todo.key}`}
    >
      {underOverdue && d.kind === 'overdue' && lateHours === null ? (
        <>
          <span aria-hidden='true'>
            {t('workspace.myTodos.deadline.overdueShort', { count: Math.max(1, d.days) })}
          </span>
          <span className='sr-only'>{text}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
};

/** Nhãn công đoạn dạng chữ (Concept, Lineart, Color, Lettering…) kèm màu công đoạn của pipeline. */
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
    <span
      className='inline-flex max-w-[12rem] items-center gap-1.5 text-xs font-semibold text-studio-ink'
      data-testid={`my-todo-stage-${todo.key}`}
    >
      <span
        className='size-2 shrink-0 rounded-full bg-studio-ink-subtle'
        style={color ? { backgroundColor: color } : undefined}
        aria-hidden='true'
      />
      <span className='truncate'>{label}</span>
    </span>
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
      className='border-t border-studio-line pt-4 flex flex-wrap items-center gap-x-4 gap-y-2'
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
        <strong className='font-mono text-sm text-studio-success'>{percent}%</strong> ·{' '}
        {t('workspace.myTodos.progress.summary', { done, total })}
      </span>
    </div>
  );
};

const COLUMN_TONE: Record<MyWorkColumn, string> = {
  todo: 'bg-studio-success',
  doing: 'bg-studio-warning',
  review: 'bg-studio-info',
  fix: 'bg-studio-danger',
};

const FLAT_COLUMN_TONE: Record<MyWorkColumn, string> = {
  todo: 'bg-studio-accent',
  doing: 'bg-studio-accent',
  review: 'bg-studio-line-strong',
  fix: 'bg-studio-danger',
};

/** Kanban: Cần làm → Đang làm → Chờ duyệt → Sửa chữa (chỉ việc còn mở). */
export const MyWorkBoard: React.FC<{
  todos: readonly MyTodo[];
  showStudio?: boolean;
  flat?: boolean;
}> = ({ todos, showStudio, flat = false }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  if (flat) {
    return (
      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-4' data-testid='my-work-board'>
        {MY_WORK_COLUMNS.map((column) => {
          const items = todos.filter((todo) => todoColumn(todo) === column);
          return (
            <section
              key={column}
              aria-labelledby={`my-work-col-${column}`}
              className='flex min-w-0 flex-col gap-2'
              data-testid={`my-work-column-${column}`}
            >
              <div className='flex min-h-12 items-center gap-2 border-b border-studio-line'>
                <span
                  className={cn('size-2 shrink-0', FLAT_COLUMN_TONE[column])}
                  aria-hidden='true'
                />
                <h3 id={`my-work-col-${column}`} className='text-sm font-bold text-studio-ink'>
                  {t(`workspace.myTodos.column.${column}`)}
                </h3>
                <span className='text-[13px] font-semibold tabular-nums text-studio-ink-muted'>
                  {items.length}
                </span>
              </div>
              {items.length === 0 ? (
                <p className='py-3 text-xs text-studio-ink-muted'>
                  {t('workspace.myTodos.boardEmpty')}
                </p>
              ) : (
                items.map((todo) => (
                  <Pressable
                    key={todo.key}
                    type='button'
                    onClick={() => navigate(todo.href)}
                    className='focus-ring w-full cursor-pointer space-y-1 rounded-none border border-studio-line bg-studio-paper-pure p-3 text-left transition-colors hover:border-studio-ink hover:bg-studio-hover'
                    data-testid={`my-work-card-${todo.key}`}
                  >
                    <p className='text-xs font-medium text-studio-ink-muted'>
                      {todo.bibleCell
                        ? t(`workspace.myTodos.bible.kind.${todo.bibleCell.kind}`)
                        : todo.edition
                          ? `${todo.edition.originalLanguage.toUpperCase()} → ${todo.edition.languageCode.toUpperCase()}`
                          : workStageLabel(todo.stageName, lang)}
                    </p>
                    <p className='line-clamp-2 text-sm font-bold text-studio-ink'>
                      {todoTitle(todo, (n) => t('workspace.myWorkHub.chapter', { n }))}
                    </p>
                    <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-studio-ink-muted'>
                      {showStudio && todo.workspaceName && <span>{todo.workspaceName}</span>}
                      <TodoDeadlineText todo={todo} flat />
                    </div>
                  </Pressable>
                ))
              )}
            </section>
          );
        })}
      </div>
    );
  }
  return (
    <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4' data-testid='my-work-board'>
      {MY_WORK_COLUMNS.map((column) => {
        const items = todos.filter((todo) => todoColumn(todo) === column);
        return (
          <section
            key={column}
            aria-labelledby={`my-work-col-${column}`}
            className='border-t border-studio-line pt-4 flex min-w-0 flex-col gap-2'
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
              <p className='px-1 py-3 text-center text-xs text-studio-ink-subtle'>
                {t('workspace.myTodos.boardEmpty')}
              </p>
            ) : (
              items.map((todo) => (
                <Pressable
                  key={todo.key}
                  type='button'
                  onClick={() => navigate(todo.href)}
                  className='focus-ring w-full cursor-pointer space-y-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure p-2.5 text-left transition-colors hover:border-studio-accent-border'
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
                </Pressable>
              ))
            )}
          </section>
        );
      })}
    </div>
  );
};
