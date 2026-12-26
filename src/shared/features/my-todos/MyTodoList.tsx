import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, StickyNote } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { groupTodosByDue, todoState, type MyTodo, type MyTodoDueGroup } from '@/shared/lib/myTodos';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import { StageBadge, TodoDeadlineText } from './MyWorkParts';
import { EDITION_STEP_TONE } from '@/shared/features/language-edition/editionFlow';
import {
  formatBibleEntryName,
  groupTodosByChapterList,
  todoActionKey,
  todoTitle,
} from './myWorkBoard';
import { Badge, Button, EmptyState, type SurfaceTone, Pressable } from '@/shared/ui';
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
    <div className={cn(flat ? 'space-y-6' : 'space-y-4', className)} data-testid='my-todo-list'>
      {groups.map(({ group, items }) => {
        const bibleItems = items.filter((item) => item.kind === 'bible');
        const foldBibleItems = !flat && bibleItems.length >= 3;
        const flatBibleBuckets = new Map<string, MyTodo[]>();
        if (flat) {
          for (const item of bibleItems) {
            const bucketKey = `${item.seriesId}:${item.bibleCell?.kind}:${todoState(item)}`;
            const existing = flatBibleBuckets.get(bucketKey);
            if (existing) existing.push(item);
            else flatBibleBuckets.set(bucketKey, [item]);
          }
        }
        const renderedFlatBibleGroups = new Set<string>();
        const GroupHeading = flat ? 'h2' : 'h3';
        const groupLabel = t(`workspace.myTodos.group.${group}`);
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
            {flat ? (
              <div className='flex min-h-12 items-center gap-2.5 border-b border-studio-line'>
                <GroupHeading
                  id={`my-todo-group-${group}`}
                  className={cn(
                    'text-lg font-bold leading-snug',
                    group === 'overdue' ? 'text-studio-danger' : 'text-studio-ink',
                  )}
                >
                  {groupLabel}
                </GroupHeading>
                <span
                  className={cn(
                    'text-[13px] font-semibold tabular-nums',
                    group === 'overdue' ? 'text-studio-danger' : 'text-studio-ink-muted',
                  )}
                >
                  {items.length}
                </span>
              </div>
            ) : (
              <GroupHeading
                id={`my-todo-group-${group}`}
                className={cn(
                  'mb-2 flex items-center gap-2 text-xs font-bold uppercase',
                  groupTone[group],
                )}
              >
                {groupLabel}
                <span className='tabular-nums font-semibold text-studio-ink-subtle'>
                  {items.length}
                </span>
              </GroupHeading>
            )}
            <ul
              className={
                flat
                  ? 'divide-y divide-studio-line-soft border-b border-studio-line-soft'
                  : 'divide-y divide-studio-line-soft border-t border-studio-line-soft'
              }
            >
              {displayItems.map(({ primary: todo, extras }) => {
                if (flat && todo.kind === 'bible') {
                  const bucketKey = `${todo.seriesId}:${todo.bibleCell?.kind}:${todoState(todo)}`;
                  const bucket = flatBibleBuckets.get(bucketKey) ?? [];
                  if (bucket.length >= 3) {
                    if (renderedFlatBibleGroups.has(bucketKey)) return null;
                    renderedFlatBibleGroups.add(bucketKey);
                    return (
                      <FlatBibleGroup
                        key={`bible-group-${group}-${bucketKey}`}
                        dueGroup={group}
                        items={bucket}
                        showStudio={showStudio}
                        showRole={showRole}
                        showSeries={showSeries}
                        onOpen={open}
                        renderExtra={renderExtra}
                        focusKey={focusKey}
                      />
                    );
                  }
                }

                if (foldBibleItems && todo.kind === 'bible') {
                  if (todo.key !== firstBibleKey) return null;
                  return (
                    <li key={todo.key} data-testid={`my-todo-bible-fold-${group}`}>
                      <details
                        className='group/fold'
                        open={bibleItems.some((item) => item.key === focusKey)}
                      >
                        <summary className='flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-bold text-studio-ink transition-colors hover:bg-studio-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'>
                          <ChevronRight
                            className='h-4 w-4 text-studio-ink-subtle transition-transform group-open/fold:rotate-90'
                            aria-hidden='true'
                          />
                          {t('workspace.myTodos.bible.folded', {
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
                                flat={false}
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

const flatMarkerClass = (todo: MyTodo): string => {
  if (todo.isOverdue || todo.bucket === 'rework') return 'bg-studio-danger';
  if (todoState(todo) === 'waiting') return 'bg-studio-line-strong';
  return 'bg-studio-accent';
};

/** Nút mở việc ở danh sách phẳng: chỉ việc "Làm trước" dùng nút cam, việc khác là chữ kèm mũi tên. */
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
  if (solid) {
    return (
      <Button
        size='sm'
        variant='primary'
        onClick={() => onOpen(todo)}
        className='min-h-10 rounded-none'
        data-testid={`my-todo-open-${todo.key}`}
      >
        {label}
      </Button>
    );
  }
  return (
    <Pressable
      type='button'
      onClick={() => onOpen(todo)}
      data-testid={`my-todo-open-${todo.key}`}
      className='focus-ring inline-flex min-h-10 cursor-pointer items-center gap-1.5 px-1.5 text-xs font-semibold text-studio-ink transition-colors hover:underline'
    >
      <span>{label}</span>
      <ArrowRight className='size-3.5 shrink-0 text-studio-ink-muted' aria-hidden='true' />
    </Pressable>
  );
};

/** Hạn ở danh sách phẳng: ngày trung tính, quá hạn màu đỏ kèm chữ. */
const FlatDeadline: React.FC<{ todo: MyTodo }> = ({ todo }) => {
  const { lang } = useTranslation();
  if (!todo.dueDate) return null;
  return (
    <span className='block shrink-0 leading-snug sm:text-right'>
      <span className='block text-xs tabular-nums text-studio-ink'>
        {formatWorkDeadline(todo.dueDate, lang)}
      </span>
      <TodoDeadlineText todo={todo} underOverdue flat className='block' />
    </span>
  );
};

/** Gộp >= 3 việc Bible cùng series và trạng thái trong một mục hạn; mở ra từng mục riêng. */
const FlatBibleGroup: React.FC<{
  dueGroup: MyTodoDueGroup;
  items: readonly MyTodo[];
  showStudio: boolean;
  showRole: boolean;
  showSeries: boolean;
  onOpen: (todo: MyTodo) => void;
  renderExtra?: (todo: MyTodo) => React.ReactNode;
  focusKey?: string | null;
}> = ({ dueGroup, items, showStudio, showRole, showSeries, onOpen, renderExtra, focusKey }) => {
  const { t, lang } = useTranslation();
  const containsFocus = Boolean(focusKey) && items.some((item) => item.key === focusKey);
  const [open, setOpen] = useState(containsFocus);
  useEffect(() => {
    if (containsFocus) setOpen(true);
  }, [containsFocus]);

  const head = items[0];
  // Việc nên làm trước đứng đầu nhóm để nút cam không nằm lẫn ở giữa.
  const rows = [...items].sort((a, b) => Number(b.key === focusKey) - Number(a.key === focusKey));
  const groupState = todoState(head);
  const labelKey = items.every((item) => item.bibleCell?.kind === 'EditorLock')
    ? 'groupLock'
    : items.every((item) => item.bibleCell?.kind === 'WriterComplete')
      ? 'groupDraft'
      : 'groupDesign';
  const stateWord =
    groupState === 'rework'
      ? t('workspace.myTodos.state.rework')
      : head.bibleCell?.kind === 'EditorLock'
        ? t('workspace.myTodos.state.toLock')
        : groupState === 'waiting'
          ? t('workspace.myTodos.state.waiting')
          : groupState === 'inProgress'
            ? t('workspace.myTodos.state.inProgress')
            : '';
  const metaParts: React.ReactNode[] = [
    showStudio && head.workspaceName,
    showSeries && head.seriesTitle,
    stateWord && (
      <span className={groupState === 'rework' ? 'font-semibold text-studio-danger' : undefined}>
        {stateWord}
      </span>
    ),
    showRole && workRoleLabel(head.role, lang),
  ].filter(Boolean);

  return (
    <li data-testid={`my-todo-bible-fold-${dueGroup}-${head.seriesId}-${groupState}`}>
      <Pressable
        type='button'
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className='focus-ring grid min-h-15 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-1.5 py-2.5 text-left transition-colors hover:bg-studio-hover motion-reduce:transition-none sm:grid-cols-[minmax(0,1fr)_auto_auto]'
      >
        <span className='min-w-0'>
          <span className='flex items-center gap-2.5'>
            <span aria-hidden='true' className={cn('size-2 shrink-0', flatMarkerClass(head))} />
            <span className='min-w-0 break-words text-sm font-bold text-studio-ink'>
              {t(`workspace.myTodos.bible.${labelKey}`, { count: items.length })}
            </span>
          </span>
          {metaParts.length > 0 && (
            <span className='mt-0.5 block pl-4.5 break-words text-xs text-studio-ink-muted'>
              {metaParts.map((part, i) => (
                <React.Fragment key={i}>
                  {i > 0 && ' · '}
                  {part}
                </React.Fragment>
              ))}
            </span>
          )}
        </span>
        <span className='max-sm:col-start-1 max-sm:pl-4.5'>
          <FlatDeadline todo={head} />
        </span>
        <ChevronRight
          className={cn(
            'size-4 justify-self-end text-studio-ink-muted transition-transform motion-reduce:transition-none max-sm:col-start-2 max-sm:row-start-1',
            open && 'rotate-90',
          )}
          aria-hidden='true'
        />
      </Pressable>
      {open && (
        <ul className='divide-y divide-studio-line-soft border-t border-studio-line-soft pl-4 sm:pl-6'>
          {rows.map((bibleTodo) => (
            <li key={bibleTodo.key}>
              <FlatTodoRow
                nested
                todo={bibleTodo}
                showStudio={false}
                showRole={false}
                showSeries={false}
                onOpen={onOpen}
                extra={renderExtra?.(bibleTodo)}
                focused={Boolean(focusKey) && bibleTodo.key === focusKey}
                flat
              />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

/** Một việc ở danh sách phẳng: dấu vuông · việc cần làm · một dòng phụ · hạn · hành động. */
const FlatTodoRow: React.FC<TodoRowProps> = ({
  todo,
  showStudio,
  showRole,
  showSeries,
  onOpen,
  extra,
  focused = false,
  nested = false,
}) => {
  const { t, lang } = useTranslation();
  const [notesOpen, setNotesOpen] = useState(false);
  const state = stateOf(todo);
  const { bibleCell: cell, edition } = todo;
  const full = todoTitle(todo, (n) => t('workspace.myWorkHub.chapter', { n }), showSeries);
  const chapter = t('workspace.myWorkHub.chapter', { n: todo.chapterNumber });
  const short = `${showSeries ? `${todo.seriesTitle} · ` : ''}${chapter}`;
  const subtitle = !cell && full.startsWith(`${short}: `) ? full.slice(short.length + 2) : '';
  const entryName = cell ? formatBibleEntryName(cell) : '';
  const headline = cell
    ? `${t(`workspace.myTodos.bible.kind.${cell.kind}`)}${entryName ? ` · ${entryName}` : ''}`
    : todo.kind === 'script'
      ? `${
          todo.waitingReview
            ? t('workspace.myTodos.script.waitingReview')
            : t('workspace.myTodos.script.inProgress')
        }${subtitle ? ` · ${subtitle}` : ''}`
      : edition
        ? `${t('workspace.myTodos.action.openTranslation')} · ${edition.originalLanguage.toUpperCase()} → ${edition.languageCode.toUpperCase()}`
        : todo.kind === 'review'
          ? `${t('workspace.myTodos.state.toReview')} · ${workStageLabel(todo.stageName, lang)}`
          : workStageLabel(todo.stageName, lang);
  const stateText =
    !state || todo.kind === 'script' || (todo.kind === 'review' && state.key === 'toReview')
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
    showStudio && todo.workspaceName && (
      <span data-testid={`my-todo-studio-${todo.key}`}>{todo.workspaceName}</span>
    ),
    showSeries && todo.seriesTitle,
    !cell && `${chapter}${todo.kind !== 'script' && subtitle ? `: ${subtitle}` : ''}`,
    pages,
    cell && !nested && (
      <span data-testid={`my-todo-bible-chip-${todo.key}`}>
        {t('workspace.myTodos.bible.chip')}
      </span>
    ),
    showRole && <span>{workRoleLabel(todo.role, lang)}</span>,
    stateText && (
      <span className={state?.tone === 'danger' ? 'font-semibold text-studio-danger' : undefined}>
        {stateText}
      </span>
    ),
    editionStep,
    edition?.isSourceOutdated && (
      <span className='font-semibold text-studio-warning'>
        {t('production.translationEdition.sourceOutdatedShort')}
      </span>
    ),
    extra,
  ].filter(Boolean);
  return (
    <article
      className='grid min-h-15 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-1.5 py-2.5 transition-colors hover:bg-studio-hover motion-reduce:transition-none sm:grid-cols-[minmax(0,1fr)_auto_auto]'
      data-testid={`my-todo-${todo.key}`}
    >
      <div className='min-w-0'>
        <div className='flex items-center gap-2.5'>
          <span aria-hidden='true' className={cn('size-2 shrink-0', flatMarkerClass(todo))} />
          <p className='min-w-0 break-words text-sm font-bold text-studio-ink'>
            {focused && (
              <span className='sr-only' data-testid='my-work-focus-flag'>
                {t('workspace.myTodos.focus.flag')}:{' '}
              </span>
            )}
            {headline}
          </p>
        </div>
        {meta.length > 0 && (
          <p className='mt-0.5 pl-4.5 break-words text-xs text-studio-ink-muted'>
            {meta.map((part, i) => (
              <React.Fragment key={i}>
                {i > 0 && ' · '}
                {part}
              </React.Fragment>
            ))}
          </p>
        )}
        {cell && todo.note && (
          <p
            className='mt-1 pl-4.5 text-xs text-studio-danger'
            data-testid={`my-todo-note-${todo.key}`}
          >
            {t('workspace.myTodos.bible.reworkReason', { reason: todo.note })}
          </p>
        )}
        {hasNotes && (
          <Pressable
            type='button'
            aria-expanded={notesOpen}
            onClick={() => setNotesOpen((v) => !v)}
            className='focus-ring mt-1 ml-4.5 inline-flex min-h-6 cursor-pointer items-center gap-1 text-xs font-medium text-studio-ink-muted underline underline-offset-2 hover:text-studio-ink'
            data-testid={`my-todo-notes-${todo.key}`}
          >
            <StickyNote className='size-3.5' aria-hidden='true' />
            {t(notesOpen ? 'workspace.myTodos.notes.hide' : 'workspace.myTodos.notes.show')}
          </Pressable>
        )}
        {notesOpen && todo.brief && (
          <p className='mt-1 pl-4.5 text-xs text-studio-ink'>
            <span className='font-semibold'>{t('workspace.myTodos.notes.brief')}:</span>{' '}
            {todo.brief}
          </p>
        )}
        {notesOpen && feedback && (
          <p className='mt-1 pl-4.5 text-xs text-studio-danger'>
            <span className='font-semibold'>{t('workspace.myTodos.notes.feedback')}:</span>{' '}
            {feedback}
          </p>
        )}
      </div>
      <div className='max-sm:col-start-1 max-sm:pl-4.5'>
        <FlatDeadline todo={todo} />
      </div>
      <div className='justify-self-end max-sm:col-start-2 max-sm:row-start-1'>
        <FlatOpenButton todo={todo} solid={focused} onOpen={onOpen} />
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
  /** Nằm trong nhóm Bible đã mở: tiêu đề nhóm đã nói đây là việc Bible. */
  nested?: boolean;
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
                <Pressable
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
                </Pressable>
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
  if (flat) {
    const chapterMeta = [
      subtitle,
      showStudio && head.workspaceName && (
        <span data-testid={`my-todo-studio-${head.key}`}>{head.workspaceName}</span>
      ),
      showRole && workRoleLabel(head.role, lang),
    ].filter(Boolean);

    return (
      <article className='py-1' data-testid={`my-todo-${head.key}`}>
        <div className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1.5 pt-2 pb-1'>
          {focused && (
            <span className='sr-only' data-testid='my-work-focus-flag'>
              {t('workspace.myTodos.focus.flag')}:{' '}
            </span>
          )}
          <p className='min-w-0 break-words text-sm font-bold text-studio-ink'>{prefix}</p>
          {chapterMeta.length > 0 && (
            <span className='min-w-0 text-xs text-studio-ink-muted'>
              {chapterMeta.map((part, i) => (
                <React.Fragment key={i}>
                  {i > 0 && ' · '}
                  {part}
                </React.Fragment>
              ))}
            </span>
          )}
          {briefs.length > 0 && (
            <Pressable
              type='button'
              aria-expanded={briefOpen}
              onClick={() => setBriefOpen((v) => !v)}
              data-testid={`my-todo-notes-${head.key}`}
              className='focus-ring ml-auto inline-flex min-h-6 cursor-pointer items-center gap-1 text-xs font-medium text-studio-ink-muted underline underline-offset-2 hover:text-studio-ink'
            >
              <StickyNote className='size-3.5' aria-hidden='true' />
              {t(briefOpen ? 'workspace.myTodos.notes.hide' : 'workspace.myTodos.notes.show')}
            </Pressable>
          )}
        </div>
        {feedback.map((x) => (
          <p
            key={x.key}
            className='px-1.5 pb-1 pl-6 text-xs text-studio-danger'
            data-testid={`my-todo-feedback-${x.key}`}
          >
            {todos.length > 1 && (
              <span className='font-semibold'>{workStageLabel(x.stageName, lang)}: </span>
            )}
            {x.note}
          </p>
        ))}
        {briefOpen &&
          briefs.map((x) => (
            <p key={x.key} className='px-1.5 pb-1 pl-6 text-xs text-studio-ink'>
              <span className='font-semibold'>
                {t('workspace.myTodos.notes.brief')} · {workStageLabel(x.stageName, lang)}:
              </span>{' '}
              {x.brief}
            </p>
          ))}
        <ul className='divide-y divide-studio-line-soft'>
          {todos.map((todo, index) => {
            const state = todoState(todo);
            const stateLabel =
              state !== 'waiting'
                ? t(`workspace.myTodos.state.${state}`)
                : todo.waitingReview
                  ? t('workspace.myTodos.state.waitingReview')
                  : todo.awaitingStageName
                    ? t('workspace.myTodos.state.waitingStage', {
                        stage: workStageLabel(todo.awaitingStageName, lang),
                      })
                    : t('workspace.myTodos.state.waitingPrevStage');
            const subMeta: React.ReactNode[] = [
              todo.pages.length > 0
                ? t('workspace.myWorkHub.pages', { pages: formatPageRanges(todo.pages, '') })
                : null,
              <span
                key='state'
                className={cn(state === 'rework' && 'font-semibold text-studio-danger')}
              >
                {stateLabel}
              </span>,
              renderExtra?.(todo),
            ].filter(Boolean);
            return (
              <li
                key={todo.key}
                data-testid={index === 0 ? `my-todo-line-${todo.key}` : `my-todo-${todo.key}`}
                className='grid min-h-15 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-1.5 py-2 transition-colors hover:bg-studio-hover motion-reduce:transition-none sm:grid-cols-[minmax(0,1fr)_auto_auto]'
              >
                <div className='min-w-0 pl-1 sm:pl-3'>
                  <div className='flex items-center gap-2.5'>
                    <span
                      aria-hidden='true'
                      className={cn('size-2 shrink-0', flatMarkerClass(todo))}
                    />
                    <span className='min-w-0 truncate text-sm font-bold text-studio-ink'>
                      {workStageLabel(todo.stageName, lang)}
                    </span>
                  </div>
                  <p className='mt-0.5 pl-4.5 break-words text-xs text-studio-ink-muted'>
                    {subMeta.map((part, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && ' · '}
                        {part}
                      </React.Fragment>
                    ))}
                  </p>
                </div>
                <div className='max-sm:col-start-1 max-sm:pl-5.5 sm:pl-0'>
                  <FlatDeadline todo={todo} />
                </div>
                <div className='justify-self-end max-sm:col-start-2 max-sm:row-start-1'>
                  <FlatOpenButton
                    todo={todo}
                    solid={Boolean(focusKey) && todo.key === focusKey}
                    onOpen={onOpen}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </article>
    );
  }
  return (
    <article
      className={cn(
        'overflow-hidden border-l-[3px] p-0 transition-colors hover:bg-studio-hover',
        focused ? 'border-l-[var(--studio-turn)] bg-studio-accent-soft' : 'border-l-transparent',
      )}
      data-testid={`my-todo-${head.key}`}
    >
      <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1 px-4 pt-3 pb-1.5'>
        {focused && (
          <Badge tone='brand' size='sm' data-testid='my-work-focus-flag'>
            {t('workspace.myTodos.focus.flag')}
          </Badge>
        )}
        <p className='min-w-0 break-words text-sm font-bold text-studio-ink'>{prefix}</p>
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
        </span>
      </div>
      {feedback.map((x) => (
        <p
          key={x.key}
          className='mx-4 mb-1.5 rounded-r-lg border-l-2 border-studio-danger/30 bg-studio-danger-soft px-2.5 py-1 text-xs text-studio-danger'
          data-testid={`my-todo-feedback-${x.key}`}
        >
          {todos.length > 1 && (
            <span className='font-semibold'>{workStageLabel(x.stageName, lang)}: </span>
          )}
          {x.note}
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
      <ul className='divide-y divide-studio-line-soft border-t border-studio-line-soft'>
        {todos.map((todo, index) => {
          const waiting = todoState(todo) === 'waiting';
          return (
            <li
              key={todo.key}
              className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2 sm:grid-cols-[9.5rem_7rem_minmax(0,1fr)_8.5rem_6.5rem]'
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
                      <TodoDeadlineText todo={todo} className='block' />
                    </span>
                  </>
                ) : (
                  <span className='text-xs text-studio-ink-subtle'>—</span>
                )}
              </span>
              <span className='flex justify-end max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1'>
                {
                  <Button
                    size='sm'
                    variant={waiting ? 'secondary' : 'primary'}
                    onClick={() => onOpen(todo)}
                    data-testid={`my-todo-open-${todo.key}`}
                  >
                    {t(`workspace.myTodos.action.${todoActionKey(todo)}`)}
                  </Button>
                }
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
};
