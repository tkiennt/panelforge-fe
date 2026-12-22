import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Calendar, CalendarX, ChevronLeft, ChevronRight } from 'lucide-react';
import { SeriesDto } from '@/services/series.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { Badge, Skeleton } from '@/shared/ui';

export interface StudioScheduleTabProps {
  seriesList: SeriesDto[];
  workspaceId?: string;
  isProducer: boolean;
  /** Đặt trong trang Lịch (đã có tiêu đề riêng): bỏ tiêu đề, đưa tóm tắt lên hàng công cụ. */
  embedded?: boolean;
}

interface ScheduledChapter {
  chapter: ChapterDto;
  series: SeriesDto;
  /** Ngày dự kiến (giờ địa phương, 00:00) hoặc null nếu chưa đặt lịch. */
  date: Date | null;
}

const WEEKS_SHOWN = 4;
const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" → Date theo giờ địa phương (tránh lệch ngày do UTC). */
const parseLocalDate = (value?: string | null): Date | null => {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Tuần bắt đầu từ thứ Hai. */
const startOfWeek = (d: Date) => {
  const day = startOfDay(d);
  const offset = (day.getDay() + 6) % 7;
  return new Date(day.getTime() - offset * DAY_MS);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const StudioScheduleTab: React.FC<StudioScheduleTabProps> = ({
  seriesList,
  workspaceId,
  embedded = false,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [items, setItems] = React.useState<ScheduledChapter[]>([]);
  const [loading, setLoading] = React.useState(() => seriesList.length > 0);
  const [failedSeries, setFailedSeries] = React.useState<string[]>([]);
  const [seriesFilter, setSeriesFilter] = React.useState('ALL');
  // Mốc "hôm nay" cố định cho một lần mount, để render thuần.
  const [today] = React.useState(() => startOfDay(new Date()));
  const [anchor, setAnchor] = React.useState(() => startOfWeek(new Date()));

  const seriesKey = seriesList.map((s) => s.id).join(',');
  React.useEffect(() => {
    if (seriesList.length === 0) return;
    let cancelled = false;
    setLoading(true);
    Promise.allSettled(
      seriesList.map((s) => chapterService.getChaptersBySeries(s.id, 1, 200)),
    ).then((results) => {
      if (cancelled) return;
      const next: ScheduledChapter[] = [];
      const failed: string[] = [];
      results.forEach((res, i) => {
        const series = seriesList[i];
        if (res.status === 'fulfilled') {
          for (const chapter of res.value?.items ?? []) {
            next.push({ chapter, series, date: parseLocalDate(chapter.targetReleaseDate) });
          }
        } else {
          failed.push(series.title);
        }
      });
      setItems(next);
      setFailedSeries(failed);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesKey]);

  const visible = React.useMemo(
    () => (seriesFilter === 'ALL' ? items : items.filter((i) => i.series.id === seriesFilter)),
    [items, seriesFilter],
  );

  const isReleased = (c: ChapterDto) => c.status === 'HandedOffAndPublished';
  const overdue = visible.filter((i) => i.date && i.date < today && !isReleased(i.chapter));
  const unscheduled = visible.filter((i) => !i.date);
  const thisWeekStart = startOfWeek(today);
  const thisWeekCount = visible.filter(
    (i) => i.date && i.date >= thisWeekStart && i.date < addDays(thisWeekStart, 7),
  ).length;

  const weeks = Array.from({ length: WEEKS_SHOWN }, (_, w) => {
    const from = addDays(anchor, w * 7);
    const to = addDays(from, 6);
    const chapters = visible
      .filter((i) => i.date && i.date >= from && i.date <= to)
      .sort((a, b) => a.date!.getTime() - b.date!.getTime());
    return { from, to, chapters, isCurrent: from.getTime() === thisWeekStart.getTime() };
  });

  const dayMonth = (d: Date) =>
    new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(d);
  const weekdayDay = (d: Date) =>
    new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'numeric' }).format(d);
  const rangeEnd = addDays(anchor, WEEKS_SHOWN * 7 - 1);

  const openChapter = (i: ScheduledChapter) => {
    if (!workspaceId) return;
    navigate(
      buildChapterProductionUrl(workspaceId, i.series.id, {
        chapterId: i.chapter.id,
        tab: 'postproduction',
      }),
    );
  };

  const renderSummary = () => (
    <>
      {overdue.length > 0 && (
        <span className='inline-flex items-center gap-1.5 rounded-full border border-studio-danger/30 bg-studio-danger-soft px-2.5 py-1 font-semibold text-studio-danger'>
          <AlertTriangle className='size-3.5' aria-hidden='true' />
          {t('members.schedule.summaryOverdue', { count: overdue.length })}
        </span>
      )}
      <span className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2.5 py-1 text-studio-ink-muted'>
        {t('members.schedule.summaryThisWeek', { count: thisWeekCount })}
      </span>
      <span className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-2.5 py-1 text-studio-ink-muted'>
        {t('members.schedule.summaryUnscheduled', { count: unscheduled.length })}
      </span>
    </>
  );

  const renderChapter = (item: ScheduledChapter, showDate = true, showSeries = true) => {
    const { chapter, series, date } = item;
    const late = !!date && date < today && !isReleased(chapter);
    const status = chapter.status ?? 'PreProduction';
    const statusLabel = t(`members.schedule.status.${status}`, status);
    return (
      <button
        key={chapter.id}
        type='button'
        onClick={() => openChapter(item)}
        aria-label={t(
          late ? 'members.schedule.openChapterLateAria' : 'members.schedule.openChapterAria',
          {
            series: series.title,
            number: chapter.chapterNumber,
          },
        )}
        title={chapter.title ? `${statusLabel} · ${chapter.title}` : statusLabel}
        className={`focus-ring inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-studio cursor-pointer ${
          late
            ? 'border-studio-danger/30 bg-studio-danger-soft text-studio-danger hover:border-studio-danger/30'
            : 'border-studio-line-soft/80 bg-studio-paper-pure text-studio-ink-muted hover:border-head-line'
        }`}
      >
        <span
          className={`size-2 shrink-0 rounded-full ${STATUS_DOT[status] ?? STATUS_DOT.PreProduction}`}
          aria-hidden='true'
        />
        {showSeries && (
          <span className='truncate font-semibold text-accent-dark'>{series.title}</span>
        )}
        <span className='shrink-0 font-semibold tabular-nums'>
          {t('members.schedule.chapterLabel', { number: chapter.chapterNumber })}
        </span>
        {showDate && date && (
          <span
            className={`shrink-0 tabular-nums ${late ? 'font-semibold text-studio-danger' : 'text-studio-ink-subtle'}`}
          >
            {weekdayDay(date)}
          </span>
        )}
        {late && <AlertTriangle className='size-3.5 shrink-0' aria-hidden='true' />}
      </button>
    );
  };

  if (seriesList.length === 0) {
    return (
      <div className='bg-studio-paper-pure border border-studio-line-soft/80 rounded-xl p-6 text-center space-y-2'>
        <Calendar className='size-5 text-accent-dark mx-auto' aria-hidden='true' />
        <h3 className='text-sm font-bold text-studio-ink'>{t('members.schedule.empty')}</h3>
        <p className='text-xs text-studio-ink-muted max-w-md mx-auto'>
          {t('members.schedule.emptyDesc')}
        </p>
      </div>
    );
  }

  const unscheduledBySeries = seriesList
    .map((series) => ({
      series,
      items: unscheduled
        .filter((i) => i.series.id === series.id)
        .sort((a, b) => a.chapter.chapterNumber - b.chapter.chapterNumber),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div
      role='tabpanel'
      id='tabpanel-schedule'
      aria-labelledby='tab-schedule'
      className='flex flex-col gap-3'
    >
      <div className='flex flex-wrap items-center justify-between gap-3'>
        {embedded ? (
          !loading && (
            <div className='flex flex-wrap items-center gap-2 text-xs'>{renderSummary()}</div>
          )
        ) : (
          <div>
            <h2 className='font-serif text-xl font-bold text-studio-ink'>
              {t('members.schedule.title')}
            </h2>
            <p className='mt-0.5 text-xs text-studio-ink-muted'>{t('members.schedule.subtitle')}</p>
          </div>
        )}
        <div className='flex flex-wrap items-center gap-2'>
          {seriesList.length > 1 && (
            <select
              value={seriesFilter}
              onChange={(e) => setSeriesFilter(e.target.value)}
              aria-label={t('members.schedule.seriesFilterLabel')}
              className='focus-ring min-h-9 cursor-pointer rounded-lg border border-studio-line-soft bg-studio-paper-pure py-1.5 pl-3 pr-8 text-xs font-medium text-studio-ink-muted shadow-2xs'
            >
              <option value='ALL'>{t('members.schedule.allSeries')}</option>
              {seriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}
          <div className='inline-flex items-center rounded-lg border border-studio-line-soft bg-studio-paper-pure shadow-2xs'>
            <button
              type='button'
              onClick={() => setAnchor((a) => addDays(a, -7 * WEEKS_SHOWN))}
              aria-label={t('members.schedule.prevWeeks')}
              title={t('members.schedule.prevWeeks')}
              className='focus-ring grid size-9 place-items-center rounded-l-lg text-studio-ink-muted hover:bg-studio-hover cursor-pointer'
            >
              <ChevronLeft className='size-4' aria-hidden='true' />
            </button>
            <span className='border-x border-studio-line-soft px-3 text-xs font-semibold tabular-nums text-studio-ink-muted'>
              {dayMonth(anchor)} – {dayMonth(rangeEnd)}
            </span>
            <button
              type='button'
              onClick={() => setAnchor((a) => addDays(a, 7 * WEEKS_SHOWN))}
              aria-label={t('members.schedule.nextWeeks')}
              title={t('members.schedule.nextWeeks')}
              className='focus-ring grid size-9 place-items-center rounded-r-lg text-studio-ink-muted hover:bg-studio-hover cursor-pointer'
            >
              <ChevronRight className='size-4' aria-hidden='true' />
            </button>
          </div>
          <button
            type='button'
            onClick={() => setAnchor(startOfWeek(today))}
            disabled={anchor.getTime() === thisWeekStart.getTime()}
            className='focus-ring min-h-9 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink-muted shadow-2xs hover:bg-studio-hover disabled:opacity-50 cursor-pointer'
          >
            {t('members.schedule.todayBtn')}
          </button>
        </div>
      </div>

      {!embedded && !loading && (
        <div className='flex flex-wrap items-center gap-2 text-xs'>{renderSummary()}</div>
      )}

      {failedSeries.length > 0 && (
        <div
          role='alert'
          className='rounded-lg border border-studio-warning-line bg-studio-warning-soft px-3 py-2 text-xs text-studio-warning'
        >
          {failedSeries.map((name) => (
            <div key={name}>{t('members.schedule.loadError', { series: name })}</div>
          ))}
        </div>
      )}

      <ol
        className='divide-y divide-studio-line-soft rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure'
        aria-busy={loading}
      >
        {weeks.map((week) => {
          const range = `${dayMonth(week.from)} – ${dayMonth(week.to)}`;
          const isEmpty = !loading && week.chapters.length === 0;
          return (
            <li
              key={week.from.toISOString()}
              aria-label={range}
              className={`grid grid-cols-[8.5rem_1fr] items-center gap-3 px-3 ${
                isEmpty ? 'py-1.5' : 'py-2.5'
              } ${week.isCurrent ? 'bg-accent-soft/60' : ''}`}
            >
              <span className='flex items-center gap-1.5'>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    week.isCurrent
                      ? 'text-accent-dark'
                      : isEmpty
                        ? 'text-studio-ink-subtle'
                        : 'text-studio-ink-muted'
                  }`}
                >
                  {range}
                </span>
                {week.isCurrent && (
                  <Badge tone='brand' appearance='solid' size='sm'>
                    {t('members.schedule.thisWeek')}
                  </Badge>
                )}
              </span>
              {loading ? (
                <span className='inline-flex items-center'>
                  <Skeleton width={192} height={24} className='rounded-full' />
                  <span className='sr-only'>{t('members.schedule.loading')}</span>
                </span>
              ) : isEmpty ? (
                <span className='text-xs text-studio-ink-subtle'>
                  {t('members.schedule.noChaptersInWeek')}
                </span>
              ) : (
                <div className='flex flex-wrap gap-1.5'>
                  {week.chapters.map((item) => renderChapter(item))}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!loading && unscheduledBySeries.length > 0 && (
        <section
          className='rounded-xl border border-dashed border-studio-line bg-studio-paper-pure/60 px-3 py-2.5'
          aria-labelledby='schedule-unscheduled-heading'
        >
          <h3
            id='schedule-unscheduled-heading'
            className='flex items-center gap-1.5 text-xs font-semibold text-studio-ink'
          >
            <CalendarX className='size-3.5 shrink-0 text-studio-ink-subtle' aria-hidden='true' />
            {t('members.schedule.unscheduled')}
            <span className='font-normal text-studio-ink-subtle tabular-nums'>
              ({unscheduled.length})
            </span>
          </h3>
          <ul className='mt-2 space-y-1.5'>
            {unscheduledBySeries.map(({ series, items: seriesItems }) => (
              <li key={series.id} className='flex flex-wrap items-center gap-1.5'>
                <span className='mr-1 text-xs font-semibold text-accent-dark'>{series.title}</span>
                {seriesItems.map((item) => renderChapter(item, false, false))}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

const STATUS_DOT: Record<string, string> = {
  PreProduction: 'bg-violet-500',
  InProduction: 'bg-studio-info',
  ChapterApproved: 'bg-studio-success',
  HandedOffAndPublished: 'bg-studio-ink-faint',
};
