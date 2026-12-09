import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  LayoutGrid,
  Moon,
  Pause,
  Play,
  Search,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { resolveCatalogImageUrl, type PublicSeriesDto } from '@/services/catalog.service';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';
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
  const backdrop = current.coverUrl ? resolveCatalogImageUrl(current.coverUrl) : undefined;
  const saved = savedIds?.includes(current.id);
  const weeklyViews = current.viewsLast7Days ?? 0;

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
        {backdrop && (
          <img
            key={current.id}
            src={backdrop}
            alt=''
            className='pf-banner-backdrop'
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        )}
        <div className='pf-banner-scrim' aria-hidden='true' />
        <div className='pf-banner-inner' aria-live={rotating ? 'off' : 'polite'}>
          <div className='pf-banner-copy'>
            <span className='pf-banner-rank'>
              <Flame size={16} aria-hidden='true' />
              {hasWeeklyViews
                ? t('workspace.reader.catalog.featuredRank', { rank: index + 1 })
                : featuredLabel}
            </span>
            <h1 className='pf-banner-title'>{current.title}</h1>
            <div className='pf-banner-meta-row'>
              {current.genre && (
                <span>
                  <BookOpen size={15} aria-hidden='true' />
                  {current.genre}
                </span>
              )}
              <span>
                <CalendarDays size={15} aria-hidden='true' />
                {chapterLine(current)}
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
            {current.synopsis && <p className='pf-banner-synopsis'>{current.synopsis}</p>}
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
            <SeriesCover
              key={current.id}
              title={current.title}
              coverUrl={current.coverUrl}
              priority={index === 0}
            />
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
        <ol className='pf-banner-rail-list'>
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
  active?: string;
  onSelect: (genre: string) => void;
  onBrowseAll: () => void;
  className?: string;
}

const genreIcon = (genre: string) => {
  if (/mystery|horror|kinh dị|bí ẩn/i.test(genre)) return Moon;
  if (/fantasy|viễn tưởng/i.test(genre)) return Sparkles;
  if (/action|kiếm hiệp|hành động/i.test(genre)) return Swords;
  if (/strategy|chiến thuật/i.test(genre)) return Search;
  return BookOpen;
};

export const GenreRibbon: React.FC<GenreRibbonProps> = ({
  genres,
  active,
  onSelect,
  onBrowseAll,
  className = '',
}) => {
  const { t } = useTranslation();
  return (
    <nav
      className={`pf-genre-ribbon ${className}`}
      aria-label={t('workspace.reader.catalog.exploreGenres')}
    >
      <button
        type='button'
        onClick={onBrowseAll}
        className='pf-genre-btn'
        data-active={active === undefined || active === ''}
        aria-pressed={active === undefined ? undefined : active === ''}
      >
        <LayoutGrid size={16} aria-hidden='true' />
        {t('workspace.reader.catalog.genreAll')}
      </button>
      {genres.map((genre) => {
        const Icon = genreIcon(genre);
        return (
          <button
            key={genre}
            type='button'
            onClick={() => onSelect(genre)}
            className='pf-genre-btn'
            data-active={active === genre}
            aria-pressed={active === undefined ? undefined : active === genre}
          >
            <Icon size={16} aria-hidden='true' />
            {genre}
          </button>
        );
      })}
    </nav>
  );
};
