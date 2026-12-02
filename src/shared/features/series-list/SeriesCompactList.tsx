import React, { useMemo } from 'react';
import { Eye } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Card } from '@/shared/ui';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';

export type SeriesCompactStatus = 'completed' | 'pre-prod' | 'in-prod';

export interface SeriesCompactRow {
  id: string;
  title: string;
  /** Background class of the series colour dot. */
  colorClass: string;
  status: SeriesCompactStatus;
  statusLabel: string;
  formatLabel?: string | null;
  views?: number;
  isPending: boolean;
  isError: boolean;
  /** Chapter shown with its phase bar; null when there is none or its data failed. */
  currentChapter: { chapterNumber: number; prog: [number, number, number] } | null;
  activeCount: number;
  /** Nearest due date (epoch ms) among unpublished chapters. */
  nearestDue: number | null;
  isDueOverdue: boolean;
  openCr: number | null;
}

export interface SeriesCompactListProps {
  rows: SeriesCompactRow[];
  onOpen: (seriesId: string) => void;
  renderMenu?: (seriesId: string) => React.ReactNode;
}

export const SeriesCompactListSkeleton: React.FC = () => (
  <Card className='divide-y divide-stone-100 dark:divide-stone-800 text-xs' aria-busy='true'>
    {[0, 1, 2].map((n) => (
      <div key={n} className='flex items-center gap-3 px-4 py-3 animate-pulse'>
        <span className='size-2.5 rounded-full bg-stone-200 dark:bg-stone-700' />
        <span className='h-3.5 w-40 rounded bg-stone-200 dark:bg-stone-700' />
        <span className='h-2 w-24 rounded bg-stone-100 dark:bg-stone-800' />
      </div>
    ))}
  </Card>
);

export const SeriesCompactList: React.FC<SeriesCompactListProps> = ({
  rows,
  onOpen,
  renderMenu,
}) => {
  const { t, lang } = useTranslation('workspace');
  const numberFmt = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const dayMonthFmt = useMemo(
    () => new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' }),
    [lang],
  );
  const openLabel = t('workspace.library.open.default');

  return (
    <Card className='divide-y divide-stone-100 dark:divide-stone-800 text-xs'>
      {rows.map((row) => (
        <div
          key={row.id}
          role='article'
          aria-label={row.title}
          data-status={row.status}
          data-testid={`series-card-${row.id}`}
          className='flex flex-wrap md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_6.5rem_7rem_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors'
        >
          <div className='flex items-center gap-2.5 min-w-0 basis-full md:basis-auto'>
            <span
              className={`size-2.5 rounded-full shrink-0 ${row.colorClass}`}
              aria-hidden='true'
            />
            <div className='min-w-0'>
              <button
                type='button'
                onClick={() => onOpen(row.id)}
                title={`${openLabel}: ${row.title}`}
                data-testid={`series-title-btn-${row.id}`}
                className='focus-ring block max-w-full truncate rounded-sm text-left font-serif text-sm font-bold text-stone-900 dark:text-stone-100 hover:text-accent-dark transition-colors cursor-pointer'
              >
                {row.title}
              </button>
              <div className='flex items-center gap-1.5 text-stone-500 dark:text-stone-400 truncate'>
                <span>{row.statusLabel}</span>
                {row.formatLabel && (
                  <>
                    <span aria-hidden='true'>·</span>
                    <span>{row.formatLabel}</span>
                  </>
                )}
                {row.views !== undefined && row.views > 0 && (
                  <span
                    className='inline-flex items-center gap-1 tabular-nums'
                    data-testid={`series-views-${row.id}`}
                  >
                    <span aria-hidden='true'>·</span>
                    <Eye className='size-3.5 text-stone-400' aria-hidden='true' />
                    {t('workspace.studioHub.series.viewsCount', {
                      views: numberFmt.format(row.views),
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className='min-w-0 w-32 md:w-auto'>
            {row.isPending ? (
              <span className='block h-2 rounded-full bg-stone-100 dark:bg-stone-800 animate-pulse' />
            ) : row.currentChapter ? (
              <div className='flex items-center gap-2'>
                <span className='shrink-0 text-stone-500 tabular-nums'>
                  {t('producerStudioOverview.series.chapterShort', {
                    number: row.currentChapter.chapterNumber,
                  })}
                </span>
                <PhaseBar phases={row.currentChapter.prog} />
              </div>
            ) : (
              <span className='text-stone-500'>—</span>
            )}
          </div>

          <span className='text-stone-600 dark:text-stone-300 tabular-nums'>
            {row.isPending
              ? '…'
              : row.isError
                ? '—'
                : t('producerStudioOverview.series.activeCount', {
                    count: numberFmt.format(row.activeCount),
                  })}
          </span>

          <span
            className={`tabular-nums ${
              row.isDueOverdue
                ? 'text-rose-700 dark:text-rose-300 font-semibold'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            {row.isPending
              ? '…'
              : row.nearestDue !== null
                ? t('producerStudioOverview.series.due', {
                    date: dayMonthFmt.format(new Date(row.nearestDue)),
                  })
                : t('producerStudioOverview.series.noDue')}
          </span>

          <span className='tabular-nums'>
            {row.openCr === null ? (
              <span className='text-stone-500'>—</span>
            ) : row.openCr > 0 ? (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${toneTokens.bad.chip}`}
              >
                {t('producerStudioOverview.series.openCr', {
                  count: numberFmt.format(row.openCr),
                })}
              </span>
            ) : (
              <span className='text-stone-500'>{t('producerStudioOverview.series.noOpenCr')}</span>
            )}
          </span>

          {renderMenu && (
            <div className='ml-auto md:ml-0' data-testid={`series-menu-${row.id}`}>
              {renderMenu(row.id)}
            </div>
          )}
        </div>
      ))}
    </Card>
  );
};
