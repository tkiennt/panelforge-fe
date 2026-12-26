import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Hash, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type ChapterDto,
  type CreateChapterRequest,
} from '@/services/chapter.service';
import { storyService } from '@/services/story.service';
import { useToast } from '@/shared/context/ToastContext';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { RenumberChapterModal } from '@/shared/features/script-list/RenumberChapterModal';
import { useSeriesDetail } from '@/hooks/queries/useSeries';
import {
  buildChapterProductionUrl,
  buildScriptEditorUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
} from '@/app/routePaths';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { TaskBoardList } from '@/shared/features/task-board/TaskBoardList';
import { sortByDue } from '@/shared/features/task-board/taskBoardModel';
import { useTaskBoardData } from '@/shared/features/task-board/useTaskBoardData';
import { countTodoStates, filterTodos, todoState, type MyTodoState } from '@/shared/lib/myTodos';
import { MyTodoStateTabs } from '@/shared/features/my-todos/MyTodoStateTabs';
import { pickFocusTodo } from '@/shared/features/my-todos/myWorkBoard';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import {
  Alert,
  Button,
  EmptyState,
  IconButton,
  OverviewLayout,
  Panel,
  PhasePill,
  Skeleton,
  StageLegend,
  StageStackBar,
  Tabs,
  DataTable,
} from '@/shared/ui';
import { buildStageProgress, othersOpenTasks, type ChapterWaiting } from './contributorSeriesModel';
import { buildChapterQueue } from './contributorChapterQueue';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';

export type ContributorRole = 'WRITER' | 'ARTIST' | 'LETTERER';

export interface ContributorSeriesOverviewProps {
  role: ContributorRole;
  currentUserId?: string | null;
}

/** Việc người khác hiện tối đa bấy nhiêu dòng; còn lại mở Bảng việc. */
const OTHERS_LIMIT = 5;
const CHAPTER_PAGE_SIZE = 20;
const CHAPTER_PAGE_PARAM = 'chapterPage';
const CHAPTER_SCOPE_PARAM = 'chapters';

const LoadError: React.FC<{ title: string; onRetry: () => void; retryLabel: string }> = ({
  title,
  onRetry,
  retryLabel,
}) => <InlineRetry block message={title} onRetry={onRetry} retryLabel={retryLabel} />;

/**
 * CTR-04 · Cấp 3 Tổng quan series cho Writer, Artist, Letterer (plan 17 §3.4, §5.3).
 * Việc của tôi đọc qua `myTodos` như sidebar,
 * việc người khác và tiến độ đọc chung dữ liệu với Bảng việc series (Q4), chỉ xem.
 */
export const ContributorSeriesOverview: React.FC<ContributorSeriesOverviewProps> = ({
  role,
  currentUserId,
}) => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation('workspace');
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [now] = useState(() => Date.now());
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedPage = Number(searchParams.get(CHAPTER_PAGE_PARAM));
  const chapterPage =
    Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 2_147_483_647
      ? requestedPage
      : 1;
  // Với Writer đây là danh sách chương duy nhất nên mở sẵn mọi chương (spec V3 §13).
  const defaultScope = role === 'WRITER' ? 'all' : 'relevant';
  const scopeParam = searchParams.get(CHAPTER_SCOPE_PARAM);
  const chapterScope: 'relevant' | 'all' =
    chapterPage > 1
      ? 'all'
      : scopeParam === 'all' || scopeParam === 'relevant'
        ? scopeParam
        : defaultScope;
  const retry = t('contributorSeries.retry');

  const seriesQuery = useSeriesDetail(seriesId);
  const {
    todos: allTodos,
    workQuery: myWorkQuery,
    editionQuery: editionsQuery,
    isLoading: todosLoading,
    isError: todosError,
  } = useMyTodos();
  const chaptersQuery = useQuery({
    queryKey: ['series-chapters', seriesId, CHAPTER_PAGE_SIZE, chapterPage],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, chapterPage, CHAPTER_PAGE_SIZE),
    enabled: Boolean(seriesId),
  });
  // Writer xem chương thuộc arc nào và trạng thái kịch bản, đọc chung bộ nhớ đệm với trang Cốt truyện.
  const outlineQuery = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: Boolean(seriesId) && role === 'WRITER',
  });
  const storyChapters = new Map(outlineQuery.data?.chapters.map((c) => [c.id, c]));
  const arcTitles = new Map(outlineQuery.data?.arcs.map((arc) => [arc.id, arc.title]));
  const showArc = Boolean(outlineQuery.data?.arcs.length);
  const scriptCounts = (['Draft', 'InReview', 'Frozen'] as const)
    .map((status) => ({
      status,
      count: outlineQuery.data?.chapters.filter((c) => c.scriptStatus === status).length ?? 0,
    }))
    .filter(({ count }) => count > 0);
  // X1 (spec V3 §5.1): Writer của Series tạo chương ở đây rồi vào thẳng trình soạn.
  const canCreateChapter = role === 'WRITER';
  const toast = useToast();
  const queryClient = useQueryClient();
  const [creatingChapter, setCreatingChapter] = useState(false);
  const [renumbering, setRenumbering] = useState<ChapterDto | null>(null);
  const refreshChapters = () => {
    for (const queryKey of [
      ['series-chapters', seriesId],
      ['chapters', seriesId],
      ['series', seriesId, 'chapters'],
      ['me', 'work'],
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
  const createChapter = async (data: CreateChapterRequest) => {
    const created = await chapterService.createChapter(seriesId, data);
    refreshChapters();
    navigate(buildScriptEditorUrl(workspaceId, seriesId, { chapterId: created.id }));
  };
  // ponytail: chỉ gợi ý từ trang đang tải và tổng số chương; số bị trùng thì Backend báo lỗi.
  const nextChapterNumber =
    Math.max(
      chaptersQuery.data?.totalCount ?? 0,
      ...(chaptersQuery.data?.items ?? []).map((chapter) => chapter.chapterNumber),
    ) + 1;
  const createChapterButton = canCreateChapter && chaptersQuery.isSuccess && (
    <Button
      size='sm'
      variant='secondary'
      leadingIcon={<Plus aria-hidden='true' />}
      onClick={() => setCreatingChapter(true)}
      data-testid='create-chapter-btn'
    >
      {t('contributorSeries.chapters.create')}
    </Button>
  );
  const totalChapterPages = Math.max(1, chaptersQuery.data?.totalPages ?? 1);
  const goToChapterPage = useCallback(
    (page: number, replace = false) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (page === 1) next.delete(CHAPTER_PAGE_PARAM);
          else next.set(CHAPTER_PAGE_PARAM, String(page));
          return next;
        },
        { replace },
      );
    },
    [setSearchParams],
  );
  const setChapterScope = useCallback(
    (nextScope: string) => {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        if (nextScope === defaultScope) next.delete(CHAPTER_SCOPE_PARAM);
        else next.set(CHAPTER_SCOPE_PARAM, nextScope);
        if (nextScope !== 'all') next.delete(CHAPTER_PAGE_PARAM);
        return next;
      });
    },
    [setSearchParams, defaultScope],
  );
  useEffect(() => {
    if (chaptersQuery.isSuccess && chapterPage > totalChapterPages) {
      goToChapterPage(totalChapterPages, true);
    }
  }, [chapterPage, chaptersQuery.isSuccess, goToChapterPage, totalChapterPages]);
  const board = useTaskBoardData(workspaceId, 'series', seriesId, { creator: true });
  const boardError = board.seriesErrors[0];

  const seriesTodos = useMemo(
    () => filterTodos(allTodos, { workspaceId, seriesId, role }),
    [allTodos, workspaceId, seriesId, role],
  );
  const scriptChapterIds = new Set(
    seriesTodos.filter((todo) => todo.kind === 'script').map((todo) => todo.chapterId),
  );

  const chapterRows = useMemo(
    () =>
      buildChapterQueue(chaptersQuery.data?.items ?? [], board.tasks, seriesTodos, {
        workspaceId,
        seriesId,
        viewerId: currentUserId,
        role,
        now,
      }),
    [chaptersQuery.data, board.tasks, seriesTodos, workspaceId, seriesId, currentUserId, role, now],
  );
  const stageProgress = useMemo(() => buildStageProgress(board.tasks), [board.tasks]);
  const relevantChapterRows = useMemo(
    () => chapterRows.filter((row) => row.isRelevant),
    [chapterRows],
  );
  const hasDue = chapterRows.some((row) => row.dueDate);
  const effectiveScope: 'relevant' | 'all' = todosError || boardError ? 'all' : chapterScope;
  const visibleChapterRows = effectiveScope === 'all' ? chapterRows : relevantChapterRows;
  const [stateFilter, setStateFilter] = useState<MyTodoState | null>(null);
  const stateCounts = useMemo(() => countTodoStates(seriesTodos), [seriesTodos]);
  const shownTodos = useMemo(
    () =>
      stateFilter ? seriesTodos.filter((todo) => todoState(todo) === stateFilter) : seriesTodos,
    [seriesTodos, stateFilter],
  );
  const focusKey = stateFilter ? null : (pickFocusTodo(shownTodos)?.key ?? null);
  const upcomingChapters = relevantChapterRows.filter((row) => row.waiting.kind === 'stage').length;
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

  return (
    <OverviewLayout
      data-testid='contributor-series-overview'
      data-role={role}
      turn={
        <Panel
          emphasis='frame'
          flush
          title={t('contributorSeries.turn.title')}
          count={todosLoading || todosError ? undefined : seriesTodos.length}
          data-testid='panel-my-todos'
          aria-busy={todosLoading || undefined}
        >
          {todosLoading ? (
            <div className='p-5'>
              <Skeleton className='h-16 w-full' />
            </div>
          ) : todosError ? (
            <div className='p-5'>
              <LoadError
                title={t('contributorSeries.myTodos.error')}
                retryLabel={retry}
                onRetry={() => {
                  void myWorkQuery.refetch();
                  void editionsQuery.refetch();
                }}
              />
            </div>
          ) : (
            <div data-testid='my-todos-list'>
              <div className='border-b border-studio-line-soft px-5 empty:hidden'>
                <MyTodoStateTabs
                  flat
                  counts={stateCounts}
                  selected={stateFilter}
                  onChange={setStateFilter}
                />
              </div>
              <MyTodoList
                flat
                className='px-5 pb-2 [&_h2]:text-xs [&_h2]:text-studio-ink-muted [&_ul]:border-b-0'
                todos={shownTodos}
                showRole={false}
                showSeries={false}
                compactEmpty
                focusKey={focusKey}
                emptyTitle={
                  stateFilter
                    ? t('workspace.myWorkHub.emptyFiltered')
                    : upcomingChapters > 0
                      ? t('contributorSeries.turn.waitingUpcoming', { count: upcomingChapters })
                      : t('contributorSeries.myTodos.empty')
                }
              />
            </div>
          )}
        </Panel>
      }
      main={
        <Panel
          emphasis='frame'
          flush
          title={t('contributorSeries.chapters.title')}
          actions={createChapterButton || undefined}
          note={
            scriptCounts.length > 0 && (
              <span data-testid='chapter-script-counts'>
                {scriptCounts
                  .map(
                    ({ status, count }) => `${t(`writer.scriptEditor.status.${status}`)} ${count}`,
                  )
                  .join(' · ')}
              </span>
            )
          }
          data-testid='panel-chapters'
        >
          {chaptersQuery.isPending ? (
            <div className='p-5'>
              <Skeleton className='h-32 w-full' />
            </div>
          ) : chaptersQuery.isError ? (
            <LoadError
              title={t('contributorSeries.chapters.error')}
              retryLabel={retry}
              onRetry={() => void chaptersQuery.refetch()}
            />
          ) : chapterRows.length === 0 ? (
            <EmptyState
              size='sm'
              title={t(
                canCreateChapter && !chaptersQuery.data.totalCount
                  ? 'contributorSeries.chapters.emptyWriter'
                  : 'contributorSeries.chapters.empty',
              )}
            />
          ) : (
            <>
              {/* Hai tab cùng số thì tab "Cần chú ý" không lọc gì: ẩn cả bộ tab. */}
              {!todosError &&
                !boardError &&
                relevantChapterRows.length !==
                  (chaptersQuery.data?.totalCount ?? chapterRows.length) && (
                  <Tabs
                    aria-label={t('contributorSeries.chapters.scopeLabel')}
                    value={effectiveScope}
                    onChange={setChapterScope}
                    className='px-5'
                    items={[
                      {
                        id: 'relevant',
                        label: t('contributorSeries.chapters.scopeRelevant'),
                        count: relevantChapterRows.length,
                        testId: 'chapters-tab-relevant',
                      },
                      {
                        id: 'all',
                        label: t('contributorSeries.chapters.scopeAll'),
                        count: chaptersQuery.data?.totalCount ?? chapterRows.length,
                        testId: 'chapters-tab-all',
                      },
                    ]}
                  />
                )}
              {boardError && (
                <Alert
                  tone='warning'
                  className='rounded-none border-x-0 border-t-0'
                  title={t('contributorSeries.chapters.tasksError')}
                  action={
                    <Button size='sm' variant='secondary' onClick={boardError.retry}>
                      {retry}
                    </Button>
                  }
                />
              )}
              {visibleChapterRows.length === 0 ? (
                <EmptyState
                  size='sm'
                  title={t('contributorSeries.chapters.emptyRelevant')}
                  action={
                    <Button
                      size='sm'
                      variant='secondary'
                      data-testid='chapters-show-all-btn'
                      onClick={() => setChapterScope('all')}
                    >
                      {t('contributorSeries.chapters.showAllAction', {
                        count: chapterRows.length,
                      })}
                    </Button>
                  }
                />
              ) : (
                <div
                  className='focus-ring overflow-x-auto'
                  role='region'
                  aria-label={t('contributorSeries.chapters.title')}
                  tabIndex={0}
                >
                  <DataTable minWidth={512} wrapperClassName='overflow-visible'>
                    <caption className='sr-only'>{t('contributorSeries.chapters.title')}</caption>
                    <thead>
                      <tr>
                        <th scope='col'>{t('contributorSeries.chapters.col.chapter')}</th>
                        {showArc && <th scope='col'>{t('contributorSeries.chapters.col.arc')}</th>}
                        <th scope='col'>{t('contributorSeries.chapters.col.waiting')}</th>
                        {hasDue && <th scope='col'>{t('contributorSeries.chapters.col.due')}</th>}
                        <th scope='col'>
                          <span className='sr-only'>
                            {t('contributorSeries.chapters.col.action')}
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleChapterRows.map((row) => {
                        const label = chapterLabel(row.chapterNumber, row.title);
                        const actionLabel = t(
                          `contributorSeries.chapters.actions.${row.action.kind}`,
                        );
                        const mine = row.waiting.kind === 'mine';
                        const story = storyChapters.get(row.chapterId);
                        return (
                          <tr
                            key={row.chapterId}
                            data-emphasis={mine ? 'turn' : undefined}
                            data-testid={`chapter-row-${row.chapterId}`}
                          >
                            <td role='rowheader' className='space-y-1'>
                              <Link
                                to={
                                  role === 'WRITER'
                                    ? buildScriptEditorUrl(workspaceId, seriesId, {
                                        chapterId: row.chapterId,
                                      })
                                    : buildChapterProductionUrl(workspaceId, seriesId, {
                                        chapterId: row.chapterId,
                                      })
                                }
                                className='focus-ring font-bold text-studio-ink hover:underline'
                              >
                                {label}
                              </Link>
                              <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-studio-ink-muted'>
                                <PhasePill chapterStatus={row.status} variant='short' />
                                {story && (
                                  <span>
                                    {t(`writer.scriptEditor.status.${story.scriptStatus}`)}
                                  </span>
                                )}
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
                                {mine &&
                                  row.myTotal === 0 &&
                                  scriptChapterIds.has(row.chapterId) && (
                                    <span>{t('contributorSeries.writer.title')}</span>
                                  )}
                              </div>
                            </td>
                            {showArc && (
                              <td className='px-3 text-studio-ink-muted'>
                                {story?.arcIds
                                  .map((id) => arcTitles.get(id))
                                  .filter(Boolean)
                                  .join(', ') || '—'}
                              </td>
                            )}
                            <td
                              className='px-3 text-studio-ink-muted'
                              data-testid={`chapter-waiting-${row.chapterId}`}
                            >
                              {mine ? (
                                <span className='font-semibold text-studio-accent-text'>
                                  {waitingText(row.waiting)}
                                </span>
                              ) : row.waiting.kind === 'none' && board.isLoading ? (
                                '…'
                              ) : row.waiting.kind === 'none' && boardError ? (
                                t('contributorSeries.waiting.unavailable')
                              ) : (
                                waitingText(row.waiting)
                              )}
                            </td>
                            {hasDue && (
                              <td className='px-3' data-overdue={row.isOverdue || undefined}>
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
                                      <span className='text-xs font-semibold text-studio-danger'>
                                        {t('contributorSeries.chapters.overdue')}
                                      </span>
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
                            )}
                            <td className='py-2 pl-3 pr-5'>
                              <div className='flex items-center justify-end gap-1'>
                                {canCreateChapter && row.status === 'PreProduction' && (
                                  <IconButton
                                    size='sm'
                                    icon={<Hash aria-hidden='true' />}
                                    aria-label={`${t('features.scriptList.renumber.button')}: ${label}`}
                                    title={t('features.scriptList.renumber.button')}
                                    onClick={() =>
                                      setRenumbering(
                                        chaptersQuery.data?.items.find(
                                          (chapter) => chapter.id === row.chapterId,
                                        ) ?? null,
                                      )
                                    }
                                    data-testid={`chapter-renumber-${row.chapterId}`}
                                  />
                                )}
                                <Link
                                  to={row.action.href}
                                  aria-label={t('contributorSeries.chapters.actionForChapter', {
                                    action: actionLabel,
                                    chapter: label,
                                  })}
                                  className='focus-ring inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap px-1.5 text-xs font-semibold text-studio-ink hover:underline'
                                  data-testid={`chapter-action-${row.chapterId}`}
                                >
                                  {actionLabel}
                                  <ArrowRight
                                    className='size-3.5 text-studio-ink-muted'
                                    aria-hidden='true'
                                  />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </div>
              )}
            </>
          )}
          {effectiveScope === 'all' && (chapterPage > 1 || totalChapterPages > 1) && (
            <nav
              aria-label={t('contributorSeries.chapters.pagination.label')}
              className='flex flex-wrap items-center justify-end gap-2 border-t border-studio-line-soft px-5 py-3'
            >
              <Button
                size='sm'
                variant='secondary'
                disabled={chapterPage <= 1}
                onClick={() => goToChapterPage(chapterPage - 1)}
              >
                {t('contributorSeries.chapters.pagination.previous')}
              </Button>
              <span aria-live='polite' className='text-xs tabular-nums text-studio-ink-muted'>
                {chaptersQuery.isSuccess &&
                  chapterPage <= totalChapterPages &&
                  t('contributorSeries.chapters.pagination.page', {
                    page: chapterPage,
                    total: totalChapterPages,
                  })}
              </span>
              <Button
                size='sm'
                variant='secondary'
                disabled={chapterPage >= totalChapterPages}
                onClick={() => goToChapterPage(chapterPage + 1)}
              >
                {t('contributorSeries.chapters.pagination.next')}
              </Button>
            </nav>
          )}
        </Panel>
      }
      reference={
        <>
          <Panel
            emphasis='frame'
            flush
            title={t('contributorSeries.others.title')}
            note={t('contributorSeries.others.note')}
            count={board.isLoading ? undefined : others.length}
            actions={
              <Link
                to={workBoardHref}
                className='focus-ring text-xs font-semibold text-studio-ink hover:underline'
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
                tasks={(() => {
                  const grouped: typeof others = [];
                  const seen = new Map<string, (typeof others)[number]>();
                  for (const item of others) {
                    const key = `${item.chapterId}:${item.pipelineStageId}:${item.assigneeUserId ?? ''}`;
                    const existing = seen.get(key);
                    if (!existing) {
                      const clone = { ...item };
                      seen.set(key, clone);
                      grouped.push(clone);
                    } else {
                      existing.openChangeRequests =
                        (existing.openChangeRequests ?? 0) + (item.openChangeRequests ?? 0);
                      if (item.dueDate && (!existing.dueDate || item.dueDate < existing.dueDate)) {
                        existing.dueDate = item.dueDate;
                      }
                    }
                  }
                  return grouped.slice(0, OTHERS_LIMIT);
                })()}
                isLoading={board.isLoading}
                now={now}
                showSeries={false}
                hideCrIfAllZero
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
              emphasis='frame'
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
    >
      {canCreateChapter && (
        <CreateChapterModal
          isOpen={creatingChapter}
          onClose={() => setCreatingChapter(false)}
          nextChapterNumber={nextChapterNumber}
          onCreateChapter={createChapter}
          onShowToast={(title, desc) => toast.showToast(title, desc)}
        />
      )}
      {canCreateChapter && (
        <RenumberChapterModal
          chapter={renumbering}
          onClose={() => setRenumbering(null)}
          onRenumbered={refreshChapters}
        />
      )}
    </OverviewLayout>
  );
};

export default ContributorSeriesOverview;
