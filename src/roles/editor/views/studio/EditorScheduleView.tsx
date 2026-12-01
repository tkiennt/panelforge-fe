import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { buildEditorProductionUrl } from '@/app/routePaths';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { Panel, phaseTokens } from '@/shared/ui/dashboard';
import { formatDate } from '@/shared/ui/dashboard/format';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { filterEditorSeries, useEditorQueue } from '@/roles/editor/hooks';

const DAY = 24 * 60 * 60 * 1000;
const WEEKS = 6;

const startOfWeek = (d: Date) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (x.getDay() + 6) % 7;
  return new Date(x.getTime() - offset * DAY);
};

const toDate = (value?: string | null) => {
  if (!value) return null;
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? null : d;
};

export interface EditorScheduleViewProps {
  currentUserId?: string | null;
  workspaceRole?: string | null;
}

interface Row {
  chapter: ChapterDto;
  seriesId: string;
  seriesTitle: string;
  start: Date;
  due: Date;
}

/** E03 · Lịch hạn chỉ xem của Editor: Gantt 6 tuần, chỉ series mình là Editor, bấm mở chương. */
export const EditorScheduleView: React.FC<EditorScheduleViewProps> = ({
  currentUserId,
  workspaceRole,
}) => {
  const { t } = useTranslation();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const editorQueue = useEditorQueue(workspaceId, { currentUserId, workspaceRole });

  const seriesQuery = useQuery({
    queryKey: ['editor-studio-overview-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });
  const editorSeries = useMemo(
    () =>
      filterEditorSeries(
        seriesQuery.data ?? [],
        currentUserId ?? null,
        String(workspaceRole ?? ''),
        {
          currentUserId,
          workspaceRole,
        },
      ),
    [seriesQuery.data, currentUserId, workspaceRole],
  );
  const chapterQueries = useQueries({
    queries: editorSeries.map((s) => ({
      queryKey: ['series-chapters', s.id, 100],
      queryFn: () => chapterService.getChaptersBySeries(s.id, 1, 100),
      staleTime: 60 * 1000,
    })),
  });

  const today = useMemo(() => new Date(), []);
  const windowStart = useMemo(() => new Date(startOfWeek(today).getTime() - 7 * DAY), [today]);
  const windowEnd = useMemo(() => new Date(windowStart.getTime() + WEEKS * 7 * DAY), [windowStart]);
  const span = windowEnd.getTime() - windowStart.getTime();
  const pct = (d: Date) =>
    Math.min(100, Math.max(0, ((d.getTime() - windowStart.getTime()) / span) * 100));

  const groups = useMemo(
    () =>
      editorSeries.map((s, idx) => {
        const rows: Row[] = (chapterQueries[idx]?.data?.items ?? [])
          .filter((c) => chapterStatusToPhase(c.status) !== 'published')
          .flatMap((c) => {
            const due = toDate(c.targetReleaseDate);
            const start = toDate(c.createdAt);
            return due && start
              ? [{ chapter: c, seriesId: s.id, seriesTitle: s.title, start, due }]
              : [];
          })
          .sort((a, b) => a.due.getTime() - b.due.getTime());
        return { series: s, rows, query: chapterQueries[idx] };
      }),
    [editorSeries, chapterQueries],
  );

  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysLeft = (due: Date) => Math.ceil((due.getTime() - todayStart.getTime()) / DAY);
  const isOverdue = (due: Date) => due.getTime() < todayStart.getTime();

  const attention = groups
    .flatMap((g) => g.rows)
    .filter((r) => isOverdue(r.due) || daysLeft(r.due) <= 7)
    .sort((a, b) => a.due.getTime() - b.due.getTime());

  const editorStatus = (chapterId: string) => {
    const items = editorQueue.queue.filter((q) => q.chapterId === chapterId);
    if (items.length === 0) return t('production.schedule.nothingForYou', 'Không có mục chờ bạn');
    return t(
      'production.schedule.waitingForYou',
      { n: items.length },
      `${items.length} mục chờ bạn`,
    );
  };

  const weekStarts = Array.from(
    { length: WEEKS },
    (_, i) => new Date(windowStart.getTime() + i * 7 * DAY),
  );
  const todayPct = pct(today);
  const isLoading = seriesQuery.isLoading || chapterQueries.some((q) => q.isLoading);

  return (
    <div className='space-y-3.5 px-7 pb-10 pt-5 max-md:p-4' data-testid='editor-schedule'>
      <PageHeader
        title={t('production.schedule.title', 'Lịch hạn')}
        description={t('production.schedule.subtitle', 'Các chương đang làm · 6 tuần · chỉ xem')}
      />

      {seriesQuery.isError ? (
        <Alert
          tone='danger'
          title={t('production.schedule.loadError', 'Không tải được lịch hạn')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void seriesQuery.refetch()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        />
      ) : isLoading ? (
        <Skeleton className='h-64 w-full rounded-xl' />
      ) : (
        <>
          <Panel>
            <div className='overflow-x-auto'>
              <div className='min-w-[760px]'>
                <div className='grid grid-cols-[230px_1fr] border-b border-stone-200 pb-1 text-xs text-stone-500'>
                  <span />
                  <div className='relative h-5'>
                    {weekStarts.map((w, i) => (
                      <span key={i} className='absolute' style={{ left: `${(i / WEEKS) * 100}%` }}>
                        {formatDate(w)}
                      </span>
                    ))}
                  </div>
                </div>
                {groups.map((g) => (
                  <div key={g.series.id} className='mt-2'>
                    <div className='text-xs font-semibold uppercase tracking-[.06em] text-stone-500'>
                      {g.series.title}
                    </div>
                    {g.query?.isError ? (
                      <p className='py-1 text-xs text-rose-600'>
                        {t('production.schedule.chaptersError', 'Không tải được chương')}
                      </p>
                    ) : g.rows.length === 0 ? (
                      <p className='py-1 text-xs text-stone-400'>
                        {t('production.schedule.noRows', 'Chưa có chương có hạn')}
                      </p>
                    ) : (
                      g.rows.map((r) => {
                        const phase = chapterStatusToPhase(r.chapter.status);
                        const href = buildEditorProductionUrl(workspaceId, r.seriesId, {
                          chapterId: r.chapter.id,
                        });
                        const left = pct(r.start);
                        const width = Math.max(1.5, pct(r.due) - left);
                        const overdue = isOverdue(r.due);
                        const soon = !overdue && daysLeft(r.due) <= 7;
                        return (
                          <div
                            key={r.chapter.id}
                            className='grid grid-cols-[230px_1fr] items-center py-1'
                          >
                            <Link
                              to={href}
                              className='flex min-w-0 items-center gap-1.5 pr-2 text-xs text-stone-800 hover:underline'
                            >
                              <span className='truncate'>
                                {`Ch.${r.chapter.chapterNumber}${r.chapter.title ? ` · ${r.chapter.title}` : ''}`}
                              </span>
                              {overdue && (
                                <span className='shrink-0 rounded-full border border-rose-200 bg-rose-50 px-1.5 text-rose-700'>
                                  {t('production.schedule.overdue', 'Trễ')}
                                </span>
                              )}
                              {soon && (
                                <span className='shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 text-amber-800'>
                                  {t('production.schedule.soon', '≤ 7 ngày')}
                                </span>
                              )}
                            </Link>
                            <div className='relative h-5'>
                              <span
                                className='absolute inset-y-0 w-px bg-[var(--studio-accent)]'
                                style={{ left: `${todayPct}%` }}
                                aria-hidden='true'
                              />
                              <Link
                                to={href}
                                title={`${formatDate(r.start)} → ${formatDate(r.due)} · ${t(phaseTokens[phase].fullLabelKey, phaseTokens[phase].defaultFullLabel)}`}
                                className={cn('absolute top-1 h-3 rounded', phaseTokens[phase].dot)}
                                style={{ left: `${left}%`, width: `${width}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className='mt-3 flex flex-wrap items-center gap-3 text-xs text-stone-500'>
              {(['preProduction', 'production', 'postProduction'] as const).map((p) => (
                <span key={p} className='inline-flex items-center gap-1.5'>
                  <span className={cn('h-2.5 w-2.5 rounded-sm', phaseTokens[p].dot)} />
                  {t(phaseTokens[p].fullLabelKey, phaseTokens[p].defaultFullLabel)}
                </span>
              ))}
              <span className='inline-flex items-center gap-1.5'>
                <span className='h-2.5 w-px bg-[var(--studio-accent)]' />
                {t(
                  'production.schedule.today',
                  { date: formatDate(today) },
                  `Hôm nay ${formatDate(today)}`,
                )}
              </span>
            </div>
          </Panel>

          <Panel title={t('production.schedule.attention', 'Cần chú ý · trễ hoặc còn ≤ 7 ngày')}>
            {attention.length === 0 ? (
              <p className='py-4 text-center text-xs text-stone-400'>
                {t('production.schedule.noAttention', 'Không có chương nào sắp tới hạn')}
              </p>
            ) : (
              <ul className='divide-y divide-stone-100'>
                {attention.map((r) => {
                  const phase = chapterStatusToPhase(r.chapter.status);
                  const overdue = isOverdue(r.due);
                  return (
                    <li key={r.chapter.id} className='flex items-center gap-3 py-2 text-xs'>
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          overdue ? 'bg-rose-500' : 'bg-amber-500',
                        )}
                      />
                      <span className='min-w-0 flex-1'>
                        <span className='block font-semibold text-stone-900'>
                          {`${r.seriesTitle} · Ch.${r.chapter.chapterNumber}`}
                        </span>
                        <span className='block text-stone-500'>
                          {`${t(phaseTokens[phase].fullLabelKey, phaseTokens[phase].defaultFullLabel)} · ${editorStatus(r.chapter.id)}`}
                        </span>
                      </span>
                      <Link
                        to={buildEditorProductionUrl(workspaceId, r.seriesId, {
                          chapterId: r.chapter.id,
                        })}
                        className='rounded-lg border border-stone-200 px-2.5 py-1 font-medium text-stone-700 hover:bg-stone-50'
                      >
                        {overdue
                          ? t('production.schedule.overdue', 'Trễ')
                          : t(
                              'production.schedule.due',
                              { date: formatDate(r.due) },
                              `Hạn ${formatDate(r.due)}`,
                            )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
};

export default EditorScheduleView;
