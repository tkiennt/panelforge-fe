import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { isDueDatePassed } from './dueDate';

export interface ChapterPickerItem {
  chapter: Pick<ChapterDto, 'id' | 'chapterNumber' | 'title'>;
  phase: ChapterProductionPhase;
  prog: [number, number, number];
  targetReleaseDate?: string | null;
}

export interface ChapterPickerProps {
  inProgress: ChapterPickerItem[];
  published: ChapterPickerItem[];
  selectedId?: string;
  now: number;
  onSelectInProgress: (chapterId: string) => void;
  onSelectPublished: (chapterId: string) => void;
  /** Items waiting for the viewer, keyed by chapter id; shown as an amber chip on the pill. */
  pendingCounts?: Record<string, number>;
  pendingLabel?: (count: number) => string;
  /** False hides the phase bars, e.g. while chapter progress is still loading. */
  showProgress?: boolean;
}

export const ChapterPicker: React.FC<ChapterPickerProps> = ({
  inProgress,
  published,
  selectedId,
  now,
  onSelectInProgress,
  onSelectPublished,
  pendingCounts,
  pendingLabel,
  showProgress = true,
}) => {
  const { t, lang } = useTranslation('production');
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = inProgress.findIndex((c) => c.chapter.id === selectedId);
  const publishedSelected = published.some((c) => c.chapter.id === selectedId);
  const untitled = t('production.chapterProduction.untitled');

  const moveFocus = (from: number, delta: number) => {
    const next = (from + delta + inProgress.length) % inProgress.length;
    pillRefs.current[next]?.focus();
    onSelectInProgress(inProgress[next].chapter.id);
  };

  return (
    <div className='flex flex-wrap items-center gap-2'>
      {inProgress.length > 0 && (
        <div
          role='radiogroup'
          aria-label={t('production.chapterProduction.chooseChapterAria')}
          className='flex flex-wrap items-center gap-2'
        >
          {inProgress.map((item, index) => {
            const isSelected = item.chapter.id === selectedId;
            const isTabStop = isSelected || (selectedIndex === -1 && index === 0);
            const overdue = isDueDatePassed(item.targetReleaseDate, now);
            const pending = pendingCounts?.[item.chapter.id] ?? 0;
            return (
              <button
                key={item.chapter.id}
                ref={(el) => {
                  pillRefs.current[index] = el;
                }}
                type='button'
                role='radio'
                aria-checked={isSelected}
                tabIndex={isTabStop ? 0 : -1}
                onClick={() => onSelectInProgress(item.chapter.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    moveFocus(index, 1);
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    moveFocus(index, -1);
                  }
                }}
                className={cn(
                  'focus-ring flex items-center gap-2 rounded-full border py-1 pl-3 pr-1.5 text-left transition-colors cursor-pointer',
                  isSelected
                    ? 'border-[var(--studio-accent)] bg-studio-accent-soft ring-1 ring-[var(--studio-accent)] dark:bg-orange-950/30'
                    : 'border-studio-line-soft bg-studio-paper-pure hover:border-stone-400 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-600',
                )}
              >
                <span className='max-w-[180px] truncate text-xs font-semibold text-studio-ink dark:text-stone-100'>
                  Ch.{item.chapter.chapterNumber} · {item.chapter.title || untitled}
                </span>
                {showProgress && <PhaseBar phases={item.prog} className='w-12 shrink-0' />}
                {item.targetReleaseDate && (
                  <span
                    className={cn(
                      'text-xs tabular-nums shrink-0',
                      overdue ? toneTokens.bad.text : 'text-studio-ink-subtle dark:text-stone-400',
                    )}
                  >
                    {t('production.chapterProduction.dueDateShort')}{' '}
                    {formatWorkDeadline(item.targetReleaseDate, lang)}
                  </span>
                )}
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
                <PhasePill phase={item.phase} variant='short' />
              </button>
            );
          })}
        </div>
      )}

      {published.length > 0 && (
        <label
          className={cn(
            'flex items-center gap-2 rounded-full border py-1 pl-3 pr-1 text-xs',
            publishedSelected
              ? 'border-[var(--studio-accent)] bg-studio-accent-soft ring-1 ring-[var(--studio-accent)] dark:bg-orange-950/30'
              : 'border-studio-line-soft bg-studio-paper-pure dark:border-stone-800 dark:bg-stone-900',
          )}
        >
          <span className='font-semibold text-studio-ink-muted dark:text-stone-200'>
            {t('production.chapterProduction.publishedCardTitle')}
          </span>
          <span className='rounded-full bg-studio-hover px-1.5 text-studio-ink-muted tabular-nums dark:bg-stone-800 dark:text-stone-300'>
            {published.length}
          </span>
          <select
            aria-label={t('production.chapterProduction.selectPublishedAria')}
            value={publishedSelected ? selectedId : ''}
            onChange={(e) => onSelectPublished(e.target.value)}
            className='max-w-[200px] cursor-pointer rounded-full border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs text-studio-ink focus:outline-none focus:ring-1 focus:ring-[var(--studio-accent)] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100'
          >
            <option value='' disabled>
              {t('production.chapterProduction.selectPublishedPlaceholder')}
            </option>
            {published.map((pub) => (
              <option key={pub.chapter.id} value={pub.chapter.id}>
                Ch.{pub.chapter.chapterNumber} · {pub.chapter.title || untitled}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
};
