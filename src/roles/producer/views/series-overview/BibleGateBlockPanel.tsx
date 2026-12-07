import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookLock, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { bibleService } from '@/services/bible.service';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { Panel } from '@/shared/ui/dashboard/Panel';

/**
 * TASK-44.9 (Q-d, plan 18): chương ở Tiền sản xuất đang bị Bible chặn Gate 1.
 * Dùng đúng query key của Bảng việc để số chương bị chặn khớp làn GateBlock ở đó.
 */
export const BibleGateBlockPanel: React.FC<{
  seriesId: string;
  onOpenChapter: (chapterId: string) => void;
}> = ({ seriesId, onOpenChapter }) => {
  const { t } = useTranslation('production');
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

  const title = t('producerOverview.panels.bibleGateBlock');
  if (isError) {
    return (
      <Panel data-testid='panel-bible-gate-block' icon={BookLock} title={title}>
        <InlineRetry
          className='p-3'
          message={t('producerOverview.panels.bibleGateBlockError')}
          onRetry={() => void refetch()}
        />
      </Panel>
    );
  }

  const blocked = cells
    .filter((cell) => cell.kind === 'GateBlock' && cell.chapterId)
    .sort((a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0));
  if (blocked.length === 0) return null;

  return (
    <Panel
      data-testid='panel-bible-gate-block'
      icon={BookLock}
      title={title}
      count={blocked.length}
      note={t('producerOverview.panels.bibleGateBlockNote')}
    >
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
                  ? t('producerOverview.panels.bibleGateBlockChapter', {
                      number: cell.chapterNumber ?? 0,
                      title: cell.chapterTitle,
                    })
                  : t('producerOverview.panels.bibleGateBlockChapterNoTitle', {
                      number: cell.chapterNumber ?? 0,
                    })}
              </span>
              <span className='flex shrink-0 items-center gap-1 font-medium text-amber-700 dark:text-amber-400'>
                {t('producerOverview.panels.bibleGateBlockCount', {
                  count: cell.blockerCount ?? 0,
                })}
                <ChevronRight className='size-3.5' aria-hidden='true' />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
};
