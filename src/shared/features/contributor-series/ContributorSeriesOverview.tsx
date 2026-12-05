import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FileText, ListChecks, PenTool, Type } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { assignmentService } from '@/services/assignment.service';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  buildBibleUrl,
  buildChapterProductionUrl,
  buildLettererDeskUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
} from '@/app/routePaths';
import { buildTranslationDeskUrl } from '@/shared/features/language-edition/editionFlow';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { StageMiniBar } from '@/shared/features/production/StageMiniBar';
import { TaskBoardList } from '@/shared/features/task-board/TaskBoardList';
import { sortByDue } from '@/shared/features/task-board/taskBoardModel';
import { useTaskBoardData } from '@/shared/features/task-board/useTaskBoardData';
import { filterTodos, todosFromEditions, todosFromMyWork, type MyTodo } from '@/shared/lib/myTodos';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  PhasePill,
  Skeleton,
  StageLegend,
  StageStackBar,
} from '@/shared/ui';
import {
  buildChapterRows,
  buildLettererPages,
  buildStageProgress,
  othersOpenTasks,
  type ChapterWaiting,
} from './contributorSeriesModel';

export type ContributorRole = 'WRITER' | 'ARTIST' | 'LETTERER';

export interface ContributorSeriesOverviewProps {
  role: ContributorRole;
  currentUserId?: string | null;
}

/** Việc người khác hiện tối đa bấy nhiêu dòng; còn lại mở Bảng việc. */
const OTHERS_LIMIT = 8;
/** Bible: mục còn Nháp hoặc bị trả vẽ lại là "cần vẽ" (cùng điều kiện với badge sidebar). */
const BIBLE_TO_DRAW = new Set(['Draft', 'ReworkRequired']);

const LoadError: React.FC<{ title: string; onRetry: () => void; retryLabel: string }> = ({
  title,
  onRetry,
  retryLabel,
}) => (
  <Alert
    tone='danger'
    title={title}
    action={
      <Button size='sm' variant='secondary' onClick={onRetry}>
        {retryLabel}
      </Button>
    }
  />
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
  const myWorkQuery = useQuery({
    queryKey: ['me', 'work'],
    queryFn: () => assignmentService.getMyWork(),
    staleTime: 30 * 1000,
  });
  const editionsQuery = useQuery({
    queryKey: ['letterer-edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    enabled: role === 'LETTERER',
    staleTime: 30 * 1000,
  });
  const chaptersQuery = useQuery({
    queryKey: ['series-chapters', seriesId, 100],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });
  const designQueueQuery = useQuery({
    queryKey: ['bible-design-queue', seriesId],
    queryFn: () => bibleService.getBibleDesignQueue(seriesId),
    enabled: Boolean(seriesId) && role !== 'LETTERER',
    staleTime: 30 * 1000,
  });
  const board = useTaskBoardData(workspaceId, 'series', seriesId, { creator: true });
  const boardError = board.seriesErrors[0];

  const todos = useMemo<MyTodo[]>(() => {
    const all = [
      ...todosFromMyWork(myWorkQuery.data ?? []),
      ...(role === 'LETTERER' ? todosFromEditions(editionsQuery.data ?? []) : []),
    ];
    return filterTodos(all, { seriesId });
  }, [myWorkQuery.data, editionsQuery.data, role, seriesId]);
  const todosLoading = myWorkQuery.isPending || (role === 'LETTERER' && editionsQuery.isPending);
  const todosError = myWorkQuery.isError || (role === 'LETTERER' && editionsQuery.isError);

  const chapterRows = useMemo(
    () => buildChapterRows(chaptersQuery.data?.items ?? [], board.tasks, currentUserId, now),
    [chaptersQuery.data, board.tasks, currentUserId, now],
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
        return '—';
    }
  };

  const openChapter = (chapterId: string) =>
    navigate(buildChapterProductionUrl(workspaceId, seriesId, { chapterId }));

  const series = seriesQuery.data;
  const workBoardHref = buildSeriesWorkBoardUrl(workspaceId, seriesId);

  return (
    <div
      className='space-y-4 px-7 pb-10 pt-5 max-md:p-4'
      data-testid='contributor-series-overview'
      data-role={role}
    >
      <PageHeader
        title={series?.title ?? (seriesQuery.isPending ? '…' : '')}
        description={t('contributorSeries.subtitle', { role: workRoleLabel(role, lang) })}
        actions={
          <Badge tone='brand' data-testid='my-series-role'>
            {workRoleLabel(role, lang)}
          </Badge>
        }
      />

      <div className='grid grid-cols-1 gap-4 xl:grid-cols-3'>
        <Panel
          className='xl:col-span-2'
          icon={ListChecks}
          title={t('contributorSeries.myTodos.title')}
          count={todosLoading || todosError ? undefined : todos.length}
          data-testid='panel-my-todos'
        >
          {todosLoading ? (
            <Skeleton className='h-24 w-full' />
          ) : todosError ? (
            <LoadError
              title={t('contributorSeries.myTodos.error')}
              retryLabel={retry}
              onRetry={() => {
                void myWorkQuery.refetch();
                if (role === 'LETTERER') void editionsQuery.refetch();
              }}
            />
          ) : (
            <MyTodoList
              todos={todos}
              showRole={false}
              emptyTitle={t('contributorSeries.myTodos.empty')}
            />
          )}
        </Panel>

        {role === 'WRITER' && (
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
            feedbackHref={`${buildSeriesPath(workspaceId, seriesId, 'my-work')}?view=feedback`}
          />
        )}
        {role === 'ARTIST' && (
          <ArtistBlock
            items={designQueueQuery.data}
            isLoading={designQueueQuery.isPending}
            isError={designQueueQuery.isError}
            onRetry={() => void designQueueQuery.refetch()}
            entryHref={(entryId) => buildBibleUrl(workspaceId, seriesId, { entry: entryId })}
          />
        )}
        {role === 'LETTERER' && (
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
        )}
      </div>

      <Panel
        icon={BookOpen}
        title={t('contributorSeries.chapters.title')}
        note={t('contributorSeries.chapters.note')}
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
          <EmptyState title={t('contributorSeries.chapters.empty')} />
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
            <div className='overflow-x-auto'>
              <table className='w-full min-w-[720px] text-left text-sm'>
                <caption className='sr-only'>{t('contributorSeries.chapters.title')}</caption>
                <thead>
                  <tr className='border-b border-studio-line-soft text-xs text-studio-ink-subtle dark:border-stone-800 dark:text-stone-400'>
                    <th scope='col' className='p-2 font-medium'>
                      {t('contributorSeries.chapters.col.chapter')}
                    </th>
                    <th scope='col' className='p-2 font-medium'>
                      {t('contributorSeries.chapters.col.phase')}
                    </th>
                    <th scope='col' className='w-[22%] p-2 font-medium'>
                      {t('contributorSeries.chapters.col.mine')}
                    </th>
                    <th scope='col' className='p-2 font-medium'>
                      {t('contributorSeries.chapters.col.waiting')}
                    </th>
                    <th scope='col' className='p-2 font-medium'>
                      {t('contributorSeries.chapters.col.due')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {chapterRows.map((row) => (
                    <tr
                      key={row.chapterId}
                      onClick={() => openChapter(row.chapterId)}
                      className='cursor-pointer border-b border-studio-line-soft hover:bg-studio-paper-warm dark:border-stone-800/60 dark:hover:bg-stone-800/50'
                      data-testid={`chapter-row-${row.chapterId}`}
                    >
                      <td className='p-2'>
                        <Link
                          to={buildChapterProductionUrl(workspaceId, seriesId, {
                            chapterId: row.chapterId,
                          })}
                          onClick={(e) => e.stopPropagation()}
                          className='font-semibold text-studio-ink hover:underline dark:text-stone-100'
                        >
                          {chapterLabel(row.chapterNumber, row.title)}
                        </Link>
                        <div className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                          {t('contributorSeries.chapters.pages', { n: row.pageCount })}
                        </div>
                      </td>
                      <td className='p-2'>
                        <PhasePill chapterStatus={row.status} variant='short' />
                      </td>
                      <td className='p-2'>
                        {board.isLoading ? (
                          <Skeleton className='h-2 w-full' />
                        ) : row.myTotal === 0 ? (
                          <span className='text-xs text-studio-ink-faint dark:text-stone-500'>
                            {t('contributorSeries.chapters.noMine')}
                          </span>
                        ) : (
                          <div className='space-y-1'>
                            <StageMiniBar stages={row.mine} />
                            <div className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                              {t('contributorSeries.chapters.mineDone', {
                                done: row.mine.done ?? 0,
                                total: row.myTotal,
                              })}
                            </div>
                          </div>
                        )}
                      </td>
                      <td
                        className={cn(
                          'p-2 text-xs',
                          row.waiting.kind === 'mine'
                            ? 'font-semibold text-blue-700 dark:text-blue-300'
                            : 'text-studio-ink-subtle dark:text-stone-400',
                        )}
                        data-testid={`chapter-waiting-${row.chapterId}`}
                      >
                        {board.isLoading && row.waiting.kind !== 'script'
                          ? '…'
                          : waitingText(row.waiting)}
                      </td>
                      <td
                        className={cn(
                          'p-2 text-xs',
                          row.isOverdue
                            ? 'font-semibold text-rose-700 dark:text-rose-300'
                            : 'text-studio-ink-muted dark:text-stone-400',
                        )}
                        data-overdue={row.isOverdue || undefined}
                      >
                        {row.dueDate ? formatWorkDeadline(row.dueDate, lang) : '—'}
                        {row.dueDate && !row.dueIsMine && (
                          <div className='text-studio-ink-faint dark:text-stone-500'>
                            {t('contributorSeries.chapters.releaseDue')}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      {stageProgress.length > 0 && (
        <Panel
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

      <Panel
        title={t('contributorSeries.others.title')}
        note={t('contributorSeries.others.note')}
        count={board.isLoading ? undefined : others.length}
        actions={
          <Link
            to={workBoardHref}
            className='focus-ring rounded text-xs font-semibold text-orange-700 hover:underline'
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
          <EmptyState title={t('contributorSeries.others.empty')} />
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
    </div>
  );
};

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
  feedbackHref: string;
}> = ({
  todos,
  todosLoading,
  todosError,
  reworkCells,
  designQueue,
  designQueueError,
  feedbackHref,
}) => {
  const { t } = useTranslation('workspace');
  const navigate = useNavigate();
  const scripts = filterTodos(todos, { kind: 'script' }).sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );
  const bibleRework = (designQueue ?? []).filter((i) => i.reviewStatus === 'ReworkRequired').length;
  const feedback = reworkCells + bibleRework;

  return (
    <Panel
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
            <EmptyState title={t('contributorSeries.writer.empty')} />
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
                  <Button size='sm' variant='secondary' onClick={() => navigate(todo.href)}>
                    {todo.waitingReview
                      ? t('contributorSeries.writer.view')
                      : t('contributorSeries.writer.write')}
                  </Button>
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
    </Panel>
  );
};

const ArtistBlock: React.FC<{
  items?: BibleDesignQueueItemDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  entryHref: (entryId: string) => string;
}> = ({ items, isLoading, isError, onRetry, entryHref }) => {
  const { t } = useTranslation('workspace');
  const toDraw = (items ?? []).filter((i) => BIBLE_TO_DRAW.has(String(i.reviewStatus)));

  return (
    <Panel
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
        <EmptyState title={t('contributorSeries.artist.empty')} />
      ) : (
        <BlockList>
          {toDraw.map((item) => (
            <li key={item.entryId} className='py-2'>
              <Link
                to={entryHref(item.entryId)}
                className='focus-ring flex items-center gap-2 rounded'
                data-testid={`artist-bible-${item.entryId}`}
              >
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-sm font-semibold text-studio-ink hover:underline dark:text-stone-100'>
                    {item.name}
                    {item.variantLabel ? ` · ${item.variantLabel}` : ''}
                  </span>
                  {(item.waitingChapterNumbers?.length ?? 0) > 0 && (
                    <span className='block text-xs text-studio-ink-subtle dark:text-stone-400'>
                      {t('contributorSeries.artist.waitingChapters', {
                        chapters: (item.waitingChapterNumbers ?? []).join(', '),
                      })}
                    </span>
                  )}
                </span>
                <Badge tone={item.reviewStatus === 'ReworkRequired' ? 'danger' : 'ai'} size='sm'>
                  {item.reviewStatus === 'ReworkRequired'
                    ? t('contributorSeries.artist.rework')
                    : t('contributorSeries.artist.draft')}
                </Badge>
              </Link>
            </li>
          ))}
        </BlockList>
      )}
    </Panel>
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
    <Panel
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
        <EmptyState title={t('contributorSeries.letterer.empty')} />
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
    </Panel>
  );
};

export default ContributorSeriesOverview;
