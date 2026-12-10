import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FileText, ListChecks, PenTool, Type } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  buildChapterProductionUrl,
  buildLettererDeskUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
} from '@/app/routePaths';
import { buildTranslationDeskUrl } from '@/shared/features/language-edition/editionFlow';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { TaskBoardList } from '@/shared/features/task-board/TaskBoardList';
import { sortByDue } from '@/shared/features/task-board/taskBoardModel';
import { useTaskBoardData } from '@/shared/features/task-board/useTaskBoardData';
import { filterTodos, type MyTodo } from '@/shared/lib/myTodos';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  CountChip,
  DataTable,
  EmptyState,
  OverviewLayout,
  PageHeader,
  Panel,
  PhasePill,
  Skeleton,
  StageLegend,
  StageStackBar,
  StatusBadge,
} from '@/shared/ui';
import {
  buildLettererPages,
  buildStageProgress,
  othersOpenTasks,
  type ChapterWaiting,
} from './contributorSeriesModel';
import { buildChapterQueue } from './contributorChapterQueue';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';

export type ContributorRole = 'WRITER' | 'ARTIST' | 'LETTERER';

export interface ContributorSeriesOverviewProps {
  role: ContributorRole;
  currentUserId?: string | null;
}

/** Việc người khác hiện tối đa bấy nhiêu dòng; còn lại mở Bảng việc. */
const OTHERS_LIMIT = 8;

const LoadError: React.FC<{ title: string; onRetry: () => void; retryLabel: string }> = ({
  title,
  onRetry,
  retryLabel,
}) => (
  <InlineRetry block message={title} onRetry={onRetry} retryLabel={retryLabel} />
);

/**
 * CTR-04 · Cấp 3 Tổng quan series cho Writer, Artist, Letterer (plan 17 §3.4, §5.3).
 * Một khung chung; khác nhau chỉ ở khối đặc thù của vai. Việc của tôi đọc qua `myTodos` như sidebar,
 * việc người khác và tiến độ đọc chung dữ liệu với Bảng việc series (Q4), chỉ xem.
 */
export const ContributorSeriesOverview: React.FC<ContributorSeriesOverviewProps> = ({
  role,
  currentUserId,
}) => {
  const { t, lang } = useTranslation('workspace');
  const navigate = useNavigate();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [now] = useState(() => Date.now());
  const retry = t('contributorSeries.retry');

  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const {
    todos: allTodos,
    workQuery: myWorkQuery,
    editionQuery: editionsQuery,
    isLoading: todosLoading,
    isError: todosError,
  } = useMyTodos();
  const chaptersQuery = useQuery({
    queryKey: ['series-chapters', seriesId, 100],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });
  const designQueueQuery = useQuery({
    queryKey: ['bible-design-queue', seriesId],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId),
    enabled: Boolean(seriesId) && role === 'WRITER',
    staleTime: 30 * 1000,
  });
  const board = useTaskBoardData(workspaceId, 'series', seriesId, { creator: true });
  const boardError = board.seriesErrors[0];

  const seriesTodos = useMemo(
    () => filterTodos(allTodos, { workspaceId, seriesId }),
    [allTodos, workspaceId, seriesId],
  );
  // TASK-44.3: ô việc Bible (từ /me/work) hiện ở khối của vai, không lặp trong danh sách theo chương.
  const todos = useMemo(() => seriesTodos.filter((todo) => todo.kind !== 'bible'), [seriesTodos]);
  const bibleTodos = useMemo(
    () => filterTodos(seriesTodos, { kind: 'bible', role }),
    [seriesTodos, role],
  );
  const scriptChapterIds = new Set(
    todos.filter((todo) => todo.kind === 'script').map((todo) => todo.chapterId),
  );

  const chapterRows = useMemo(
    () =>
      buildChapterQueue(chaptersQuery.data?.items ?? [], board.tasks, todos, {
        workspaceId,
        seriesId,
        viewerId: currentUserId,
        role,
        now,
      }),
    [chaptersQuery.data, board.tasks, todos, workspaceId, seriesId, currentUserId, role, now],
  );
  const stageProgress = useMemo(() => buildStageProgress(board.tasks), [board.tasks]);
  const others = useMemo(
    () => sortByDue(othersOpenTasks(board.tasks, currentUserId)),
    [board.tasks, currentUserId],
  );

  const chapterLabel = (n: number, title?: string | null) =>
    `${t('contributorSeries.chapterShort', { n })}${title ? ` · ${title}` : ''}`;

  const waitingText = (waiting: ChapterWaiting): string => {
    switch (waiting.kind) {
      case 'script':
        return t('contributorSeries.waiting.script');
      case 'start':
        return t('contributorSeries.waiting.start');
      case 'mine':
        return t('contributorSeries.waiting.mine');
      case 'review':
        return waiting.reviewers.length > 0
          ? t('contributorSeries.waiting.reviewBy', { names: waiting.reviewers.join(', ') })
          : t('contributorSeries.waiting.review');
      case 'stage': {
        const stage = workStageLabel(waiting.stage, lang);
        if (waiting.holders.length > 0)
          return t('contributorSeries.waiting.stageBy', {
            stage,
            names: waiting.holders.join(', '),
          });
        return waiting.unassigned
          ? t('contributorSeries.waiting.stageUnassigned', { stage })
          : t('contributorSeries.waiting.stage', { stage });
      }
      default:
        return t('contributorSeries.waiting.none');
    }
  };

  const series = seriesQuery.data;
  const workBoardHref = buildSeriesWorkBoardUrl(workspaceId, seriesId);

  const mineRows = chapterRows.filter((row) => row.waiting.kind === 'mine');
  // Q5 (plan 20): chỉ một nút chính trên bảng, ở việc của mình có hạn gần nhất.
  const primaryChapterId = [...mineRows].sort(
    (a, b) =>
      (a.dueDate ? Date.parse(a.dueDate) : Infinity) -
      (b.dueDate ? Date.parse(b.dueDate) : Infinity),
  )[0]?.chapterId;

  const roleBlock =
    role === 'WRITER' ? (
      <WriterBlock
        todos={todos}
        todosLoading={todosLoading}
        todosError={todosError}
        reworkCells={
          board.tasks.filter(
            (task) => task.assigneeUserId === currentUserId && task.status === 'ReworkRequired',
          ).length
        }
        designQueue={designQueueQuery.data}
        designQueueError={designQueueQuery.isError}
        bibleTodos={bibleTodos}
        feedbackHref={`${buildSeriesPath(workspaceId, seriesId, 'my-work')}?view=feedback`}
      />
    ) : role === 'ARTIST' ? (
      <ArtistBlock
        items={bibleTodos}
        isLoading={todosLoading}
        isError={todosError}
        onRetry={() => void myWorkQuery.refetch()}
      />
    ) : (
      <LettererBlock
        groups={buildLettererPages(board.tasks, currentUserId)}
        isLoading={board.isLoading}
        error={boardError ? { message: boardError.message, retry: boardError.retry } : null}
        hrefOf={(chapterId, page, languageCode) =>
          languageCode
            ? buildTranslationDeskUrl(workspaceId, seriesId, chapterId, languageCode)
            : buildLettererDeskUrl(workspaceId, seriesId, { chapterId, page })
        }
      />
    );

  return (
    <OverviewLayout
      data-testid='contributor-series-overview'
      data-role={role}
      header={
        <PageHeader
          title={series?.title ?? (seriesQuery.isPending ? '…' : '')}
          actions={
            <Badge tone='brand' data-testid='my-series-role'>
              {workRoleLabel(role, lang)}
            </Badge>
          }
        />
      }
      turn={
        <Panel
          emphasis='attention'
          icon={ListChecks}
          title={t('contributorSeries.turn.title')}
          count={todosLoading || todosError ? undefined : todos.length + bibleTodos.length}
          data-testid='panel-my-todos'
        >
          <div className='@container'>
            <div className='grid grid-cols-1 gap-x-8 gap-y-5 @3xl:grid-cols-2'>
              {/* Danh sách dài tự cuộn trong thẻ để bảng chương vẫn hiện ở màn đầu. */}
              <section
                aria-label={t('contributorSeries.myTodos.title')}
                className='focus-ring -mr-2 max-h-[26rem] min-w-0 overflow-y-auto rounded-sm pr-2'
                tabIndex={0}
                data-testid='my-todos-list'
              >
                {todosLoading ? (
                  <Skeleton className='h-24 w-full' />
                ) : todosError ? (
                  <LoadError
                    title={t('contributorSeries.myTodos.error')}
                    retryLabel={retry}
                    onRetry={() => {
                      void myWorkQuery.refetch();
                      void editionsQuery.refetch();
                    }}
                  />
                ) : (
                  <MyTodoList
                    todos={todos}
                    compactEmpty
                    showRole={false}
                    emptyTitle={t(
                      bibleTodos.length > 0
                        ? 'contributorSeries.myTodos.noChapterWork'
                        : 'contributorSeries.myTodos.empty',
                    )}
                  />
                )}
              </section>
              {roleBlock}
            </div>
          </div>
        </Panel>
      }
      main={
        <Panel
          icon={BookOpen}
          title={t('contributorSeries.chapters.title')}
          data-testid='panel-chapters'
        >
          {chaptersQuery.isPending ? (
            <Skeleton className='h-32 w-full' />
          ) : chaptersQuery.isError ? (
            <LoadError
              title={t('contributorSeries.chapters.error')}
              retryLabel={retry}
              onRetry={() => void chaptersQuery.refetch()}
            />
          ) : chapterRows.length === 0 ? (
            <EmptyState size='sm' title={t('contributorSeries.chapters.empty')} />
          ) : (
            <>
              {boardError && (
                <Alert
                  tone='warning'
                  className='mb-3'
                  title={t('contributorSeries.chapters.tasksError')}
                  action={
                    <Button size='sm' variant='secondary' onClick={boardError.retry}>
                      {retry}
                    </Button>
                  }
                />
              )}
              <div
                className='focus-ring -mx-4 overflow-x-auto rounded-sm'
                role='region'
                aria-label={t('contributorSeries.chapters.title')}
                tabIndex={0}
              >
                <DataTable minWidth={520} wrapperClassName='overflow-visible'>
                  <caption className='sr-only'>{t('contributorSeries.chapters.title')}</caption>
                  <thead>
                    <tr>
                      <th scope='col'>{t('contributorSeries.chapters.col.chapter')}</th>
                      <th scope='col'>{t('contributorSeries.chapters.col.waiting')}</th>
                      <th scope='col'>{t('contributorSeries.chapters.col.due')}</th>
                      <th scope='col'>{t('contributorSeries.chapters.col.action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chapterRows.map((row) => {
                      const label = chapterLabel(row.chapterNumber, row.title);
                      const actionLabel = t(
                        `contributorSeries.chapters.actions.${row.action.kind}`,
                      );
                      const mine = row.waiting.kind === 'mine';
                      return (
                        <tr
                          key={row.chapterId}
                          data-emphasis={mine ? 'turn' : undefined}
                          data-testid={`chapter-row-${row.chapterId}`}
                        >
                          <th scope='row' className='space-y-1.5 text-left font-normal'>
                            <Link
                              to={buildChapterProductionUrl(workspaceId, seriesId, {
                                chapterId: row.chapterId,
                              })}
                              className='focus-ring rounded-sm font-semibold text-studio-ink hover:underline'
                            >
                              {label}
                            </Link>
                            <div className='flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-studio-ink-subtle'>
                              <PhasePill chapterStatus={row.status} variant='short' />
                              {row.pageCount > 0 && (
                                <span>
                                  {t('contributorSeries.chapters.pages', { n: row.pageCount })}
                                </span>
                              )}
                              {row.myTotal > 0 && (
                                <span>
                                  {t('contributorSeries.chapters.mineDone', {
                                    done: row.mine.done ?? 0,
                                    total: row.myTotal,
                                  })}
                                </span>
                              )}
                              {row.myTotal === 0 && scriptChapterIds.has(row.chapterId) && (
                                <span>{t('contributorSeries.writer.title')}</span>
                              )}
                            </div>
                          </th>
                          <td
                            className='text-studio-ink-muted'
                            data-testid={`chapter-waiting-${row.chapterId}`}
                          >
                            {mine ? (
                              <StatusBadge
                                kind='chapterWaiting'
                                status='mine'
                                appearance='solid'
                                size='sm'
                                showIcon={false}
                                label={waitingText(row.waiting)}
                              />
                            ) : row.waiting.kind === 'none' && board.isLoading ? (
                              '…'
                            ) : row.waiting.kind === 'none' && boardError ? (
                              t('contributorSeries.waiting.unavailable')
                            ) : (
                              waitingText(row.waiting)
                            )}
                          </td>
                          <td data-overdue={row.isOverdue || undefined}>
                            {row.dueDate ? (
                              <>
                                <time
                                  dateTime={row.dueDate}
                                  className='whitespace-nowrap font-medium tabular-nums text-studio-ink'
                                >
                                  {formatWorkDeadline(row.dueDate, lang)}
                                </time>
                                <p className='text-xs text-studio-ink-subtle'>
                                  {t(
                                    row.dueIsMine
                                      ? 'contributorSeries.chapters.workDue'
                                      : 'contributorSeries.chapters.releaseDue',
                                  )}
                                </p>
                                {row.isOverdue && (
                                  <Badge tone='danger' size='sm'>
                                    {t('contributorSeries.chapters.overdue')}
                                  </Badge>
                                )}
                              </>
                            ) : (
                              <span
                                className='text-xs text-studio-ink-subtle'
                                aria-label={t('contributorSeries.chapters.noDue')}
                              >
                                —
                              </span>
                            )}
                          </td>
                          <td>
                            <ButtonLink
                              to={row.action.href}
                              size='sm'
                              variant={
                                row.chapterId === primaryChapterId
                                  ? 'primary'
                                  : mine
                                    ? 'secondary'
                                    : 'ghost'
                              }
                              aria-label={t('contributorSeries.chapters.actionForChapter', {
                                action: actionLabel,
                                chapter: label,
                              })}
                              className='whitespace-nowrap'
                              data-testid={`chapter-action-${row.chapterId}`}
                            >
                              {actionLabel}
                            </ButtonLink>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </DataTable>
              </div>
            </>
          )}
        </Panel>
      }
      reference={
        <>
          <Panel
            emphasis='quiet'
            title={t('contributorSeries.others.title')}
            note={t('contributorSeries.others.note')}
            count={board.isLoading ? undefined : others.length}
            actions={
              <Link
                to={workBoardHref}
                className='focus-ring rounded text-xs font-semibold text-studio-accent-text hover:underline'
              >
                {t('contributorSeries.others.openBoard')}
              </Link>
            }
            data-testid='panel-others'
          >
            {boardError ? (
              <LoadError
                title={t('contributorSeries.chapters.tasksError')}
                retryLabel={retry}
                onRetry={boardError.retry}
              />
            ) : !board.isLoading && others.length === 0 ? (
              <EmptyState size='sm' title={t('contributorSeries.others.empty')} />
            ) : (
              <TaskBoardList
                tasks={others.slice(0, OTHERS_LIMIT)}
                isLoading={board.isLoading}
                now={now}
                showSeries={false}
                onOpen={(task) =>
                  navigate(
                    buildChapterProductionUrl(workspaceId, seriesId, {
                      chapterId: task.chapterId,
                      tab: 'grid',
                    }),
                  )
                }
              />
            )}
          </Panel>
          {stageProgress.length > 0 && (
            <Panel
              emphasis='quiet'
              title={t('contributorSeries.progress.title')}
              note={t('contributorSeries.progress.note')}
              data-testid='panel-series-progress'
            >
              <div className='space-y-2'>
                {stageProgress.map((stage) => (
                  <StageStackBar
                    key={stage.stageId}
                    label={workStageLabel(stage.stageName, lang)}
                    tooltipTitle={stage.stageName}
                    stages={stage.counts}
                    data-testid={`series-stage-${stage.stageId}`}
                  />
                ))}
                <StageLegend />
              </div>
            </Panel>
          )}
        </>
      }
    />
  );
};

/** Phần riêng của vai trong thẻ "Tới lượt bạn" (Q3 plan 20): cùng thẻ với việc của tôi, tách bằng vạch. */
const TurnSection: React.FC<{
  icon: LucideIcon;
  title: string;
  note?: string;
  count?: number;
  children: React.ReactNode;
  'data-testid': string;
}> = ({ icon: Icon, title, note, count, children, ...props }) => (
  <section
    aria-label={title}
    className='min-w-0 border-t border-studio-line-soft pt-4 @3xl:border-t-0 @3xl:border-l @3xl:pl-8 @3xl:pt-0'
    {...props}
  >
    <div className='mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5'>
      <h4 className='flex items-center gap-2 text-sm font-semibold text-studio-ink'>
        <Icon className='size-4 shrink-0 text-studio-ink-faint' aria-hidden='true' />
        {title}
      </h4>
      {count != null && <CountChip className='tabular-nums'>{count}</CountChip>}
      {note && <span className='text-xs text-studio-ink-subtle'>{note}</span>}
    </div>
    {children}
  </section>
);

const BlockList: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul className='divide-y divide-studio-line-soft dark:divide-stone-800'>{children}</ul>
);

const WriterBlock: React.FC<{
  todos: MyTodo[];
  todosLoading: boolean;
  todosError: boolean;
  reworkCells: number;
  designQueue?: BibleDesignQueueItemDto[];
  designQueueError: boolean;
  bibleTodos: MyTodo[];
  feedbackHref: string;
}> = ({
  todos,
  todosLoading,
  todosError,
  reworkCells,
  designQueue,
  designQueueError,
  bibleTodos,
  feedbackHref,
}) => {
  const { t } = useTranslation('workspace');
  const scripts = filterTodos(todos, { kind: 'script' }).sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );
  const bibleRework = (designQueue ?? []).filter((i) => i.reviewStatus === 'ReworkRequired').length;
  const feedback = reworkCells + bibleRework;

  return (
    <TurnSection
      icon={FileText}
      title={t('contributorSeries.writer.title')}
      count={todosLoading || todosError ? undefined : scripts.length}
      data-testid='role-block-writer'
    >
      {todosLoading ? (
        <Skeleton className='h-20 w-full' />
      ) : todosError ? (
        <Alert tone='danger' title={t('contributorSeries.myTodos.error')} />
      ) : (
        <div className='space-y-3'>
          {scripts.length === 0 ? (
            <EmptyState size='sm' title={t('contributorSeries.writer.empty')} />
          ) : (
            <BlockList>
              {scripts.map((todo) => (
                <li key={todo.key} className='flex items-center gap-2 py-2'>
                  <div className='min-w-0 flex-1'>
                    <p className='truncate text-sm font-semibold text-studio-ink dark:text-stone-100'>
                      {t('contributorSeries.chapterShort', { n: todo.chapterNumber })}
                      {todo.chapterTitle ? ` · ${todo.chapterTitle}` : ''}
                    </p>
                    <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                      {todo.waitingReview
                        ? t('contributorSeries.writer.submitted')
                        : t('contributorSeries.writer.toWrite')}
                    </p>
                  </div>
                  <ButtonLink
                    to={todo.href}
                    size='sm'
                    variant={todo.waitingReview ? 'ghost' : 'secondary'}
                  >
                    {todo.waitingReview
                      ? t('contributorSeries.writer.view')
                      : t('contributorSeries.writer.write')}
                  </ButtonLink>
                </li>
              ))}
            </BlockList>
          )}
          {bibleTodos.length > 0 && (
            <BlockList>
              {bibleTodos.map((todo) => (
                <li key={todo.key} className='py-2'>
                  <Link
                    to={todo.href}
                    className='focus-ring flex items-center gap-2 rounded'
                    data-testid={`writer-bible-${todo.bibleCell?.entryId}`}
                  >
                    <span className='min-w-0 flex-1 truncate text-sm font-semibold text-studio-ink hover:underline dark:text-stone-100'>
                      {todo.bibleCell?.entryName}
                    </span>
                    <Badge tone='ai' size='sm'>
                      {t('myTodos.bible.kind.WriterComplete')}
                    </Badge>
                  </Link>
                </li>
              ))}
            </BlockList>
          )}
          {!designQueueError && (
            <Link
              to={feedbackHref}
              className={cn(
                'focus-ring flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold',
                feedback > 0
                  ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300'
                  : 'border-studio-line-soft text-studio-ink-muted dark:border-stone-700 dark:text-stone-300',
              )}
              data-testid='writer-feedback-link'
            >
              <span>{t('contributorSeries.writer.feedback')}</span>
              <span>{feedback}</span>
            </Link>
          )}
        </div>
      )}
    </TurnSection>
  );
};

const ArtistBlock: React.FC<{
  items: MyTodo[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}> = ({ items, isLoading, isError, onRetry }) => {
  const { t } = useTranslation('workspace');
  // TASK-44.3: cùng nguồn ô việc Bible với Việc của tôi và sidebar (ArtistDesign, vẽ lại trước).
  const toDraw = items.filter((todo) => todo.bibleCell?.kind === 'ArtistDesign');

  return (
    <TurnSection
      icon={PenTool}
      title={t('contributorSeries.artist.title')}
      note={t('contributorSeries.artist.note')}
      count={isLoading || isError ? undefined : toDraw.length}
      data-testid='role-block-artist'
    >
      {isLoading ? (
        <Skeleton className='h-20 w-full' />
      ) : isError ? (
        <LoadError
          title={t('contributorSeries.artist.error')}
          retryLabel={t('contributorSeries.retry')}
          onRetry={onRetry}
        />
      ) : toDraw.length === 0 ? (
        <EmptyState size='sm' title={t('contributorSeries.artist.empty')} />
      ) : (
        <BlockList>
          {toDraw.map((todo) => {
            const cell = todo.bibleCell!;
            const rework = cell.status === 'ReworkRequired';
            return (
              <li key={todo.key} className='py-2'>
                <Link
                  to={todo.href}
                  className='focus-ring flex items-center gap-2 rounded'
                  data-testid={`artist-bible-${cell.entryId}`}
                >
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-sm font-semibold text-studio-ink hover:underline dark:text-stone-100'>
                      {cell.entryName}
                      {cell.stageName ? ` · ${cell.stageName}` : ''}
                    </span>
                    {cell.waitingChapterNumbers.length > 0 && (
                      <span className='block text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {t('contributorSeries.artist.waitingChapters', {
                          chapters: cell.waitingChapterNumbers.join(', '),
                        })}
                      </span>
                    )}
                    {rework && cell.reworkFeedback && (
                      <span className='block text-xs text-rose-700 dark:text-rose-300'>
                        {t('myTodos.bible.reworkReason', { reason: cell.reworkFeedback })}
                      </span>
                    )}
                  </span>
                  <Badge tone={rework ? 'danger' : 'ai'} size='sm'>
                    {rework
                      ? t('contributorSeries.artist.rework')
                      : t('contributorSeries.artist.draft')}
                  </Badge>
                </Link>
              </li>
            );
          })}
        </BlockList>
      )}
    </TurnSection>
  );
};

const LettererBlock: React.FC<{
  groups: ReturnType<typeof buildLettererPages>;
  isLoading: boolean;
  error: { message: string; retry: () => void } | null;
  hrefOf: (chapterId: string, page: number | undefined, languageCode?: string) => string;
}> = ({ groups, isLoading, error, hrefOf }) => {
  const { t, lang } = useTranslation('workspace');
  const navigate = useNavigate();

  return (
    <TurnSection
      icon={Type}
      title={t('contributorSeries.letterer.title')}
      count={isLoading || error ? undefined : groups.length}
      data-testid='role-block-letterer'
    >
      {isLoading ? (
        <Skeleton className='h-20 w-full' />
      ) : error ? (
        <LoadError
          title={t('contributorSeries.letterer.error')}
          retryLabel={t('contributorSeries.retry')}
          onRetry={error.retry}
        />
      ) : groups.length === 0 ? (
        <EmptyState size='sm' title={t('contributorSeries.letterer.empty')} />
      ) : (
        <BlockList>
          {groups.map((group) => {
            const lockedStages = Array.from(new Set(group.locked.map((l) => l.stage)));
            return (
              <li
                key={`${group.chapterId}-${group.languageCode ?? 'letter'}`}
                className='flex items-center gap-2 py-2'
                data-testid={`letterer-pages-${group.chapterId}-${group.languageCode ?? 'letter'}`}
              >
                <div className='min-w-0 flex-1'>
                  <p className='truncate text-sm font-semibold text-studio-ink dark:text-stone-100'>
                    {t('contributorSeries.chapterShort', { n: group.chapterNumber })} ·{' '}
                    {group.kind === 'translate'
                      ? t('contributorSeries.letterer.translate', {
                          lang: String(group.languageCode).toUpperCase(),
                        })
                      : t('contributorSeries.letterer.letter')}
                  </p>
                  <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                    {[
                      group.ready.length > 0
                        ? t('contributorSeries.letterer.ready', {
                            pages: formatPageRanges(group.ready),
                          })
                        : '',
                      group.rework > 0
                        ? t('contributorSeries.letterer.rework', { n: group.rework })
                        : '',
                      group.locked.length > 0
                        ? t('contributorSeries.letterer.locked', {
                            n: group.locked.length,
                            stage: lockedStages.map((s) => workStageLabel(s, lang)).join(', '),
                          })
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {group.ready.length > 0 && (
                  <Button
                    size='sm'
                    variant={group.rework > 0 ? 'primary' : 'secondary'}
                    onClick={() =>
                      navigate(hrefOf(group.chapterId, group.ready[0], group.languageCode))
                    }
                  >
                    {t('contributorSeries.letterer.open')}
                  </Button>
                )}
              </li>
            );
          })}
        </BlockList>
      )}
    </TurnSection>
  );
};

export default ContributorSeriesOverview;
