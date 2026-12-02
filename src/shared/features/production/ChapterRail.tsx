import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { phaseTokens, toneTokens } from '@/shared/ui/dashboard/statusTokens';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import type { ChapterPickerProps, ChapterPickerItem } from './ChapterPicker';
import { isDueDatePassed } from './dueDate';

const IN_PROGRESS_ORDER: readonly ChapterProductionPhase[] = [
  'production',
  'postProduction',
  'preProduction',
];

/**
 * Cột chương dọc bên trái màn sản xuất: mỗi chương một dòng gọn có thanh tiến độ 3 giai đoạn,
 * nhóm theo giai đoạn; chương đã phát hành thu vào một nhóm mở/đóng.
 */
export const ChapterRail: React.FC<ChapterPickerProps & { className?: string }> = ({
  inProgress,
  published,
  selectedId,
  now,
  onSelectInProgress,
  onSelectPublished,
  pendingCounts,
  pendingLabel,
  showProgress = true,
  className,
}) => {
  const { t, lang } = useTranslation('production');
  const { t: tShared } = useTranslation('shared');
  const untitled = t('production.chapterProduction.untitled');
  const publishedSelected = published.some((c) => c.chapter.id === selectedId);

  const groups = useMemo(
    () =>
      IN_PROGRESS_ORDER.map((phase) => ({
        phase,
        items: inProgress
          .filter((c) => c.phase === phase)
          .sort((a, b) => a.chapter.chapterNumber - b.chapter.chapterNumber),
      })).filter((g) => g.items.length > 0),
    [inProgress],
  );
  const publishedSorted = useMemo(
    () => [...published].sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber),
    [published],
  );

  const groupTitle = (phase: ChapterProductionPhase, count: number) => {
    const token = phaseTokens[phase];
    return (
      <span className='flex items-center gap-1.5 px-2 text-xs font-semibold text-stone-600 dark:text-stone-300'>
        <span className={cn('size-1.5 shrink-0 rounded-full', token.dot)} aria-hidden='true' />
        {tShared(token.fullLabelKey, token.defaultFullLabel)}
        <span className='font-normal tabular-nums text-stone-500 dark:text-stone-400'>{count}</span>
      </span>
    );
  };

  const row = (item: ChapterPickerItem, onSelect: (id: string) => void) => {
    const isSelected = item.chapter.id === selectedId;
    const pending = pendingCounts?.[item.chapter.id] ?? 0;
    const overdue = item.phase !== 'published' && isDueDatePassed(item.targetReleaseDate, now);
    return (
      <li key={item.chapter.id}>
        <button
          type='button'
          aria-current={isSelected ? 'page' : undefined}
          onClick={() => onSelect(item.chapter.id)}
          data-testid={`chapter-rail-${item.chapter.id}`}
          title={`Ch.${item.chapter.chapterNumber} · ${item.chapter.title || untitled}`}
          className={cn(
            'focus-ring flex w-full cursor-pointer flex-col gap-1 rounded-lg border-l-2 px-2 py-1.5 text-left transition-colors',
            isSelected
              ? 'border-[var(--studio-accent)] bg-orange-50 dark:bg-orange-950/30'
              : 'border-transparent hover:bg-stone-100 dark:hover:bg-stone-800',
          )}
        >
          <span className='flex min-w-0 items-baseline gap-1.5'>
            <span className='shrink-0 font-mono text-xs font-bold text-stone-900 dark:text-stone-100'>
              Ch.{item.chapter.chapterNumber}
            </span>
            <span className='min-w-0 flex-1 truncate text-xs text-stone-700 dark:text-stone-300'>
              {item.chapter.title || untitled}
            </span>
            {pending > 0 && pendingLabel && (
              <span
                className={cn(
                  'shrink-0 rounded-full border px-1.5 text-xs font-semibold tabular-nums',
                  toneTokens.warn.chip,
                )}
              >
                {pendingLabel(pending)}
              </span>
            )}
          </span>
          {(showProgress || item.targetReleaseDate) && (
            <span className='flex items-center gap-2'>
              {showProgress && item.phase !== 'published' && (
                <PhaseBar phases={item.prog} className='min-w-0 flex-1' />
              )}
              {item.targetReleaseDate && (
                <span
                  className={cn(
                    'ml-auto shrink-0 text-xs tabular-nums',
                    overdue ? toneTokens.bad.text : 'text-stone-500 dark:text-stone-400',
                  )}
                >
                  {formatWorkDeadline(item.targetReleaseDate, lang)}
                </span>
              )}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <nav
      aria-label={t('production.chapterProduction.chooseChapterAria')}
      data-testid='chapter-rail'
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-stone-200/80 bg-white p-2 shadow-xs dark:border-stone-700 dark:bg-stone-900',
        className,
      )}
    >
      {groups.map((group) => (
        <section key={group.phase} className='flex flex-col gap-1'>
          {groupTitle(group.phase, group.items.length)}
          <ul className='flex flex-col gap-0.5'>
            {group.items.map((item) => row(item, onSelectInProgress))}
          </ul>
        </section>
      ))}

      {publishedSorted.length > 0 && (
        <details open={publishedSelected || undefined} className='group flex flex-col gap-1'>
          <summary className='focus-ring flex cursor-pointer list-none items-center gap-1 rounded-md py-0.5 [&::-webkit-details-marker]:hidden'>
            <ChevronRight
              className='size-3.5 shrink-0 text-stone-500 transition-transform group-open:rotate-90'
              aria-hidden='true'
            />
            {groupTitle('published', publishedSorted.length)}
          </summary>
          <ul className='mt-1 flex flex-col gap-0.5'>
            {publishedSorted.map((item) => row(item, onSelectPublished))}
          </ul>
        </details>
      )}
    </nav>
  );
};
