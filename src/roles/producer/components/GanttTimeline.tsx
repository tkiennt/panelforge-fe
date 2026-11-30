import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { RotateCw, AlertCircle, Loader2 } from 'lucide-react';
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
} from '../lib/schedule';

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
  className?: string;
}

export const GanttTimeline: React.FC<GanttTimelineProps> = ({
  seriesData,
  now = new Date(),
  onSelectChapter,
  className = '',
}) => {
  const { t } = useTranslation();
  const windowInfo = React.useMemo(() => calculateTimelineWindow(now), [now]);
  const todayPct = getTimelinePercent(windowInfo.today, windowInfo.start, windowInfo.windowDays);

  return (
    <div className={`w-full overflow-x-auto ${className}`} data-testid='gantt-timeline'>
      <div className='min-w-[700px] text-sm'>
        {/* Timeline Axis Header */}
        <div className='grid grid-cols-[230px_1fr] border-b border-stone-200 dark:border-stone-800 pb-2 mb-2'>
          <div className='text-xs font-medium text-stone-400 dark:text-stone-500 uppercase tracking-wider pl-1'>
            {t('producer.schedule.colChapter', 'Chương')}
          </div>
          <div className='relative h-6'>
            {/* 6 Week Markers */}
            {windowInfo.weeks.map((weekDate, i) => {
              const pct = getTimelinePercent(weekDate, windowInfo.start, windowInfo.windowDays);
              return (
                <div
                  key={i}
                  className='absolute top-0 -translate-x-1/2 flex flex-col items-center'
                  style={{ left: `${pct}%` }}
                >
                  <span className='text-[11px] font-medium text-stone-500 dark:text-stone-400 tabular-nums'>
                    {formatDayMonth(weekDate)}
                  </span>
                </div>
              );
            })}

            {/* Today Label on Axis */}
            <div className='absolute top-0 -translate-x-1/2 z-20' style={{ left: `${todayPct}%` }}>
              <span className='inline-block text-[11px] font-bold text-[var(--studio-accent,#f97316)] bg-white dark:bg-stone-900 px-1 rounded shadow-2xs whitespace-nowrap'>
                {t('producer.schedule.today', 'Hôm nay')}
              </span>
            </div>
          </div>
        </div>

        {/* Timeline Rows Grouped by Series */}
        <div className='divide-y divide-stone-100 dark:divide-stone-800/60'>
          {seriesData.map(({ series, chapters = [], isLoading, isError, onRetry }) => {
            // Loading state for series
            if (isLoading) {
              return (
                <div key={series.id} className='py-3'>
                  <div className='text-[11px] font-bold text-stone-400 dark:text-stone-500 uppercase tracking-wider mb-2'>
                    {series.title}
                  </div>
                  <div className='flex items-center gap-2 py-2 text-xs text-stone-500 pl-4'>
                    <Loader2 className='w-3.5 h-3.5 animate-spin text-stone-400' />
                    <span>{t('common.loading', 'Đang tải dữ liệu...')}</span>
                  </div>
                </div>
              );
            }

            // Error state for series with retry button
            if (isError) {
              return (
                <div key={series.id} className='py-3' data-testid={`series-error-${series.id}`}>
                  <div className='text-[11px] font-bold text-stone-400 dark:text-stone-500 uppercase tracking-wider mb-2'>
                    {series.title}
                  </div>
                  <div className='flex items-center gap-2 py-2 text-xs text-rose-600 pl-4'>
                    <AlertCircle className='w-4 h-4 shrink-0' />
                    <span>{t('producer.schedule.seriesLoadError', 'Lỗi tải lịch chương')}</span>
                    {onRetry && (
                      <button
                        type='button'
                        onClick={onRetry}
                        className='inline-flex items-center gap-1 ml-2 px-2 py-1 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 rounded transition-colors cursor-pointer'
                      >
                        <RotateCw className='w-3 h-3' />
                        <span>{t('common.retry', 'Thử lại')}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            // Unreleased chapters
            const unreleasedChapters = chapters.filter((c) => {
              const phase = chapterStatusToPhase(c.status);
              return phase !== 'published';
            });

            // Series with no active chapters are omitted from timeline
            if (unreleasedChapters.length === 0) {
              return null;
            }

            return (
              <div key={series.id} className='py-3'>
                {/* Series Group Header */}
                <div className='text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider mb-1 pt-1'>
                  {series.title}
                </div>

                {/* Chapter Rows */}
                <div className='space-y-1.5'>
                  {unreleasedChapters.map((chapter) => {
                    const phase = chapterStatusToPhase(chapter.status);
                    const token = phaseTokens[phase] || phaseTokens.preProduction;
                    const dueDate = parseScheduleDate(chapter.targetReleaseDate);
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

                    const chapterTitleText = `Ch.${chapter.chapterNumber} · ${chapter.title || t('common.untitled', 'Chưa đặt tên')}`;
                    const tooltipText = dueDate
                      ? `${chapterTitleText}\n${formatDayMonth(startDate)} → ${formatDayMonth(dueDate)} · ${t(token.fullLabelKey, token.defaultFullLabel)}`
                      : `${chapterTitleText} · ${t('producer.schedule.noDueDate', 'Chưa có hạn')}`;
                    const ariaLabel = dueDate
                      ? `Ch.${chapter.chapterNumber}: ${formatDayMonth(startDate)} đến ${formatDayMonth(dueDate)}, ${t(token.fullLabelKey, token.defaultFullLabel)}`
                      : `Ch.${chapter.chapterNumber}: ${t('producer.schedule.noDueDate', 'Chưa có hạn')}`;

                    return (
                      <div
                        key={chapter.id}
                        className='grid grid-cols-[230px_1fr] items-center hover:bg-stone-50/70 dark:hover:bg-stone-800/40 rounded-lg group transition-colors'
                      >
                        {/* Left Label Button */}
                        <button
                          type='button'
                          onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                          className='flex items-center gap-1.5 py-1.5 px-1 text-left truncate cursor-pointer focus-ring rounded'
                          title={chapterTitleText}
                        >
                          <span className='truncate text-xs font-semibold text-stone-900 dark:text-stone-100 group-hover:text-[var(--studio-accent,#f97316)] transition-colors'>
                            {chapterTitleText}
                          </span>

                          {overdue ? (
                            <span className='shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800'>
                              {t('producer.schedule.overdue', 'Trễ')}
                            </span>
                          ) : dueSoon ? (
                            <span className='shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800'>
                              {t('producer.schedule.dueSoon', '≤ 7 ngày')}
                            </span>
                          ) : !dueDate ? (
                            <span className='shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-normal text-stone-400 bg-stone-100 dark:bg-stone-800'>
                              {t('producer.schedule.noDueDateShort', 'Chưa có hạn')}
                            </span>
                          ) : null}
                        </button>

                        {/* Right Timeline Track */}
                        <div className='relative h-8 flex items-center'>
                          {/* 6 Week Grid Lines */}
                          {windowInfo.weeks.map((weekDate, i) => {
                            const pct = getTimelinePercent(
                              weekDate,
                              windowInfo.start,
                              windowInfo.windowDays,
                            );
                            return (
                              <div
                                key={i}
                                className='absolute top-0 bottom-0 w-px bg-stone-200/80 dark:bg-stone-800 pointer-events-none'
                                style={{ left: `${pct}%` }}
                              />
                            );
                          })}

                          {/* Today Vertical Line */}
                          <div
                            className='absolute top-0 bottom-0 w-[2px] bg-[var(--studio-accent,#f97316)] z-10 pointer-events-none'
                            style={{ left: `${todayPct}%` }}
                          />

                          {/* Gantt Bar (if chapter has due date) */}
                          {bounds && (
                            <button
                              type='button'
                              onClick={() => onSelectChapter?.(series.id, chapter, phase)}
                              className={`absolute h-3.5 rounded-sm top-2 transition-transform hover:scale-y-125 hover:shadow-xs cursor-pointer focus-ring z-5 ${
                                phase === 'preProduction'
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
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Legend */}
        <div className='flex flex-wrap items-center gap-4 pt-4 mt-3 border-t border-stone-200/80 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400'>
          <span className='inline-flex items-center gap-1.5'>
            <span className='w-2.5 h-2.5 rounded-xs bg-violet-500' />
            <span>{t('dashboard.phase.preProduction', 'Tiền sản xuất')}</span>
          </span>
          <span className='inline-flex items-center gap-1.5'>
            <span className='w-2.5 h-2.5 rounded-xs bg-blue-500' />
            <span>{t('dashboard.phase.production', 'Sản xuất')}</span>
          </span>
          <span className='inline-flex items-center gap-1.5'>
            <span className='w-2.5 h-2.5 rounded-xs bg-emerald-500' />
            <span>{t('dashboard.phase.postProduction', 'Hậu kỳ')}</span>
          </span>
          <span className='inline-flex items-center gap-1.5'>
            <span className='w-3 h-[2px] bg-[var(--studio-accent,#f97316)]' />
            <span>
              {t('producer.schedule.todayLegend', 'Hôm nay')} {formatDayMonth(windowInfo.today)}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
};
