import React, { useMemo } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import {
  AlertCircle,
  Clock,
  CheckCircle2,
  BookOpen,
  ArrowRight,
  RefreshCw,
  FolderOpen,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { authService } from '@/services/auth.service';
import {
  isForbiddenError,
  retryUnlessForbidden,
  seriesService,
  type SeriesDto,
  type ChapterProgressDto,
} from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pickCurrentChapter, stageCountsOf } from '@/shared/lib/chapterProgress';
import { isLettererLot, useLettererTodos, type LettererTodo } from '../hooks/useLettererTodos';
import { getEditionProgress } from '@/services/pending/editionProgress.adapter';
import { type EditionTaskDto, type EditionStatus } from '@/services/chapter-edition.service';
import { PageHeader, Card, CardHeader, CardBody } from '@/shared/ui/Surface';
import { KpiCard, KpiRow, Panel, SegTabs, StageLegend, StageStackBar } from '@/shared/ui/dashboard';
import { LettererKanbanBoard } from '../components/LettererKanbanBoard';
import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/Badge';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';

export interface LettererStudioOverviewProps {
  currentUserId?: string | null;
  currentUserName?: string | null;
}

interface EditionProgressItemProps {
  edition: EditionTaskDto;
  workspaceId: string;
}

const getEditionStatusDisplay = (
  status: EditionStatus,
  hasReviewComment: boolean,
  t: (k: string, opts?: any) => string,
) => {
  if (status === 'Draft') {
    if (hasReviewComment) {
      return {
        label: t('letterer.editions.statusRework', 'Editor yêu cầu sửa'),
        tone: 'danger' as const,
      };
    }
    return {
      label: t('letterer.editions.statusDraft', 'Đang dịch'),
      tone: 'info' as const,
    };
  }
  if (status === 'InReview') {
    return {
      label: t('letterer.editions.statusInReview', 'Chờ Editor duyệt'),
      tone: 'warning' as const,
    };
  }
  if (status === 'EditorApproved' || status === 'Approved') {
    return {
      label: t('letterer.editions.statusApproved', 'Đã duyệt · chờ phát hành'),
      tone: 'success' as const,
    };
  }
  if (status === 'Published') {
    return {
      label: t('letterer.editions.statusPublished', 'Đã phát hành'),
      tone: 'success' as const,
    };
  }
  return {
    label: t('letterer.editions.statusDraft', 'Đang dịch'),
    tone: 'neutral' as const,
  };
};

const EditionProgressItem: React.FC<EditionProgressItemProps> = ({ edition, workspaceId }) => {
  const { t } = useTranslation('workspace');

  const { data: progress } = useQuery({
    queryKey: ['edition-progress', edition.chapterId, edition.languageCode],
    queryFn: () => getEditionProgress(edition.chapterId, edition.languageCode),
    staleTime: 60 * 1000,
  });

  const percent = useMemo(() => {
    if (progress && progress.total > 0) {
      return Math.min(100, Math.round((progress.translated / progress.total) * 100));
    }
    return null;
  }, [progress]);

  const progressText = useMemo(() => {
    if (progress && progress.total > 0) {
      return t('letterer.editions.translatedBalloons', {
        translated: progress.translated,
        total: progress.total,
        defaultValue: `Đã dịch ${progress.translated}/${progress.total} bóng`,
      });
    }
    return null;
  }, [progress, t]);

  const statusInfo = useMemo(
    () => getEditionStatusDisplay(edition.status, Boolean(edition.lastReviewComment), t),
    [edition.status, edition.lastReviewComment, t],
  );

  const targetUrl = `/workspaces/${workspaceId}/series/${edition.seriesId}/production?tab=loc&chapter=${edition.chapterId}`;

  return (
    <div className='flex flex-col gap-2 rounded-lg border border-stone-200/80 bg-stone-50/50 p-3.5 transition-colors hover:bg-stone-50'>
      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0'>
          <h4 className='truncate text-sm font-semibold text-stone-900'>
            {edition.seriesTitle || t('letterer.overview.seriesFallback', 'Series')} —{' '}
            {t('letterer.overview.chapter', 'Chương')} {edition.chapterNumber} (
            {edition.languageCode.toUpperCase()})
          </h4>
          {edition.chapterTitle && (
            <p className='truncate text-xs text-stone-500'>{edition.chapterTitle}</p>
          )}
        </div>
        <Badge tone={statusInfo.tone}>{statusInfo.label}</Badge>
      </div>

      {percent !== null && progressText !== null && (
        <div className='flex flex-col gap-1'>
          <div className='flex items-center justify-between text-xs text-stone-500'>
            <span>{progressText}</span>
            <span className='font-medium text-stone-700'>{percent}%</span>
          </div>
          <div className='h-1.5 w-full overflow-hidden rounded-full bg-stone-200'>
            <div
              className='h-full rounded-full bg-accent transition-all duration-300'
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      <div className='flex justify-end pt-1'>
        <Link to={targetUrl}>
          <Button size='sm' variant='secondary'>
            {t('letterer.editions.actionContinue', 'Tiếp tục')}
            <ArrowRight className='ml-1 size-3.5' />
          </Button>
        </Link>
      </div>
    </div>
  );
};

export const LettererStudioOverview: React.FC<LettererStudioOverviewProps> = ({
  currentUserName: propUserName,
}) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const { t } = useTranslation('workspace');
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === 'board' ? 'board' : 'overview';

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });

  const resolvedUserName = useMemo(() => {
    if (propUserName) return propUserName;
    return meQuery.data?.fullName || null;
  }, [propUserName, meQuery.data]);

  const todosData = useLettererTodos(workspaceId);

  const {
    data: seriesList = [],
    isLoading: isLoadingSeries,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['workspace-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  // Mọi lô việc từng giao (cả đã xong), để biết series mình tham gia chứ không chỉ series còn việc.
  const allLotsQuery = useQuery({
    queryKey: ['letterer-overview-all-lots', workspaceId],
    queryFn: () => assignmentService.getMyTaskLots(workspaceId, { includeCompleted: true }),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  const boardLots = useMemo(
    () => (allLotsQuery.data ?? []).filter(isLettererLot),
    [allLotsQuery.data],
  );

  const relevantSeries = useMemo(() => {
    const mine = new Set(todosData.seriesIdsWithWork);
    for (const lot of allLotsQuery.data ?? []) mine.add(lot.seriesId);
    return seriesList.filter((s) => mine.has(s.id));
  }, [seriesList, todosData.seriesIdsWithWork, allLotsQuery.data]);

  // Tiến độ của mọi series trong studio (việc tổng). Backend cũ chỉ cho Producer xem: 403 thì ẩn phần này.
  const progressQueries = useQueries({
    queries: seriesList.map((s) => ({
      queryKey: ['letterer-overview-series-progress', s.id],
      queryFn: () => seriesService.getSeriesProgress(s.id),
      staleTime: 60 * 1000,
      enabled: Boolean(s.id),
      retry: retryUnlessForbidden,
    })),
  });

  const progressBySeriesId = useMemo(() => {
    const map = new Map<string, ChapterProgressDto[]>();
    seriesList.forEach((s, idx) => {
      const q = progressQueries[idx];
      if (q && q.data && q.data.chapters) {
        map.set(s.id, q.data.chapters);
      }
    });
    return map;
  }, [seriesList, progressQueries]);

  const studioRows = seriesList.flatMap((s, idx) => {
    const q = progressQueries[idx];
    return q && isForbiddenError(q.error) ? [] : [{ series: s, query: q }];
  });
  const progressForbidden = seriesList.length > 0 && studioRows.length === 0;

  const groupedTodos = useMemo(() => {
    const groups: Record<
      'groupOverdue' | 'groupIn3Days' | 'groupInWeek' | 'groupAfterWeek' | 'groupNoDue',
      LettererTodo[]
    > = {
      groupOverdue: [],
      groupIn3Days: [],
      groupInWeek: [],
      groupAfterWeek: [],
      groupNoDue: [],
    };

    for (const item of todosData.todos) {
      const key = item.dueInfo ? item.dueInfo.groupKey : 'groupNoDue';
      groups[key].push(item);
    }

    return groups;
  }, [todosData.todos]);

  const userName = resolvedUserName || t('letterer.overview.defaultUser', 'bạn');
  const totalTodosCount = todosData.todos.length;
  const lotsUnknown = todosData.isLotsLoading || todosData.isLotsError;
  const editionsUnknown = todosData.isEditionsLoading || todosData.isEditionsError;
  const todosUnknown = lotsUnknown || editionsUnknown;
  const todosLoading = todosData.isLotsLoading || todosData.isEditionsLoading;
  const kpiValue = (count: number, unknown: boolean) => (unknown ? '—' : count);

  return (
    <div className='flex flex-col gap-6 p-6'>
      <PageHeader
        title={t('letterer.overview.greeting', {
          name: userName,
          defaultValue: `Chào ${userName}`,
        })}
        description={
          todosUnknown ? (
            <Skeleton className='h-4 w-48' />
          ) : totalTodosCount > 0 ? (
            <span>
              {t('letterer.overview.pendingPrefix', 'Có')}{' '}
              <strong className='font-semibold text-stone-900'>{totalTodosCount}</strong>{' '}
              {t('letterer.overview.pendingSuffix', 'việc đang chờ bạn')}
            </span>
          ) : (
            t('letterer.overview.noPendingTasks', 'Không có việc nào đang chờ bạn.')
          )
        }
      />

      <SegTabs
        items={[
          { id: 'overview', label: t('letterer.overview.tabOverview', 'Tổng quan') },
          { id: 'board', label: t('letterer.overview.tabBoard', 'Bảng việc') },
        ]}
        value={view}
        onChange={(id) =>
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              if (id === 'board') next.set('view', 'board');
              else next.delete('view');
              return next;
            },
            { replace: true },
          )
        }
        aria-label={t('letterer.overview.tabsAria', 'Chế độ xem việc của tôi')}
        className='self-start'
      />

      {view === 'board' ? (
        <LettererKanbanBoard
          workspaceId={workspaceId}
          lots={boardLots}
          isLoading={allLotsQuery.isLoading}
          isError={allLotsQuery.isError}
          onRetry={() => void allLotsQuery.refetch()}
        />
      ) : (
        <>
          <KpiRow>
            <KpiCard
              label={t('letterer.kpis.readyLabel', 'Trang làm được')}
              value={kpiValue(todosData.kpis.readyCount, lotsUnknown)}
              subLine={t('letterer.kpis.readySubLine', 'đã duyệt bố cục')}
              subLineTone='doing'
            />
            <KpiCard
              label={t('letterer.kpis.reworkLabel', 'Cần sửa')}
              value={kpiValue(todosData.kpis.reworkCount, lotsUnknown)}
              subLine={
                !lotsUnknown && todosData.kpis.reworkCount > 0
                  ? t('letterer.kpis.reworkSubLine', 'Editor yêu cầu sửa')
                  : t('letterer.kpis.none', 'Không có')
              }
              subLineTone={todosData.kpis.reworkCount > 0 ? 'bad' : 'muted'}
            />
            <KpiCard
              label={t('letterer.kpis.reviewLabel', 'Chờ Editor duyệt')}
              value={kpiValue(todosData.kpis.reviewCount, lotsUnknown)}
              subLine={
                !lotsUnknown && todosData.kpis.reviewCount > 0
                  ? t('letterer.kpis.reviewSubLine', 'Đã nộp, đang chờ phản hồi')
                  : t('letterer.kpis.none', 'Không có')
              }
              subLineTone={todosData.kpis.reviewCount > 0 ? 'warn' : 'muted'}
            />
            <KpiCard
              label={t('letterer.kpis.draftEditionsLabel', 'Bản dịch đang làm')}
              value={kpiValue(todosData.kpis.draftEditionsCount, editionsUnknown)}
              subLine={t('letterer.kpis.draftEditionsSubLine', 'Bản dịch bạn đang phụ trách')}
              subLineTone='muted'
            />
          </KpiRow>

          <div className='grid grid-cols-12 gap-6 max-lg:grid-cols-1'>
            <div className='col-span-7 max-lg:col-span-1'>
              <Card className='h-full'>
                <CardHeader
                  title={
                    <div className='flex items-center gap-2'>
                      <span className='font-bold text-stone-900'>
                        {t('letterer.overview.todosTitle', 'Cần bạn làm')}
                      </span>
                      {!todosUnknown && <Badge tone='neutral'>{totalTodosCount}</Badge>}
                    </div>
                  }
                />
                <CardBody className='flex flex-col gap-4 p-4'>
                  {todosData.isLotsError ? (
                    <Alert
                      tone='danger'
                      title={t('letterer.overview.loadError', 'Không tải được việc của tôi')}
                      action={
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => todosData.refetchLots()}
                        >
                          <RefreshCw className='mr-1.5 size-3.5' />
                          {t('common.retry', 'Thử lại')}
                        </Button>
                      }
                    />
                  ) : todosLoading ? (
                    <Skeleton className='h-40 w-full rounded-lg' />
                  ) : totalTodosCount === 0 ? (
                    <div className='flex flex-col items-center justify-center p-8 text-center text-stone-500'>
                      <CheckCircle2 className='mb-2 size-10 text-emerald-500' />
                      <p className='text-sm font-medium'>
                        {t('letterer.overview.allTasksDone', 'Không có việc nào đang chờ bạn.')}
                      </p>
                    </div>
                  ) : (
                    <div className='flex flex-col gap-5'>
                      {groupedTodos.groupOverdue.length > 0 && (
                        <div className='flex flex-col gap-2'>
                          <div className='text-xs font-semibold uppercase tracking-wider text-rose-600'>
                            {t('letterer.todos.groupOverdue', 'Quá hạn')}
                          </div>
                          <div className='flex flex-col gap-2'>
                            {groupedTodos.groupOverdue.map((todo) => (
                              <TodoItemRow key={todo.id} todo={todo} />
                            ))}
                          </div>
                        </div>
                      )}

                      {groupedTodos.groupIn3Days.length > 0 && (
                        <div className='flex flex-col gap-2'>
                          <div className='text-xs font-semibold uppercase tracking-wider text-amber-700'>
                            {t('letterer.todos.groupIn3Days', 'Trong 3 ngày tới')}
                          </div>
                          <div className='flex flex-col gap-2'>
                            {groupedTodos.groupIn3Days.map((todo) => (
                              <TodoItemRow key={todo.id} todo={todo} />
                            ))}
                          </div>
                        </div>
                      )}

                      {groupedTodos.groupInWeek.length > 0 && (
                        <div className='flex flex-col gap-2'>
                          <div className='text-xs font-semibold uppercase tracking-wider text-stone-700'>
                            {t('letterer.todos.groupInWeek', 'Trong tuần')}
                          </div>
                          <div className='flex flex-col gap-2'>
                            {groupedTodos.groupInWeek.map((todo) => (
                              <TodoItemRow key={todo.id} todo={todo} />
                            ))}
                          </div>
                        </div>
                      )}

                      {groupedTodos.groupAfterWeek.length > 0 && (
                        <div className='flex flex-col gap-2'>
                          <div className='text-xs font-semibold uppercase tracking-wider text-stone-500'>
                            {t('letterer.todos.groupAfterWeek', 'Sau 1 tuần')}
                          </div>
                          <div className='flex flex-col gap-2'>
                            {groupedTodos.groupAfterWeek.map((todo) => (
                              <TodoItemRow key={todo.id} todo={todo} />
                            ))}
                          </div>
                        </div>
                      )}

                      {groupedTodos.groupNoDue.length > 0 && (
                        <div className='flex flex-col gap-2'>
                          <div className='text-xs font-semibold uppercase tracking-wider text-stone-500'>
                            {t('letterer.todos.groupNoDue', 'Không có hạn')}
                          </div>
                          <div className='flex flex-col gap-2'>
                            {groupedTodos.groupNoDue.map((todo) => (
                              <TodoItemRow key={todo.id} todo={todo} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardBody>
              </Card>
            </div>

            <div className='col-span-5 max-lg:col-span-1'>
              <Card className='h-full'>
                <CardHeader
                  title={
                    <div className='flex items-center gap-2'>
                      <span className='font-bold text-stone-900'>
                        {t('letterer.overview.editionsTitle', 'Bản dịch của bạn')}
                      </span>
                      <Badge tone='neutral'>{todosData.editionTasks.length}</Badge>
                    </div>
                  }
                />
                <CardBody className='flex flex-col gap-3 p-4'>
                  {todosData.isEditionsError ? (
                    <Alert
                      tone='danger'
                      title={t('letterer.overview.editionsError', 'Không tải được bản dịch')}
                      action={
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => todosData.refetchEditions()}
                        >
                          <RefreshCw className='mr-1.5 size-3.5' />
                          {t('common.retry', 'Thử lại')}
                        </Button>
                      }
                    />
                  ) : todosData.isEditionsLoading ? (
                    <Skeleton className='h-32 w-full rounded-lg' />
                  ) : todosData.editionTasks.length === 0 ? (
                    <div className='flex flex-col items-center justify-center p-8 text-center text-stone-500'>
                      <BookOpen className='mb-2 size-8 text-stone-400' />
                      <p className='text-sm'>
                        {t('letterer.overview.noEditions', 'Chưa được giao bản dịch nào.')}
                      </p>
                    </div>
                  ) : (
                    todosData.editionTasks.map((edition) => (
                      <EditionProgressItem
                        key={edition.editionId}
                        edition={edition}
                        workspaceId={workspaceId}
                      />
                    ))
                  )}
                </CardBody>
              </Card>
            </div>
          </div>

          {!progressForbidden && seriesList.length > 0 && (
            <Panel
              title={t('letterer.overview.studioWorkTitle', 'Việc chung của studio')}
              note={t(
                'letterer.overview.studioWorkNote',
                'chương đang làm của từng series · trang × công đoạn',
              )}
              data-testid='letterer-studio-work'
            >
              <div className='space-y-2.5'>
                {studioRows.map(({ series: s, query }) => {
                  if (query?.isLoading)
                    return <Skeleton key={s.id} className='h-8 w-full rounded' />;
                  if (query?.isError) {
                    return (
                      <div
                        key={s.id}
                        className='flex items-center justify-between gap-2 py-1 text-xs'
                      >
                        <span className='truncate font-medium text-stone-700'>{s.title}</span>
                        <span className='flex shrink-0 items-center gap-2 text-rose-600'>
                          {t('letterer.overview.progressError', 'Không tải được tiến độ')}
                          <Button
                            size='sm'
                            variant='secondary'
                            onClick={() => void query.refetch()}
                          >
                            {t('common.retry', 'Thử lại')}
                          </Button>
                        </span>
                      </div>
                    );
                  }
                  const current = pickCurrentChapter(progressBySeriesId.get(s.id));
                  const stageCounts = stageCountsOf(current);
                  const total = Object.values(stageCounts).reduce((sum, n) => sum + (n ?? 0), 0);
                  const isMine = relevantSeries.some((r) => r.id === s.id);
                  const label = current ? `${s.title} · Ch.${current.chapterNumber}` : s.title;
                  if (total === 0) {
                    return (
                      <div
                        key={s.id}
                        className='flex items-center justify-between py-1 text-xs text-stone-500'
                      >
                        <span className='truncate font-medium text-stone-700'>{s.title}</span>
                        <span className='text-stone-400'>
                          {t('letterer.overview.noActiveStudioWork', 'Chưa có việc đang mở')}
                        </span>
                      </div>
                    );
                  }
                  return isMine ? (
                    <Link
                      key={s.id}
                      to={`/workspaces/${workspaceId}/series/${s.id}/production`}
                      className='focus-ring -mx-1 block rounded-md px-1 hover:bg-stone-50'
                    >
                      <StageStackBar label={label} stages={stageCounts} />
                    </Link>
                  ) : (
                    <StageStackBar key={s.id} label={label} stages={stageCounts} />
                  );
                })}
                <StageLegend showDoneHint={true} />
              </div>
            </Panel>
          )}

          <div className='flex flex-col gap-4'>
            <div className='flex items-center justify-between'>
              <h3 className='text-lg font-bold text-stone-900'>
                {t('letterer.overview.yourSeriesTitle', 'Series của bạn')}
              </h3>
            </div>

            {isSeriesError ? (
              <Alert
                tone='danger'
                title={t('letterer.overview.seriesError', 'Không tải được danh sách series')}
                action={
                  <Button size='sm' variant='secondary' onClick={() => void refetchSeries()}>
                    <RefreshCw className='mr-1.5 size-3.5' />
                    {t('common.retry', 'Thử lại')}
                  </Button>
                }
              />
            ) : isLoadingSeries || (lotsUnknown && allLotsQuery.isLoading) ? (
              <div className='grid grid-cols-3 gap-4 max-md:grid-cols-1'>
                <Skeleton className='h-40 rounded-xl' />
                <Skeleton className='h-40 rounded-xl' />
                <Skeleton className='h-40 rounded-xl' />
              </div>
            ) : relevantSeries.length === 0 ? (
              <div className='rounded-xl border border-stone-200 bg-white p-8 text-center text-stone-500'>
                <p className='text-sm font-medium'>
                  {t('letterer.overview.noSeriesWork', 'Bạn chưa có việc trong series nào.')}
                </p>
              </div>
            ) : (
              <div className='grid grid-cols-3 gap-4 max-md:grid-cols-1'>
                {relevantSeries.map((series) => (
                  <SeriesWorkCard
                    key={series.id}
                    series={series}
                    workspaceId={workspaceId}
                    chapters={progressBySeriesId.get(series.id) || []}
                    todoCount={todosData.seriesTodoCounts[series.id] || 0}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const TodoItemRow: React.FC<{ todo: LettererTodo }> = ({ todo }) => {
  const { t } = useTranslation('workspace');

  const icon = useMemo(() => {
    if (todo.level === 'bad') {
      return <AlertCircle className='size-4 shrink-0 text-rose-500' />;
    }
    if (todo.level === 'warn') {
      return <Clock className='size-4 shrink-0 text-amber-500' />;
    }
    return <BookOpen className='size-4 shrink-0 text-blue-500' />;
  }, [todo.level]);

  const dueBadge = useMemo(() => {
    if (!todo.dueInfo) {
      return <Badge tone='neutral'>{t('letterer.todos.noDueDate', 'Không có hạn')}</Badge>;
    }
    const tone =
      todo.dueInfo.level === 'bad'
        ? 'danger'
        : todo.dueInfo.level === 'warn'
          ? 'warning'
          : 'neutral';
    return <Badge tone={tone}>{todo.dueInfo.label}</Badge>;
  }, [todo.dueInfo, t]);

  const isPrimary = todo.level === 'bad' || (todo.dueInfo != null && todo.dueInfo.days <= 3);

  return (
    <div className='flex items-center justify-between gap-3 rounded-lg border border-stone-200/80 bg-white p-3.5 transition-all hover:border-stone-300 hover:shadow-sm'>
      <div className='flex min-w-0 items-start gap-3'>
        <div className='pt-0.5'>{icon}</div>
        <div className='min-w-0'>
          <div className='flex items-center gap-1.5'>
            <span className='truncate text-xs text-stone-500'>{todo.seriesTitle}</span>
            <span className='text-xs text-stone-400'>·</span>
            <span className='truncate text-xs font-medium text-stone-800'>
              {t('letterer.overview.chapter', 'Chương')} {todo.chapterNumber}
            </span>
          </div>
          <h4 className='truncate text-sm font-semibold text-stone-900'>{todo.title}</h4>
          <div className='mt-1 flex flex-wrap items-center gap-1.5'>
            <span className='text-xs text-stone-500'>{todo.description}</span>
            {todo.chipLabel && <Badge tone={todo.chipTone || 'neutral'}>{todo.chipLabel}</Badge>}
            {todo.isEditorReviewRequested && (
              <Badge tone='danger'>
                {t('letterer.todos.editorReworkChip', 'Editor yêu cầu sửa')}
              </Badge>
            )}
            {dueBadge}
          </div>
        </div>
      </div>

      <div className='shrink-0'>
        <Link to={todo.targetUrl}>
          <Button size='sm' variant={isPrimary ? 'primary' : 'secondary'}>
            {todo.actionLabel}
          </Button>
        </Link>
      </div>
    </div>
  );
};

interface SeriesWorkCardProps {
  series: SeriesDto;
  workspaceId: string;
  chapters: ChapterProgressDto[];
  todoCount: number;
}

const SeriesWorkCard: React.FC<SeriesWorkCardProps> = ({
  series,
  workspaceId,
  chapters,
  todoCount,
}) => {
  const { t } = useTranslation('workspace');

  const activeChapters = useMemo(() => {
    return chapters.slice(0, 3);
  }, [chapters]);

  const coverUrl = series.coverUrl || series.avatarUrl;

  return (
    <Link
      to={`/workspaces/${workspaceId}/series/${series.id}/production`}
      className='group block rounded-xl border border-stone-200/90 bg-white p-4 shadow-sm transition-all hover:border-stone-300 hover:shadow-md'
    >
      <div className='flex flex-col justify-between h-full'>
        <div className='flex flex-col gap-3'>
          <div className='flex items-start gap-3'>
            {coverUrl ? (
              <div className='size-12 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-stone-100'>
                <AuthenticatedImage
                  src={coverUrl}
                  alt={series.title}
                  className='size-full object-cover'
                />
              </div>
            ) : (
              <div className='grid size-12 shrink-0 place-items-center rounded-lg bg-orange-100 text-accent-dark'>
                <FolderOpen className='size-6' />
              </div>
            )}
            <div className='min-w-0 flex-1'>
              <h4 className='truncate text-base font-bold text-stone-900 group-hover:text-accent-dark transition-colors'>
                {series.title}
              </h4>
              <p className='text-xs text-stone-500'>
                {todoCount > 0 ? (
                  <span className='font-medium text-accent-dark'>
                    {t('letterer.overview.seriesTasksRemaining', {
                      count: todoCount,
                      defaultValue: `${todoCount} việc còn lại`,
                    })}
                  </span>
                ) : (
                  t('letterer.overview.seriesNoTasks', 'Không còn việc tồn')
                )}
              </p>
            </div>
          </div>

          {activeChapters.length > 0 && (
            <div className='flex flex-wrap gap-1.5 pt-1'>
              {activeChapters.map((ch) => {
                const phase = chapterStatusToPhase(ch.status);
                const token = phaseTokens[phase] || phaseTokens.preProduction;
                const phaseLabel = t(token.fullLabelKey, token.defaultFullLabel);
                return (
                  <span
                    key={ch.chapterId}
                    className='inline-flex items-center rounded bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700'
                  >
                    Ch.{ch.chapterNumber} · {phaseLabel}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className='mt-4 flex justify-end border-t border-stone-100 pt-3'>
          <span className='inline-flex items-center text-xs font-medium text-stone-600 group-hover:text-stone-900'>
            {t('letterer.overview.actionEnterSeries', 'Vào series')}
            <ArrowRight className='ml-1.5 size-3.5' />
          </span>
        </div>
      </div>
    </Link>
  );
};

export default LettererStudioOverview;
