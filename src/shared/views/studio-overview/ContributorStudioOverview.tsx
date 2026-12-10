import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ClipboardCheck, ListTodo } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type MySeriesDto } from '@/services/series.service';
import {
  buildEditorReviewQueueUrl,
  buildSeriesOverviewUrl,
  buildWorkspacePath,
} from '@/app/routePaths';
import {
  countTodoStates,
  filterTodos,
  sortTodosForList,
  todoState,
  upcomingTodos,
  type MyTodoState,
} from '@/shared/lib/myTodos';
import { formatWorkDeadline, workRoleLabel } from '@/shared/lib/workDisplay';
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  OverviewLayout,
  PageHeader,
  Panel,
  StageLegend,
  StageStackBar,
} from '@/shared/ui';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { MyTodoStateBand } from '@/shared/features/my-todos/MyTodoStateBand';
import { pickFocusTodo } from '@/shared/features/my-todos/myWorkBoard';
import { UpcomingDeadlines } from '@/shared/features/my-todos/UpcomingDeadlines';
import { RoleCountChips } from '@/shared/features/my-todos/RoleCountChips';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { summarizeRoles } from '@/shared/features/my-todos/mySeriesSummary';
import { ScreentoneCover } from './ScreentoneCover';

const TODO_LIMIT = 8;

export interface ContributorStudioOverviewProps {
  workspaceId: string;
  workspaceName?: string;
}

const SeriesCover: React.FC<{ row: MySeriesDto }> = ({ row }) => (
  <span className='block h-12 w-9 shrink-0 overflow-hidden rounded border border-studio-line-soft'>
    {row.coverUrl ? (
      <AuthenticatedImage
        src={row.coverUrl}
        alt=''
        width={36}
        height={48}
        loading='lazy'
        className='h-full w-full object-cover'
      />
    ) : (
      <ScreentoneCover id={row.seriesId} title={row.title} />
    )}
  </span>
);

/**
 * CTR-03 cấp 2 (plan 17 §3.3): một tổng quan studio cho mọi vai không phải Producer, gộp mọi vai của
 * tôi theo series (D10). Việc dùng cùng dữ liệu với sidebar; series và vai từ `GET /api/me/series`.
 */
export const ContributorStudioOverview: React.FC<ContributorStudioOverviewProps> = ({
  workspaceId,
  workspaceName,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [stateFilter, setStateFilter] = useState<MyTodoState | null>(null);

  const { todos: allTodos, workQuery, editionQuery, isLoading, isError } = useMyTodos();
  const seriesQuery = useQuery({
    queryKey: ['me', 'series', workspaceId],
    queryFn: () => seriesService.getMySeries(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  const todos = useMemo(() => filterTodos(allTodos, { workspaceId }), [allTodos, workspaceId]);
  const matching = useMemo(
    () => (stateFilter ? todos.filter((todo) => todoState(todo) === stateFilter) : todos),
    [todos, stateFilter],
  );
  const shown = useMemo(() => sortTodosForList(matching).slice(0, TODO_LIMIT), [matching]);
  const previewKeys = new Set(shown.map((todo) => todo.key));
  const moreTodos = todos.filter((todo) => !previewKeys.has(todo.key));
  const hasUpcoming = !isError && !isLoading && upcomingTodos(moreTodos).length > 0;
  const mySeries = useMemo(() => seriesQuery.data ?? [], [seriesQuery.data]);
  const bibleCountBySeriesRole = new Map<string, number>();
  for (const todo of todos) {
    if (todo.kind !== 'bible') continue;
    const key = `${todo.seriesId}-${todo.role}`;
    bibleCountBySeriesRole.set(key, (bibleCountBySeriesRole.get(key) ?? 0) + 1);
  }
  const roles = useMemo(() => summarizeRoles(mySeries), [mySeries]);
  const reviewCount = todos.filter((i) => i.kind === 'review').length;
  // Q3: người có vai Editor ở series nào đó trong studio có thêm khối "Chờ bạn duyệt".
  const isEditorSomewhere =
    mySeries.some((s) => s.myRole.toUpperCase() === 'EDITOR') || reviewCount > 0;
  const name =
    workspaceName ||
    mySeries[0]?.workspaceName ||
    workQuery.data?.find((s) => s.workspaceId === workspaceId)?.workspaceName ||
    '';
  const hasAside = isEditorSomewhere || hasUpcoming;
  const myWorkHref = (state: MyTodoState | null) =>
    buildWorkspacePath(workspaceId, state ? `my-work?state=${state}` : 'my-work');
  const focusKey = stateFilter ? null : pickFocusTodo(shown)?.key ?? null;

  return (
    <OverviewLayout
      className='mx-auto w-full max-w-[1440px] font-sans text-studio-ink'
      data-testid='contributor-studio-overview'
      header={
        <PageHeader
          title={name || t('workspace.contributorOverview.title')}
          description={
            isLoading || isError
              ? t('workspace.contributorOverview.description')
              : t('workspace.myWorkHub.needsYou', {
                  count: matching.filter((item) => !item.waitingPrevStage).length,
                })
          }
          actions={<RoleCountChips roles={roles} testId='studio-my-roles' />}
        />
      }
      main={
        <div className='space-y-4'>
          {!isError && !isLoading && todos.length > 0 && (
            <MyTodoStateBand
              counts={countTodoStates(todos)}
              selected={stateFilter}
              onChange={setStateFilter}
            />
          )}
          <Panel
            title={t('workspace.myWorkHub.todoTitle')}
            icon={ListTodo}
            count={isLoading || isError ? undefined : matching.length}
            emphasis={matching.length > 0 ? 'attention' : 'default'}
            loading={isLoading}
            actions={
              <ButtonLink
                to={myWorkHref(stateFilter)}
                size='sm'
                variant='ghost'
                data-testid='studio-todos-see-all'
              >
                {t('workspace.myWorkHub.seeAll')}
              </ButtonLink>
            }
            data-testid='studio-todos'
          >
            {isError ? (
              <BlockError
                message={
                  (workQuery.error ?? editionQuery.error)?.message ||
                  t('workspace.myWorkHub.loadError')
                }
                onRetry={() => {
                  void workQuery.refetch();
                  void editionQuery.refetch();
                }}
                testId='studio-todos-error'
              />
            ) : (
              <MyTodoList
                todos={shown.slice(0, 5)}
                compactEmpty
                showRole={roles.length > 1}
                groupByChapter
                focusKey={focusKey}
                emptyTitle={
                  stateFilter ? t('workspace.myWorkHub.emptyFiltered') : t('workspace.myWorkHub.empty')
                }
              />
            )}
          </Panel>
        </div>
      }
      aside={
        hasAside ? (
          <>
            {isEditorSomewhere && (
              <Panel
                title={t('workspace.contributorOverview.awaitingReview')}
                icon={ClipboardCheck}
                count={reviewCount}
                emphasis={reviewCount > 0 ? 'attention' : 'default'}
                data-testid='studio-awaiting-review'
              >
                <p className='mb-3 text-xs text-studio-ink-muted'>
                  {reviewCount > 0
                    ? t('workspace.contributorOverview.awaitingReviewCount', {
                        count: reviewCount,
                      })
                    : t('workspace.contributorOverview.awaitingReviewNone')}
                </p>
                <Button
                  size='sm'
                  variant={reviewCount > 0 ? 'primary' : 'secondary'}
                  onClick={() => navigate(buildEditorReviewQueueUrl(workspaceId))}
                >
                  {t('workspace.contributorOverview.openReviewQueue')}
                </Button>
              </Panel>
            )}
            {hasUpcoming && (
              <UpcomingDeadlines
                todos={moreTodos}
                days={14}
                limit={5}
                title={t('workspace.contributorOverview.upcoming')}
                testId='studio-upcoming'
              />
            )}
          </>
        ) : undefined
      }
      reference={
        <Panel
          title={t('workspace.contributorOverview.mySeries')}
          icon={BookOpen}
          count={seriesQuery.isLoading || seriesQuery.isError ? undefined : mySeries.length}
          loading={seriesQuery.isLoading}
          data-testid='studio-my-series'
        >
          {seriesQuery.isError ? (
            <BlockError
              message={t('workspace.contributorOverview.seriesLoadError')}
              onRetry={() => void seriesQuery.refetch()}
              testId='studio-my-series-error'
            />
          ) : mySeries.length === 0 ? (
            <EmptyState
              size='sm'
              title={t('workspace.contributorOverview.noSeries')}
              description={t('workspace.contributorOverview.noSeriesHint')}
            />
          ) : (
            <>
              <ul className='divide-y divide-studio-line-soft'>
                {mySeries.map((row) => {
                  const scriptTodos =
                    row.myCells.total === 0 && row.myRole.toUpperCase() === 'WRITER'
                      ? todos.filter((item) => item.seriesId === row.seriesId && item.kind === 'script')
                      : [];
                  const stackStages =
                    scriptTodos.length > 0
                      ? {
                          done: 0,
                          review: scriptTodos.filter((item) => item.waitingReview).length,
                          doing: scriptTodos.filter((item) => !item.waitingReview && item.isInProgress).length,
                          fix: scriptTodos.filter((item) => item.bucket === 'rework').length,
                          todo: scriptTodos.filter(
                            (item) => !item.waitingReview && !item.isInProgress && item.bucket !== 'rework',
                          ).length,
                        }
                      : {
                          done: row.myCells.done,
                          review: row.myCells.pendingReview,
                          doing: row.myCells.inProgress,
                          fix: row.myCells.rework,
                          todo: row.myCells.notStarted,
                        };
                  const hasSeriesWork = row.myCells.total > 0 || scriptTodos.length > 0;
                  const effectiveDueDate =
                    row.nextDueDate ??
                    scriptTodos
                      .map((item) => item.dueDate)
                      .filter((d): d is string => Boolean(d))
                      .sort()[0] ??
                    null;
                  return (
                  <li
                    key={`${row.seriesId}-${row.myRole}`}
                    className='grid grid-cols-[auto_minmax(0,14rem)_minmax(0,1fr)_auto_auto] items-center gap-4 py-2.5 max-lg:grid-cols-[auto_minmax(0,1fr)_auto]'
                    data-testid={`studio-series-${row.seriesId}`}
                  >
                    <SeriesCover row={row} />
                    <div className='min-w-0'>
                      <p className='truncate text-sm font-bold text-studio-ink'>{row.title}</p>
                      <div className='mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-subtle'>
                        <Badge
                          tone='neutral'
                          size='sm'
                          data-testid={`studio-series-role-${row.seriesId}`}
                        >
                          {workRoleLabel(row.myRole, lang)}
                        </Badge>
                        {!isLoading && !isError &&
                          bibleCountBySeriesRole.has(`${row.seriesId}-${row.myRole.toUpperCase()}`) && (
                            <Badge tone='neutral' size='sm'>
                              {t('workspace.contributorOverview.bibleWorkCount', {
                                count: bibleCountBySeriesRole.get(`${row.seriesId}-${row.myRole.toUpperCase()}`),
                              })}
                            </Badge>
                          )}
                        {row.chaptersInProduction > 0 && (
                          <span>
                            {t('workspace.contributorOverview.chaptersInProduction', {
                              count: row.chaptersInProduction,
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                    <StageStackBar
                      className='max-lg:col-span-3 max-lg:row-start-2'
                      label={t('workspace.contributorOverview.chapterWork')}
                      stages={stackStages}
                      data-testid={`studio-series-bar-${row.seriesId}`}
                    />
                    <span className='w-24 text-right text-xs tabular-nums text-studio-ink-subtle'>
                      {!hasSeriesWork
                        ? null
                        : effectiveDueDate
                          ? t('workspace.myWorkHub.due', {
                              date: formatWorkDeadline(effectiveDueDate, lang),
                            })
                          : t('workspace.contributorOverview.noDue')}
                    </span>
                    <ButtonLink
                      to={buildSeriesOverviewUrl(workspaceId, row.seriesId)}
                      size='sm'
                      variant='secondary'
                    >
                      {t('workspace.contributorOverview.openSeries')}
                    </ButtonLink>
                  </li>
                  );
                })}
              </ul>
              {mySeries.some((s) => s.myCells.total > 0) && <StageLegend showDoneHint={false} />}
            </>
          )}
        </Panel>
      }
    />
  );
};
