import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookLock, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { bibleService } from '@/services/bible.service';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { HBarList } from '@/shared/ui/dashboard/HBarList';
import { Panel } from '@/shared/ui/dashboard/Panel';

const sectionTitle = 'mb-1.5 text-xs font-semibold text-studio-ink-muted dark:text-stone-300';

/**
 * Một panel Bible cho Tổng quan Series: chương đang bị Bible chặn Gate 1 (TASK-44.9), trạng thái
 * các mục Bible và Canon theo Era. Chương bị chặn dùng đúng query key của Bảng việc để số khớp làn
 * GateBlock ở đó.
 */
export const SeriesBiblePanel: React.FC<{
  seriesId: string;
  stats?: SeriesReviewStatsDto | null;
  onOpenChapter: (chapterId: string) => void;
}> = ({ seriesId, stats, onOpenChapter }) => {
  const { t } = useTranslation('production');
  const k = (key: string, params?: Record<string, string | number>) =>
    t(`producerOverview.${key}`, params);
  const {
    data: cells = [],
    isError,
    refetch,
  } = useQuery({
    queryKey: ['bible-work-cells', seriesId, 'all'],
    queryFn: () => bibleService.getBibleWorkCells(seriesId, false),
    enabled: Boolean(seriesId),
    staleTime: 30_000,
  });

  const blocked = cells
    .filter((cell) => cell.kind === 'GateBlock' && cell.chapterId)
    .sort((a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0));
  const bible = stats?.bible?.entries ? stats.bible : null;
  const openStates = bible
    ? [
        { key: 'draft', count: bible.draft },
        { key: 'review', count: bible.conceptSubmitted },
        { key: 'rework', count: bible.reworkRequired },
      ].filter((state) => state.count > 0)
    : [];
  const eras = stats?.eras ?? [];
  if (!isError && blocked.length === 0 && !bible && eras.length === 0) return null;

  return (
    <Panel data-testid='panel-series-bible' icon={BookLock} title={k('bible.title')}>
      <div className='space-y-4'>
        {isError ? (
          <InlineRetry
            className='p-3'
            message={k('panels.bibleGateBlockError')}
            onRetry={() => void refetch()}
          />
        ) : (
          blocked.length > 0 && (
            <section data-testid='bible-gate-block'>
              <h3 className={sectionTitle}>
                {k('panels.bibleGateBlock')}{' '}
                <span data-testid='gate-block-count' className='tabular-nums'>
                  ({blocked.length})
                </span>
              </h3>
              <ul className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                {blocked.map((cell) => (
                  <li key={cell.chapterId}>
                    <button
                      type='button'
                      onClick={() => onOpenChapter(cell.chapterId!)}
                      data-testid={`bible-gate-block-${cell.chapterId}`}
                      className='flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 py-2 text-left text-xs hover:text-studio-accent-hover'
                    >
                      <span className='min-w-0 truncate font-semibold text-studio-ink dark:text-stone-100'>
                        {cell.chapterTitle
                          ? k('panels.bibleGateBlockChapter', {
                              number: cell.chapterNumber ?? 0,
                              title: cell.chapterTitle,
                            })
                          : k('panels.bibleGateBlockChapterNoTitle', {
                              number: cell.chapterNumber ?? 0,
                            })}
                      </span>
                      <span className='flex shrink-0 items-center gap-1 font-medium text-amber-700 dark:text-amber-400'>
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
                  .map(({ key, count }) =>
                    k('bible.openState', { count, state: k(`bible.${key}`) }),
                  )
                  .join(' · ')}
              </p>
            )}
          </div>
        )}

        {eras.length > 0 && (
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
    </Panel>
  );
};
