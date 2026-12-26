import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { RotateCw, AlertCircle, ChevronRight } from 'lucide-react';
import { Spinner } from '@/shared/ui/Spinner';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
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
import { Pressable } from '@/shared/ui/Pressable';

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

const BAR_FILL: Record<'preProduction' | 'production' | 'postProduction' | 'published', string> = {
  preProduction: 'bg-studio-line-control hover:opacity-85',
  production: 'bg-studio-accent hover:opacity-90',
  postProduction: 'bg-studio-ink hover:opacity-85',
  published: 'bg-studio-ink',
};

const LEGEND_SWATCH: Record<'preProduction' | 'production' | 'postProduction', string> = {
  preProduction: 'bg-studio-line-control',
  production: 'bg-studio-accent',
  postProduction: 'bg-studio-ink',
};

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

  const hasLoadingOrError = seriesData.some((s) => s.isLoading || s.isError);
  const presentPhases = new Set<'preProduction' | 'production' | 'postProduction'>();
  let hasOverdueBar = false;
  let hasBars = false;

  for (const { chapters = [], isLoading, isError } of seriesData) {
    if (isLoading || isError) continue;
    for (const chapter of chapters) {
      const phase = chapterStatusToPhase(chapter.status);
      if (phase === 'published') continue;
      const dueDate = parseDeadline(chapter.targetReleaseDate);
      if (!dueDate) continue;
      const startDate = getChapterStartDate(chapter, dueDate);
      const bounds = getTimelineBarBounds(
        startDate,
        dueDate,
        windowInfo.start,
        windowInfo.windowDays,
      );
      if (!bounds) continue;
      hasBars = true;
      if (highlightOverdue && isChapterOverdue(dueDate, now)) {
        hasOverdueBar = true;
      } else if (
        phase === 'preProduction' ||
        phase === 'production' ||
        phase === 'postProduction'
      ) {
        presentPhases.add(phase);
      }
    }
  }

  // Không có thanh hạn nào và không còn tải/lỗi: chỉ hiện danh sách phẳng các chương chưa có hạn.
  if (!hasBars && !hasLoadingOrError) {
    const groups = seriesData
      .map(({ series, chapters = [] }) => ({
        series,
        unreleased: chapters.filter((c) => chapterStatusToPhase(c.status) !== 'published'),
      }))
      .filter((g) => g.unreleased.length > 0);

    if (groups.length === 0) return null;

    return (
      <div
        className={cn('w-full divide-y divide-studio-line-soft', className)}
        data-testid='gantt-timeline'
      >
        {groups.map(({ series, unreleased }) => (
          <section key={series.id} className='py-3 first:pt-1 last:pb-1'>
            <h4 className='px-5 pb-1.5 text-xs font-bold uppercase text-studio-ink-muted'>
              {series.title}
            </h4>
            <ul className='divide-y divide-studio-line-soft'>
              {unreleased.map((chapter) => {
                const phase = chapterStatusToPhase(chapter.status);
                const chapterShort = t(
                  'producer.schedule.chapterShort',
                  { number: chapter.chapterNumber },
                  `Ch.${chapter.chapterNumber}`,
                );
                const chapterTitleText = `${chapterShort} · ${chapter.title || t('common.untitled', 'Chưa đặt tên')}`;
                return (
                  <li
                    key={chapter.id}
                    className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 max-sm:[&>button]:basis-full py-2.5 hover:bg-studio-hover'
                  >
                    <Pressable
                      type='button'
                      onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                      className='focus-ring flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 text-left'
                      title={chapterTitleText}
                    >
                      <span className='min-w-0 truncate text-sm font-semibold text-studio-ink'>
                        {chapterTitleText}
                      </span>
                      <PhasePill chapterStatus={chapter.status} variant='short' />
                    </Pressable>
                    {renderUndatedAction && isChapterEditable(chapter) && (
                      <div className='shrink-0'>{renderUndatedAction(series.id, chapter)}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className={`w-full overflow-x-auto ${className}`} data-testid='gantt-timeline'>
      <div className='min-w-[700px] text-sm'>
        <div className='mb-2 grid grid-cols-[230px_1fr] border-b border-studio-line-soft pb-2'>
          <div className='pl-1 text-xs font-semibold uppercase text-studio-ink-muted'>
            {t('producer.schedule.colChapter', 'Chương')}
          </div>
          <div className='relative h-11'>
            {windowInfo.weeks.map((weekDate, i) => {
              const pct = getTimelinePercent(weekDate, windowInfo.start, windowInfo.windowDays);
              return (
                <div
                  key={i}
                  className='absolute top-0 flex -translate-x-1/2 flex-col items-center'
                  style={{ left: `${pct}%` }}
                >
                  <span className='text-xs font-medium tabular-nums text-studio-ink-muted'>
                    {formatDayLabel(weekDate)}
                  </span>
                </div>
              );
            })}

            <div className='absolute top-5 z-20 -translate-x-1/2' style={{ left: `${todayPct}%` }}>
              <span className='inline-block whitespace-nowrap bg-studio-paper-pure px-1 text-xs font-bold text-studio-accent-text'>
                {t('producer.schedule.today', 'Hôm nay')}
              </span>
            </div>
          </div>
        </div>

        <div className='divide-y divide-studio-line-soft'>
          {seriesData.map(({ series, chapters = [], isLoading, isError, onRetry }) => {
            if (isLoading) {
              return (
                <div key={series.id} className='py-3'>
                  <div className='mb-2 text-xs font-bold uppercase text-studio-ink-muted'>
                    {series.title}
                  </div>
                  <div className='flex items-center gap-2 py-2 pl-4 text-xs text-studio-ink-muted'>
                    <Spinner size='xs' tone='muted' />
                    <span>{t('common.loading', 'Đang tải dữ liệu...')}</span>
                  </div>
                </div>
              );
            }

            if (isError) {
              return (
                <div key={series.id} className='py-3' data-testid={`series-error-${series.id}`}>
                  <div className='mb-2 text-xs font-bold uppercase text-studio-ink-muted'>
                    {series.title}
                  </div>
                  <div className='flex items-center gap-2 py-2 pl-4 text-xs text-studio-danger'>
                    <AlertCircle className='size-4 shrink-0' />
                    <span>{t('producer.schedule.seriesLoadError', 'Lỗi tải lịch chương')}</span>
                    {onRetry && (
                      <Pressable
                        type='button'
                        onClick={onRetry}
                        className='focus-ring ml-2 inline-flex min-h-10 cursor-pointer items-center gap-1 border border-studio-line bg-studio-paper-pure px-2 py-1 text-xs font-medium text-studio-ink hover:bg-studio-hover'
                      >
                        <RotateCw className='size-3' />
                        <span>{t('common.retry', 'Thử lại')}</span>
                      </Pressable>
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
                <div className='mb-1 pt-1 text-xs font-bold uppercase text-studio-ink-muted'>
                  {series.title}
                </div>

                <div className='space-y-1'>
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
                        className='group grid grid-cols-[230px_1fr] items-center hover:bg-studio-hover'
                      >
                        <Pressable
                          type='button'
                          onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                          className='focus-ring flex cursor-pointer items-center gap-1.5 truncate px-1 py-1.5 text-left'
                          title={chapterTitleText}
                        >
                          <span className='truncate text-xs font-semibold text-studio-ink group-hover:underline'>
                            {chapterTitleText}
                          </span>

                          {overdue ? (
                            <span className='shrink-0 text-xs font-semibold text-studio-danger'>
                              {t('producer.schedule.overdue', 'Trễ')}
                            </span>
                          ) : dueSoon ? (
                            <span className='shrink-0 text-xs font-semibold text-studio-accent-text'>
                              {t('producer.schedule.dueSoon', '≤ 7 ngày')}
                            </span>
                          ) : !dueDate ? (
                            <span className='shrink-0 text-xs text-studio-ink-subtle'>
                              {t('producer.schedule.noDueDateShort', 'Chưa có hạn')}
                            </span>
                          ) : null}
                        </Pressable>

                        <div className='relative flex min-h-10 items-center'>
                          {windowInfo.weeks.map((weekDate, i) => {
                            const pct = getTimelinePercent(
                              weekDate,
                              windowInfo.start,
                              windowInfo.windowDays,
                            );
                            return (
                              <div
                                key={i}
                                className='pointer-events-none absolute bottom-0 top-0 w-px bg-studio-line-soft'
                                style={{ left: `${pct}%` }}
                              />
                            );
                          })}

                          <div
                            className='pointer-events-none absolute bottom-0 top-0 z-10 w-[2px] bg-studio-accent'
                            style={{ left: `${todayPct}%` }}
                          />

                          {bounds && (
                            <>
                              <Pressable
                                type='button'
                                onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                                className='peer focus-ring z-6 absolute inset-y-0 cursor-pointer bg-transparent'
                                style={{
                                  left: `${bounds.left}%`,
                                  width: `${bounds.width}%`,
                                }}
                                title={tooltipText}
                                aria-label={ariaLabel}
                              />
                              <span
                                aria-hidden='true'
                                className={cn(
                                  'pointer-events-none z-5 absolute top-1/2 h-3.5 -translate-y-1/2 transition-opacity peer-hover:opacity-85',
                                  highlightOverdue && overdue
                                    ? 'bg-studio-danger'
                                    : BAR_FILL[phase],
                                )}
                                style={{
                                  left: `${bounds.left}%`,
                                  width: `${bounds.width}%`,
                                }}
                              />
                            </>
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
                    <Pressable
                      type='button'
                      onClick={() => toggleUndated(series.id)}
                      aria-expanded={!hideUndated}
                      data-testid={`gantt-undated-toggle-${series.id}`}
                      className='focus-ring flex w-full cursor-pointer items-center gap-1.5 px-1 py-1 text-left text-xs text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink'
                    >
                      <ChevronRight
                        className={cn(
                          'size-3.5 shrink-0 transition-transform',
                          !hideUndated && 'rotate-90',
                        )}
                        aria-hidden='true'
                      />
                      {hideUndated
                        ? t('producer.schedule.undatedCollapsed', { count: undatedCount })
                        : t('producer.schedule.undatedHide')}
                    </Pressable>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {hasBars && (
          <div className='mt-3 flex flex-wrap items-center gap-4 border-t border-studio-line-soft pt-4 text-xs text-studio-ink-muted'>
            {(['preProduction', 'production', 'postProduction'] as const)
              .filter((p) => presentPhases.has(p))
              .map((p) => (
                <span key={p} className='inline-flex items-center gap-1.5'>
                  <span className={cn('size-2', LEGEND_SWATCH[p])} aria-hidden='true' />
                  <span>{t(phaseTokens[p].fullLabelKey, phaseTokens[p].defaultFullLabel)}</span>
                </span>
              ))}
            {highlightOverdue && hasOverdueBar && (
              <span className='inline-flex items-center gap-1.5'>
                <span className='size-2 bg-studio-danger' aria-hidden='true' />
                <span>{t('producer.schedule.overdueLegend')}</span>
              </span>
            )}
            <span className='inline-flex items-center gap-1.5'>
              <span className='h-[2px] w-3 bg-studio-accent' aria-hidden='true' />
              <span>
                {t('producer.schedule.todayLegend', 'Hôm nay')} {formatDayLabel(windowInfo.today)}
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
export default GanttTimeline;
