import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { RotateCw, AlertCircle, ChevronRight } from 'lucide-react';
import { Spinner } from '@/shared/ui/Spinner';
import { SeriesDto } from '@/services/series.service';
import { ChapterDto } from '@/services/chapter.service';
import { chapterStatusToPhase, type ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import {
  calculateTimelineWindow,
  getTimelinePercent,
  getTimelineBarBounds,
  isChapterOverdue,
  isChapterDueSoon,
  parseScheduleDate,
  getChapterStartDate,
  formatDayMonth,
} from '@/shared/lib/schedule';

export interface SeriesScheduleData {
  series: SeriesDto;
  chapters?: ChapterDto[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

export interface GanttTimelineProps {
  seriesData: SeriesScheduleData[];
  now?: Date;
  onSelectChapter?: (seriesId: string, chapter: ChapterDto, phase: ChapterProductionPhase) => void;
  getWaitText?: (chapter: ChapterDto, phase: ChapterProductionPhase) => string | undefined;
  className?: string;
  /** Gom các chương chưa có hạn của mỗi series thành một dòng thu gọn (bấm để mở). */
  collapseUndated?: boolean;
  /** Nội dung ở cột thời gian của chương chưa có hạn còn sửa được (PreProduction/InProduction). */
  renderUndatedAction?: (seriesId: string, chapter: ChapterDto) => React.ReactNode;
  /** Series cần mở dòng chương chưa có hạn; đổi giá trị thì mở thêm các series mới. */
  autoExpandUndated?: readonly string[];
  /** Tô đỏ thanh quá hạn và thêm mục chú giải "quá hạn". */
  highlightOverdue?: boolean;
  parseDeadline?: (value?: string | null) => Date | null;
  formatDeadline?: (value: string) => string;
  formatDayLabel?: (date: Date) => string;
}

const isChapterEditable = (chapter: ChapterDto) =>
  chapter.status === 'PreProduction' || chapter.status === 'InProduction';

export const GanttTimeline: React.FC<GanttTimelineProps> = ({
  seriesData,
  now = new Date(),
  onSelectChapter,
  getWaitText,
  className = '',
  collapseUndated = false,
  renderUndatedAction,
  autoExpandUndated,
  highlightOverdue = false,
  parseDeadline = parseScheduleDate,
  formatDeadline,
  formatDayLabel = formatDayMonth,
}) => {
  const { t } = useTranslation('workspace');
  const [expandedUndated, setExpandedUndated] = React.useState<ReadonlySet<string>>(
    () => new Set(autoExpandUndated),
  );
  const autoExpandKey = autoExpandUndated?.join('|') ?? '';
  const [lastAutoExpandKey, setLastAutoExpandKey] = React.useState(autoExpandKey);
  if (autoExpandKey !== lastAutoExpandKey) {
    setLastAutoExpandKey(autoExpandKey);
    if (autoExpandUndated?.length)
      setExpandedUndated((prev) => new Set([...prev, ...autoExpandUndated]));
  }
  const toggleUndated = (seriesId: string) =>
    setExpandedUndated((prev) => {
      const next = new Set(prev);
      if (next.has(seriesId)) next.delete(seriesId);
      else next.add(seriesId);
      return next;
    });
  const windowInfo = React.useMemo(() => calculateTimelineWindow(now), [now]);
  const todayPct = getTimelinePercent(windowInfo.today, windowInfo.start, windowInfo.windowDays);

  return (
    <div className={`w-full overflow-x-auto ${className}`} data-testid='gantt-timeline'>
      <div className='min-w-[700px] text-sm'>
        <div className='mb-2 grid grid-cols-[230px_1fr] border-b border-studio-line-soft pb-2 dark:border-stone-800'>
          <div className='pl-1 text-xs font-medium uppercase tracking-wider text-studio-ink-subtle'>
            {t('producer.schedule.colChapter', 'Chương')}
          </div>
          {/* Week dates on the first line, Today on the second, so they never overlap. */}
          <div className='relative h-11'>
            {windowInfo.weeks.map((weekDate, i) => {
              const pct = getTimelinePercent(weekDate, windowInfo.start, windowInfo.windowDays);
              return (
                <div
                  key={i}
                  className='absolute top-0 flex -translate-x-1/2 flex-col items-center'
                  style={{ left: `${pct}%` }}
                >
                  <span className='text-xs font-medium tabular-nums text-studio-ink-subtle dark:text-stone-400'>
                    {formatDayLabel(weekDate)}
                  </span>
                </div>
              );
            })}

            <div className='absolute top-5 z-20 -translate-x-1/2' style={{ left: `${todayPct}%` }}>
              <span className='shadow-2xs inline-block whitespace-nowrap rounded bg-studio-paper-pure px-1 text-xs font-bold text-[var(--studio-accent)] dark:bg-studio-paper-pure'>
                {t('producer.schedule.today', 'Hôm nay')}
              </span>
            </div>
          </div>
        </div>

        <div className='divide-y divide-studio-line-soft dark:divide-stone-800/60'>
          {seriesData.map(({ series, chapters = [], isLoading, isError, onRetry }) => {
            if (isLoading) {
              return (
                <div key={series.id} className='py-3'>
                  <div className='mb-2 text-xs font-bold uppercase tracking-wider text-studio-ink-subtle'>
                    {series.title}
                  </div>
                  <div className='flex items-center gap-2 py-2 pl-4 text-xs text-studio-ink-subtle'>
                    <Spinner size='xs' tone='muted' />
                    <span>{t('common.loading', 'Đang tải dữ liệu...')}</span>
                  </div>
                </div>
              );
            }

            if (isError) {
              return (
                <div key={series.id} className='py-3' data-testid={`series-error-${series.id}`}>
                  <div className='mb-2 text-xs font-bold uppercase tracking-wider text-studio-ink-subtle'>
                    {series.title}
                  </div>
                  <div className='flex items-center gap-2 py-2 pl-4 text-xs text-rose-600'>
                    <AlertCircle className='size-4 shrink-0' />
                    <span>{t('producer.schedule.seriesLoadError', 'Lỗi tải lịch chương')}</span>
                    {onRetry && (
                      <button
                        type='button'
                        onClick={onRetry}
                        className='ml-2 inline-flex cursor-pointer items-center gap-1 rounded bg-studio-hover px-2 py-1 text-xs font-medium text-studio-ink-muted transition-colors hover:bg-studio-track hover:text-studio-ink dark:bg-stone-800 dark:text-stone-300'
                      >
                        <RotateCw className='size-3' />
                        <span>{t('common.retry', 'Thử lại')}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            const unreleasedChapters = chapters.filter((c) => {
              const phase = chapterStatusToPhase(c.status);
              return phase !== 'published';
            });

            if (unreleasedChapters.length === 0) {
              return null;
            }

            const undatedCount = collapseUndated
              ? unreleasedChapters.filter((c) => !parseDeadline(c.targetReleaseDate)).length
              : 0;
            const hideUndated = undatedCount > 0 && !expandedUndated.has(series.id);
            const visibleChapters = hideUndated
              ? unreleasedChapters.filter((c) => parseDeadline(c.targetReleaseDate))
              : unreleasedChapters;

            return (
              <div key={series.id} className='py-3'>
                <div className='mb-1 pt-1 text-xs font-bold uppercase tracking-wider text-studio-ink-subtle dark:text-stone-400'>
                  {series.title}
                </div>

                <div className='space-y-1.5'>
                  {visibleChapters.map((chapter) => {
                    const phase = chapterStatusToPhase(chapter.status);
                    const token = phaseTokens[phase] || phaseTokens.preProduction;
                    const dueDate = parseDeadline(chapter.targetReleaseDate);
                    const startDate = getChapterStartDate(chapter, dueDate);
                    const overdue = isChapterOverdue(dueDate, now);
                    const dueSoon = isChapterDueSoon(dueDate, now);
                    const bounds = dueDate
                      ? getTimelineBarBounds(
                          startDate,
                          dueDate,
                          windowInfo.start,
                          windowInfo.windowDays,
                        )
                      : null;

                    const chapterShort = t(
                      'producer.schedule.chapterShort',
                      { number: chapter.chapterNumber },
                      `Ch.${chapter.chapterNumber}`,
                    );
                    const chapterTitleText = `${chapterShort} · ${chapter.title || t('common.untitled', 'Chưa đặt tên')}`;
                    const customWaitText = getWaitText?.(chapter, phase);
                    const waitSuffix = customWaitText
                      ? ` · ${customWaitText}`
                      : dueDate
                        ? ` · ${t(token.fullLabelKey, token.defaultFullLabel)}`
                        : '';
                    const dueLabel = dueDate
                      ? chapter.targetReleaseDate && formatDeadline
                        ? formatDeadline(chapter.targetReleaseDate)
                        : formatDayLabel(dueDate)
                      : '';
                    const tooltipText = dueDate
                      ? `${chapterTitleText}\n${formatDayLabel(startDate)} → ${dueLabel}${waitSuffix}`
                      : `${chapterTitleText} · ${t('producer.schedule.noDueDate', 'Chưa có hạn')}`;
                    const ariaLabel = dueDate
                      ? `${t(
                          'producer.schedule.barAria',
                          {
                            chapter: chapterShort,
                            start: formatDayLabel(startDate),
                            end: dueLabel,
                            phase: t(token.fullLabelKey, token.defaultFullLabel),
                          },
                          `${chapterShort}: ${formatDayLabel(startDate)} – ${dueLabel}`,
                        )}${customWaitText ? ` · ${customWaitText}` : ''}`
                      : `${chapterShort}: ${t('producer.schedule.noDueDate', 'Chưa có hạn')}`;

                    return (
                      <div
                        key={chapter.id}
                        className='group grid grid-cols-[230px_1fr] items-center rounded-lg transition-colors hover:bg-studio-paper-warm/70 dark:hover:bg-stone-800/40'
                      >
                        <button
                          type='button'
                          onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                          className='focus-ring flex cursor-pointer items-center gap-1.5 truncate rounded px-1 py-1.5 text-left'
                          title={chapterTitleText}
                        >
                          <span className='truncate text-xs font-semibold text-studio-ink transition-colors group-hover:text-[var(--studio-accent)] dark:text-stone-100'>
                            {chapterTitleText}
                          </span>

                          {overdue ? (
                            <span className='shrink-0 rounded-full border border-rose-200 bg-rose-50 px-1.5 py-px text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-400'>
                              {t('producer.schedule.overdue', 'Trễ')}
                            </span>
                          ) : dueSoon ? (
                            <span className='shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-px text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400'>
                              {t('producer.schedule.dueSoon', '≤ 7 ngày')}
                            </span>
                          ) : !dueDate ? (
                            <span className='shrink-0 rounded-full bg-studio-hover px-1.5 py-px text-xs font-normal text-studio-ink-subtle'>
                              {t('producer.schedule.noDueDateShort', 'Chưa có hạn')}
                            </span>
                          ) : null}
                        </button>

                        <div className='relative flex min-h-8 items-center'>
                          {windowInfo.weeks.map((weekDate, i) => {
                            const pct = getTimelinePercent(
                              weekDate,
                              windowInfo.start,
                              windowInfo.windowDays,
                            );
                            return (
                              <div
                                key={i}
                                className='pointer-events-none absolute bottom-0 top-0 w-px bg-studio-track/80 dark:bg-stone-800'
                                style={{ left: `${pct}%` }}
                              />
                            );
                          })}

                          <div
                            className='pointer-events-none absolute bottom-0 top-0 z-10 w-[2px] bg-[var(--studio-accent)]'
                            style={{ left: `${todayPct}%` }}
                          />

                          {bounds && (
                            <button
                              type='button'
                              onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                              className={`focus-ring z-5 absolute top-2 h-3.5 cursor-pointer rounded-sm transition-transform hover:scale-y-125 hover:shadow-xs ${
                                highlightOverdue && overdue
                                  ? 'bg-rose-500 hover:bg-rose-600'
                                  : phase === 'preProduction'
                                    ? 'bg-violet-500 hover:bg-violet-600'
                                    : phase === 'production'
                                      ? 'bg-blue-500 hover:bg-blue-600'
                                      : 'bg-emerald-500 hover:bg-emerald-600'
                              }`}
                              style={{
                                left: `${bounds.left}%`,
                                width: `${bounds.width}%`,
                              }}
                              title={tooltipText}
                              aria-label={ariaLabel}
                            />
                          )}
                          {!dueDate && renderUndatedAction && isChapterEditable(chapter) && (
                            <div className='relative z-20 pl-2'>
                              {renderUndatedAction(series.id, chapter)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {undatedCount > 0 && (
                    <button
                      type='button'
                      onClick={() => toggleUndated(series.id)}
                      aria-expanded={!hideUndated}
                      data-testid={`gantt-undated-toggle-${series.id}`}
                      className='focus-ring flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-1 py-1 text-left text-xs text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink'
                    >
                      <ChevronRight
                        className={`size-3.5 shrink-0 transition-transform ${hideUndated ? '' : 'rotate-90'}`}
                        aria-hidden='true'
                      />
                      {hideUndated
                        ? t('producer.schedule.undatedCollapsed', { count: undatedCount })
                        : t('producer.schedule.undatedHide')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className='mt-3 flex flex-wrap items-center gap-4 border-t border-studio-line-soft/80 pt-4 text-xs text-studio-ink-subtle dark:border-stone-800 dark:text-stone-400'>
          <span className='inline-flex items-center gap-1.5'>
            <span className='size-2.5 rounded-xs bg-violet-500' />
            <span>{t('dashboard.phase.preProduction', 'Tiền sản xuất')}</span>
          </span>
          <span className='inline-flex items-center gap-1.5'>
            <span className='size-2.5 rounded-xs bg-blue-500' />
            <span>{t('dashboard.phase.production', 'Sản xuất')}</span>
          </span>
          <span className='inline-flex items-center gap-1.5'>
            <span className='size-2.5 rounded-xs bg-emerald-500' />
            <span>{t('dashboard.phase.postProduction', 'Hậu kỳ')}</span>
          </span>
          {highlightOverdue && (
            <span className='inline-flex items-center gap-1.5'>
              <span className='size-2.5 rounded-xs bg-rose-500' />
              <span>{t('producer.schedule.overdueLegend')}</span>
            </span>
          )}
          <span className='inline-flex items-center gap-1.5'>
            <span className='h-[2px] w-3 bg-[var(--studio-accent)]' />
            <span>
              {t('producer.schedule.todayLegend', 'Hôm nay')} {formatDayLabel(windowInfo.today)}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
};
export default GanttTimeline;
