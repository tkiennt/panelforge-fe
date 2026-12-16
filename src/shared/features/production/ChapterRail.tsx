import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { phaseTokens, toneTokens } from '@/shared/ui/dashboard/statusTokens';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import type { ChapterPickerProps, ChapterPickerItem } from './ChapterPicker';
import { isDueDatePassed } from './dueDate';
import '@/styles/modules/lucian/lucian-040-chapter-rail.css';

const IN_PROGRESS_ORDER: readonly ChapterProductionPhase[] = [
  'production',
  'postProduction',
  'preProduction',
];

export interface ChapterRailProps extends ChapterPickerProps {
  className?: string;
  /** Cột đang mở; khi đóng, các dòng lùi về trái và mờ đi để lần mở sau chúng trượt ra lần lượt. */
  open?: boolean;
}

/**
 * Cột chương dọc bên trái màn sản xuất: mỗi chương một dòng gọn có thanh tiến độ 3 giai đoạn,
 * nhóm theo giai đoạn; chương đã phát hành thu vào một nhóm mở/đóng.
 * Lucian #040: nền chọn trượt giữa các dòng; #044: nhóm đã phát hành mở ra mượt.
 */
export const ChapterRail: React.FC<ChapterRailProps> = ({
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
  open = true,
}) => {
  const { t, lang } = useTranslation('production');
  const { t: tShared } = useTranslation('shared');
  const untitled = t('production.chapterProduction.untitled');
  const publishedSelected = published.some((c) => c.chapter.id === selectedId);
  const [publishedOpen, setPublishedOpen] = useState(publishedSelected);
  const navRef = useRef<HTMLElement>(null);
  const [highlight, setHighlight] = useState<{ y: number; h: number } | null>(null);
  const [highlightReady, setHighlightReady] = useState(false);

  // Picking a published chapter elsewhere (link, URL) must reveal it in the rail.
  useEffect(() => {
    if (publishedSelected) setPublishedOpen(true);
  }, [publishedSelected]);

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

  const highlightVisible = Boolean(highlight) && (!publishedSelected || publishedOpen);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const row = selectedId
        ? nav.querySelector<HTMLElement>(`[data-rail-id="${selectedId}"]`)
        : null;
      if (!row) {
        setHighlight(null);
        return;
      }
      const navBox = nav.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      // The highlight is positioned inside the padding box, so the nav border is subtracted.
      setHighlight({
        y: rowBox.top - navBox.top - nav.clientTop + nav.scrollTop,
        h: rowBox.height,
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [selectedId, groups, publishedSorted, showProgress]);

  // The first position is placed without a slide; later selections glide.
  useEffect(() => {
    if (!highlight || highlightReady) return;
    const id = requestAnimationFrame(() => setHighlightReady(true));
    return () => cancelAnimationFrame(id);
  }, [highlight, highlightReady]);

  const groupTitle = (phase: ChapterProductionPhase, count: number) => {
    const token = phaseTokens[phase];
    return (
      <span className='flex flex-1 items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-studio-ink-subtle dark:text-stone-400'>
        <span className={cn('size-1.5 shrink-0 rounded-full', token.dot)} aria-hidden='true' />
        {tShared(token.fullLabelKey, token.defaultFullLabel)}
        <span className='ml-auto rounded-full bg-studio-hover px-1.5 font-medium normal-case tracking-normal tabular-nums text-studio-ink-subtle dark:bg-stone-800 dark:text-stone-400'>
          {count}
        </span>
      </span>
    );
  };

  let rowIndex = 0;
  const row = (item: ChapterPickerItem, onSelect: (id: string) => void) => {
    const isSelected = item.chapter.id === selectedId;
    const pending = pendingCounts?.[item.chapter.id] ?? 0;
    const overdue = item.phase !== 'published' && isDueDatePassed(item.targetReleaseDate, now);
    const style = { '--i': rowIndex++ } as React.CSSProperties;
    return (
      <li key={item.chapter.id} className='u040c-row' style={style}>
        <button
          type='button'
          aria-current={isSelected ? 'page' : undefined}
          onClick={() => onSelect(item.chapter.id)}
          data-testid={`chapter-rail-${item.chapter.id}`}
          data-rail-id={item.chapter.id}
          title={`Ch.${item.chapter.chapterNumber} · ${item.chapter.title || untitled}`}
          className={cn(
            'group/row focus-ring flex w-full cursor-pointer items-start gap-2.5 rounded-lg py-2 pl-3 pr-2 text-left transition-colors',
            isSelected
              ? highlightVisible
                ? ''
                : 'bg-[var(--studio-accent-soft)]'
              : 'hover:bg-studio-hover/80 dark:hover:bg-stone-800/70',
          )}
        >
          <span
            className={cn(
              'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md px-1 font-mono text-xs font-bold tabular-nums transition-colors duration-300',
              isSelected
                ? 'bg-[var(--studio-accent)] text-white shadow-xs'
                : 'bg-studio-hover text-studio-ink-muted group-hover/row:bg-white group-hover/row:ring-1 group-hover/row:ring-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:group-hover/row:bg-studio-paper-pure dark:group-hover/row:ring-stone-700',
            )}
            aria-hidden='true'
          >
            {item.chapter.chapterNumber}
          </span>
          <span className='flex min-w-0 flex-1 flex-col gap-1'>
            <span className='flex min-w-0 items-center gap-1.5'>
              <span className='sr-only'>Ch.{item.chapter.chapterNumber}</span>
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-xs leading-5',
                  isSelected
                    ? 'font-semibold text-studio-ink dark:text-stone-100'
                    : 'font-medium text-studio-ink-muted dark:text-stone-300',
                )}
              >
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
                      overdue
                        ? cn(toneTokens.bad.text, 'font-semibold')
                        : 'text-studio-ink-subtle dark:text-stone-400',
                    )}
                  >
                    {formatWorkDeadline(item.targetReleaseDate, lang)}
                  </span>
                )}
              </span>
            )}
          </span>
        </button>
      </li>
    );
  };

  return (
    <nav
      ref={navRef}
      aria-label={t('production.chapterProduction.chooseChapterAria')}
      data-testid='chapter-rail'
      data-open={open}
      className={cn(
        'u040c-rail relative flex flex-col gap-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-2 shadow-xs dark:border-stone-700 dark:bg-studio-paper-pure',
        className,
      )}
    >
      <span
        aria-hidden='true'
        className='u040c-hl'
        data-shown={highlightVisible}
        data-ready={highlightReady}
        style={
          highlight
            ? ({ '--y': `${highlight.y}px`, '--h': `${highlight.h}px` } as React.CSSProperties)
            : undefined
        }
      />

      <header className='flex items-center justify-between border-b border-studio-line-soft px-1.5 pb-2 pt-1 dark:border-stone-800'>
        <span className='text-sm font-bold text-studio-ink dark:text-stone-100'>
          {t('production.chapterProduction.chooseChapterAria')}
        </span>
        <span className='font-mono text-xs tabular-nums text-studio-ink-subtle dark:text-stone-400'>
          {inProgress.length + published.length}
        </span>
      </header>

      {groups.map((group) => (
        <section key={group.phase} className='flex flex-col gap-1'>
          {groupTitle(group.phase, group.items.length)}
          <ul className='flex flex-col gap-0.5'>
            {group.items.map((item) => row(item, onSelectInProgress))}
          </ul>
        </section>
      ))}

      {publishedSorted.length > 0 && (
        <section className='flex flex-col border-t border-studio-line-soft pt-2 dark:border-stone-800'>
          <button
            type='button'
            aria-expanded={publishedOpen}
            aria-controls='chapter-rail-published'
            onClick={() => setPublishedOpen((v) => !v)}
            className='focus-ring flex cursor-pointer items-center gap-1 rounded-md py-1 pl-1 hover:bg-studio-hover/80 dark:hover:bg-stone-800/70'
          >
            <ChevronRight
              className='u044c-chev size-3.5 shrink-0 text-studio-ink-subtle'
              aria-hidden='true'
            />
            {groupTitle('published', publishedSorted.length)}
          </button>
          <div id='chapter-rail-published' className='u044c-body' data-open={publishedOpen}>
            <div inert={!publishedOpen}>
              <ul className='mt-1 flex flex-col gap-0.5'>
                {publishedSorted.map((item) => row(item, onSelectPublished))}
              </ul>
            </div>
          </div>
        </section>
      )}
    </nav>
  );
};
