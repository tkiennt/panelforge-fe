import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatWorkDayMonth, workDeadlineBucket } from '@/shared/lib/workDisplay';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { chapterBoardStatus, type ChapterColumn } from '../lib/chapterBoard';
import { getDefaultTabForPhase, type ProducerChapterInfo } from '../lib/chapterProduction';

const COLUMN_DOT: Record<ChapterColumn, string> = {
  script: phaseTokens.preProduction.dot,
  drawing: phaseTokens.production.dot,
  lettering: phaseTokens.production.dot,
  ready: phaseTokens.postProduction.dot,
};

/** Hàng chương của bảng việc Studio (cùng lưới và kiểu với SeriesChapterTable). */
export const BoardChapterRow: React.FC<{
  workspaceId: string;
  seriesId: string;
  info: ProducerChapterInfo;
  column: ChapterColumn;
  now: Date;
}> = ({ workspaceId, seriesId, info, column, now }) => {
  const { t, lang } = useTranslation('workspace');
  const { chapter } = info;
  const title =
    chapter.title?.trim() || t('chapterBoard.chapter', { number: chapter.chapterNumber });
  const status = chapterBoardStatus(info, column);
  const bucket = workDeadlineBucket(info.targetReleaseDate, now);
  const hasDue = Boolean(info.targetReleaseDate) && bucket !== 'undated';

  return (
    <li className='group relative grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-1.5 py-2.5 transition-colors hover:bg-studio-hover motion-reduce:transition-none @xl:min-h-15 @xl:grid-cols-[2.25rem_minmax(0,1.5fr)_minmax(10rem,1fr)_auto]'>
      <span className='col-start-1 row-start-1 text-xs font-medium tabular-nums text-studio-ink-muted'>
        {chapter.chapterNumber}
      </span>
      <div className='col-start-2 row-start-1 min-w-0'>
        <Link
          to={buildChapterProductionUrl(workspaceId, seriesId, {
            chapterId: chapter.id,
            tab: getDefaultTabForPhase(info.phase),
          })}
          title={title}
          data-testid={`chapter-card-${chapter.id}`}
          className="focus-ring block max-w-full rounded-none font-serif text-sm font-bold text-studio-ink transition-colors hover:text-studio-accent-text after:absolute after:inset-0 after:content-[''] motion-reduce:transition-none"
        >
          <span className='block truncate'>{title}</span>
        </Link>
        <div className='mt-0.5 text-xs tabular-nums text-studio-ink-muted [overflow-wrap:anywhere]'>
          {t('chapterBoard.pages', { count: info.pageCount })}
          {hasDue && info.targetReleaseDate && (
            <>
              {' · '}
              <time
                dateTime={info.targetReleaseDate}
                title={
                  bucket === 'overdue' ? t('producerStudioOverview.deadlines.overdue') : undefined
                }
                className={cn(
                  bucket === 'overdue' && 'font-semibold text-studio-danger',
                  bucket === 'soon' && 'font-semibold text-studio-accent-text',
                )}
              >
                {t('producerStudioOverview.series.due', {
                  date: formatWorkDayMonth(info.targetReleaseDate, lang),
                })}
                {bucket === 'overdue' && (
                  <span className='sr-only'>
                    {' '}
                    ({t('producerStudioOverview.deadlines.overdue')})
                  </span>
                )}
              </time>
            </>
          )}
        </div>
      </div>
      <div className='col-start-2 row-start-2 min-w-0 @xl:col-start-3 @xl:row-start-1'>
        <div className='flex items-center gap-1.5 font-medium text-studio-ink'>
          <span
            aria-hidden='true'
            className={cn('size-2 shrink-0 rounded-none', COLUMN_DOT[column])}
          />
          <span>{t(`chapterBoard.columns.${column}`)}</span>
        </div>
        <div
          className={cn(
            'mt-0.5 text-xs tabular-nums',
            status.key === 'rework' ? 'font-medium text-studio-danger' : 'text-studio-ink-muted',
          )}
        >
          {t(`chapterBoard.status.${status.key}`, status.params)}
        </div>
      </div>
      <ChevronRight
        className='col-start-3 row-start-1 size-4 shrink-0 text-studio-ink-subtle @xl:col-start-4'
        aria-hidden='true'
      />
    </li>
  );
};
