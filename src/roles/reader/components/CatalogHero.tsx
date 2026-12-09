import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Pause,
  Play,
  Trophy,
} from 'lucide-react';
import { resolveCatalogImageUrl, type PublicSeriesDto } from '@/services/catalog.service';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { useReaderSelectionIndicator } from './useReaderSelectionIndicator';
import './catalog-banner.css';

interface CatalogHeroProps {
  items: PublicSeriesDto[];
  onOpen: (seriesId: string) => void;
  onRead: (seriesId: string) => void;
  onRanking: () => void;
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
  onRanking,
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
  const railRef = useReaderSelectionIndicator<HTMLOListElement>(current?.id ?? '');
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
  const saved = savedIds?.includes(current.id);

  return (
    <section
      className='pf-banner-wrap pf-reader-frame'
      aria-roledescription='carousel'
      aria-label={featuredLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className='pf-banner-stage'>
        {items.map(
          (item, i) =>
            item.coverUrl && (
              <img
                key={item.id}
                src={resolveCatalogImageUrl(item.coverUrl)}
                alt=''
                aria-hidden='true'
                className='pf-banner-backdrop'
                data-current={i === index}
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            ),
        )}
        <div className='pf-banner-scrim' aria-hidden='true' />
        <div className='pf-banner-inner' aria-live={rotating ? 'off' : 'polite'}>
          <div className='pf-banner-copy'>
            <div className='pf-banner-stories'>
              {items.map((item, i) => {
                const active = i === index;
                const Heading = active ? 'h1' : 'h2';
                const weeklyViews = item.viewsLast7Days ?? 0;
                return (
                  <div
                    key={item.id}
                    className='pf-banner-story'
                    data-current={active}
                    aria-hidden={!active}
                  >
                    <span className='pf-banner-rank'>
                      <Flame size={16} aria-hidden='true' />
                      {hasWeeklyViews
                        ? t('workspace.reader.catalog.featuredRank', { rank: i + 1 })
                        : featuredLabel}
                    </span>
                    <Heading className='pf-banner-title'>{item.title}</Heading>
                    <div className='pf-banner-meta-row'>
                      {item.genre && (
                        <span>
                          <BookOpen size={15} aria-hidden='true' />
                          {item.genre}
                        </span>
                      )}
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
                    {item.synopsis && <p className='pf-banner-synopsis'>{item.synopsis}</p>}
                  </div>
                );
              })}
            </div>
            <div className='pf-banner-actions'>
              <button type='button' onClick={() => onRead(current.id)} className='pf-banner-cta'>
                <Play size={16} aria-hidden='true' />
                {t('workspace.reader.catalog.readNow')}
              </button>
              <button
                type='button'
                onClick={() => onOpen(current.id)}
                className='pf-banner-secondary'
              >
                {t('workspace.reader.catalog.details')}
              </button>
              {onSave && (
                <button
                  type='button'
                  onClick={() => onSave(current.id)}
                  className='pf-banner-secondary'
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
          <div className='pf-banner-cover'>
            {items.map((item, i) => (
              <div
                key={item.id}
                className='pf-banner-cover-layer'
                data-current={i === index}
                aria-hidden={i !== index}
              >
                <SeriesCover title={item.title} coverUrl={item.coverUrl} priority={i === 0} />
              </div>
            ))}
          </div>
        </div>

        {count > 1 && (
          <div className='pf-banner-controls'>
            <button
              type='button'
              onClick={() => go(-1)}
              aria-label={t('workspace.reader.catalog.heroPrev')}
              className='pf-banner-arrow'
            >
              <ChevronLeft size={18} aria-hidden='true' />
            </button>
            {items.map((item, i) => (
              <button
                key={item.id}
                type='button'
                onClick={() => setSlide(i)}
                aria-label={item.title}
                aria-current={i === index ? 'true' : undefined}
                className='pf-banner-dot'
              />
            ))}
            <button
              type='button'
              onClick={() => go(1)}
              aria-label={t('workspace.reader.catalog.heroNext')}
              className='pf-banner-arrow'
            >
              <ChevronRight size={18} aria-hidden='true' />
            </button>
            {!reducedMotion && (
              <button
                type='button'
                onClick={() => setPaused((value) => !value)}
                className='pf-banner-arrow'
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
      </div>

      <aside className='pf-banner-rail' aria-label={featuredLabel}>
        <div className='pf-banner-rail-head'>
          <h2>
            <Flame size={19} aria-hidden='true' />
            {featuredLabel}
          </h2>
          <button type='button' onClick={onRanking} className='pf-banner-rail-link'>
            <Trophy size={16} aria-hidden='true' />
            <span className='sr-only'>{t('workspace.reader.catalog.tabRanking')}</span>
          </button>
        </div>
        <ol ref={railRef} className='pf-banner-rail-list pf-reader-selection'>
          {items.map((item, i) => (
            <li key={item.id}>
              <button
                type='button'
                onClick={() => setSlide(i)}
                aria-current={i === index ? 'true' : undefined}
                className='pf-banner-rail-item'
              >
                <span className='pf-banner-rail-num'>{i + 1}</span>
                <SeriesCover
                  title={item.title}
                  coverUrl={item.coverUrl}
                  className='pf-banner-rail-cover'
                />
                <span className='pf-banner-rail-text'>
                  <strong>{item.title}</strong>
                  <span>{chapterLine(item)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </aside>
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
  const { t } = useTranslation();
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
                    {genre}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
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
    </nav>
  );
};
