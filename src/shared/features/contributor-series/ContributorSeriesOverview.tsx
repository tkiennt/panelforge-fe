import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIsPersonalWorkspace } from '@/hooks/queries/useWorkspaces';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Hash, ListChecks, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type ChapterDto,
  type CreateChapterRequest,
} from '@/services/chapter.service';
import { useToast } from '@/shared/context/ToastContext';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { RenumberChapterModal } from '@/shared/features/script-list/RenumberChapterModal';
import { MyCollaborationsPanel } from '@/shared/features/series-collaboration/MyCollaborationsPanel';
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
import { MyTodoStateBand } from '@/shared/features/my-todos/MyTodoStateBand';
import { pickFocusTodo } from '@/shared/features/my-todos/myWorkBoard';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  DataTable,
  EmptyState,
  IconButton,
  OverviewLayout,
  Panel,
  PhasePill,
  Skeleton,
  StageLegend,
  StageStackBar,
  StatusBadge,
  Tabs,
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
  // COL-01: không gian viết riêng không có ê-kíp hay bảng việc, nên bỏ khối việc người khác.
  const isPersonal = useIsPersonalWorkspace(workspaceId);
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
        personal: isPersonal,
      }),
    [
      chaptersQuery.data,
      board.tasks,
      seriesTodos,
      workspaceId,
      seriesId,
      currentUserId,
      role,
      now,
      isPersonal,
    ],
  );
  const stageProgress = useMemo(() => buildStageProgress(board.tasks), [board.tasks]);
  const relevantChapterRows = useMemo(
    () => chapterRows.filter((row) => row.isRelevant),
    [chapterRows],
  );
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
          emphasis='attention'
          icon={ListChecks}
          title={t('contributorSeries.turn.title')}
          count={todosLoading || todosError ? undefined : seriesTodos.length}
          data-testid='panel-my-todos'
          aria-busy={todosLoading || undefined}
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
            <div data-testid='my-todos-list' className='space-y-3'>
              {seriesTodos.length > 0 && (
                <MyTodoStateBand
                  counts={stateCounts}
                  selected={stateFilter}
                  onChange={setStateFilter}
                />
              )}
              <MyTodoList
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
          icon={BookOpen}
          title={t('contributorSeries.chapters.title')}
          actions={createChapterButton || undefined}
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
                    className='mb-3'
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
                  className='mb-3'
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
                      {visibleChapterRows.map((row) => {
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
                                to={
                                  role === 'WRITER'
                                    ? buildScriptEditorUrl(workspaceId, seriesId, {
                                        chapterId: row.chapterId,
                                      })
                                    : buildChapterProductionUrl(workspaceId, seriesId, {
                                        chapterId: row.chapterId,
                                      })
                                }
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
                                variant='ghost'
                                aria-label={t('contributorSeries.chapters.actionForChapter', {
                                  action: actionLabel,
                                  chapter: label,
                                })}
                                className='whitespace-nowrap'
                                data-testid={`chapter-action-${row.chapterId}`}
                              >
                                {actionLabel}
                              </ButtonLink>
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
              className='mt-4 flex flex-wrap items-center justify-end gap-2'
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
        isPersonal ? (
          <MyCollaborationsPanel seriesId={seriesId} />
        ) : (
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
                        if (
                          item.dueDate &&
                          (!existing.dueDate || item.dueDate < existing.dueDate)
                        ) {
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
        )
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
