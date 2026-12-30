import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { BibleWorkCellDto, SeriesReviewStatsDto } from '@/types/pipeline';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { HBarList } from '@/shared/ui/dashboard/HBarList';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';

const sectionTitle = 'text-sm font-semibold text-studio-ink';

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
  const eras = stats?.eras ?? [];

  const empty =
    !statsError && !isPending && !isError && blocked.length === 0 && !bible && eras.length < 2;
  return (
    <div data-testid='panel-series-bible' className='space-y-5'>
      {isPending && <p aria-busy='true'>…</p>}
      {!isPending && (
        <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1'>
          <p className='text-sm text-studio-ink-muted'>
            {bible
              ? k('bible.note', { locked: bible.canonLocked, entries: bible.entries })
              : empty && k('bible.empty')}
          </p>
          <Link
            className='focus-ring inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-studio-ink hover:text-studio-accent-hover'
            to={bibleUrl}
          >
            {k('bible.open')}
            <ChevronRight className='size-4' aria-hidden='true' />
          </Link>
        </div>
      )}
      {bible && (
        <SummaryBand
          aria-label={k('bible.title')}
          items={[
            {
              label: k('bible.locked'),
              value: bible.canonLocked,
              muted: bible.canonLocked === 0,
              meter: {
                value: bible.canonLocked,
                max: bible.entries,
                label: k('bible.note', { locked: bible.canonLocked, entries: bible.entries }),
              },
            },
            {
              label: k('bible.review'),
              value: bible.conceptSubmitted,
              muted: bible.conceptSubmitted === 0,
              hint: bible.conceptSubmitted > 0 ? k('bible.reviewHint') : undefined,
            },
            {
              label: k('bible.rework'),
              value: bible.reworkRequired,
              muted: bible.reworkRequired === 0,
              hint: bible.reworkRequired > 0 ? k('bible.reworkHint') : undefined,
            },
            {
              label: k('bible.draft'),
              value: bible.draft,
              muted: bible.draft === 0,
              hint: bible.draft > 0 ? k('bible.draftHint') : undefined,
            },
          ]}
        />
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

      {eras.length > 1 && (
        <section className='space-y-2'>
          <h3 className={sectionTitle}>{k('bible.byEra')}</h3>
          <p className='text-xs text-studio-ink-muted'>{k('bible.byEraNote')}</p>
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
