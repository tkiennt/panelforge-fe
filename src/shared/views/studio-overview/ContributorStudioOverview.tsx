import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  ListTodo,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type MySeriesDto } from '@/services/series.service';
import {
  buildEditorReviewQueueUrl,
  buildSeriesOverviewUrl,
  buildWorkspacePath,
} from '@/app/routePaths';
import { filterTodos } from '@/shared/lib/myTodos';
import {
  formatWorkDeadline,
  workDeadlineBucket,
  workRoleLabel,
  workStageLabel,
} from '@/shared/lib/workDisplay';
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
  SummaryBand,
} from '@/shared/ui';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyDueSummary } from '@/shared/features/my-todos/MyDueSummary';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { ScreentoneCover } from './ScreentoneCover';

export interface ContributorStudioOverviewProps {
  workspaceId: string;
  workspaceName?: string;
}

const SeriesCover: React.FC<{ row: MySeriesDto }> = ({ row }) => (
  <span className='block h-14 w-10 shrink-0 overflow-hidden rounded-md border border-studio-line-soft shadow-2xs'>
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
 * CTR-03 cấp 2 (plan 17 §3.3): một tổng quan studio cho mọi vai không phải Producer, gộp mọi vai của
 * tôi theo series (D10). Việc dùng cùng dữ liệu với sidebar; series và vai từ `GET /api/me/series`.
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
  // Series có việc của tôi lên trước; series chưa có việc dồn xuống cuối.
  const mySeries = useMemo(() => {
    const rows = seriesQuery.data ?? [];
    const busy = (row: MySeriesDto) =>
      row.myCells.total > 0 || todos.some((item) => item.seriesId === row.seriesId);
    return [...rows.filter(busy), ...rows.filter((row) => !busy(row))];
  }, [seriesQuery.data, todos]);
  // Việc Bible theo series và vai: số việc và đích của việc đầu tiên để chip mở thẳng chỗ làm.
  const bibleBySeriesRole = new Map<string, { count: number; href: string }>();
  for (const todo of todos) {
    if (todo.kind !== 'bible') continue;
    const key = `${todo.seriesId}-${todo.role}`;
    const entry = bibleBySeriesRole.get(key);
    if (entry) entry.count++;
    else bibleBySeriesRole.set(key, { count: 1, href: todo.href });
  }
  const myWorkPath = buildWorkspacePath(workspaceId, 'my-work');
  // Chỉ viết ở studio này thì mở dashboard của Writer.
  const hubPath =
    mySeries.length > 0 && mySeries.every((s) => s.myRole.toUpperCase() === 'WRITER')
      ? '/writer'
      : '/my-work';
  // Trang Tổng quan cấp 1 lọc được theo studio, mốc hạn, ngày và loại việc.
  const hubUrl = (query: string) => `${hubPath}?studio=${workspaceId}${query ? `&${query}` : ''}`;
  const actionable = todos.filter((item) => !item.waitingPrevStage);
  const overdueCount = todos.filter((item) => item.dueGroup === 'overdue').length;
  const soonCount = todos.filter(
    (item) => item.dueGroup === 'today' || item.dueGroup === 'week',
  ).length;
  const bibleCount = todos.filter((item) => item.kind === 'bible').length;
  const nextTasks = [...actionable]
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
    .slice(0, 3);
  const dueTone = (date: string | null) => {
    const bucket = workDeadlineBucket(date);
    return bucket === 'overdue'
      ? 'text-studio-danger font-semibold'
      : bucket === 'soon'
        ? 'text-studio-warning font-semibold'
        : 'text-studio-ink-subtle';
  };
  // Cùng một vai ở mọi series thì nêu vai một lần cạnh tiêu đề khối.
  const sameRole = new Set(mySeries.map((s) => s.myRole.toUpperCase())).size === 1;
  const reviewCount = todos.filter((i) => i.kind === 'review').length;
  // Q3: người có vai Editor ở series nào đó trong studio có thêm khối "Chờ bạn duyệt".
  const isEditorSomewhere =
    mySeries.some((s) => s.myRole.toUpperCase() === 'EDITOR') || reviewCount > 0;
  const name =
    workspaceName ||
    mySeries[0]?.workspaceName ||
    workQuery.data?.find((s) => s.workspaceId === workspaceId)?.workspaceName ||
    '';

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
              : todos.length > actionable.length
                ? t('workspace.contributorOverview.readyWaiting', {
                    ready: actionable.length,
                    waiting: todos.length - actionable.length,
                  })
                : t('workspace.myWorkHub.needsYou', { count: actionable.length })
          }
          actions={
            <ButtonLink
              to={myWorkPath}
              size='sm'
              variant='secondary'
              data-testid='studio-open-my-work'
            >
              {t('workspace.contributorOverview.openMyWork')}
            </ButtonLink>
          }
        />
      }
      turn={
        !isError ? (
          <SummaryBand
            aria-label={t('workspace.contributorOverview.band.label')}
            data-testid='studio-band'
            items={[
              {
                id: 'work',
                label: t('workspace.contributorOverview.band.work'),
                value: isLoading ? '–' : todos.length,
                icon: <ListTodo />,
                muted: isLoading || todos.length === 0,
                onActivate: () => navigate(hubUrl('')),
              },
              {
                id: 'overdue',
                label: t('workspace.contributorOverview.band.overdue'),
                value: isLoading ? '–' : overdueCount,
                icon: <AlertCircle />,
                tone: overdueCount > 0 ? 'danger' : 'default',
                muted: isLoading || overdueCount === 0,
                onActivate: () => navigate(hubUrl('due=overdue')),
              },
              {
                id: 'soon',
                label: t('workspace.contributorOverview.band.soon'),
                value: isLoading ? '–' : soonCount,
                icon: <CalendarClock />,
                tone: soonCount > 0 ? 'warning' : 'default',
                muted: isLoading || soonCount === 0,
                onActivate: () => navigate(hubUrl('due=week')),
              },
              {
                id: 'bible',
                label: t('workspace.contributorOverview.band.bible'),
                value: isLoading ? '–' : bibleCount,
                icon: <BookMarked />,
                muted: isLoading || bibleCount === 0,
                onActivate: () => navigate(hubUrl('kind=bible')),
              },
            ]}
          />
        ) : undefined
      }
      main={
        <div className='space-y-4'>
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
            title={t('workspace.contributorOverview.mySeries')}
            note={sameRole ? workRoleLabel(mySeries[0].myRole, lang) : undefined}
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
                        ? todos.filter(
                            (item) => item.seriesId === row.seriesId && item.kind === 'script',
                          )
                        : [];
                    const stackStages =
                      scriptTodos.length > 0
                        ? {
                            done: 0,
                            review: scriptTodos.filter((item) => item.waitingReview).length,
                            doing: scriptTodos.filter(
                              (item) => !item.waitingReview && item.isInProgress,
                            ).length,
                            fix: scriptTodos.filter((item) => item.bucket === 'rework').length,
                            todo: scriptTodos.filter(
                              (item) =>
                                !item.waitingReview &&
                                !item.isInProgress &&
                                item.bucket !== 'rework',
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
                            <span
                              className={
                                sameRole ? 'sr-only' : 'font-semibold text-studio-ink-muted'
                              }
                              data-testid={`studio-series-role-${row.seriesId}`}
                            >
                              {workRoleLabel(row.myRole, lang)}
                            </span>
                            {!isLoading && !isError && bible && (
                              <Link
                                to={bible.href}
                                className='focus-ring rounded-md hover:opacity-80'
                                data-testid={`studio-series-bible-${row.seriesId}`}
                              >
                                <Badge tone='ai' size='sm' icon={<BookMarked aria-hidden='true' />}>
                                  {t('workspace.contributorOverview.bibleWorkCount', {
                                    count: bible.count,
                                  })}
                                </Badge>
                              </Link>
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
                        {hasSeriesWork ? (
                          <StageStackBar
                            className='!grid-cols-[minmax(0,1fr)_56px] max-lg:col-span-3 max-lg:row-start-2 [&>div:first-child]:sr-only'
                            label={t('workspace.contributorOverview.chapterWork')}
                            tooltipTitle={t('workspace.contributorOverview.chapterWork')}
                            stages={stackStages}
                            data-testid={`studio-series-bar-${row.seriesId}`}
                          />
                        ) : (
                          <span className='text-xs text-studio-ink-subtle max-lg:col-span-3 max-lg:row-start-2'>
                            {t('workspace.contributorOverview.noWorkHere')}
                          </span>
                        )}
                        <span
                          className={`w-28 text-right text-xs tabular-nums ${dueTone(effectiveDueDate)}`}
                        >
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
        </div>
      }
      aside={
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
                  ? t('workspace.contributorOverview.awaitingReviewCount', { count: reviewCount })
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
          {isLoading && (
            <>
              <Panel
                title={t('workspace.myWorkHub.calendar.title')}
                icon={CalendarClock}
                loading
                skeletonRows={6}
              />
              <Panel
                title={t('workspace.contributorOverview.next.title')}
                icon={ListTodo}
                loading
                skeletonRows={3}
              />
            </>
          )}
          {!isLoading && !isError && (
            <>
              <MyDueSummary
                todos={todos}
                selected={null}
                onChange={(group) => group && navigate(hubUrl(`due=${group}`))}
                onSelectDay={(day) => day && navigate(hubUrl(`day=${day}`))}
              />
              <Panel
                title={t('workspace.contributorOverview.next.title')}
                icon={ListTodo}
                count={actionable.length}
                data-testid='studio-next-tasks'
              >
                {nextTasks.length === 0 ? (
                  <p className='text-xs text-studio-ink-subtle'>
                    {t('workspace.contributorOverview.next.none')}
                  </p>
                ) : (
                  <ul className='-my-1 divide-y divide-studio-line-soft'>
                    {nextTasks.map((item) => (
                      <li key={item.key}>
                        <Link
                          to={item.href}
                          className='focus-ring -mx-2 flex items-start gap-3 rounded-md px-2 py-2 hover:bg-studio-hover'
                          data-testid={`studio-next-${item.key}`}
                        >
                          <span className='min-w-0 flex-1'>
                            <span className='block truncate text-sm font-semibold text-studio-ink'>
                              {item.seriesTitle}
                              {item.chapterNumber
                                ? ` · ${t('workspace.contributorOverview.next.chapter', { number: item.chapterNumber })}`
                                : ''}
                            </span>
                            <span className='block truncate text-xs text-studio-ink-subtle'>
                              {workStageLabel(item.stageName, lang)}
                            </span>
                          </span>
                          {item.dueDate && (
                            <span
                              className={`shrink-0 text-xs tabular-nums ${dueTone(item.dueDate)}`}
                            >
                              {formatWorkDeadline(item.dueDate, lang)}
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </>
      }
    />
  );
};
