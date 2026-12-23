import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  Alert,
  Badge,
  Button,
  CountChip,
  EmptyState,
  PageHeader,
  Select,
  Skeleton,
} from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { TaskBoard } from '@/shared/features/task-board/TaskBoard';
import { buildChapterProductionUrl, buildStudioBoardUrl } from '@/app/routePaths';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import {
  formatWorkDayMonth,
  formatWorkDeadline,
  workDeadlineBucket,
} from '@/shared/lib/workDisplay';
import { StudioBoardTabs } from '../components/StudioBoardTabs';
import {
  CHAPTER_COLUMNS,
  chapterBoardStatus,
  chapterColumnOf,
  type ChapterColumn,
} from '../lib/chapterBoard';
import {
  computeProducerChaptersList,
  getDefaultTabForPhase,
  type ProducerChapterInfo,
} from '../lib/chapterProduction';
import { aggregateWorkload } from '../lib/studioDashboard';

/** Số thẻ hiện sẵn mỗi cột. */
const COLUMN_PREVIEW = 6;
/** Có một trong các tham số này nghĩa là liên kết trỏ tới ô việc cụ thể. */
const TASK_PARAMS = ['assignee', 'flags', 'st', 'q', 'stage', 'chapter', 'group'];

interface BoardChapter {
  seriesId: string;
  seriesTitle: string;
  info: ProducerChapterInfo;
}

const chaptersOf = (data: PagedResult<ChapterDto> | ChapterDto[] | undefined): ChapterDto[] =>
  Array.isArray(data) ? data : (data?.items ?? []);

const ChapterCard: React.FC<{
  workspaceId: string;
  item: BoardChapter;
  column: ChapterColumn;
  now: Date;
}> = ({ workspaceId, item, column, now }) => {
  const { t, lang } = useTranslation('workspace');
  const { info, seriesId, seriesTitle } = item;
  const { chapter } = info;
  const status = chapterBoardStatus(info, column);
  const bucket = workDeadlineBucket(info.targetReleaseDate, now);
  return (
    <Link
      to={buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: chapter.id,
        tab: getDefaultTabForPhase(info.phase),
      })}
      data-testid={`chapter-card-${chapter.id}`}
      className='focus-ring block rounded-xl border border-studio-line bg-studio-raised p-3 shadow-xs transition-studio hover:border-studio-accent-border'
    >
      <span className='block truncate text-xs font-semibold uppercase tracking-wide text-studio-ink-muted'>
        {seriesTitle}
      </span>
      <span className='mt-1 block text-sm font-semibold text-studio-ink line-clamp-2'>
        {t('chapterBoard.chapter', { number: chapter.chapterNumber })}
        {chapter.title ? ` · ${chapter.title}` : ''}
      </span>
      <Badge size='sm' tone={status.tone} className='mt-2'>
        {t(`chapterBoard.status.${status.key}`, status.params)}
      </Badge>
      <span className='mt-2.5 flex items-center justify-between gap-2 border-t border-studio-line pt-2 text-xs text-studio-ink-muted'>
        <span>{t('chapterBoard.pages', { count: info.pageCount })}</span>
        {info.targetReleaseDate ? (
          <time
            dateTime={info.targetReleaseDate}
            title={bucket === 'overdue' ? t('producerStudioOverview.deadlines.overdue') : undefined}
            className={cn(
              'font-mono',
              bucket === 'overdue' && 'font-bold text-studio-danger',
              bucket === 'soon' && 'font-bold text-studio-accent-text',
            )}
          >
            {formatWorkDayMonth(info.targetReleaseDate, lang)}
          </time>
        ) : (
          <span>{t('producer.schedule.noDueDate')}</span>
        )}
      </span>
    </Link>
  );
};

const ChapterBoard: React.FC<{ workspaceId: string }> = ({ workspaceId }) => {
  const { t, lang } = useTranslation('workspace');
  const [searchParams, setSearchParams] = useSearchParams();
  const [now] = useState(() => new Date());
  const [expanded, setExpanded] = useState<ReadonlySet<ChapterColumn>>(new Set());
  const [role, setRole] = useState('all');

  const seriesQuery = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(workspaceId),
    queryFn: () => seriesService.fetchSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const allSeries = useMemo(() => seriesQuery.data ?? [], [seriesQuery.data]);
  const seriesParam = searchParams.get('series');
  const seriesId = allSeries.some((s) => s.id === seriesParam) ? seriesParam : null;
  const series = seriesId ? allSeries.filter((s) => s.id === seriesId) : allSeries;

  // Cùng khoá với Tổng quan Studio nên dùng lại bộ nhớ đệm.
  const chapterQueries = useQueries({
    queries: series.map((s) => ({
      queryKey: ['series', s.id, 'chapters'],
      queryFn: () => chapterService.getChaptersBySeries(s.id, 1, 100),
    })),
  });
  const progressQueries = useQueries({
    queries: series.map((s) => ({
      queryKey: ['series', s.id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(s.id),
    })),
  });
  const reviewQueries = useQueries({
    queries: series.map((s) => ({
      queryKey: ['series', s.id, 'reviewStats'],
      queryFn: () => assignmentService.getSeriesReviewStats(s.id),
    })),
  });
  const membersQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const perSeries = [chapterQueries, progressQueries, reviewQueries];
  const isLoading = seriesQuery.isPending || perSeries.some((qs) => qs.some((q) => q.isPending));
  const failed = series.filter((_, i) => perSeries.some((qs) => qs[i]?.isError));
  const retryFailed = () =>
    perSeries.forEach((qs) => qs.filter((q) => q.isError).forEach((q) => void q.refetch()));

  const columns: Record<ChapterColumn, BoardChapter[]> = {
    script: [],
    drawing: [],
    lettering: [],
    ready: [],
  };
  series.forEach((s, i) => {
    // Thiếu tiến độ hay số liệu duyệt thì không đoán được cột: chờ người dùng tải lại.
    if (perSeries.some((qs) => !qs[i]?.data)) return;
    for (const info of computeProducerChaptersList(
      chaptersOf(chapterQueries[i].data),
      progressQueries[i].data?.chapters,
      reviewQueries[i].data?.chapters,
    )) {
      const column = chapterColumnOf(info, now);
      if (column) columns[column].push({ seriesId: s.id, seriesTitle: s.title, info });
    }
  });
  const due = (c: BoardChapter) =>
    c.info.targetReleaseDate ? Date.parse(c.info.targetReleaseDate) : Number.POSITIVE_INFINITY;
  for (const list of Object.values(columns)) {
    list.sort(
      (a, b) =>
        (due(a) === due(b) ? 0 : due(a) - due(b)) ||
        a.seriesTitle.localeCompare(b.seriesTitle, lang) ||
        a.info.chapter.chapterNumber - b.info.chapter.chapterNumber,
    );
  }
  const total = Object.values(columns).reduce((n, list) => n + list.length, 0);

  const busy = aggregateWorkload(
    progressQueries.map((q) => q.data),
    membersQuery.data ?? [],
  ).filter((m) => m.open > 0);
  const roles = [...new Set(busy.flatMap((m) => m.roles))].filter((r) => r !== 'MEMBER');
  const roleLabel = (r: string) => t(`producerStudioOverview.dashboard.roles.${r}`, r);
  const shownMembers = role === 'all' ? busy : busy.filter((m) => m.roles.includes(role));

  const today = formatWorkDeadline(now, lang);

  return (
    <div className='flex min-w-0 flex-col gap-5 px-7 pt-5 pb-10' data-testid='chapter-board'>
      <PageHeader
        eyebrow={t('chapterBoard.eyebrow')}
        title={t('chapterBoard.title')}
        actions={<StudioBoardTabs workspaceId={workspaceId} value='chapters' />}
      />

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
          <div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-studio-line-card bg-studio-zone p-3'>
            <Select
              aria-label={t('taskBoard.filters.series')}
              data-testid='chapter-board-series'
              className='w-64'
              value={seriesId ?? ''}
              onChange={(e) =>
                setSearchParams(
                  (prev) => {
                    const next = new URLSearchParams(prev);
                    if (e.target.value) next.set('series', e.target.value);
                    else next.delete('series');
                    return next;
                  },
                  { replace: true },
                )
              }
            >
              <option value=''>{t('chapterBoard.allSeries', { count: allSeries.length })}</option>
              {allSeries.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
            <time dateTime={now.toISOString()} className='font-mono text-xs text-studio-ink-muted'>
              {today}
            </time>
          </div>

          {failed.length > 0 && (
            <Alert
              tone='danger'
              title={t('chapterBoard.loadError')}
              action={
                <Button size='sm' onClick={retryFailed}>
                  {t('common.retry')}
                </Button>
              }
            >
              {failed.map((s) => s.title).join(', ')}
            </Alert>
          )}

          {!isLoading && total === 0 && failed.length === 0 ? (
            <EmptyState icon={<Inbox />} title={t('chapterBoard.empty')} />
          ) : (
            <div className='grid grid-cols-2 items-start gap-3 lg:grid-cols-4'>
              {CHAPTER_COLUMNS.map((column) => {
                const list = columns[column];
                const open = expanded.has(column);
                return (
                  <section
                    key={column}
                    aria-label={t(`chapterBoard.columns.${column}`)}
                    data-testid={`chapter-column-${column}`}
                    className='flex min-w-0 flex-col gap-3 rounded-xl border border-studio-line-card bg-studio-zone p-3'
                  >
                    <h2 className='flex items-center justify-between gap-2 px-1 text-sm font-semibold text-studio-ink'>
                      {t(`chapterBoard.columns.${column}`)}
                      <CountChip>{list.length}</CountChip>
                    </h2>
                    {isLoading && list.length === 0 && (
                      <>
                        <Skeleton className='h-28 w-full rounded-xl' />
                        <Skeleton className='h-28 w-full rounded-xl' />
                      </>
                    )}
                    {(open ? list : list.slice(0, COLUMN_PREVIEW)).map((item) => (
                      <ChapterCard
                        key={item.info.chapter.id}
                        workspaceId={workspaceId}
                        item={item}
                        column={column}
                        now={now}
                      />
                    ))}
                    {!isLoading && list.length === 0 && (
                      <p className='px-1 text-xs text-studio-ink-muted'>
                        {t('chapterBoard.columnEmpty')}
                      </p>
                    )}
                    {list.length > COLUMN_PREVIEW && (
                      <Button
                        size='sm'
                        variant='ghost'
                        aria-expanded={open}
                        onClick={() =>
                          setExpanded((prev) => {
                            const next = new Set(prev);
                            if (open) next.delete(column);
                            else next.add(column);
                            return next;
                          })
                        }
                      >
                        {open
                          ? t('producerStudioOverview.series.showLess')
                          : t('chapterBoard.showMore', { count: list.length - COLUMN_PREVIEW })}
                      </Button>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          <Panel
            title={t('chapterBoard.load.title')}
            note={isLoading ? undefined : t('chapterBoard.load.note', { count: busy.length })}
            loading={isLoading}
            data-testid='chapter-board-load'
            actions={
              roles.length > 1 ? (
                <Select
                  aria-label={t('chapterBoard.load.role')}
                  className='h-8 w-40 py-0 text-xs'
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  <option value='all'>{t('chapterBoard.load.allRoles')}</option>
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
                </Select>
              ) : undefined
            }
          >
            {shownMembers.length === 0 ? (
              <p className='text-sm text-studio-ink-muted'>{t('chapterBoard.load.empty')}</p>
            ) : (
              <ul className='grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5'>
                {shownMembers.map((m) => (
                  <li key={m.userId}>
                    <Link
                      to={buildStudioBoardUrl(workspaceId, { assigneeId: m.userId })}
                      className='focus-ring block h-full rounded-lg border border-studio-line bg-studio-zone p-3 hover:bg-studio-hover'
                    >
                      <span className='flex items-baseline justify-between gap-2'>
                        <span className='truncate text-sm font-semibold text-studio-ink'>
                          {m.fullName}
                        </span>
                        <span className='shrink-0 text-xs text-studio-ink-muted'>
                          {m.roles
                            .filter((r) => r !== 'MEMBER')
                            .map(roleLabel)
                            .join(', ')}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'mt-1 block text-xs tabular-nums',
                          m.overdue > 0
                            ? 'font-semibold text-studio-danger'
                            : 'text-studio-ink-muted',
                        )}
                      >
                        {[
                          t('chapterBoard.load.open', { count: m.open }),
                          m.waitingReview > 0 &&
                            t('chapterBoard.load.waiting', { count: m.waitingReview }),
                          m.overdue > 0 && t('chapterBoard.load.overdue', { count: m.overdue }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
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
  // Đang xem ô việc mà xoá bộ lọc thì vẫn ở bảng ô việc, tới khi chọn "Theo chương".
  const [inTasks, setInTasks] = useState(wantsTasks);
  const showTasks = view === 'chapters' ? false : wantsTasks || inTasks;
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
    <ChapterBoard workspaceId={workspaceId} />
  );
};
