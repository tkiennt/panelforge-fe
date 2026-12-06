import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { groupTodosByDue, type MyTodo, type MyTodoDueGroup } from '@/shared/lib/myTodos';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import { Badge, Button, Card, EmptyState, type SurfaceTone } from '@/shared/ui';
import { cn } from '@/lib/utils';

export interface MyTodoListProps {
  todos: readonly MyTodo[];
  /** Hiện tên studio trên từng dòng (cấp 1, khi người dùng ở nhiều studio). */
  showStudio?: boolean;
  /** Hiện chip vai; cấp 3–4 chỉ có một vai nên có thể tắt. */
  showRole?: boolean;
  emptyTitle?: string;
  /** Mặc định điều hướng tới `todo.href`. */
  onOpen?: (todo: MyTodo) => void;
  /** Chip bổ sung của từng dòng (vd số Panel bị gắn cờ ở Bàn việc). */
  renderExtra?: (todo: MyTodo) => React.ReactNode;
  className?: string;
}

const groupTone: Record<MyTodoDueGroup, string> = {
  overdue: 'text-rose-700',
  today: 'text-amber-800',
  week: 'text-studio-ink',
  later: 'text-studio-ink-muted',
  none: 'text-studio-ink-muted',
};

const stateOf = (todo: MyTodo): { key: string; tone: SurfaceTone } | null => {
  if (todo.bucket === 'rework') return { key: 'rework', tone: 'danger' };
  if (todo.bibleCell?.kind === 'EditorLock') return { key: 'toLock', tone: 'warning' };
  if (todo.bucket === 'toReview' && todo.kind === 'review')
    return { key: 'toReview', tone: 'warning' };
  if (todo.waitingReview) return { key: 'waitingReview', tone: 'info' };
  return null;
};

const actionOf = (todo: MyTodo): string => {
  if (todo.kind === 'bible') return 'openBible';
  if (todo.kind === 'edition') return 'openTranslation';
  if (todo.kind === 'review') return 'review';
  if (todo.bucket === 'rework') return 'fix';
  if (todo.waitingReview) return 'view';
  return todo.isInProgress ? 'continue' : 'start';
};

/** CTR-02: danh sách "việc của tôi" nhóm theo hạn, dùng chung cho cả 4 cấp. */
export const MyTodoList: React.FC<MyTodoListProps> = ({
  todos,
  showStudio = false,
  showRole = true,
  emptyTitle,
  onOpen,
  renderExtra,
  className,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const open = onOpen ?? ((todo: MyTodo) => navigate(todo.href));
  const groups = groupTodosByDue(todos);

  if (groups.length === 0)
    return <EmptyState title={emptyTitle ?? t('workspace.myTodos.empty')} className={className} />;

  return (
    <div className={cn('space-y-4', className)} data-testid='my-todo-list'>
      {groups.map(({ group, items }) => (
        <section
          key={group}
          aria-labelledby={`my-todo-group-${group}`}
          data-testid={`my-todo-group-${group}`}
        >
          <h3
            id={`my-todo-group-${group}`}
            className={cn(
              'mb-2 flex items-center gap-2 text-xs font-bold uppercase',
              groupTone[group],
            )}
          >
            {t(`workspace.myTodos.group.${group}`)}
            <Badge tone='neutral' size='sm'>
              {items.length}
            </Badge>
          </h3>
          <ul className='space-y-2'>
            {items.map((todo) => {
              const state = stateOf(todo);
              const cell = todo.bibleCell;
              const meta = cell
                ? [
                    t(`workspace.myTodos.bible.kind.${cell.kind}`),
                    cell.waitingChapterNumbers.length > 0
                      ? t('workspace.myTodos.bible.waitingChapters', {
                          chapters: cell.waitingChapterNumbers.join(', '),
                        })
                      : '',
                  ].filter(Boolean)
                : [
                    todo.edition
                      ? `${todo.edition.originalLanguage.toUpperCase()} → ${todo.edition.languageCode.toUpperCase()}`
                      : workStageLabel(todo.stageName, lang),
                    todo.pages.length > 0
                      ? t('workspace.myWorkHub.pages', { pages: formatPageRanges(todo.pages, '') })
                      : '',
                  ].filter(Boolean);
              const title = cell
                ? `${todo.seriesTitle} · ${cell.entryName ?? ''}${cell.stageName ? ` (${cell.stageName})` : ''}`
                : `${todo.seriesTitle} · ${t('workspace.myWorkHub.chapter', { n: todo.chapterNumber })}${
                    todo.chapterTitle ? `: ${todo.chapterTitle}` : ''
                  }`;
              return (
                <li key={todo.key}>
                  <Card
                    as='article'
                    className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3'
                    data-testid={`my-todo-${todo.key}`}
                  >
                    <div className='min-w-0 flex-1'>
                      <p className='truncate text-sm font-bold text-studio-ink'>{title}</p>
                      <p className='text-xs text-studio-ink-subtle'>{meta.join(' · ')}</p>
                      {cell && todo.note && (
                        <p
                          className='text-xs text-rose-700'
                          data-testid={`my-todo-note-${todo.key}`}
                        >
                          {t('workspace.myTodos.bible.reworkReason', { reason: todo.note })}
                        </p>
                      )}
                    </div>
                    {cell && (
                      <Badge tone='ai' size='sm' data-testid={`my-todo-bible-chip-${todo.key}`}>
                        {t('workspace.myTodos.bible.chip')}
                      </Badge>
                    )}
                    {renderExtra?.(todo)}
                    {showStudio && todo.workspaceName && (
                      <Badge tone='brand' size='sm' data-testid={`my-todo-studio-${todo.key}`}>
                        {todo.workspaceName}
                      </Badge>
                    )}
                    {showRole && (
                      <Badge tone='neutral' size='sm'>
                        {workRoleLabel(todo.role, lang)}
                      </Badge>
                    )}
                    {state && (
                      <Badge tone={state.tone} size='sm'>
                        {t(`workspace.myTodos.state.${state.key}`)}
                      </Badge>
                    )}
                    {todo.dueDate && (
                      <span className={cn('text-xs', groupTone[group])}>
                        {t('workspace.myWorkHub.due', {
                          date: formatWorkDeadline(todo.dueDate, lang),
                        })}
                      </span>
                    )}
                    <Button
                      size='sm'
                      variant={todo.bucket === 'rework' ? 'primary' : 'secondary'}
                      onClick={() => open(todo)}
                      data-testid={`my-todo-open-${todo.key}`}
                    >
                      {t(`workspace.myTodos.action.${actionOf(todo)}`)}
                    </Button>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};
