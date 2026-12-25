import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { BibleWorkCellDto, SeriesReviewStatsDto } from '@/types/pipeline';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { HBarList } from '@/shared/ui/dashboard/HBarList';

const sectionTitle = 'mb-1.5 text-xs font-semibold text-studio-ink-muted';

export const SeriesBiblePanel: React.FC<{
  bibleUrl: string;
  blocked: BibleWorkCellDto[];
  statsError: boolean;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  stats?: SeriesReviewStatsDto | null;
  onOpenChapter: (chapterId: string) => void;
}> = ({ bibleUrl, statsError, blocked, isPending, isError, onRetry, stats, onOpenChapter }) => {
  const { t } = useTranslation('production');
  const k = (key: string, params?: Record<string, string | number>) =>
    t(`producerOverview.${key}`, params);
  const bible = stats?.bible?.entries ? stats.bible : null;
  const openStates = bible
    ? [
        { key: 'draft', count: bible.draft },
        { key: 'review', count: bible.conceptSubmitted },
        { key: 'rework', count: bible.reworkRequired },
      ].filter((state) => state.count > 0)
    : [];
  const eras = stats?.eras ?? [];

  const empty =
    !statsError && !isPending && !isError && blocked.length === 0 && !bible && eras.length < 2;
  return (
    <div data-testid='panel-series-bible' className='space-y-4'>
      {isPending && <p aria-busy='true'>…</p>}
      {empty && (
        <p className='text-studio-ink-muted'>
          {k('bible.empty')}{' '}
          <Link className='focus-ring underline text-studio-ink' to={bibleUrl}>
            {k('bible.open')}
          </Link>
        </p>
      )}
      {isError ? (
        <InlineRetry block message={k('panels.bibleGateBlockError')} onRetry={onRetry} />
      ) : (
        blocked.length > 0 && (
          <section data-testid='bible-gate-block'>
            <h3 className={sectionTitle}>
              {k('panels.bibleGateBlock')}{' '}
              <span data-testid='gate-block-count' className='tabular-nums'>
                ({blocked.length})
              </span>
            </h3>
            <ul className='divide-y divide-studio-line-soft'>
              {blocked.map((cell) => (
                <li key={cell.chapterId}>
                  <button
                    type='button'
                    onClick={() => onOpenChapter(cell.chapterId!)}
                    data-testid={`bible-gate-block-${cell.chapterId}`}
                    className='focus-ring flex min-h-15 w-full cursor-pointer items-center justify-between gap-2 py-2 text-left text-xs hover:text-studio-accent-hover'
                  >
                    <span className='min-w-0 truncate font-semibold text-studio-ink'>
                      {cell.chapterTitle
                        ? k('panels.bibleGateBlockChapter', {
                            number: cell.chapterNumber ?? 0,
                            title: cell.chapterTitle,
                          })
                        : k('panels.bibleGateBlockChapterNoTitle', {
                            number: cell.chapterNumber ?? 0,
                          })}
                    </span>
                    <span className='flex shrink-0 items-center gap-1 font-medium text-studio-warning'>
                      {k('panels.bibleGateBlockCount', { count: cell.blockerCount ?? 0 })}
                      <ChevronRight className='size-3.5' aria-hidden='true' />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      )}

      {bible && (
        <div className='space-y-2'>
          <p className='text-sm text-studio-ink-muted'>
            {k('bible.note', { locked: bible.canonLocked, entries: bible.entries })}
          </p>
          <ProgressBar
            value={bible.canonLocked}
            max={bible.entries}
            tone='success'
            label={k('bible.note', { locked: bible.canonLocked, entries: bible.entries })}
          />
          {openStates.length > 0 && (
            <p className='text-xs text-studio-ink-subtle'>
              {openStates
                .map(({ key, count }) => k('bible.openState', { count, state: k(`bible.${key}`) }))
                .join(' · ')}
            </p>
          )}
        </div>
      )}

      {eras.length > 1 && (
        <section>
          <h3 className={sectionTitle}>{k('bible.byEra')}</h3>
          <div className='max-h-56 overflow-auto'>
            <HBarList
              items={eras.map((row) => ({
                label: row.era,
                value: row.locked,
                max: row.total,
                countText: `${row.locked}/${row.total}`,
                tone: 'ok',
              }))}
            />
          </div>
        </section>
      )}
    </div>
  );
};
