import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type MySeriesDto } from '@/services/series.service';
import {
  buildEditorReviewQueueUrl,
  buildSeriesEntryUrl,
  buildWorkspacePath,
} from '@/app/routePaths';
import { filterTodos, todoState } from '@/shared/lib/myTodos';
import {
  formatWorkDeadline,
  workDeadlineBucket,
  workRoleLabel,
  workStageLabel,
} from '@/shared/lib/workDisplay';
import {
  Button,
  ButtonLink,
  EmptyState,
  OverviewLayout,
  PageHeader,
  Panel,
  Skeleton,
} from '@/shared/ui';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyDueSummary } from '@/shared/features/my-todos/MyDueSummary';
import { todoActionKey } from '@/shared/features/my-todos/myWorkBoard';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { cn } from '@/lib/utils';
import { ScreentoneCover } from './ScreentoneCover';

export interface ContributorStudioOverviewProps {
  workspaceId: string;
  workspaceName?: string;
}

const SeriesCover: React.FC<{ row: MySeriesDto }> = ({ row }) => (
  <span className='block h-14 w-10 shrink-0 overflow-hidden border border-studio-line-soft'>
    {row.coverUrl ? (
      <AuthenticatedImage
        src={row.coverUrl}
        alt=''
        width={40}
        height={56}
        loading='lazy'
        className='h-full w-full object-cover'
      />
    ) : (
      <ScreentoneCover id={row.seriesId} title={row.title} />
    )}
  </span>
);

/**
 * CTR-03 cấp 2 (plan 17 §3.3): tổng quan studio phẳng theo ngôn ngữ của /my-work và
 * ContributorSeriesOverview. Việc lấy từ cùng cache `myTodos` với sidebar.
 */
export const ContributorStudioOverview: React.FC<ContributorStudioOverviewProps> = ({
  workspaceId,
  workspaceName,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const { todos: allTodos, workQuery, editionQuery, isLoading, isError } = useMyTodos();
  const seriesQuery = useQuery({
    queryKey: ['me', 'series', workspaceId],
    queryFn: () => seriesService.getMySeries(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  const todos = useMemo(() => filterTodos(allTodos, { workspaceId }), [allTodos, workspaceId]);
  const mySeries = useMemo(() => {
    const rows = seriesQuery.data ?? [];
    const busy = (row: MySeriesDto) =>
      row.myCells.total > 0 || todos.some((item) => item.seriesId === row.seriesId);
    return [...rows.filter(busy), ...rows.filter((row) => !busy(row))];
  }, [seriesQuery.data, todos]);

  const bibleBySeriesRole = new Map<string, { count: number; href: string }>();
  for (const todo of todos) {
    if (todo.kind !== 'bible') continue;
    const key = `${todo.seriesId}-${todo.role}`;
    const entry = bibleBySeriesRole.get(key);
    if (entry) entry.count++;
    else bibleBySeriesRole.set(key, { count: 1, href: todo.href });
  }

  const myWorkPath = buildWorkspacePath(workspaceId, 'my-work');
  const hubPath =
    mySeries.length > 0 &&
    mySeries.every((s) => s.myWorkTypes.length > 0 && s.myWorkTypes.every((w) => w === 'Script'))
      ? '/writer'
      : '/my-work';
  const hubUrl = (query: string) => `${hubPath}?studio=${workspaceId}${query ? `&${query}` : ''}`;

  const actionable = todos.filter((item) => !item.waitingPrevStage);
  const overdueCount = todos.filter((item) => item.dueGroup === 'overdue').length;
  const soonCount = todos.filter(
    (item) => item.dueGroup === 'today' || item.dueGroup === 'week',
  ).length;

  const nextTasks = [...actionable]
    .sort((a, b) => {
      const rank = (item: (typeof actionable)[number]) =>
        item.isOverdue || item.bucket === 'rework' ? 0 : todoState(item) === 'waiting' ? 2 : 1;
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999');
    })
    .slice(0, 3);

  const dueTone = (date: string | null) => {
    const bucket = workDeadlineBucket(date);
    return bucket === 'overdue'
      ? 'text-studio-danger font-semibold'
      : bucket === 'soon'
        ? 'text-studio-accent-text font-semibold'
        : 'text-studio-ink-muted';
  };

  const sameRole = new Set(mySeries.map((s) => s.myRole.toUpperCase())).size === 1;
  const reviewCount = todos.filter((i) => i.kind === 'review').length;
  const isEditorSomewhere =
    mySeries.some((s) => s.myWorkTypes.includes('Review')) || reviewCount > 0;
  const name =
    workspaceName ||
    mySeries[0]?.workspaceName ||
    workQuery.data?.find((s) => s.workspaceId === workspaceId)?.workspaceName ||
    '';

  const headerDescription =
    isLoading || isError
      ? t('workspace.contributorOverview.description')
      : [
          todos.length > actionable.length
            ? t('workspace.contributorOverview.readyWaiting', {
                ready: actionable.length,
                waiting: todos.length - actionable.length,
              })
            : t('workspace.myWorkHub.needsYou', { count: actionable.length }),
          overdueCount > 0 &&
            t('workspace.contributorOverview.subtitleOverdue', { count: overdueCount }),
          soonCount > 0 && t('workspace.contributorOverview.subtitleSoon', { count: soonCount }),
        ]
          .filter(Boolean)
          .join(' · ');

  const taskHeadline = (item: (typeof nextTasks)[number]) =>
    item.bibleCell
      ? `${item.seriesTitle}${item.bibleCell.entryName ? ` · ${item.bibleCell.entryName}` : ''}`
      : `${item.seriesTitle}${
          item.chapterNumber
            ? ` · ${t('workspace.contributorOverview.next.chapter', { number: item.chapterNumber })}`
            : ''
        }`;

  const taskSubline = (item: (typeof nextTasks)[number]) =>
    item.bibleCell
      ? t(`workspace.myTodos.bible.kind.${item.bibleCell.kind}`)
      : workStageLabel(item.stageName, lang);

  // B6 (PF-SPEC-ROUTING §4): thành viên mới chưa được giao việc ở series nào thấy trạng thái chờ,
  // không phải ba khung trống "không còn việc".
  const isUnassigned =
    !isLoading &&
    !isError &&
    !seriesQuery.isLoading &&
    !seriesQuery.isError &&
    mySeries.length === 0 &&
    todos.length === 0;
  if (isUnassigned) {
    return (
      <OverviewLayout
        className='mx-auto w-full max-w-[1440px] font-sans text-studio-ink'
        data-testid='contributor-studio-overview'
        header={<PageHeader title={name || t('workspace.contributorOverview.title')} />}
        main={
          <EmptyState
            title={t('workspace.contributorOverview.unassigned')}
            description={t('workspace.contributorOverview.noSeriesHint')}
            data-testid='studio-unassigned'
          />
        }
      />
    );
  }

  return (
    <OverviewLayout
      className='mx-auto w-full max-w-[1440px] font-sans text-studio-ink'
      data-testid='contributor-studio-overview'
      header={
        <PageHeader
          title={name || t('workspace.contributorOverview.title')}
          description={headerDescription}
          actions={
            <Link
              to={myWorkPath}
              data-testid='studio-open-my-work'
              className='focus-ring inline-flex min-h-10 items-center gap-1 whitespace-nowrap text-xs font-semibold text-studio-ink hover:underline'
            >
              {t('workspace.contributorOverview.openMyWork')}
              <ArrowRight className='size-3.5 text-studio-ink-muted' aria-hidden='true' />
            </Link>
          }
        />
      }
      main={
        <div className='space-y-5'>
          {isError && (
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
          )}

          <Panel
            emphasis='frame'
            flush
            title={t('workspace.contributorOverview.next.title')}
            data-testid='studio-next-tasks'
          >
            {isLoading ? (
              <div className='p-5'>
                <Skeleton className='h-14 w-full rounded-none' />
              </div>
            ) : isError ? null : nextTasks.length === 0 ? (
              <p className='px-5 py-4 text-sm text-studio-ink-muted'>
                {t('workspace.contributorOverview.next.none')}
              </p>
            ) : (
              <ul className='divide-y divide-studio-line-soft'>
                {nextTasks.map((item, idx) => {
                  const urgent = item.isOverdue || item.bucket === 'rework';
                  const waiting = todoState(item) === 'waiting';
                  const actionKey = todoActionKey(item);
                  const actionLabel = t(
                    `workspace.myTodos.action.${
                      item.kind !== 'script'
                        ? actionKey
                        : actionKey === 'continue'
                          ? 'continueScript'
                          : actionKey === 'view'
                            ? 'viewScript'
                            : actionKey
                    }`,
                  );
                  return (
                    <li
                      key={item.key}
                      className='flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 hover:bg-studio-hover'
                    >
                      <div className='flex min-w-0 flex-1 items-start gap-2.5'>
                        <span
                          aria-hidden='true'
                          className={cn(
                            'mt-1.5 size-2 shrink-0',
                            urgent
                              ? 'bg-studio-danger'
                              : waiting
                                ? 'bg-studio-line-strong'
                                : 'bg-studio-accent',
                          )}
                        />
                        <div className='min-w-0'>
                          <p className='truncate text-sm font-bold text-studio-ink'>
                            {taskHeadline(item)}
                          </p>
                          <p className='truncate text-xs text-studio-ink-muted'>
                            {taskSubline(item)}
                          </p>
                        </div>
                      </div>
                      <div className='flex shrink-0 items-center gap-3 pl-4.5 sm:pl-0'>
                        {item.dueDate && (
                          <span className={cn('text-xs tabular-nums', dueTone(item.dueDate))}>
                            {formatWorkDeadline(item.dueDate, lang)}
                          </span>
                        )}
                        {idx === 0 && !waiting ? (
                          <ButtonLink
                            to={item.href}
                            size='sm'
                            variant='primary'
                            className='min-h-10 rounded-none'
                            data-testid={`studio-next-${item.key}`}
                          >
                            {actionLabel}
                          </ButtonLink>
                        ) : (
                          <Link
                            to={item.href}
                            data-testid={`studio-next-${item.key}`}
                            aria-label={`${actionLabel}: ${taskHeadline(item)}`}
                            className='focus-ring inline-flex min-h-10 items-center gap-1 whitespace-nowrap px-1 text-xs font-semibold text-studio-ink hover:underline'
                          >
                            {actionLabel}
                            <ArrowRight
                              className='size-3.5 text-studio-ink-muted'
                              aria-hidden='true'
                            />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel
            emphasis='frame'
            flush
            title={t('workspace.contributorOverview.mySeries')}
            note={sameRole ? workRoleLabel(mySeries[0].myRole, lang) : undefined}
            count={
              !seriesQuery.isLoading && !seriesQuery.isError && mySeries.length > 0
                ? mySeries.length
                : undefined
            }
            loading={seriesQuery.isLoading}
            data-testid='studio-my-series'
          >
            {seriesQuery.isError ? (
              <div className='p-5'>
                <BlockError
                  message={t('workspace.contributorOverview.seriesLoadError')}
                  onRetry={() => void seriesQuery.refetch()}
                  testId='studio-my-series-error'
                />
              </div>
            ) : mySeries.length === 0 ? (
              <EmptyState
                size='sm'
                title={t('workspace.contributorOverview.noSeries')}
                description={t('workspace.contributorOverview.noSeriesHint')}
              />
            ) : (
              <ul className='divide-y divide-studio-line-soft'>
                {mySeries.map((row) => {
                  const scriptTodos =
                    row.myCells.total === 0 && row.myRole.toUpperCase() === 'WRITER'
                      ? todos.filter(
                          (item) => item.seriesId === row.seriesId && item.kind === 'script',
                        )
                      : [];
                  const done = scriptTodos.length > 0 ? 0 : row.myCells.done;
                  const total = scriptTodos.length > 0 ? scriptTodos.length : row.myCells.total;
                  const hasSeriesWork = total > 0;
                  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                  const bible = bibleBySeriesRole.get(
                    `${row.seriesId}-${row.myRole.toUpperCase()}`,
                  );
                  const effectiveDueDate =
                    row.nextDueDate ??
                    scriptTodos
                      .map((item) => item.dueDate)
                      .filter((d): d is string => Boolean(d))
                      .sort()[0] ??
                    null;
                  const metaItems: React.ReactNode[] = [
                    !sameRole && (
                      <span
                        key='role'
                        className='font-semibold text-studio-ink-muted'
                        data-testid={`studio-series-role-${row.seriesId}`}
                      >
                        {workRoleLabel(row.myRole, lang)}
                      </span>
                    ),
                    sameRole && (
                      <span
                        key='role'
                        className='sr-only'
                        data-testid={`studio-series-role-${row.seriesId}`}
                      >
                        {workRoleLabel(row.myRole, lang)}
                      </span>
                    ),
                    row.chaptersInProduction > 0 && (
                      <span key='chapters'>
                        {t('workspace.contributorOverview.chaptersInProduction', {
                          count: row.chaptersInProduction,
                        })}
                      </span>
                    ),
                    !isLoading && !isError && bible && (
                      <Link
                        key='bible'
                        to={bible.href}
                        className='focus-ring inline-flex items-center gap-1.5 font-semibold text-studio-ink hover:underline'
                        data-testid={`studio-series-bible-${row.seriesId}`}
                      >
                        <span className='size-2 shrink-0 bg-studio-accent' aria-hidden='true' />
                        {t('workspace.contributorOverview.bibleWorkCount', {
                          count: bible.count,
                        })}
                      </Link>
                    ),
                  ].filter(Boolean);

                  return (
                    <li
                      key={`${row.seriesId}-${row.myRole}`}
                      className='grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 hover:bg-studio-hover lg:grid-cols-[auto_minmax(0,14rem)_minmax(0,1fr)_auto_auto]'
                      data-testid={`studio-series-${row.seriesId}`}
                    >
                      <SeriesCover row={row} />
                      <div className='min-w-0'>
                        <p className='truncate text-sm font-bold text-studio-ink'>{row.title}</p>
                        <div className='mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-studio-ink-muted'>
                          {metaItems}
                        </div>
                      </div>
                      {hasSeriesWork ? (
                        <div
                          className='col-span-3 flex items-center gap-2.5 lg:col-span-1'
                          data-testid={`studio-series-bar-${row.seriesId}`}
                        >
                          <div
                            role='progressbar'
                            aria-label={t('workspace.contributorOverview.chapterWork')}
                            aria-valuenow={done}
                            aria-valuemin={0}
                            aria-valuemax={total}
                            className='h-1.5 min-w-0 flex-1 bg-studio-hover'
                          >
                            <div className='h-full bg-studio-ink' style={{ width: `${pct}%` }} />
                          </div>
                          <span className='w-12 shrink-0 text-right text-xs tabular-nums text-studio-ink-muted'>
                            {done}/{total}
                          </span>
                        </div>
                      ) : (
                        <span className='col-span-3 text-xs text-studio-ink-subtle lg:col-span-1'>
                          {t('workspace.contributorOverview.noWorkHere')}
                        </span>
                      )}
                      {hasSeriesWork && effectiveDueDate ? (
                        <span
                          className={cn(
                            'col-span-2 text-xs tabular-nums lg:col-span-1 lg:w-28 lg:text-right',
                            dueTone(effectiveDueDate),
                          )}
                        >
                          {t('workspace.myWorkHub.due', {
                            date: formatWorkDeadline(effectiveDueDate, lang),
                          })}
                        </span>
                      ) : (
                        <span className='hidden lg:block lg:w-28' aria-hidden='true' />
                      )}
                      <Link
                        to={buildSeriesEntryUrl(workspaceId, row.seriesId)}
                        className='focus-ring col-start-3 row-start-1 inline-flex min-h-10 items-center gap-1.5 justify-self-end whitespace-nowrap text-xs font-semibold text-studio-ink hover:underline lg:col-start-auto lg:row-start-auto'
                      >
                        {t('workspace.contributorOverview.openSeries')}
                        <ArrowRight className='size-3.5 text-studio-ink-muted' aria-hidden='true' />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      }
      aside={
        <div className='flex-1 space-y-6 border-studio-line max-@5xl:border-t max-@5xl:pt-6 @5xl:border-l @5xl:pl-8'>
          {isEditorSomewhere && (
            <Panel
              emphasis='frame'
              title={t('workspace.contributorOverview.awaitingReview')}
              count={reviewCount > 0 ? reviewCount : undefined}
              data-testid='studio-awaiting-review'
            >
              <p className='mb-3 text-xs text-studio-ink-muted'>
                {reviewCount > 0
                  ? t('workspace.contributorOverview.awaitingReviewCount', { count: reviewCount })
                  : t('workspace.contributorOverview.awaitingReviewNone')}
              </p>
              <Button
                size='sm'
                variant={reviewCount > 0 && nextTasks.length === 0 ? 'primary' : 'secondary'}
                className='min-h-10 rounded-none'
                onClick={() => navigate(buildEditorReviewQueueUrl(workspaceId))}
              >
                {t('workspace.contributorOverview.openReviewQueue')}
              </Button>
            </Panel>
          )}
          {isLoading && <Skeleton className='h-56 w-full rounded-none' />}
          {!isLoading && !isError && (
            <MyDueSummary
              flat
              todos={todos}
              selected={null}
              onChange={(group) => group && navigate(hubUrl(`due=${group}`))}
              onSelectDay={(day) => day && navigate(hubUrl(`day=${day}`))}
            />
          )}
        </div>
      }
    />
  );
};
