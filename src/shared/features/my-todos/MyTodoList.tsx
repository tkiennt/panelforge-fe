import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brush,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Folder,
  Languages,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import {
  groupTodosByDue,
  todoState,
  type MyTodo,
  type MyTodoDueGroup,
  type MyTodoKind,
} from '@/shared/lib/myTodos';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import { StageBadge, TodoDeadlineText } from './MyWorkParts';
import { EDITION_STEP_TONE } from '@/shared/features/language-edition/editionFlow';
import { groupTodosByChapterList, todoActionKey, todoTitle } from './myWorkBoard';
import { Badge, Button, EmptyState, type SurfaceTone } from '@/shared/ui';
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
  /** Việc nên làm trước: dòng chứa việc này được đánh dấu "Làm trước". */
  focusKey?: string | null;
  /** Danh sách phẳng của Tổng quan: không thẻ, chỉ việc làm trước có nút đặc. */
  flat?: boolean;
  className?: string;
}

const groupTone: Record<MyTodoDueGroup, string> = {
  overdue: 'text-studio-danger',
  today: 'text-studio-warning',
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
  focusKey,
  flat = false,
  className,
}) => {
  const { t } = useTranslation();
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
    <div className={cn(flat ? 'space-y-8' : 'space-y-4', className)} data-testid='my-todo-list'>
      {groups.map(({ group, items }, groupIndex) => {
        const bibleItems = items.filter((item) => item.kind === 'bible');
        const foldBibleItems = bibleItems.length >= 3;
        const GroupHeading = flat ? 'h2' : 'h3';
        const groupLabel = t(
          `workspace.myTodos.group.${flat && group === 'later' && groupIndex === 0 ? 'nearest' : group}`,
        );
        const firstBibleKey = bibleItems[0]?.key;
        const displayItems = groupByChapter
          ? groupTodosByChapterList(items)
          : items.map((item) => ({ primary: item, extras: [] as MyTodo[] }));

        return (
          <section
            key={group}
            aria-labelledby={`my-todo-group-${group}`}
            data-testid={`my-todo-group-${group}`}
          >
            <GroupHeading
              id={`my-todo-group-${group}`}
              className={
                flat
                  ? cn(
                      'mb-1 text-lg font-bold',
                      group === 'overdue' ? 'text-rose-700' : 'text-studio-ink',
                    )
                  : cn('mb-2 flex items-center gap-2 text-xs font-bold uppercase', groupTone[group])
              }
            >
              {groupLabel}
              {!flat && (
                <span className='tabular-nums font-semibold text-studio-ink-subtle'>
                  {items.length}
                </span>
              )}
            </GroupHeading>
            <ul
              className={
                flat
                  ? 'divide-y divide-studio-line border-b border-studio-line'
                  : 'divide-y divide-studio-line-soft border-t border-studio-line-soft'
              }
            >
              {displayItems.map(({ primary: todo, extras }) => {
                if (foldBibleItems && todo.kind === 'bible') {
                  if (todo.key !== firstBibleKey) return null;
                  return (
                    <li key={todo.key} data-testid={`my-todo-bible-fold-${group}`}>
                      <details
                        className='group/fold'
                        open={bibleItems.some((item) => item.key === focusKey)}
                      >
                        <summary
                          className={cn(
                            'flex cursor-pointer list-none items-center font-bold text-studio-ink transition-colors hover:bg-studio-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]',
                            flat ? 'gap-3 px-2 py-4 text-base' : 'gap-2 px-4 py-3 text-sm',
                          )}
                        >
                          {flat && (
                            <Folder
                              className='size-7 shrink-0'
                              strokeWidth={1.5}
                              aria-hidden='true'
                            />
                          )}
                          <ChevronRight
                            className='h-4 w-4 text-studio-ink-subtle transition-transform group-open/fold:rotate-90'
                            aria-hidden='true'
                          />
                          {t(`workspace.myTodos.bible.${flat ? 'foldedFlat' : 'folded'}`, {
                            count: bibleItems.length,
                          })}
                        </summary>
                        <ul className='divide-y divide-studio-line-soft border-t border-studio-line-soft'>
                          {bibleItems.map((bibleTodo) => (
                            <li key={bibleTodo.key}>
                              <TodoRow
                                todo={bibleTodo}
                                showStudio={showStudio}
                                showRole={showRole}
                                showSeries={showSeries}
                                onOpen={open}
                                extra={renderExtra?.(bibleTodo)}
                                focused={Boolean(focusKey) && bibleTodo.key === focusKey}
                                flat={flat}
                              />
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  );
                }

                return (
                  <li key={todo.key}>
                    {groupByChapter && todo.kind === 'lot' ? (
                      <ChapterTodoCard
                        todos={[todo, ...extras]}
                        showStudio={showStudio}
                        showRole={showRole}
                        showSeries={showSeries}
                        onOpen={open}
                        renderExtra={renderExtra}
                        focused={
                          Boolean(focusKey) && [todo, ...extras].some((x) => x.key === focusKey)
                        }
                        focusKey={focusKey}
                        flat={flat}
                      />
                    ) : (
                      <TodoRow
                        todo={todo}
                        extras={extras}
                        showStudio={showStudio}
                        showRole={showRole}
                        showSeries={showSeries}
                        onOpen={open}
                        extra={renderExtra?.(todo)}
                        focused={Boolean(focusKey) && todo.key === focusKey}
                        flat={flat}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

const KIND_ICON: Record<MyTodoKind, LucideIcon> = {
  lot: Brush,
  script: FileText,
  review: ClipboardCheck,
  edition: Languages,
  bible: BookOpen,
};

/** Nút mở việc ở danh sách phẳng: việc làm trước dùng nút đặc, việc khác là chữ kèm mũi tên. */
const FlatOpenButton: React.FC<{
  todo: MyTodo;
  solid: boolean;
  onOpen: (todo: MyTodo) => void;
}> = ({ todo, solid, onOpen }) => {
  const { t } = useTranslation();
  const key = todoActionKey(todo);
  const label = t(
    `workspace.myTodos.action.${
      todo.kind !== 'script'
        ? key
        : key === 'continue'
          ? 'continueScript'
          : key === 'view'
            ? 'viewScript'
            : key
    }`,
  );
  return (
    <Button
      size='sm'
      variant={solid ? 'primary' : 'ghost'}
      onClick={() => onOpen(todo)}
      className={cn('min-h-11 rounded-lg text-sm shadow-none', !solid && 'px-2 text-studio-ink')}
      data-testid={`my-todo-open-${todo.key}`}
    >
      {label}
      {!solid && <ArrowRight className='size-4' aria-hidden='true' />}
    </Button>
  );
};

/** Hạn ở danh sách phẳng: ngày, rồi thời gian còn lại. */
const FlatDeadline: React.FC<{ todo: MyTodo }> = ({ todo }) => {
  const { lang } = useTranslation();
  if (!todo.dueDate) return null;
  return (
    <span className='shrink-0 leading-snug sm:text-right'>
      <span className='block text-sm tabular-nums text-studio-ink'>
        {formatWorkDeadline(todo.dueDate, lang)}
      </span>
      <TodoDeadlineText todo={todo} underOverdue />
    </span>
  );
};

/** Một việc ở danh sách phẳng: biểu tượng · tiêu đề và dòng phụ · hạn · nút. */
const FlatTodoRow: React.FC<TodoRowProps> = ({
  todo,
  showStudio,
  showRole,
  showSeries,
  onOpen,
  extra,
  focused = false,
}) => {
  const { t, lang } = useTranslation();
  const [notesOpen, setNotesOpen] = useState(false);
  const Icon = KIND_ICON[todo.kind];
  const state = stateOf(todo);
  const { bibleCell: cell, edition } = todo;
  const full = todoTitle(todo, (n) => t('workspace.myWorkHub.chapter', { n }), showSeries);
  const chapter = t('workspace.myWorkHub.chapter', { n: todo.chapterNumber });
  const short = `${showSeries ? `${todo.seriesTitle} · ` : ''}${chapter}`;
  const subtitle = !cell && full.startsWith(`${short}: `) ? full.slice(short.length + 2) : '';
  const stage = cell
    ? t(`workspace.myTodos.bible.kind.${cell.kind}`)
    : edition
      ? `${edition.originalLanguage.toUpperCase()} → ${edition.languageCode.toUpperCase()}`
      : todo.kind === 'script' && todo.waitingReview
        ? t('workspace.myTodos.script.waitingReview')
        : todo.kind === 'script' && !subtitle && todo.isInProgress
          ? t('workspace.myTodos.script.inProgress')
          : workStageLabel(todo.stageName, lang);
  const stateText =
    !state || todo.kind === 'script'
      ? ''
      : state.key === 'waitingPrevStage' && todo.awaitingStageName
        ? t('workspace.myTodos.state.waitingStage', {
            stage: workStageLabel(todo.awaitingStageName, lang),
          })
        : t(`workspace.myTodos.state.${state.key}`);
  const editionStep =
    edition && !(state?.key === 'waitingReview' && edition.status === 'InReview')
      ? t(`production.translationEdition.step.${edition.status}`)
      : '';
  const pages =
    !cell && todo.pages.length > 0
      ? t('workspace.myWorkHub.pages', { pages: formatPageRanges(todo.pages, '') })
      : cell && cell.waitingChapterNumbers.length > 0
        ? t('workspace.myTodos.bible.waitingChapters', {
            chapters: cell.waitingChapterNumbers.join(', '),
          })
        : edition
          ? t('production.translationEdition.pageCount', { n: edition.pageCount })
          : '';
  const feedback = cell ? null : todo.note;
  const hasNotes = Boolean(todo.brief || feedback);
  const meta: React.ReactNode[] = [
    cell && (
      <span data-testid={`my-todo-bible-chip-${todo.key}`}>
        {t('workspace.myTodos.bible.chip')}
      </span>
    ),
    stage,
    subtitle,
    stateText && (
      <span className={state?.tone === 'danger' ? 'font-semibold text-rose-700' : undefined}>
        {stateText}
      </span>
    ),
    editionStep,
    edition?.isSourceOutdated && (
      <span className='font-semibold text-amber-800'>
        {t('production.translationEdition.sourceOutdatedShort')}
      </span>
    ),
    pages,
    showStudio && todo.workspaceName && (
      <span data-testid={`my-todo-studio-${todo.key}`}>{todo.workspaceName}</span>
    ),
    showRole && workRoleLabel(todo.role, lang),
  ].filter(Boolean);
  return (
    <article
      className='flex items-start gap-4 px-2 py-4 transition-colors hover:bg-studio-paper-warm'
      data-testid={`my-todo-${todo.key}`}
    >
      <Icon className='mt-1 size-7 shrink-0 text-studio-ink' strokeWidth={1.5} aria-hidden='true' />
      <div className='flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-2'>
        <div className='min-w-0 flex-1 max-sm:basis-full'>
          <p className='break-words text-base font-bold text-studio-ink'>
            {focused && (
              <span className='sr-only' data-testid='my-work-focus-flag'>
                {t('workspace.myTodos.focus.flag')}:{' '}
              </span>
            )}
            {subtitle ? short : full}
          </p>
          <p className='mt-0.5 break-words text-sm text-studio-ink-muted'>
            {meta.map((part, i) => (
              <React.Fragment key={i}>
                {i > 0 && ' · '}
                {part}
              </React.Fragment>
            ))}
          </p>
          {extra && <div className='mt-1'>{extra}</div>}
          {cell && todo.note && (
            <p className='mt-1 text-sm text-rose-700' data-testid={`my-todo-note-${todo.key}`}>
              {t('workspace.myTodos.bible.reworkReason', { reason: todo.note })}
            </p>
          )}
          {hasNotes && (
            <button
              type='button'
              aria-expanded={notesOpen}
              onClick={() => setNotesOpen((v) => !v)}
              className='focus-ring mt-1 inline-flex min-h-6 cursor-pointer items-center gap-1 text-sm font-semibold text-studio-accent-text hover:underline'
              data-testid={`my-todo-notes-${todo.key}`}
            >
              <StickyNote className='size-3.5' aria-hidden='true' />
              {t(notesOpen ? 'workspace.myTodos.notes.hide' : 'workspace.myTodos.notes.show')}
            </button>
          )}
          {notesOpen && todo.brief && (
            <p className='mt-1 text-sm text-studio-ink'>
              <span className='font-semibold'>{t('workspace.myTodos.notes.brief')}:</span>{' '}
              {todo.brief}
            </p>
          )}
          {notesOpen && feedback && (
            <p className='mt-1 text-sm text-rose-800'>
              <span className='font-semibold'>{t('workspace.myTodos.notes.feedback')}:</span>{' '}
              {feedback}
            </p>
          )}
        </div>
        <FlatDeadline todo={todo} />
        <div className='ml-auto shrink-0'>
          <FlatOpenButton todo={todo} solid={focused} onOpen={onOpen} />
        </div>
      </div>
    </article>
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
  focused?: boolean;
  flat?: boolean;
}

const TodoRow: React.FC<TodoRowProps> = (props) =>
  props.flat ? <FlatTodoRow {...props} /> : <CardTodoRow {...props} />;

/** Một việc dạng gọn: công đoạn · tiêu đề · badge mỏng · hạn tương đối · nút chính; ghi chú mở khi cần. */
const CardTodoRow: React.FC<TodoRowProps> = ({
  todo,
  extras = [],
  showStudio,
  showRole,
  showSeries,
  onOpen,
  extra,
  focused = false,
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
    <article
      className={cn(
        'group flex flex-col gap-2 border-l-[3px] px-4 py-3 transition-colors hover:bg-studio-hover',
        focused ? 'border-l-[var(--studio-turn)] bg-studio-accent-soft' : 'border-l-transparent',
      )}
      data-testid={`my-todo-${todo.key}`}
    >
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
        <div className='min-w-0 flex-1 space-y-1 max-sm:basis-full'>
          <div className='flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2'>
            {focused && (
              <Badge tone='brand' size='sm' data-testid='my-work-focus-flag'>
                {t('workspace.myTodos.focus.flag')}
              </Badge>
            )}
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
            {state && !(state.key === 'waitingPrevStage' && !todo.awaitingStageName) && (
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
                  <span>
                    {t('production.translationEdition.pageCount', { n: edition.pageCount })}
                  </span>
                )}
                {!(state?.key === 'waitingReview' && edition.status === 'InReview') && (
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
                  <span
                    data-testid={`my-todo-${sub.key}`}
                    className='inline-flex items-center gap-1'
                  >
                    <StageBadge todo={sub} />
                    <span className='pr-1 text-xs font-medium text-studio-ink-muted'>
                      {t(`workspace.myWorkHub.${subStatusKey}`)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {cell && todo.note && (
            <p className='text-xs text-studio-danger' data-testid={`my-todo-note-${todo.key}`}>
              {t('workspace.myTodos.bible.reworkReason', { reason: todo.note })}
            </p>
          )}
        </div>
        <div className='ml-auto flex shrink-0 items-center gap-3'>
          <div className='w-28 shrink-0 text-right'>
            {todo.dueDate ? (
              <TodoDeadlineText todo={todo} underOverdue />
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
            <p className='text-studio-danger'>
              <span className='font-semibold'>{t('workspace.myTodos.notes.feedback')}:</span>{' '}
              {feedback}
            </p>
          )}
        </div>
      )}
    </article>
  );
};

const STATE_TONE: Record<ReturnType<typeof todoState>, string> = {
  rework: 'font-semibold text-studio-danger',
  inProgress: 'font-semibold text-studio-info',
  ready: 'font-semibold text-studio-success',
  waiting: 'text-studio-ink-subtle',
};

/** Trạng thái của một công đoạn trong dòng gộp: nói rõ đang chờ gì khi chưa làm được. */
const LineState: React.FC<{ todo: MyTodo }> = ({ todo }) => {
  const { t, lang } = useTranslation();
  const state = todoState(todo);
  const text =
    state !== 'waiting'
      ? t(`workspace.myTodos.state.${state}`)
      : todo.waitingReview
        ? t('workspace.myTodos.state.waitingReview')
        : todo.awaitingStageName
          ? t('workspace.myTodos.state.waitingStage', {
              stage: workStageLabel(todo.awaitingStageName, lang),
            })
          : t('workspace.myTodos.state.waitingPrevStage');
  // Chờ khâu trước mà không rõ khâu nào là trạng thái phổ biến, nút "Xem" đã nói đủ.
  const plainWait = state === 'waiting' && !todo.waitingReview && !todo.awaitingStageName;
  return (
    <span className={cn('text-xs', STATE_TONE[state])}>
      {plainWait && <span aria-hidden='true'>—</span>}
      <span className={plainWait ? 'sr-only' : undefined}>{text}</span>
    </span>
  );
};

interface ChapterTodoCardProps {
  /** Các lô của cùng một người trong cùng chương; phần tử đầu là lô mở dòng. */
  todos: MyTodo[];
  showStudio: boolean;
  showRole: boolean;
  showSeries: boolean;
  onOpen: (todo: MyTodo) => void;
  renderExtra?: (todo: MyTodo) => React.ReactNode;
  focused: boolean;
  focusKey?: string | null;
  flat?: boolean;
}

/**
 * Một chương, mỗi công đoạn một hàng: trạng thái, hạn và nút riêng.
 * Cột hạn và cột nút có độ rộng cố định để thẳng hàng giữa các dòng.
 */
const ChapterTodoCard: React.FC<ChapterTodoCardProps> = ({
  todos,
  showStudio,
  showRole,
  showSeries,
  onOpen,
  renderExtra,
  focused,
  focusKey,
  flat = false,
}) => {
  const { t, lang } = useTranslation();
  const [briefOpen, setBriefOpen] = useState(false);
  const head = todos[0];
  const chapterLabel = t('workspace.myWorkHub.chapter', { n: head.chapterNumber });
  const title = todoTitle(head, (n) => t('workspace.myWorkHub.chapter', { n }), showSeries);
  const prefix = `${showSeries ? `${head.seriesTitle} · ` : ''}${chapterLabel}`;
  const subtitle = title.startsWith(`${prefix}: `) ? title.slice(prefix.length + 2) : '';
  const feedback = todos.filter((x) => x.note);
  const briefs = todos.filter((x) => x.brief);
  return (
    <article
      className={cn(
        'overflow-hidden',
        flat
          ? 'py-2'
          : [
              'border-l-[3px] p-0 transition-colors hover:bg-studio-hover',
              focused
                ? 'border-l-[var(--studio-turn)] bg-studio-accent-soft'
                : 'border-l-transparent',
            ],
      )}
      data-testid={`my-todo-${head.key}`}
    >
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-3 pb-1.5',
          flat ? 'px-2' : 'px-4',
        )}
      >
        {flat && (
          <Brush
            className='mr-1.5 size-7 shrink-0 text-studio-ink'
            strokeWidth={1.5}
            aria-hidden='true'
          />
        )}
        {focused && (
          <Badge
            tone='brand'
            size='sm'
            className={flat ? 'sr-only' : undefined}
            data-testid='my-work-focus-flag'
          >
            {t('workspace.myTodos.focus.flag')}
          </Badge>
        )}
        <p
          className={cn(
            'min-w-0 break-words font-bold text-studio-ink',
            flat ? 'text-base' : 'text-sm',
          )}
        >
          {prefix}
        </p>
        {subtitle && <span className='min-w-0 text-sm text-studio-ink-subtle'>{subtitle}</span>}
        {((showStudio && head.workspaceName) || showRole) && (
          <span className='min-w-0 text-xs text-studio-ink-subtle'>
            {showStudio && head.workspaceName && (
              <span data-testid={`my-todo-studio-${head.key}`}>{head.workspaceName}</span>
            )}
            {showStudio && head.workspaceName && showRole && ' · '}
            {showRole && workRoleLabel(head.role, lang)}
          </span>
        )}
        <span className='ml-auto flex items-center gap-2 text-xs text-studio-ink-subtle'>
          {briefs.length > 0 && (
            <Button
              size='sm'
              variant='ghost'
              aria-expanded={briefOpen}
              onClick={() => setBriefOpen((v) => !v)}
              data-testid={`my-todo-notes-${head.key}`}
            >
              <StickyNote className='size-3.5' aria-hidden='true' />
              {t(briefOpen ? 'workspace.myTodos.notes.hide' : 'workspace.myTodos.notes.show')}
            </Button>
          )}
          {todos.length > 1 && t('workspace.myTodos.taskCount', { count: todos.length })}
        </span>
      </div>
      {feedback.map((x) => (
        <p
          key={x.key}
          className='mx-4 mb-1.5 rounded-r-lg border-l-2 border-studio-danger/30 bg-studio-danger-soft px-2.5 py-1 text-xs text-studio-danger'
          data-testid={`my-todo-feedback-${x.key}`}
        >
          <span className='font-semibold'>{workStageLabel(x.stageName, lang)}:</span> {x.note}
        </p>
      ))}
      {briefOpen &&
        briefs.map((x) => (
          <p key={x.key} className='mx-4 mb-1.5 text-xs text-studio-ink'>
            <span className='font-semibold'>
              {t('workspace.myTodos.notes.brief')} · {workStageLabel(x.stageName, lang)}:
            </span>{' '}
            {x.brief}
          </p>
        ))}
      <ul
        className={cn(
          'divide-y divide-studio-line-soft',
          flat ? 'sm:pl-11' : 'border-t border-studio-line-soft',
        )}
      >
        {todos.map((todo, index) => {
          const waiting = todoState(todo) === 'waiting';
          return (
            <li
              key={todo.key}
              className={cn(
                'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 ',
                flat
                  ? 'px-2 py-1 sm:grid-cols-[7.5rem_5rem_minmax(0,1fr)_7rem_7rem]'
                  : 'px-4 py-2 sm:grid-cols-[9.5rem_7rem_minmax(0,1fr)_8.5rem_6.5rem]',
              )}
              data-testid={index === 0 ? `my-todo-line-${todo.key}` : `my-todo-${todo.key}`}
            >
              <span className='min-w-0'>
                <StageBadge todo={todo} />
              </span>
              <span className='text-xs text-studio-ink-subtle max-sm:col-start-1'>
                {todo.pages.length > 0
                  ? t('workspace.myWorkHub.pages', { pages: formatPageRanges(todo.pages, '') })
                  : '—'}
              </span>
              <span className='flex min-w-0 flex-wrap items-center gap-1.5 max-sm:col-start-1'>
                <LineState todo={todo} />
                {renderExtra?.(todo)}
              </span>
              <span className='text-right leading-tight max-sm:col-start-2 max-sm:row-start-3'>
                {todo.dueDate ? (
                  <>
                    <span title={formatWorkDeadline(todo.dueDate, lang)}>
                      <TodoDeadlineText todo={todo} className='block' underOverdue={flat} />
                    </span>
                  </>
                ) : (
                  <span className='text-xs text-studio-ink-subtle'>—</span>
                )}
              </span>
              <span className='flex justify-end max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1'>
                {flat ? (
                  <FlatOpenButton
                    todo={todo}
                    solid={Boolean(focusKey) && todo.key === focusKey}
                    onOpen={onOpen}
                  />
                ) : (
                  <Button
                    size='sm'
                    variant={waiting ? 'secondary' : 'primary'}
                    onClick={() => onOpen(todo)}
                    data-testid={`my-todo-open-${todo.key}`}
                  >
                    {t(`workspace.myTodos.action.${todoActionKey(todo)}`)}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
};
