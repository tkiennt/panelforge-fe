import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Popover } from '@/shared/ui/Popover';
import { SearchInput } from '@/shared/ui/Field';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { phaseTokens, type ProductionPhaseKey } from '@/shared/ui/dashboard/statusTokens';
import { normalizeText } from '@/shared/features/pipeline-board/productionBoard.utils';
import type { ChapterDto } from '@/services/chapter.service';
import { resolveChapterPhase } from './chapterPhaseUtils';
import { Pressable } from '@/shared/ui/Pressable';

type SwitcherChapter = Pick<ChapterDto, 'id' | 'chapterNumber' | 'title' | 'status'>;
type Tone = 'mine' | 'active' | 'published';

export interface ChapterSwitcherProps<T extends SwitcherChapter> {
  /** Chương theo thứ tự hiển thị: đang sản xuất trước, đã phát hành sau. */
  chapters: T[];
  selectedId: string;
  /** Số việc của người xem theo id chương. */
  countsByChapter?: Record<string, number>;
  onSelect: (chapter: T) => void;
  /** `flat`: nút vuông trung tính, luôn có ô tìm bỏ dấu, dùng cho đầu trang Producer và Editor. */
  variant?: 'default' | 'flat';
  /** Ghi đè giai đoạn hiển thị ở chế độ `flat` (vd suy từ thống kê duyệt của Producer). */
  getPhase?: (chapter: T) => ProductionPhaseKey;
}

const SEARCH_MIN = 8;

const TONE_TILE: Record<Tone, string> = {
  mine: 'bg-orange-600 text-white',
  active: 'bg-blue-600 text-white',
  published: 'bg-emerald-600 text-white',
};

const stepClass =
  'grid h-12 w-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink-subtle transition-colors hover:text-studio-ink focus-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-studio-ink-subtle';

function ChapterTile({ number, tone }: { number: number; tone: Tone }) {
  return (
    <span
      aria-hidden='true'
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-md font-mono text-xs font-bold tabular-nums',
        TONE_TILE[tone],
      )}
    >
      {number}
    </span>
  );
}

/**
 * Chọn chương cho vai sáng tạo khi series có nhiều chương. Nút hiện chương đang mở, công đoạn
 * và số việc của bạn; menu chia nhóm "Có việc của bạn", "Đang sản xuất", "Đã phát hành".
 */
export function ChapterSwitcher<T extends SwitcherChapter>({
  chapters,
  selectedId,
  countsByChapter = {},
  onSelect,
  variant = 'default',
  getPhase,
}: ChapterSwitcherProps<T>) {
  const { t } = useTranslation('production');
  const { t: tShared } = useTranslation('shared');
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const isFlat = variant === 'flat';
  const index = chapters.findIndex((c) => c.id === selectedId);
  const current = chapters[index];

  const nameOf = (c: SwitcherChapter) => {
    const base = t('production.chapterCards.defaultChapterTitle', { number: c.chapterNumber });
    const title = c.title?.trim();
    return { base, title: title && title.toLowerCase() !== base.toLowerCase() ? title : '' };
  };

  useEffect(() => {
    if (!isFlat || !open) return;
    const frame = requestAnimationFrame(() => {
      listRef.current
        ?.querySelector<HTMLElement>("[aria-selected='true']")
        ?.scrollIntoView?.({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [isFlat, open, selectedId]);

  const flatMatches = useMemo(() => {
    if (!isFlat) return [];
    const q = normalizeText(query);
    if (!q) return chapters;
    return chapters.filter((c) => {
      const base = t('production.chapterCards.defaultChapterTitle', { number: c.chapterNumber });
      const title = c.title?.trim();
      const label = title && title.toLowerCase() !== base.toLowerCase() ? title : '';
      return normalizeText(`${c.chapterNumber} ${base} ${label}`).includes(q);
    });
  }, [isFlat, chapters, query, t]);

  const toneOf = (c: SwitcherChapter): Tone =>
    (countsByChapter[c.id] ?? 0) > 0
      ? 'mine'
      : resolveChapterPhase(c.status) === 'published'
        ? 'published'
        : 'active';

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (c: SwitcherChapter) =>
      !q || String(c.chapterNumber) === q || (c.title ?? '').toLowerCase().includes(q);
    const buckets: Record<Tone, T[]> = { mine: [], active: [], published: [] };
    for (const c of chapters) {
      if (!match(c)) continue;
      if ((countsByChapter[c.id] ?? 0) > 0) buckets.mine.push(c);
      else if (resolveChapterPhase(c.status) === 'published') buckets.published.push(c);
      else buckets.active.push(c);
    }
    return [
      { key: 'mine', label: t('production.chapterCards.switcher.groupMine'), items: buckets.mine },
      {
        key: 'active',
        label: t('production.chapterCards.switcher.groupActive'),
        items: buckets.active,
      },
      {
        key: 'published',
        label: t('production.chapterCards.switcher.groupPublished'),
        items: buckets.published,
      },
    ].filter((g) => g.items.length > 0);
  }, [chapters, countsByChapter, query, t]);

  if (!current) return null;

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

  if (isFlat) {
    const flatStepClass =
      'grid size-10 shrink-0 cursor-pointer place-items-center rounded-none border border-studio-ink bg-studio-paper-pure text-studio-ink transition-colors hover:bg-studio-hover focus-ring disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-studio-paper-pure';
    const currentFullLabel = currentName.title
      ? `${currentName.base} · ${currentName.title}`
      : currentName.base;

    return (
      <div className='flex min-w-0 items-center gap-2 max-md:flex-1' data-testid='chapter-switcher'>
        <Pressable
          type='button'
          className={flatStepClass}
          disabled={!prev}
          onClick={() => prev && onSelect(prev)}
          aria-label={t('production.chapterCards.switcher.prev')}
          title={t('production.chapterCards.switcher.prev')}
          data-testid='chapter-switcher-prev'
        >
          <ChevronLeft className='size-4' aria-hidden='true' />
        </Pressable>
        <Popover
          placement='bottom-start'
          className='w-[min(22.5rem,calc(100vw-2rem))] rounded-none border border-studio-ink bg-studio-paper-pure p-0 shadow-none'
          data-testid='chapter-switcher-menu'
          initialFocusRef={searchRef}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen);
            if (!nextOpen) setQuery('');
          }}
          onKeyDown={onMenuKeyDown}
          trigger={(props, { open: triggerOpen }) => (
            <Pressable
              type='button'
              {...props}
              aria-label={`${t('production.chapterCards.selectChapterAria')}: ${currentFullLabel}`}
              aria-haspopup='listbox'
              aria-expanded={triggerOpen}
              data-testid='chapter-switcher-trigger'
              className='flex h-10 min-w-0 max-w-full cursor-pointer items-center gap-2.5 rounded-none border border-studio-ink bg-studio-paper-pure px-3.5 text-left text-base font-bold text-studio-ink transition-colors hover:bg-studio-hover focus-ring max-md:flex-1 max-md:px-2.5 max-md:text-sm'
            >
              <span className='min-w-0 truncate' title={currentFullLabel}>
                <span className='text-studio-accent-text'>{currentName.base}</span>
                {currentName.title && ` · ${currentName.title}`}
              </span>
              <ChevronDown
                aria-hidden='true'
                className={cn(
                  'ml-auto size-4 shrink-0 text-studio-ink-muted transition-transform motion-reduce:transition-none',
                  triggerOpen && 'rotate-180',
                )}
              />
            </Pressable>
          )}
        >
          {({ close }) => (
            <>
              <input
                ref={searchRef}
                type='search'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('production.chapterCards.switcher.search')}
                aria-label={t('production.chapterHead.searchChapter', 'Tìm chương')}
                autoComplete='off'
                spellCheck={false}
                data-testid='chapter-switcher-search'
                className='h-11 w-full rounded-none border-0 border-b border-studio-line bg-studio-paper-pure px-3.5 text-sm text-studio-ink placeholder:text-studio-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--studio-focus-ring)]'
              />
              {flatMatches.length === 0 ? (
                <p className='px-3.5 py-3.5 text-sm text-studio-ink-muted'>
                  {t('production.chapterCards.switcher.noMatch')}
                </p>
              ) : (
                <ul ref={listRef} role='listbox' className='max-h-[18.75rem] overflow-y-auto'>
                  {flatMatches.map((c) => {
                    const name = nameOf(c);
                    const selected = c.id === selectedId;
                    const phase = getPhase ? getPhase(c) : resolveChapterPhase(c);
                    const phaseToken = phaseTokens[phase] ?? phaseTokens.preProduction;
                    const phaseText = tShared(phaseToken.fullLabelKey, phaseToken.defaultFullLabel);
                    const labelText = name.title || name.base;
                    return (
                      <li key={c.id}>
                        <Pressable
                          type='button'
                          role='option'
                          aria-selected={selected}
                          aria-current={selected ? 'true' : undefined}
                          data-chapter-option
                          data-testid={`chapter-switcher-option-${c.id}`}
                          onClick={() => {
                            close();
                            if (!selected) onSelect(c);
                          }}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-3 border-b border-studio-line-soft px-3.5 py-2.5 text-left text-sm text-studio-ink transition-colors last:border-b-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--studio-focus-ring)]',
                            selected ? 'bg-studio-hover font-semibold' : 'hover:bg-studio-hover',
                          )}
                        >
                          <span className='w-8 shrink-0 font-bold tabular-nums text-studio-ink'>
                            {c.chapterNumber}
                          </span>
                          <span className='min-w-0 flex-1 truncate' title={labelText}>
                            {labelText}
                          </span>
                          {(countsByChapter[c.id] ?? 0) > 0 && (
                            <span className='shrink-0 whitespace-nowrap text-xs font-semibold text-studio-accent-text'>
                              {t('production.chapterCards.switcher.myWork', {
                                count: countsByChapter[c.id],
                              })}
                            </span>
                          )}
                          <span className='ml-auto shrink-0 whitespace-nowrap text-xs text-studio-ink-muted'>
                            {phaseText}
                          </span>
                        </Pressable>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Popover>
        <Pressable
          type='button'
          className={flatStepClass}
          disabled={!next}
          onClick={() => next && onSelect(next)}
          aria-label={t('production.chapterCards.switcher.next')}
          title={t('production.chapterCards.switcher.next')}
          data-testid='chapter-switcher-next'
        >
          <ChevronRight className='size-4' aria-hidden='true' />
        </Pressable>
      </div>
    );
  }

  return (
    <div className='flex w-full max-w-xl items-center gap-1.5' data-testid='chapter-switcher'>
      <Pressable
        type='button'
        className={stepClass}
        disabled={!prev}
        onClick={() => prev && onSelect(prev)}
        aria-label={t('production.chapterCards.switcher.prev')}
        title={t('production.chapterCards.switcher.prev')}
        data-testid='chapter-switcher-prev'
      >
        <ChevronLeft className='size-4' aria-hidden='true' />
      </Pressable>
      <Popover
        placement='bottom-start'
        className='w-[min(26rem,calc(100vw-1rem))] p-1.5'
        data-testid='chapter-switcher-menu'
        initialFocusRef={chapters.length >= SEARCH_MIN ? searchRef : undefined}
        onOpenChange={(open) => {
          if (!open) setQuery('');
        }}
        onKeyDown={onMenuKeyDown}
        trigger={(props, { open }) => (
          <Pressable
            type='button'
            {...props}
            aria-label={t('production.chapterCards.selectChapterAria')}
            aria-haspopup='listbox'
            data-testid='chapter-switcher-trigger'
            className={cn(
              'flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border bg-studio-paper-pure pl-2.5 pr-3 text-left transition-colors focus-ring',
              open ? 'border-studio-accent' : 'border-studio-line-soft hover:border-studio-line',
            )}
          >
            <ChapterTile number={current.chapterNumber} tone={toneOf(current)} />
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-sm font-semibold text-studio-ink'>
                {currentName.base}
                {currentName.title && (
                  <span className='font-medium text-studio-ink-muted'> · {currentName.title}</span>
                )}
              </span>
              {currentCount > 0 && (
                <span className='block truncate text-xs font-semibold text-studio-accent-text'>
                  {t('production.chapterCards.switcher.myWork', { count: currentCount })}
                </span>
              )}
            </span>
            <PhasePill chapterStatus={current.status} variant='short' className='shrink-0' />
            <ChevronDown
              aria-hidden='true'
              className={cn(
                'size-4 shrink-0 text-studio-ink-subtle transition-transform motion-reduce:transition-none',
                open && 'rotate-180',
              )}
            />
          </Pressable>
        )}
      >
        {({ close }) => (
          <>
            {chapters.length >= SEARCH_MIN && (
              <SearchInput
                ref={searchRef}
                size='sm'
                className='mb-1'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onClear={() => setQuery('')}
                clearLabel={t('production.chapterCards.switcher.clearSearch')}
                placeholder={t('production.chapterCards.switcher.search')}
                aria-label={t('production.chapterCards.switcher.search')}
                autoComplete='off'
                spellCheck={false}
                data-testid='chapter-switcher-search'
              />
            )}
            {groups.length === 0 ? (
              <p className='px-3 py-4 text-center text-xs text-studio-ink-subtle'>
                {t('production.chapterCards.switcher.noMatch')}
              </p>
            ) : (
              <div className='max-h-80 overflow-y-auto' role='listbox'>
                {groups.map((g) => (
                  <section key={g.key} aria-label={g.label}>
                    <p className='px-2.5 pb-1 pt-2 text-xs font-semibold text-studio-ink-subtle'>
                      {g.label}
                    </p>
                    {g.items.map((c) => {
                      const name = nameOf(c);
                      const count = countsByChapter[c.id] ?? 0;
                      const selected = c.id === selectedId;
                      return (
                        <Pressable
                          key={c.id}
                          type='button'
                          role='option'
                          aria-selected={selected}
                          data-chapter-option
                          data-testid={`chapter-switcher-option-${c.id}`}
                          onClick={() => {
                            close();
                            if (!selected) onSelect(c);
                          }}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors focus-ring',
                            selected ? 'bg-studio-accent-soft' : 'hover:bg-studio-hover',
                          )}
                        >
                          <ChapterTile number={c.chapterNumber} tone={toneOf(c)} />
                          <span className='min-w-0 flex-1 truncate text-sm font-semibold text-studio-ink'>
                            {name.base}
                            {name.title && (
                              <span className='font-medium text-studio-ink-muted'>
                                {' '}
                                · {name.title}
                              </span>
                            )}
                          </span>
                          {count > 0 && (
                            <span className='shrink-0 text-xs font-semibold text-studio-accent-text'>
                              {t('production.chapterCards.switcher.myWork', { count })}
                            </span>
                          )}
                          <PhasePill
                            chapterStatus={c.status}
                            variant='short'
                            className='shrink-0'
                          />
                          <Check
                            aria-hidden='true'
                            className={cn(
                              'size-4 shrink-0 text-studio-accent-text',
                              !selected && 'invisible',
                            )}
                          />
                        </Pressable>
                      );
                    })}
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </Popover>
      <Pressable
        type='button'
        className={stepClass}
        disabled={!next}
        onClick={() => next && onSelect(next)}
        aria-label={t('production.chapterCards.switcher.next')}
        title={t('production.chapterCards.switcher.next')}
        data-testid='chapter-switcher-next'
      >
        <ChevronRight className='size-4' aria-hidden='true' />
      </Pressable>
    </div>
  );
}
