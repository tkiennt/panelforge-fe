import React, { useState, useRef, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Inbox, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  Alert,
  Button,
  CountChip,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Pressable,
} from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { TaskBoard } from '@/shared/features/task-board/TaskBoard';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { seriesService } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { StudioBoardTabs } from '../components/StudioBoardTabs';
import { BoardChapterRow } from '../components/BoardChapterRow';
import { BoardMemberList } from '../components/BoardMemberList';
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { CHAPTER_COLUMNS, groupBoardChapters } from '../lib/chapterBoard';
import { computeProducerChaptersList } from '../lib/chapterProduction';
import { aggregateWorkload } from '../lib/studioDashboard';

const TASK_PARAMS = ['assignee', 'flags', 'st', 'q', 'stage', 'chapter', 'group'];
const STEPS = ['all', ...CHAPTER_COLUMNS] as const;
const PAGE_SIZE = 20;

const ChapterBoard: React.FC<{ workspaceId: string; members: boolean }> = ({
  workspaceId,
  members,
}) => {
  const { t, lang } = useTranslation('workspace');
  const [searchParams, setSearchParams] = useSearchParams();
  const [now] = useState(() => new Date());
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [extra, setExtra] = useState<Record<string, number>>({});
  const [role, setRole] = useState('all');
  const find = searchParams.get('find') ?? '';
  const step = CHAPTER_COLUMNS.find((key) => key === searchParams.get('step'));
  const input = useRef<HTMLInputElement>(null);
  // The browser owns the draft while typing. A delayed router update must not overwrite it.
  useEffect(() => {
    if (input.current && document.activeElement !== input.current) input.current.value = find;
  }, [find]);
  // Two quick filter changes can land before the router re-renders: build on the newest params.
  const latestParams = useRef(searchParams);
  useEffect(() => {
    latestParams.current = searchParams;
  }, [searchParams]);
  const changeFilters = (values: Partial<Record<'series' | 'step' | 'find', string>>) => {
    const next = new URLSearchParams(latestParams.current);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    latestParams.current = next;
    setSearchParams(next, { replace: true, preventScrollReset: true });
  };

  const seriesQuery = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId),
    queryFn: () => seriesService.fetchSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const allSeries = seriesQuery.data ?? [];
  const seriesId = allSeries.find((s) => s.id === searchParams.get('series'))?.id;
  const series = seriesId ? allSeries.filter((s) => s.id === seriesId) : allSeries;
  const chapterSeries = members ? [] : series;
  const chapterQueries = useQueries({
    queries: chapterSeries.map((s) => ({
      queryKey: allChaptersQueryKey(s.id),
      queryFn: () => fetchAllChapters(s.id),
    })),
  });
  const progressQueries = useQueries({
    queries: series.map((s) => ({
      queryKey: ['series', s.id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(s.id),
    })),
  });
  const reviewQueries = useQueries({
    queries: chapterSeries.map((s) => ({
      queryKey: ['series', s.id, 'reviewStats'],
      queryFn: () => assignmentService.getSeriesReviewStats(s.id),
    })),
  });
  const membersQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: members && Boolean(workspaceId),
  });
  const perSeries = members ? [progressQueries] : [chapterQueries, progressQueries, reviewQueries];
  const isLoading =
    seriesQuery.isPending ||
    (members && membersQuery.isPending) ||
    perSeries.some((qs) => qs.some((q) => q.isPending));
  const failed = series.filter((_, i) => {
    if (perSeries.some((qs) => qs[i].isError)) return true;
    const progress = progressQueries[i];
    if (
      !progress.isPending &&
      !Array.isArray(members ? progress.data?.workload : progress.data?.chapters)
    )
      return true;
    if (members) return false;
    return (
      (!chapterQueries[i].isPending && !Array.isArray(chapterQueries[i].data)) ||
      (!reviewQueries[i].isPending && !Array.isArray(reviewQueries[i].data?.chapters))
    );
  });
  const retryFailed = () =>
    series.forEach((s, i) => {
      if (failed.includes(s)) perSeries.forEach((qs) => void qs[i].refetch());
    });

  const { groups, counts, total } = groupBoardChapters(
    (isLoading ? [] : chapterSeries).flatMap((s, i) => {
      const chapters = chapterQueries[i].data,
        progress = progressQueries[i].data,
        review = reviewQueries[i].data;
      if (!chapters || !progress || !review || failed.includes(s)) return [];
      return [
        {
          id: s.id,
          title: s.title,
          chapters: computeProducerChaptersList(chapters, progress.chapters, review.chapters),
        },
      ];
    }),
    now,
    lang,
    find,
    step,
  );
  const preview = seriesId ? PAGE_SIZE : 5;
  const busy = members
    ? aggregateWorkload(
        progressQueries.map((q, i) => (failed.includes(series[i]) ? undefined : q.data)),
        membersQuery.data ?? [],
      ).filter((m) => m.open > 0)
    : [];
  const roles = [...new Set(busy.flatMap((m) => m.roles))].filter((r) => r !== 'MEMBER');
  const selectedRole = roles.includes(role) ? role : 'all';
  const shownMembers =
    selectedRole === 'all' ? busy : busy.filter((m) => m.roles.includes(selectedRole));
  const skeletons = (
    <div aria-busy='true' className='divide-y divide-studio-line-soft'>
      {[0, 1, 2].map((i) => (
        <div key={i} className='flex h-15 items-center gap-4'>
          <Skeleton className='h-4 w-1/3 rounded-none' />
          <Skeleton className='h-3 w-1/4 rounded-none' />
        </div>
      ))}
    </div>
  );
  return (
    <div
      className='flex min-w-0 flex-col gap-5 px-7 pt-5 pb-10 max-md:p-4'
      data-testid='chapter-board'
    >
      <h1 className='sr-only'>{t('chapterBoard.title')}</h1>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='grid w-full min-w-0 grid-cols-1 gap-2 sm:w-auto sm:grid-cols-2 sm:flex-1 sm:min-w-72 sm:max-w-md'>
          <Select
            aria-label={t('taskBoard.filters.series')}
            data-testid='chapter-board-series'
            className='min-w-0 rounded-none'
            value={seriesId ?? ''}
            onChange={(e) => {
              changeFilters({ series: e.target.value });
              setRole('all');
              setExtra({});
            }}
          >
            <option value=''>{t('chapterBoard.allSeries', { count: allSeries.length })}</option>
            {allSeries.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </Select>
          {members ? (
            <Select
              aria-label={t('chapterBoard.load.role')}
              className='min-w-0 rounded-none'
              value={selectedRole}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value='all'>{t('chapterBoard.load.allRoles')}</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {t('producerStudioOverview.dashboard.roles.' + r, r)}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              ref={input}
              type='search'
              aria-label={t('chapterBoard.find')}
              placeholder={t('chapterBoard.find')}
              data-testid='chapter-board-find'
              className='min-w-0 rounded-none'
              defaultValue={find}
              onChange={(e) => changeFilters({ find: e.target.value })}
            />
          )}
        </div>
        <div className='min-w-0 max-w-full max-sm:w-full sm:ml-auto'>
          <StudioBoardTabs workspaceId={workspaceId} value={members ? 'members' : 'chapters'} />
        </div>
      </div>
      {seriesQuery.isError ? (
        <Alert
          tone='danger'
          action={
            <Button size='sm' onClick={() => void seriesQuery.refetch()}>
              {t('common.retry')}
            </Button>
          }
        >
          {t('producer.schedule.loadError')}
        </Alert>
      ) : (
        <>
          {failed.length > 0 && (
            <Alert
              tone='danger'
              className='[overflow-wrap:anywhere]'
              title={t(members ? 'chapterBoard.workloadError' : 'chapterBoard.loadError')}
              action={
                <Button size='sm' onClick={retryFailed}>
                  {t('common.retry')}
                </Button>
              }
            >
              {failed.map((s) => s.title).join(', ')}
            </Alert>
          )}
          {members ? (
            <Panel
              flush
              headingLevel='h2'
              headerClassName='min-h-12 [&_[data-testid=panel-count]]:rounded-none [&_[data-testid=panel-count]]:bg-transparent [&_[data-testid=panel-count]]:px-0 [&_[data-testid=panel-count]]:text-studio-ink-muted'
              title={t('chapterBoard.load.title')}
              count={
                isLoading || (failed.length > 0 && !shownMembers.length)
                  ? undefined
                  : shownMembers.length
              }
              data-testid='chapter-board-load'
            >
              {membersQuery.isError && (
                <Alert
                  tone='danger'
                  action={
                    <Button size='sm' onClick={() => void membersQuery.refetch()}>
                      {t('common.retry')}
                    </Button>
                  }
                >
                  {t('chapterBoard.membersError')}
                </Alert>
              )}
              {isLoading ? (
                skeletons
              ) : shownMembers.length ? (
                <BoardMemberList
                  workspaceId={workspaceId}
                  members={shownMembers}
                  seriesId={seriesId}
                />
              ) : (
                !failed.length &&
                !membersQuery.isError && (
                  <p className='py-3 text-sm text-studio-ink-muted'>
                    {t('chapterBoard.load.empty')}
                  </p>
                )
              )}
            </Panel>
          ) : (
            <>
              <div
                role='group'
                aria-label={t('chapterBoard.steps')}
                className='grid grid-cols-2 border border-studio-ink bg-studio-paper-pure md:grid-cols-5'
              >
                {STEPS.map((key, i) => {
                  const selected = key === (step ?? 'all');
                  return (
                    <Pressable
                      key={key}
                      type='button'
                      data-testid={'chapter-column-' + key}
                      aria-pressed={selected}
                      onClick={() => changeFilters({ step: key === 'all' || selected ? '' : key })}
                      className={cn(
                        'focus-ring flex min-h-12 min-w-0 cursor-pointer items-center gap-2 border-studio-line px-3 py-2 text-left text-xs font-medium focus-visible:relative focus-visible:z-10 focus-visible:-outline-offset-2',
                        i > 0 && 'md:border-l',
                        i % 2 === 1 && 'border-l',
                        i >= 2 && 'border-t md:border-t-0',
                        i === 4 && 'col-span-2 md:col-span-1',
                        selected
                          ? 'bg-studio-ink text-studio-paper-pure'
                          : 'text-studio-ink-muted hover:bg-studio-hover',
                      )}
                    >
                      <span
                        className={cn(
                          'text-lg font-bold tabular-nums',
                          counts[key] === 0 && 'opacity-60',
                        )}
                      >
                        {isLoading ? '…' : counts[key]}
                      </span>
                      <span className='min-w-0 [overflow-wrap:anywhere]'>
                        {t(key === 'all' ? 'chapterBoard.all' : 'chapterBoard.columns.' + key)}
                      </span>
                    </Pressable>
                  );
                })}
              </div>
              {isLoading ? (
                skeletons
              ) : groups.length ? (
                groups.map(({ id, title, rows }, index) => {
                  const isOpen = open[id] ?? (!!find.trim() || groups.length <= 5 || index < 3);
                  const limit = preview + (extra[id] ?? 0);
                  return (
                    <section key={id} className='min-w-0' data-testid={'chapter-group-' + id}>
                      <h2>
                        <Pressable
                          type='button'
                          aria-expanded={isOpen}
                          onClick={() => setOpen((prev) => ({ ...prev, [id]: !isOpen }))}
                          className='focus-ring flex min-h-12 w-full cursor-pointer items-center gap-2 border-b border-studio-line text-left text-lg font-bold text-studio-ink hover:bg-studio-hover'
                        >
                          <ChevronRight
                            aria-hidden='true'
                            className={cn('size-4 shrink-0', isOpen && 'rotate-90')}
                          />
                          <span className='min-w-0 [overflow-wrap:anywhere]'>{title}</span>
                          <CountChip className='rounded-none bg-transparent px-0 text-studio-ink-muted tabular-nums'>
                            {rows.length}
                          </CountChip>
                        </Pressable>
                      </h2>
                      {isOpen && (
                        <>
                          <ul
                            aria-label={title}
                            className='@container min-w-0 divide-y divide-studio-line-soft border-b border-studio-line-soft text-xs text-studio-ink'
                          >
                            {rows.slice(0, limit).map(({ info, column }) => (
                              <BoardChapterRow
                                key={info.chapter.id}
                                workspaceId={workspaceId}
                                seriesId={id}
                                info={info}
                                column={column}
                                now={now}
                              />
                            ))}
                          </ul>
                          {rows.length > preview && (
                            <div className='mt-2 flex flex-wrap gap-2'>
                              {rows.length > limit && (
                                <Button
                                  size='sm'
                                  variant='ghost'
                                  onClick={() =>
                                    setExtra((prev) => ({
                                      ...prev,
                                      [id]: (prev[id] ?? 0) + PAGE_SIZE,
                                    }))
                                  }
                                >
                                  {t('chapterBoard.showMore', { count: rows.length - limit })}
                                </Button>
                              )}
                              {limit > preview && (
                                <Button
                                  size='sm'
                                  variant='ghost'
                                  onClick={() => setExtra((prev) => ({ ...prev, [id]: 0 }))}
                                >
                                  {t('producerStudioOverview.series.showLess')}
                                </Button>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </section>
                  );
                })
              ) : total === 0 && (!seriesId || failed.length > 0) ? (
                !failed.length && <EmptyState icon={<Inbox />} title={t('chapterBoard.empty')} />
              ) : (
                <div className='flex flex-wrap items-center gap-2 text-sm text-studio-ink-muted'>
                  {t('chapterBoard.noMatches')}
                  <Button
                    size='sm'
                    variant='ghost'
                    onClick={() => {
                      if (input.current) input.current.value = '';
                      setExtra({});
                      changeFilters({ series: '', find: '', step: '' });
                    }}
                  >
                    {t('chapterBoard.clear')}
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

/** Bảng việc của Producer: mặc định theo chương; liên kết có bộ lọc ô việc thì mở bảng ô việc. */
export const StudioBoardView: React.FC<{ currentUserId?: string | null }> = ({ currentUserId }) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams] = useSearchParams();
  const view = searchParams.get('view');
  const wantsTasks =
    view === 'board' || view === 'list' || TASK_PARAMS.some((key) => searchParams.has(key));
  // Đang xem ô việc mà xoá bộ lọc thì vẫn ở bảng ô việc, tới khi chọn một góc nhìn khác.
  const [inTasks, setInTasks] = useState(wantsTasks);
  const showTasks = view !== 'chapters' && view !== 'members' && (wantsTasks || inTasks);
  if (showTasks !== inTasks) setInTasks(showTasks);

  return showTasks ? (
    <TaskBoard
      scope='studio'
      viewerRole='PRODUCER'
      currentUserId={currentUserId}
      eyebrow
      headerActions={<StudioBoardTabs workspaceId={workspaceId} value='tasks' />}
    />
  ) : (
    <ChapterBoard workspaceId={workspaceId} members={view === 'members'} />
  );
};
