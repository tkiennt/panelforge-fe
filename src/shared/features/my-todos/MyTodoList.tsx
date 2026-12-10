import React, { useState } from 'react';
import { StickyNote } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { groupTodosByDue, type MyTodo, type MyTodoDueGroup } from '@/shared/lib/myTodos';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import { StageBadge, TodoDeadlineText } from './MyWorkParts';
import { EDITION_STEP_TONE } from '@/shared/features/language-edition/editionFlow';
import { groupTodosByChapterList, todoActionKey, todoTitle } from './myWorkBoard';
import { Badge, Button, Card, EmptyState, type SurfaceTone } from '@/shared/ui';
import { cn } from '@/lib/utils';

export interface MyTodoListProps {
  todos: readonly MyTodo[];
  /** Hiện tên studio trên từng dòng (cấp 1, khi người dùng ở nhiều studio). */
  showStudio?: boolean;
  /** Hiện chip vai; cấp 3–4 chỉ có một vai nên có thể tắt. */
  showRole?: boolean;
  showSeries?: boolean;
  emptyTitle?: string;
  compactEmpty?: boolean;
  /** Mặc định điều hướng tới `todo.href`. */
  onOpen?: (todo: MyTodo) => void;
  /** Gộp các lô cùng chương của cùng người thành 1 dòng. */
  groupByChapter?: boolean;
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
  if (todo.waitingPrevStage) return { key: 'waitingPrevStage', tone: 'neutral' };
  return null;
};

/** CTR-02: danh sách "việc của tôi" nhóm theo hạn, dùng chung cho cả 4 cấp. */
export const MyTodoList: React.FC<MyTodoListProps> = ({
  todos,
  showStudio = false,
  showRole = true,
  showSeries = true,
  emptyTitle,
  compactEmpty = false,
  onOpen,
  groupByChapter = false,
  renderExtra,
  className,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const open = onOpen ?? ((todo: MyTodo) => navigate(todo.href));
  const groups = groupTodosByDue(todos);

  if (groups.length === 0)
    return (
      <EmptyState
        size={compactEmpty ? 'sm' : 'md'}
        title={emptyTitle ?? t('workspace.myTodos.empty')}
        className={className}
      />
    );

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
            {(groupByChapter
              ? groupTodosByChapterList(items)
              : items.map((item) => ({ primary: item, extras: [] as MyTodo[] }))
            ).map(({ primary: todo, extras }) => (
              <li key={todo.key}>
                <TodoRow
                  todo={todo}
                  extras={extras}
                  showStudio={showStudio}
                  showRole={showRole}
                  showSeries={showSeries}
                  onOpen={open}
                  extra={renderExtra?.(todo)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

interface TodoRowProps {
  todo: MyTodo;
  extras?: MyTodo[];
  showStudio: boolean;
  showRole: boolean;
  showSeries: boolean;
  onOpen: (todo: MyTodo) => void;
  extra?: React.ReactNode;
}

/** Một việc dạng gọn: công đoạn · tiêu đề · badge mỏng · hạn tương đối · nút chính; ghi chú mở khi cần. */
const TodoRow: React.FC<TodoRowProps> = ({
  todo,
  extras = [],
  showStudio,
  showRole,
  showSeries,
  onOpen,
  extra,
}) => {
  const { t, lang } = useTranslation();
  const [notesOpen, setNotesOpen] = useState(false);
  const state = stateOf(todo);
  const cell = todo.bibleCell;
  const edition = todo.edition;
  const pagesText =
    !cell && todo.pages.length > 0
      ? t('workspace.myWorkHub.pages', { pages: formatPageRanges(todo.pages, '') })
      : cell && cell.waitingChapterNumbers.length > 0
        ? t('workspace.myTodos.bible.waitingChapters', {
            chapters: cell.waitingChapterNumbers.join(', '),
          })
        : '';
  // Bible: lý do vẽ lại luôn hiện; việc lưới: brief + nhận xét gần nhất mở bằng "Xem ghi chú".
  const feedback = cell ? null : todo.note;
  const hasNotes = Boolean(todo.brief || feedback);
  return (
    <Card
      as='article'
      className='group flex flex-col gap-2 px-4 py-3 shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
      data-testid={`my-todo-${todo.key}`}
    >
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
        <div className='min-w-0 flex-1 space-y-1 max-sm:basis-full'>
          <div className='flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2'>
            <StageBadge todo={todo} />
            <p className='min-w-0 break-words text-sm font-bold text-studio-ink'>
              {todoTitle(todo, (n) => t('workspace.myWorkHub.chapter', { n }), showSeries)}
            </p>
          </div>
          <div className='flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-subtle'>
            {cell && (
              <Badge tone='ai' size='sm' data-testid={`my-todo-bible-chip-${todo.key}`}>
                {t('workspace.myTodos.bible.chip')}
              </Badge>
            )}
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
                {state.key === 'waitingPrevStage' && todo.awaitingStageName
                  ? t('workspace.myTodos.state.waitingStage', {
                      stage: workStageLabel(todo.awaitingStageName, lang),
                    })
                  : t(`workspace.myTodos.state.${state.key}`)}
              </Badge>
            )}
            {extra}
            {edition && (
              <>
                {todo.pages.length === 0 && (
                  <span>{t('production.translationEdition.pageCount', { n: edition.pageCount })}</span>
                )}
                {!(state?.key === 'waitingReview' && edition.status === 'Submitted') && (
                  <Badge tone={EDITION_STEP_TONE[edition.status]} size='sm'>
                    {t(`production.translationEdition.step.${edition.status}`)}
                  </Badge>
                )}
                {edition.isSourceOutdated && (
                  <Badge tone='warning' size='sm'>
                    {t('production.translationEdition.sourceOutdatedShort')}
                  </Badge>
                )}
              </>
            )}
            {pagesText && <span>{pagesText}</span>}
            {extras.map((sub) => {
              const subStatusKey = sub.waitingPrevStage
                ? 'chipWaiting'
                : sub.bucket === 'rework'
                  ? 'chipRework'
                  : sub.waitingReview
                    ? 'chipReview'
                    : sub.isInProgress
                      ? 'chipDoing'
                      : 'chipStart';
              const subToneClass = sub.waitingPrevStage
                ? 'border-dashed border-studio-line-soft opacity-70 cursor-default'
                : 'border-studio-line-control hover:border-studio-accent-border cursor-pointer';
              return (
                <button
                  key={sub.key}
                  type='button'
                  disabled={Boolean(sub.waitingPrevStage)}
                  onClick={() => {
                    if (!sub.waitingPrevStage) onOpen(sub);
                  }}
                  title={t(`workspace.myTodos.action.${todoActionKey(sub)}`)}
                  data-testid={`my-todo-open-${sub.key}`}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs focus-visible:outline-2 focus-visible:outline-studio-accent',
                    subToneClass,
                  )}
                >
                  <span data-testid={`my-todo-${sub.key}`} className='inline-flex items-center gap-1'>
                    <StageBadge todo={sub} />
                    <span className='pr-1 text-[11px] font-medium text-studio-ink-muted'>
                      {t(`workspace.myWorkHub.${subStatusKey}`)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {cell && todo.note && (
            <p className='text-xs text-rose-700' data-testid={`my-todo-note-${todo.key}`}>
              {t('workspace.myTodos.bible.reworkReason', { reason: todo.note })}
            </p>
          )}
        </div>
        <div className='ml-auto flex shrink-0 items-center gap-3'>
          <div className='w-28 shrink-0 text-right'>
            {todo.dueDate ? (
              <TodoDeadlineText todo={todo} />
            ) : (
              <span className='text-xs text-studio-ink-subtle'>—</span>
            )}
          </div>
          <div className='flex shrink-0 items-center gap-1.5'>
          {hasNotes && (
            // Dòng có nhận xét của Editor luôn hiện nút xem ghi chú; brief chỉ hiện khi rê chuột/focus.
            <Button
              size='sm'
              variant='ghost'
              aria-expanded={notesOpen}
              onClick={() => setNotesOpen((v) => !v)}
              className={
                feedback
                  ? 'opacity-100'
                  : 'opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100'
              }
              data-testid={`my-todo-notes-${todo.key}`}
            >
              <StickyNote className='size-3.5' aria-hidden='true' />
              {t(notesOpen ? 'workspace.myTodos.notes.hide' : 'workspace.myTodos.notes.show')}
            </Button>
          )}
          <Button
            size='sm'
            variant={todo.waitingPrevStage || todo.waitingReview ? 'secondary' : 'primary'}
            onClick={() => onOpen(todo)}
            data-testid={`my-todo-open-${todo.key}`}
          >
            {t(`workspace.myTodos.action.${todoActionKey(todo)}`)}
          </Button>
        </div>
        </div>
      </div>
      {notesOpen && hasNotes && (
        <div className='space-y-1.5 border-t border-studio-line-soft pt-2 text-xs'>
          {todo.brief && (
            <p className='text-studio-ink'>
              <span className='font-semibold'>{t('workspace.myTodos.notes.brief')}:</span>{' '}
              {todo.brief}
            </p>
          )}
          {feedback && (
            <p className='text-rose-800'>
              <span className='font-semibold'>{t('workspace.myTodos.notes.feedback')}:</span>{' '}
              {feedback}
            </p>
          )}
        </div>
      )}
    </Card>
  );
};
