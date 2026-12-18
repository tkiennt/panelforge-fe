import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pause,
  Play,
} from 'lucide-react';
import { resolveCatalogImageUrl, type PublicSeriesDto } from '@/services/catalog.service';
import { useTranslation } from '@/lib/i18n';
import { useReaderSelectionIndicator } from './useReaderSelectionIndicator';
import './catalog-banner.css';
import './reader-redesign.css';
import { formatGenre } from '../genreLabel';

interface CatalogHeroProps {
  items: PublicSeriesDto[];
  onOpen: (seriesId: string) => void;
  onRead: (seriesId: string) => void;
  onSave?: (seriesId: string) => void;
  savedIds?: string[];
  savingId?: string | null;
  chapterLine: (item: PublicSeriesDto) => string;
}

const ROTATE_MS = 7000;

export const CatalogHero: React.FC<CatalogHeroProps> = ({
  items,
  onOpen,
  onRead,
  onSave,
  savedIds,
  savingId,
  chapterLine,
}) => {
  const { t, lang } = useTranslation();
  const [slide, setSlide] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const count = items.length;
  const index = count ? slide % count : 0;
  const current = items[index];
  const hasWeeklyViews = (items[0]?.viewsLast7Days ?? 0) > 0;
  const featuredLabel = t(
    hasWeeklyViews
      ? 'workspace.reader.catalog.featuredLabel'
      : 'workspace.reader.catalog.spotlight',
  );
  const formatter = new Intl.NumberFormat(lang, { notation: 'compact' });

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const rotating = count > 1 && !paused && !reducedMotion && !hovered && !focused;
  useEffect(() => {
    if (!rotating) return;
    const timer = window.setTimeout(() => setSlide((value) => (value + 1) % count), ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [count, index, rotating]);

  if (!current) return null;
  const go = (delta: number) => setSlide((value) => (value + delta + count) % count);

  return (
    <section
      className='pf-rd-hero'
      aria-roledescription='carousel'
      aria-label={featuredLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      {items.map(
        (item, i) =>
          item.coverUrl && (
            <img
              key={item.id}
              src={resolveCatalogImageUrl(item.coverUrl)}
              alt=''
              aria-hidden='true'
              className='pf-rd-hero-backdrop'
              data-current={i === index}
              fetchPriority={i === 0 ? 'high' : undefined}
              loading={i === 0 ? 'eager' : 'lazy'}
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          ),
      )}
      <div className='pf-rd-hero-scrim' aria-hidden='true' />
      <div className='pf-rd-hero-inner' aria-live={rotating ? 'off' : 'polite'}>
        {items.map((item, i) => {
          const active = i === index;
          const Heading = active ? 'h1' : 'h2';
          const weeklyViews = item.viewsLast7Days ?? 0;
          const saved = savedIds?.includes(item.id);
          return (
            <div
              key={item.id}
              className='pf-rd-hero-story'
              data-current={active}
              aria-hidden={!active}
              inert={!active}
            >
              <span className='pf-rd-hero-genre'>
                {formatGenre(item.genre, lang) ||
                  (hasWeeklyViews
                    ? t('workspace.reader.catalog.featuredRank', { rank: i + 1 })
                    : featuredLabel)}
              </span>
              <Heading className='pf-rd-hero-title'>{item.title}</Heading>
              <div className='pf-rd-hero-meta'>
                <span>
                  <CalendarDays size={15} aria-hidden='true' />
                  {chapterLine(item)}
                </span>
                {weeklyViews > 0 && (
                  <span
                    aria-label={t('workspace.reader.catalog.weeklyViews', {
                      count: formatter.format(weeklyViews),
                    })}
                  >
                    <Eye size={15} aria-hidden='true' />
                    {formatter.format(weeklyViews)}
                  </span>
                )}
              </div>
              {item.synopsis && <p className='pf-rd-hero-synopsis'>{item.synopsis}</p>}
              <div className='pf-rd-hero-actions'>
                <button type='button' onClick={() => onRead(item.id)} className='pf-rd-hero-cta'>
                  {t('workspace.reader.catalog.readNow')}
                </button>
                <button type='button' onClick={() => onOpen(item.id)} className='pf-rd-hero-ghost'>
                  {t('workspace.reader.catalog.details')}
                </button>
                {onSave && (
                  <button
                    type='button'
                    onClick={() => onSave(item.id)}
                    className='pf-rd-hero-ghost'
                    aria-pressed={Boolean(saved)}
                    disabled={Boolean(savingId)}
                  >
                    {saved ? (
                      <Check size={16} aria-hidden='true' />
                    ) : (
                      <Bookmark size={16} aria-hidden='true' />
                    )}
                    {t(
                      saved
                        ? 'workspace.reader.catalog.inReadLater'
                        : 'workspace.reader.catalog.readLater',
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className='pf-rd-hero-controls'>
          <button
            type='button'
            onClick={() => go(-1)}
            aria-label={t('workspace.reader.catalog.heroPrev')}
            className='pf-rd-hero-arrow'
          >
            <ChevronLeft size={18} aria-hidden='true' />
          </button>
          <div className='pf-rd-hero-dots'>
            {items.map((item, i) => (
              <button
                key={item.id}
                type='button'
                onClick={() => setSlide(i)}
                aria-label={item.title}
                aria-current={i === index ? 'true' : undefined}
                className='pf-rd-hero-dot'
              />
            ))}
          </div>
          <button
            type='button'
            onClick={() => go(1)}
            aria-label={t('workspace.reader.catalog.heroNext')}
            className='pf-rd-hero-arrow'
          >
            <ChevronRight size={18} aria-hidden='true' />
          </button>
          {!reducedMotion && (
            <button
              type='button'
              onClick={() => setPaused((value) => !value)}
              className='pf-rd-hero-arrow'
              aria-label={t(
                paused
                  ? 'workspace.reader.catalog.resumeCarousel'
                  : 'workspace.reader.catalog.pauseCarousel',
              )}
            >
              {paused ? (
                <Play size={15} aria-hidden='true' />
              ) : (
                <Pause size={15} aria-hidden='true' />
              )}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

interface GenreRibbonProps {
  genres: string[];
  active: string;
  onSelect: (genre: string) => void;
  onBrowseAll: () => void;
}

export const GenreRibbon: React.FC<GenreRibbonProps> = ({
  genres,
  active,
  onSelect,
  onBrowseAll,
}) => {
  const { t, lang } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const selectedRef = useRef<HTMLLIElement>(null);
  const genreIndicatorRef = useReaderSelectionIndicator<HTMLUListElement>(active);
  const attachList = useCallback(
    (list: HTMLUListElement | null) => {
      listRef.current = list;
      genreIndicatorRef(list);
    },
    [genreIndicatorRef],
  );
  const [edges, setEdges] = useState({ start: false, end: false });

  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    const list = listRef.current;
    if (!viewport || !list) return;

    const updateEdges = () => {
      const start = viewport.scrollLeft > 1;
      const end = viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 1;
      setEdges((previous) =>
        previous.start === start && previous.end === end ? previous : { start, end },
      );
    };
    const revealSelected = () => {
      const selected = selectedRef.current;
      if (selected) {
        const viewportBounds = viewport.getBoundingClientRect();
        const bounds = selected.getBoundingClientRect();
        if (bounds.left < viewportBounds.left - 1) {
          viewport.scrollLeft += bounds.left - viewportBounds.left;
        } else if (bounds.right > viewportBounds.right + 1) {
          viewport.scrollLeft += bounds.right - viewportBounds.right;
        }
      }
      updateEdges();
    };

    revealSelected();
    viewport.addEventListener('scroll', updateEdges, { passive: true });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(viewport);
    observer.observe(list);
    return () => {
      viewport.removeEventListener('scroll', updateEdges);
      observer.disconnect();
    };
  }, [active, genres]);

  return (
    <nav className='pf-genre-ribbon' aria-label={t('workspace.reader.catalog.exploreGenres')}>
      <button
        type='button'
        onClick={onBrowseAll}
        className='pf-genre-btn pf-genre-all-btn'
        data-active={active === ''}
        aria-pressed={active === ''}
      >
        <Check size={15} className='pf-genre-check' aria-hidden='true' />
        {t('workspace.reader.catalog.genreAll')}
      </button>
      <div className='pf-genre-track' data-more-start={edges.start} data-more-end={edges.end}>
        <div className='pf-genre-scroll' ref={scrollRef}>
          <ul className='pf-genre-list pf-reader-selection' ref={attachList}>
            {genres.map((genre) => {
              const selected = active === genre;
              return (
                <li key={genre} ref={selected ? selectedRef : undefined}>
                  <button
                    type='button'
                    onClick={() => onSelect(genre)}
                    className='pf-genre-btn'
                    data-active={selected}
                    aria-pressed={selected}
                  >
                    <Check size={15} className='pf-genre-check' aria-hidden='true' />
                    {formatGenre(genre, lang)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </nav>
  );
};
