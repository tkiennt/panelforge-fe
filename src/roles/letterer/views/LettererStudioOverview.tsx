import React, { useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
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
import { seriesService, type SeriesDto, type ChapterProgressDto } from '@/services/series.service';
import { useLettererTodos, type LettererTodo } from '../hooks/useLettererTodos';
import { getEditionProgress } from '@/services/pending/editionProgress.adapter';
import { type EditionTaskDto } from '@/services/chapter-edition.service';
import { PageHeader, Card, CardHeader, CardBody } from '@/shared/ui/Surface';
import { KpiCard, KpiRow } from '@/shared/ui/dashboard';
import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/Badge';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';

export interface LettererStudioOverviewProps {
  currentUserId?: string | null;
  currentUserName?: string | null;
}

/**
 * Row hiển thị tiến độ 1 bản dịch (Edition)
 */
interface EditionProgressItemProps {
  edition: EditionTaskDto;
  workspaceId: string;
}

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
    const st = String(edition.status).toUpperCase();
    if (st === 'APPROVED') return 100;
    if (st === 'INREVIEW' || st === 'IN_REVIEW' || st === 'SUBMITTED') return 75;
    return 30;
  }, [progress, edition.status]);

  const progressText = useMemo(() => {
    if (progress && progress.total > 0) {
      return t('letterer.editions.translatedPages', {
        translated: progress.translated,
        total: progress.total,
        defaultValue: `Đã dịch ${progress.translated}/${progress.total} trang`,
      });
    }
    const pages = edition.pageCount || 0;
    return pages > 0
      ? t('letterer.editions.translatedPages', {
          translated: 0,
          total: pages,
          defaultValue: `Đã dịch 0/${pages} trang`,
        })
      : t('letterer.editions.zeroPages', '0 trang');
  }, [progress, edition.pageCount, t]);

  const statusTone = useMemo(() => {
    const st = String(edition.status).toUpperCase();
    if (st === 'APPROVED') return 'success';
    if (st === 'INREVIEW' || st === 'IN_REVIEW' || st === 'SUBMITTED') return 'warning';
    return 'neutral';
  }, [edition.status]);

  const statusLabel = useMemo(() => {
    const st = String(edition.status).toUpperCase();
    if (st === 'APPROVED') return t('letterer.editions.statusApproved', 'Approved');
    if (st === 'INREVIEW' || st === 'IN_REVIEW' || st === 'SUBMITTED')
      return t('letterer.editions.statusInReview', 'In Review');
    return t('letterer.editions.statusDraft', 'Draft');
  }, [edition.status, t]);

  const targetUrl = `/workspaces/${workspaceId}/series/${edition.seriesId}/chapters/${edition.chapterId}/translations/${edition.languageCode}`;

  return (
    <div className='flex flex-col gap-2 rounded-lg border border-stone-200/80 bg-stone-50/50 p-3.5 transition-colors hover:bg-stone-50'>
      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0'>
          <h4 className='truncate text-sm font-semibold text-stone-900'>
            {edition.seriesTitle || 'Series'} — {t('letterer.overview.chapter', 'Chương')}{' '}
            {edition.chapterNumber} ({edition.languageCode.toUpperCase()})
          </h4>
          {edition.chapterTitle && (
            <p className='truncate text-xs text-stone-500'>{edition.chapterTitle}</p>
          )}
        </div>
        <Badge tone={statusTone}>{statusLabel}</Badge>
      </div>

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

  const resolvedUserName = useMemo(() => {
    if (propUserName) return propUserName;
    try {
      const raw = localStorage.getItem('user');
      if (raw) {
        const u = JSON.parse(raw);
        return u.fullName || u.name || null;
      }
    } catch {
      // ignore
    }
    return null;
  }, [propUserName]);

  const todosData = useLettererTodos(workspaceId);

  // Lấy danh sách series trong workspace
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

  // Series có việc của user hoặc tất cả series
  const relevantSeries = useMemo(() => {
    const matched = seriesList.filter((s) => todosData.seriesIdsWithWork.has(s.id));
    return matched.length > 0 ? matched : seriesList.slice(0, 6);
  }, [seriesList, todosData.seriesIdsWithWork]);

  // Tiến độ chapter của các series liên quan
  const progressQueries = useQueries({
    queries: relevantSeries.map((s) => ({
      queryKey: ['letterer-overview-series-progress', s.id],
      queryFn: () => seriesService.getSeriesProgress(s.id),
      staleTime: 60 * 1000,
      enabled: Boolean(s.id),
    })),
  });

  const progressBySeriesId = useMemo(() => {
    const map = new Map<string, ChapterProgressDto[]>();
    relevantSeries.forEach((s, idx) => {
      const q = progressQueries[idx];
      if (q && q.data && q.data.chapters) {
        map.set(s.id, q.data.chapters);
      }
    });
    return map;
  }, [relevantSeries, progressQueries]);

  // Nhóm các todo theo hạn
  const groupedTodos = useMemo(() => {
    const overdue: LettererTodo[] = [];
    const today: LettererTodo[] = [];
    const in3Days: LettererTodo[] = [];
    const later: LettererTodo[] = [];

    for (const item of todosData.todos) {
      if (item.level === 'bad') {
        if (item.dueInfo && item.dueInfo.days < 0) {
          overdue.push(item);
        } else {
          // today hoặc cần sửa khẩn cấp
          today.push(item);
        }
      } else if (item.level === 'warn') {
        in3Days.push(item);
      } else {
        later.push(item);
      }
    }

    return { overdue, today, in3Days, later };
  }, [todosData.todos]);

  // Loading skeleton
  if (todosData.isLoading || isLoadingSeries) {
    return (
      <div className='flex flex-col gap-6 p-6'>
        <div className='flex items-center justify-between border-b border-stone-200 pb-4'>
          <Skeleton className='h-8 w-64' />
          <Skeleton className='h-9 w-32' />
        </div>
        <div className='grid grid-cols-4 gap-3.5 max-md:grid-cols-2'>
          <Skeleton className='h-24 rounded-xl' />
          <Skeleton className='h-24 rounded-xl' />
          <Skeleton className='h-24 rounded-xl' />
          <Skeleton className='h-24 rounded-xl' />
        </div>
        <div className='grid grid-cols-12 gap-6 max-lg:grid-cols-1'>
          <div className='col-span-7 max-lg:col-span-1'>
            <Skeleton className='h-96 rounded-xl' />
          </div>
          <div className='col-span-5 max-lg:col-span-1'>
            <Skeleton className='h-96 rounded-xl' />
          </div>
        </div>
        <div className='grid grid-cols-3 gap-4 max-md:grid-cols-1'>
          <Skeleton className='h-40 rounded-xl' />
          <Skeleton className='h-40 rounded-xl' />
          <Skeleton className='h-40 rounded-xl' />
        </div>
      </div>
    );
  }

  // Error state
  if (todosData.isError || isSeriesError) {
    return (
      <div className='p-6'>
        <Alert
          tone='danger'
          title={t(
            'letterer.overview.loadError',
            'Không thể tải dữ liệu tổng quan Letterer. Vui lòng thử lại.',
          )}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                todosData.refetch();
                refetchSeries();
              }}
            >
              <RefreshCw className='mr-1.5 size-3.5' />
              {t('common.retry', 'Thử lại')}
            </Button>
          }
        />
      </div>
    );
  }

  const userName = resolvedUserName || t('letterer.overview.defaultUser', 'bạn');
  const totalTodosCount = todosData.todos.length;

  return (
    <div className='flex flex-col gap-6 p-6'>
      {/* 1. PageHeader */}
      <PageHeader
        title={t('letterer.overview.greeting', {
          name: userName,
          defaultValue: `Chào ${userName}`,
        })}
        description={
          totalTodosCount > 0 ? (
            <span>
              {t('letterer.overview.pendingPrefix', 'Có')}{' '}
              <strong className='font-semibold text-stone-900'>{totalTodosCount}</strong>{' '}
              {t('letterer.overview.pendingSuffix', 'việc đang chờ bạn')}
            </span>
          ) : (
            t('letterer.overview.noPendingTasks', 'Không có việc nào cần xử lý ngay')
          )
        }
        actions={
          <Link to={`/workspaces/${workspaceId}/schedule`}>
            <Button variant='secondary' size='sm'>
              <Clock className='mr-1.5 size-4 text-stone-600' />
              {t('letterer.overview.viewSchedule', 'Lịch hạn')}
            </Button>
          </Link>
        }
      />

      {/* 2. KpiRow (4 KPI card) */}
      <KpiRow>
        <KpiCard
          label={t('letterer.kpis.readyLabel', 'Trang làm được')}
          value={todosData.kpis.readyCount}
          subLine={t('letterer.kpis.readySubLine', 'Trang đã vẽ xong & kịch bản đã khoá')}
          subLineTone='doing'
        />
        <KpiCard
          label={t('letterer.kpis.reworkLabel', 'Cần sửa')}
          value={todosData.kpis.reworkCount}
          subLine={t('letterer.kpis.reworkSubLine', 'Editor yêu cầu chỉnh sửa')}
          subLineTone={todosData.kpis.reworkCount > 0 ? 'bad' : 'muted'}
        />
        <KpiCard
          label={t('letterer.kpis.reviewLabel', 'Chờ Editor duyệt')}
          value={todosData.kpis.reviewCount}
          subLine={t('letterer.kpis.reviewSubLine', 'Đã nộp, đang chờ phản hồi')}
          subLineTone={todosData.kpis.reviewCount > 0 ? 'warn' : 'muted'}
        />
        <KpiCard
          label={t('letterer.kpis.draftEditionsLabel', 'Bản dịch đang làm')}
          value={todosData.kpis.draftEditionsCount}
          subLine={t('letterer.kpis.draftEditionsSubLine', 'Bản dịch bạn đang phụ trách')}
          subLineTone='muted'
        />
      </KpiRow>

      {/* 3. Lưới 2 cột: Cần bạn làm (7) + Bản dịch của bạn (5) */}
      <div className='grid grid-cols-12 gap-6 max-lg:grid-cols-1'>
        {/* Cột trái: Cần bạn làm */}
        <div className='col-span-7 max-lg:col-span-1'>
          <Card className='h-full'>
            <CardHeader
              title={
                <div className='flex items-center gap-2'>
                  <span className='font-bold text-stone-900'>
                    {t('letterer.overview.todosTitle', 'Cần bạn làm')}
                  </span>
                  <Badge tone='neutral'>{totalTodosCount}</Badge>
                </div>
              }
            />
            <CardBody className='flex flex-col gap-4 p-4'>
              {totalTodosCount === 0 ? (
                <div className='flex flex-col items-center justify-center p-8 text-center text-stone-500'>
                  <CheckCircle2 className='mb-2 size-10 text-emerald-500' />
                  <p className='text-sm font-medium'>
                    {t(
                      'letterer.overview.allTasksDone',
                      'Bạn đã hoàn thành hết việc được giao! Thảnh thơi rồi.',
                    )}
                  </p>
                </div>
              ) : (
                <div className='flex flex-col gap-5'>
                  {/* Nhóm Quá hạn */}
                  {groupedTodos.overdue.length > 0 && (
                    <div className='flex flex-col gap-2'>
                      <div className='text-xs font-semibold uppercase tracking-wider text-rose-600'>
                        {t('letterer.overview.groupOverdue', 'Quá hạn')}
                      </div>
                      <div className='flex flex-col gap-2'>
                        {groupedTodos.overdue.map((todo) => (
                          <TodoItemRow key={todo.id} todo={todo} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nhóm Hôm nay */}
                  {groupedTodos.today.length > 0 && (
                    <div className='flex flex-col gap-2'>
                      <div className='text-xs font-semibold uppercase tracking-wider text-amber-700'>
                        {t('letterer.overview.groupToday', 'Hôm nay')}
                      </div>
                      <div className='flex flex-col gap-2'>
                        {groupedTodos.today.map((todo) => (
                          <TodoItemRow key={todo.id} todo={todo} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nhóm Trong 3 ngày tới */}
                  {groupedTodos.in3Days.length > 0 && (
                    <div className='flex flex-col gap-2'>
                      <div className='text-xs font-semibold uppercase tracking-wider text-stone-700'>
                        {t('letterer.overview.groupIn3Days', 'Trong 3 ngày tới')}
                      </div>
                      <div className='flex flex-col gap-2'>
                        {groupedTodos.in3Days.map((todo) => (
                          <TodoItemRow key={todo.id} todo={todo} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nhóm Trong tuần này / sau này */}
                  {groupedTodos.later.length > 0 && (
                    <div className='flex flex-col gap-2'>
                      <div className='text-xs font-semibold uppercase tracking-wider text-stone-500'>
                        {t('letterer.overview.groupLater', 'Trong tuần này / sau này')}
                      </div>
                      <div className='flex flex-col gap-2'>
                        {groupedTodos.later.map((todo) => (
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

        {/* Cột phải: Bản dịch của bạn */}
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
              {todosData.editionTasks.length === 0 ? (
                <div className='flex flex-col items-center justify-center p-8 text-center text-stone-500'>
                  <BookOpen className='mb-2 size-8 text-stone-400' />
                  <p className='text-sm'>
                    {t('letterer.overview.noEditions', 'Chưa có bản dịch nào được giao.')}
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

      {/* 4. Hàng dưới: Series của bạn */}
      <div className='flex flex-col gap-4'>
        <div className='flex items-center justify-between'>
          <h3 className='text-lg font-bold text-stone-900'>
            {t('letterer.overview.yourSeriesTitle', 'Series của bạn')}
          </h3>
        </div>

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
      </div>
    </div>
  );
};

/**
 * Row hiển thị 1 mục Todo
 */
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
    if (!todo.dueInfo) return null;
    const days = todo.dueInfo.days;
    if (days < 0) {
      return (
        <Badge tone='danger'>
          {t('letterer.todos.overdueDays', {
            days: Math.abs(days),
            defaultValue: `Quá ${Math.abs(days)} ngày`,
          })}
        </Badge>
      );
    }
    if (days === 0) {
      return <Badge tone='danger'>{t('letterer.todos.dueToday', 'Hôm nay')}</Badge>;
    }
    if (days <= 3) {
      return (
        <Badge tone='warning'>
          {t('letterer.todos.dueInDays', { days, defaultValue: `Còn ${days} ngày` })}
        </Badge>
      );
    }
    return (
      <Badge tone='neutral'>
        {t('letterer.todos.dueInDays', { days, defaultValue: `Còn ${days} ngày` })}
      </Badge>
    );
  }, [todo.dueInfo, t]);

  const isEdition = todo.kind === 'edition';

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
            {dueBadge}
          </div>
        </div>
      </div>

      <div className='shrink-0'>
        <Link to={todo.targetUrl}>
          <Button size='sm' variant={isEdition ? 'secondary' : 'primary'}>
            {todo.actionLabel}
          </Button>
        </Link>
      </div>
    </div>
  );
};

/**
 * Card hiển thị Series ở hàng dưới
 */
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

  // Lọc tối đa 3 chapter đang hoạt động
  const activeChapters = useMemo(() => {
    return chapters.slice(0, 3);
  }, [chapters]);

  const coverUrl = series.coverUrl || series.avatarUrl;

  return (
    <div className='flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-4 shadow-sm transition-all hover:border-stone-300 hover:shadow-md'>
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
            <h4 className='truncate text-base font-bold text-stone-900'>{series.title}</h4>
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
            {activeChapters.map((ch) => (
              <span
                key={ch.chapterId}
                className='inline-flex items-center rounded bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700'
              >
                Ch.{ch.chapterNumber} · {String(ch.status || 'InProduction')}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className='mt-4 flex justify-end border-t border-stone-100 pt-3'>
        <Link to={`/workspaces/${workspaceId}/series/${series.id}/production`}>
          <Button size='sm' variant='secondary'>
            {t('letterer.overview.actionEnterSeries', 'Vào series')}
            <ArrowRight className='ml-1.5 size-3.5' />
          </Button>
        </Link>
      </div>
    </div>
  );
};

export default LettererStudioOverview;
