import React, { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import type { ChapterDto } from '@/services/chapter.service';
import { resolveChapterPhase } from './chapterPhaseUtils';

type SwitcherChapter = Pick<ChapterDto, 'id' | 'chapterNumber' | 'title' | 'status'>;

export interface ChapterSwitcherProps<T extends SwitcherChapter> {
  /** Chương theo thứ tự hiển thị: đang sản xuất trước, đã phát hành sau. */
  chapters: T[];
  selectedId: string;
  /** Số việc của người xem theo id chương. */
  countsByChapter?: Record<string, number>;
  onSelect: (chapter: T) => void;
}

const SEARCH_MIN = 8;

/**
 * Chọn chương cho vai sáng tạo khi series có nhiều chương. Nút hiện chương đang mở, công đoạn
 * và số việc của bạn; menu chia nhóm "Có việc của bạn", "Đang sản xuất", "Đã phát hành".
 */
export function ChapterSwitcher<T extends SwitcherChapter>({
  chapters,
  selectedId,
  countsByChapter = {},
  onSelect,
}: ChapterSwitcherProps<T>) {
  const { t } = useTranslation('production');
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');

  const index = chapters.findIndex((c) => c.id === selectedId);
  const current = chapters[index];

  const nameOf = (c: SwitcherChapter) => {
    const base = t('production.chapterCards.defaultChapterTitle', { number: c.chapterNumber });
    const title = c.title?.trim();
    return { base, title: title && title.toLowerCase() !== base.toLowerCase() ? title : '' };
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (c: SwitcherChapter) =>
      !q || String(c.chapterNumber) === q || (c.title ?? '').toLowerCase().includes(q);
    const mine: T[] = [];
    const active: T[] = [];
    const published: T[] = [];
    for (const c of chapters) {
      if (!match(c)) continue;
      if ((countsByChapter[c.id] ?? 0) > 0) mine.push(c);
      else if (resolveChapterPhase(c.status) === 'published') published.push(c);
      else active.push(c);
    }
    return [
      { key: 'mine', label: t('production.chapterCards.switcher.groupMine'), items: mine },
      { key: 'active', label: t('production.chapterCards.switcher.groupActive'), items: active },
      {
        key: 'published',
        label: t('production.chapterCards.switcher.groupPublished'),
        items: published,
      },
    ].filter((g) => g.items.length > 0);
  }, [chapters, countsByChapter, query, t]);

  if (!current) return null;

  const close = () => document.getElementById(popoverId)?.hidePopover?.();
  const choose = (c: T) => {
    close();
    if (c.id !== selectedId) onSelect(c);
  };

  // Trình duyệt chưa có CSS Anchor Positioning: đặt menu ngay dưới nút (menu là position: fixed).
  const onToggle = (e: React.ToggleEvent<HTMLDivElement>) => {
    if (e.newState !== 'open') {
      setQuery('');
      return;
    }
    searchRef.current?.focus();
    if (CSS.supports?.('position-area', 'block-end')) return;
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const menu = e.currentTarget;
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${r.bottom + 6}px`;
  };

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const options = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-chapter-option]'),
    );
    if (options.length === 0) return;
    e.preventDefault();
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'ArrowDown'
        ? options[(at + 1) % options.length]
        : options[(at - 1 + options.length) % options.length];
    next.focus();
  };

  const currentName = nameOf(current);
  const currentCount = countsByChapter[current.id] ?? 0;
  const prev = index > 0 ? chapters[index - 1] : undefined;
  const next = index < chapters.length - 1 ? chapters[index + 1] : undefined;
  const stepClass =
    'focus-ring grid size-9 shrink-0 place-items-center rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted transition-colors hover:bg-studio-paper-warm hover:text-studio-ink disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer';

  return (
    <div className='flex w-full max-w-xl items-center gap-1.5' data-testid='chapter-switcher'>
      <button
        type='button'
        className={stepClass}
        disabled={!prev}
        onClick={() => prev && onSelect(prev)}
        aria-label={t('production.chapterCards.switcher.prev')}
        title={t('production.chapterCards.switcher.prev')}
        data-testid='chapter-switcher-prev'
      >
        <ChevronLeft className='size-4' aria-hidden='true' />
      </button>
      <button
        type='button'
        ref={triggerRef}
        popoverTarget={popoverId}
        aria-label={t('production.chapterCards.selectChapterAria')}
        aria-haspopup='listbox'
        data-testid='chapter-switcher-trigger'
        className='focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-3 py-1.5 text-left transition-colors hover:border-studio-ink-subtle cursor-pointer'
      >
        <span className='min-w-0 flex-1 truncate text-sm'>
          <span className='font-bold text-studio-ink'>{currentName.base}</span>
          {currentName.title && (
            <span className='text-studio-ink-muted'> · {currentName.title}</span>
          )}
        </span>
        {currentCount > 0 && (
          <span className='shrink-0 text-xs font-semibold text-studio-accent-text tabular-nums'>
            {t('production.chapterCards.switcher.myWork', { count: currentCount })}
          </span>
        )}
        <PhasePill chapterStatus={current.status} variant='short' className='shrink-0' />
        <ChevronDown className='size-4 shrink-0 text-studio-ink-subtle' aria-hidden='true' />
      </button>
      <button
        type='button'
        className={stepClass}
        disabled={!next}
        onClick={() => next && onSelect(next)}
        aria-label={t('production.chapterCards.switcher.next')}
        title={t('production.chapterCards.switcher.next')}
        data-testid='chapter-switcher-next'
      >
        <ChevronRight className='size-4' aria-hidden='true' />
      </button>

      <div
        id={popoverId}
        popover='auto'
        onToggle={onToggle}
        onKeyDown={onMenuKeyDown}
        data-testid='chapter-switcher-menu'
        className='pf-sb-popover-menu w-[min(26rem,calc(100vw-1rem))] rounded-xl border border-studio-line-soft bg-studio-paper-pure py-2 text-sm shadow-lg'
      >
        {chapters.length >= SEARCH_MIN && (
          <label className='mx-2 mb-2 flex items-center gap-2 rounded-lg border border-studio-line-soft px-2.5 py-1.5 focus-within:border-studio-accent'>
            <Search className='size-4 shrink-0 text-studio-ink-subtle' aria-hidden='true' />
            <input
              ref={searchRef}
              type='search'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('production.chapterCards.switcher.search')}
              aria-label={t('production.chapterCards.switcher.search')}
              className='min-w-0 flex-1 bg-transparent text-sm text-studio-ink outline-none placeholder:text-studio-ink-subtle'
              data-testid='chapter-switcher-search'
            />
          </label>
        )}
        {groups.length === 0 ? (
          <p className='px-4 py-3 text-xs text-studio-ink-subtle'>
            {t('production.chapterCards.switcher.noMatch')}
          </p>
        ) : (
          <div className='max-h-80 overflow-y-auto px-1' role='listbox'>
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label} className='py-1'>
                <p className='px-3 pb-1 pt-1.5 text-xs font-bold uppercase text-studio-ink-subtle'>
                  {g.label}
                </p>
                {g.items.map((c) => {
                  const name = nameOf(c);
                  const count = countsByChapter[c.id] ?? 0;
                  const isCurrent = c.id === selectedId;
                  return (
                    <button
                      key={c.id}
                      type='button'
                      role='option'
                      aria-selected={isCurrent}
                      data-chapter-option
                      data-testid={`chapter-switcher-option-${c.id}`}
                      onClick={() => choose(c)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors cursor-pointer focus-visible:bg-studio-paper-warm focus-visible:outline-none',
                        isCurrent ? 'bg-studio-accent-soft' : 'hover:bg-studio-paper-warm',
                      )}
                    >
                      <span className='min-w-0 flex-1 truncate'>
                        <span className='font-semibold text-studio-ink'>{name.base}</span>
                        {name.title && (
                          <span className='text-studio-ink-muted'> · {name.title}</span>
                        )}
                      </span>
                      {count > 0 && (
                        <span className='shrink-0 text-xs font-semibold text-studio-accent-text tabular-nums'>
                          {t('production.chapterCards.switcher.myWork', { count })}
                        </span>
                      )}
                      <PhasePill chapterStatus={c.status} variant='short' className='shrink-0' />
                      <Check
                        className={cn(
                          'size-4 shrink-0 text-studio-accent-text',
                          !isCurrent && 'invisible',
                        )}
                        aria-hidden='true'
                      />
                    </button>
                  );
                })}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
