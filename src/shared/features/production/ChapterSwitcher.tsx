/* Lucian UX/UI Prompt #430 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#430 */
import React, { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import type { ChapterDto } from '@/services/chapter.service';
import { resolveChapterPhase } from './chapterPhaseUtils';
import '@/styles/modules/lucian/lucian-430-chapter-switcher.css';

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
  const [open, setOpen] = useState(false);
  // Chương mở lúc đầu không chạy hiệu ứng đổi chương; chỉ khi người dùng chuyển chương.
  const firstIdRef = useRef(selectedId);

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
    setOpen(e.newState === 'open');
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

  const toneOf = (c: SwitcherChapter) =>
    (countsByChapter[c.id] ?? 0) > 0
      ? 'mine'
      : resolveChapterPhase(c.status) === 'published'
        ? 'published'
        : 'active';
  const currentName = nameOf(current);
  const currentCount = countsByChapter[current.id] ?? 0;
  const prev = index > 0 ? chapters[index - 1] : undefined;
  const next = index < chapters.length - 1 ? chapters[index + 1] : undefined;
  const swapped = current.id !== firstIdRef.current;
  let optionIndex = 0;

  return (
    <div className='ux u430c' data-testid='chapter-switcher'>
      <button
        type='button'
        className='u430c-step'
        disabled={!prev}
        onClick={() => prev && onSelect(prev)}
        aria-label={t('production.chapterCards.switcher.prev')}
        title={t('production.chapterCards.switcher.prev')}
        data-testid='chapter-switcher-prev'
      >
        <ChevronLeft aria-hidden='true' />
      </button>
      <button
        type='button'
        ref={triggerRef}
        popoverTarget={popoverId}
        aria-label={t('production.chapterCards.selectChapterAria')}
        aria-haspopup='listbox'
        aria-expanded={open}
        data-testid='chapter-switcher-trigger'
        className='u430c-tr'
      >
        <span key={current.id} className={cn('u430c-who', swapped && 'is-new')}>
          <span className='u430c-av' data-tone={toneOf(current)} aria-hidden='true'>
            {current.chapterNumber}
          </span>
          <span className='u430c-tx'>
            <b>
              {currentName.base}
              {currentName.title && <span> · {currentName.title}</span>}
            </b>
            {currentCount > 0 && (
              <small>{t('production.chapterCards.switcher.myWork', { count: currentCount })}</small>
            )}
          </span>
        </span>
        <PhasePill chapterStatus={current.status} variant='short' className='u430c-ph shrink-0' />
        <ChevronDown aria-hidden='true' />
      </button>
      <button
        type='button'
        className='u430c-step'
        disabled={!next}
        onClick={() => next && onSelect(next)}
        aria-label={t('production.chapterCards.switcher.next')}
        title={t('production.chapterCards.switcher.next')}
        data-testid='chapter-switcher-next'
      >
        <ChevronRight aria-hidden='true' />
      </button>

      <div
        id={popoverId}
        popover='auto'
        onToggle={onToggle}
        onKeyDown={onMenuKeyDown}
        data-testid='chapter-switcher-menu'
        className='pf-sb-popover-menu u430c-pop'
      >
        {chapters.length >= SEARCH_MIN && (
          <label className='u430c-s'>
            <Search aria-hidden='true' />
            <input
              ref={searchRef}
              type='search'
              className='u430c-q'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('production.chapterCards.switcher.search')}
              aria-label={t('production.chapterCards.switcher.search')}
              autoComplete='off'
              spellCheck={false}
              data-testid='chapter-switcher-search'
            />
          </label>
        )}
        {groups.length === 0 ? (
          <p className='u430c-no'>{t('production.chapterCards.switcher.noMatch')}</p>
        ) : (
          <div className='u430c-lb' role='listbox'>
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label}>
                <p className='u430c-g'>{g.label}</p>
                {g.items.map((c) => {
                  const name = nameOf(c);
                  const count = countsByChapter[c.id] ?? 0;
                  return (
                    <button
                      key={c.id}
                      type='button'
                      role='option'
                      aria-selected={c.id === selectedId}
                      data-chapter-option
                      data-testid={`chapter-switcher-option-${c.id}`}
                      onClick={() => choose(c)}
                      className='u430c-o'
                      style={{ '--i': optionIndex++ } as React.CSSProperties}
                    >
                      <span className='u430c-av' data-tone={toneOf(c)} aria-hidden='true'>
                        {c.chapterNumber}
                      </span>
                      <b>
                        {name.base}
                        {name.title && <span> · {name.title}</span>}
                      </b>
                      {count > 0 && (
                        <small>{t('production.chapterCards.switcher.myWork', { count })}</small>
                      )}
                      <PhasePill
                        chapterStatus={c.status}
                        variant='short'
                        className='u430c-ph shrink-0'
                      />
                      <svg className='u430c-ck' viewBox='0 0 24 24' aria-hidden='true'>
                        <path
                          d='m5 12.5 4.5 4.5L19 7.5'
                          fill='none'
                          stroke='currentColor'
                          strokeWidth='2.6'
                          strokeLinecap='round'
                          strokeLinejoin='round'
                        />
                      </svg>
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
