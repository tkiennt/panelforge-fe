import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { Panel, phaseTokens } from '@/shared/ui/dashboard';
import { formatDate } from '@/shared/ui/dashboard/format';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { useLettererTodos } from '../hooks/useLettererTodos';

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

const isOverdueDate = (due: Date, todayStart: Date) => due.getTime() < todayStart.getTime();
const daysLeftDate = (due: Date, todayStart: Date) =>
  Math.ceil((due.getTime() - todayStart.getTime()) / DAY);

interface ScheduleRow {
  chapter: ChapterDto;
  seriesId: string;
  seriesTitle: string;
  start: Date;
  due: Date;
}

export const LettererScheduleView: React.FC = () => {
  const { t } = useTranslation('workspace');
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const lettererTodos = useLettererTodos(workspaceId);

  const seriesQuery = useQuery({
    queryKey: ['workspace-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  // Chỉ lấy series mà Letterer có việc hoặc là thành viên
  const relevantSeries = useMemo(() => {
    const list = seriesQuery.data ?? [];
    const matched = list.filter((s) => lettererTodos.seriesIdsWithWork.has(s.id));
    return matched.length > 0 ? matched : list.slice(0, 6);
  }, [seriesQuery.data, lettererTodos.seriesIdsWithWork]);

  const chapterQueries = useQueries({
    queries: relevantSeries.map((s) => ({
      queryKey: ['series-chapters', s.id, 100],
      queryFn: () => chapterService.getChaptersBySeries(s.id, 1, 100),
      staleTime: 60 * 1000,
      enabled: Boolean(s.id),
    })),
  });

  // Set các chapterId mà letterer có việc
  const lettererChapterIds = useMemo(() => {
    const ids = new Set<string>();
    for (const lot of lettererTodos.lots) {
      if (lot.chapterId) ids.add(lot.chapterId);
    }
    for (const ed of lettererTodos.editionTasks) {
      if (ed.chapterId) ids.add(ed.chapterId);
    }
    return ids;
  }, [lettererTodos.lots, lettererTodos.editionTasks]);

  const today = useMemo(() => new Date(), []);
  const todayStart = useMemo(
    () => new Date(today.getFullYear(), today.getMonth(), today.getDate()),
    [today],
  );
  const windowStart = useMemo(() => new Date(startOfWeek(today).getTime() - 7 * DAY), [today]);
  const windowEnd = useMemo(() => new Date(windowStart.getTime() + WEEKS * 7 * DAY), [windowStart]);
  const span = windowEnd.getTime() - windowStart.getTime();
  const pct = (d: Date) =>
    Math.min(100, Math.max(0, ((d.getTime() - windowStart.getTime()) / span) * 100));

  // Nhóm chapters theo series
  const groups = useMemo(
    () =>
      relevantSeries.map((s, idx) => {
        const allChapters = chapterQueries[idx]?.data?.items ?? [];
        const rows: ScheduleRow[] = allChapters
          .filter(
            (c) =>
              chapterStatusToPhase(c.status) !== 'published' &&
              (lettererChapterIds.size === 0 || lettererChapterIds.has(c.id)),
          )
          .flatMap((c) => {
            const due = toDate(c.targetReleaseDate);
            const start = toDate(c.createdAt) || new Date();
            return due ? [{ chapter: c, seriesId: s.id, seriesTitle: s.title, start, due }] : [];
          })
          .sort((a, b) => a.due.getTime() - b.due.getTime());

        return { series: s, rows, query: chapterQueries[idx] };
      }),
    [relevantSeries, chapterQueries, lettererChapterIds],
  );

  // Danh sách cần chú ý (quá hạn hoặc <= 7 ngày)
  const attention = useMemo(
    () =>
      groups
        .flatMap((g) => g.rows)
        .filter((r) => isOverdueDate(r.due, todayStart) || daysLeftDate(r.due, todayStart) <= 7)
        .sort((a, b) => a.due.getTime() - b.due.getTime()),
    [groups, todayStart],
  );

  /**
   * Tính waitText cho Letterer trong chapter: "<o> trang đặt chữ được · <f> cần sửa"
   */
  const getLettererWaitText = (chapterId: string) => {
    const chapterLots = lettererTodos.lots.filter((l) => l.chapterId === chapterId);
    let ready = 0;
    let rework = 0;

    for (const lot of chapterLots) {
      for (const t of lot.tasks || []) {
        const st = String(t.status);
        if (st === 'ReworkRequired' || st === 'ChangesRequested') {
          rework++;
        } else if (t.isStartable || st === 'Ready' || st === 'InProgress') {
          ready++;
        }
      }
    }

    return t('letterer.schedule.waitText', {
      ready,
      rework,
      defaultValue: `${ready} trang đặt chữ được · ${rework} cần sửa`,
    });
  };

  const weekStarts = Array.from(
    { length: WEEKS },
    (_, i) => new Date(windowStart.getTime() + i * 7 * DAY),
  );
  const todayPct = pct(today);
  const isLoading =
    seriesQuery.isLoading || lettererTodos.isLoading || chapterQueries.some((q) => q.isLoading);

  return (
    <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4' data-testid='letterer-schedule'>
      <PageHeader
        title={t('letterer.schedule.title', 'Lịch hạn')}
        description={t('letterer.schedule.subtitle', 'Các chương đang làm · 6 tuần · chỉ xem')}
      />

      {seriesQuery.isError ? (
        <Alert
          tone='danger'
          title={t('letterer.schedule.loadError', 'Không tải được lịch hạn')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                void seriesQuery.refetch();
                void lettererTodos.refetch();
              }}
            >
              {t('common.retry', 'Thử lại')}
            </Button>
          }
        />
      ) : isLoading ? (
        <Skeleton className='h-64 w-full rounded-xl' />
      ) : (
        <>
          {/* Gantt Timeline */}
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
                  <div key={g.series.id} className='mt-3'>
                    <div className='text-xs font-semibold uppercase tracking-[.06em] text-stone-500'>
                      {g.series.title}
                    </div>

                    {g.query?.isError ? (
                      <p className='py-1 text-xs text-rose-600'>
                        {t('letterer.schedule.chaptersError', 'Không tải được chương')}
                      </p>
                    ) : g.rows.length === 0 ? (
                      <p className='py-1 text-xs text-stone-400'>
                        {t('letterer.schedule.noRows', 'Chưa có chương có hạn')}
                      </p>
                    ) : (
                      g.rows.map((r) => {
                        const phase = chapterStatusToPhase(r.chapter.status);
                        const href = `/workspaces/${workspaceId}/series/${r.seriesId}/production?chapter=${r.chapter.id}`;
                        const left = pct(r.start);
                        const width = Math.max(1.5, pct(r.due) - left);
                        const overdue = isOverdueDate(r.due, todayStart);
                        const soon = !overdue && daysLeftDate(r.due, todayStart) <= 7;
                        const waitInfo = getLettererWaitText(r.chapter.id);

                        return (
                          <div
                            key={r.chapter.id}
                            className='grid grid-cols-[230px_1fr] items-center py-1.5'
                          >
                            <Link
                              to={href}
                              className='flex min-w-0 items-center gap-1.5 pr-2 text-xs text-stone-800 hover:underline'
                            >
                              <span className='truncate font-medium'>
                                {`Ch.${r.chapter.chapterNumber}${r.chapter.title ? ` · ${r.chapter.title}` : ''}`}
                              </span>
                              {overdue && (
                                <span className='shrink-0 rounded-full border border-rose-200 bg-rose-50 px-1.5 text-[11px] font-semibold text-rose-700'>
                                  {t('letterer.schedule.overdue', 'Trễ')}
                                </span>
                              )}
                              {soon && (
                                <span className='shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 text-[11px] font-semibold text-amber-800'>
                                  {t('letterer.schedule.soon', '≤ 7 ngày')}
                                </span>
                              )}
                            </Link>
                            <div className='relative h-6'>
                              <span
                                className='absolute inset-y-0 w-px bg-[var(--studio-accent)] z-10'
                                style={{ left: `${todayPct}%` }}
                                aria-hidden='true'
                              />
                              <Link
                                to={href}
                                title={`${formatDate(r.start)} → ${formatDate(r.due)} · ${waitInfo}`}
                                className={cn(
                                  'absolute top-1.5 h-3 rounded transition-opacity hover:opacity-80',
                                  phaseTokens[phase].dot,
                                )}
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

            <div className='mt-4 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3 text-xs text-stone-500'>
              {(['preProduction', 'production', 'postProduction'] as const).map((p) => (
                <span key={p} className='inline-flex items-center gap-1.5'>
                  <span className={cn('size-2.5 rounded-sm', phaseTokens[p].dot)} />
                  {t(phaseTokens[p].fullLabelKey, phaseTokens[p].defaultFullLabel)}
                </span>
              ))}
              <span className='inline-flex items-center gap-1.5'>
                <span className='h-2.5 w-px bg-[var(--studio-accent)]' />
                {t(
                  'letterer.schedule.today',
                  { date: formatDate(today) },
                  `Hôm nay ${formatDate(today)}`,
                )}
              </span>
            </div>
          </Panel>

          {/* Panel Cần chú ý */}
          <Panel title={t('letterer.schedule.attentionTitle', 'Cần chú ý · trễ hoặc còn ≤ 7 ngày')}>
            {attention.length === 0 ? (
              <p className='py-4 text-center text-xs text-stone-400'>
                {t('letterer.schedule.noAttention', 'Không có chương nào sắp tới hạn')}
              </p>
            ) : (
              <ul className='divide-y divide-stone-100'>
                {attention.map((r) => {
                  const overdue = isOverdueDate(r.due, todayStart);
                  const waitInfo = getLettererWaitText(r.chapter.id);
                  const targetUrl = `/workspaces/${workspaceId}/series/${r.seriesId}/production?chapter=${r.chapter.id}`;

                  return (
                    <li key={r.chapter.id} className='flex items-center gap-3 py-2.5 text-xs'>
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          overdue ? 'bg-rose-500' : 'bg-amber-500',
                        )}
                      />
                      <span className='min-w-0 flex-1'>
                        <span className='block font-semibold text-stone-900'>
                          {`${r.seriesTitle} · Ch.${r.chapter.chapterNumber}`}
                        </span>
                        <span className='block text-stone-500'>{waitInfo}</span>
                      </span>
                      <Link
                        to={targetUrl}
                        className='rounded-lg border border-stone-200 px-2.5 py-1 font-medium text-stone-700 hover:bg-stone-50'
                      >
                        {overdue
                          ? t('letterer.schedule.overdue', 'Trễ')
                          : t(
                              'letterer.schedule.due',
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

export default LettererScheduleView;
