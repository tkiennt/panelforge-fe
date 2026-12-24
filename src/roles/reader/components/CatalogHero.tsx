import React, { useEffect, useState } from 'react';
import { BookOpen, Bookmark, CalendarDays, Eye, Flame, Pause, Play } from 'lucide-react';
import type { PublicSeriesDto } from '@/services/catalog.service';
import { useTranslation } from '@/lib/i18n';
import { formatGenre } from '../genreLabel';
import { SeriesCover } from '@/shared/components/SeriesCover';
import reading from './art/reading.webp';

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
      <div className='pf-feature'>
        <img className='pf-reading-art' src={reading} alt='' />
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
                    data-long={item.title.length > 22}
                    aria-hidden={!active}
                  >
                    <span className='pf-banner-rank'>
                      <Flame size={16} aria-hidden='true' />
                      {featuredLabel}
                    </span>
                    <Heading className='pf-banner-title' title={item.title}>
                      {item.title}
                    </Heading>
                    <div className='pf-byline'>
                      {item.studioName}
                      {item.isCompleted && ' · ' + t('workspace.reader.catalog.statusCompleted')}
                    </div>
                    <div className='pf-banner-meta-row'>
                      {item.genre && (
                        <span>
                          <BookOpen size={15} aria-hidden='true' />
                          {formatGenre(item.genre, lang)}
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
              <button type='button' onClick={() => onOpen(current.id)} className='pf-banner-link'>
                {t('workspace.reader.catalog.details')}
              </button>
              {onSave && (
                <button
                  type='button'
                  onClick={() => onSave(current.id)}
                  className='pf-banner-save'
                  aria-label={t(
                    saved
                      ? 'workspace.reader.catalog.inReadLater'
                      : 'workspace.reader.catalog.readLater',
                  )}
                  title={t(
                    saved
                      ? 'workspace.reader.catalog.inReadLater'
                      : 'workspace.reader.catalog.readLater',
                  )}
                  aria-pressed={Boolean(saved)}
                  disabled={Boolean(savingId)}
                >
                  <Bookmark aria-hidden='true' />
                </button>
              )}
            </div>
          </div>
          <button
            type='button'
            className='pf-banner-cover'
            onClick={() => onOpen(current.id)}
            aria-label={current.title}
          >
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
          </button>
        </div>

        {count > 1 && (
          <div className='pf-banner-controls'>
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
            {!reducedMotion && (
              <button
                type='button'
                onClick={() => setPaused((value) => !value)}
                className='pf-banner-pause'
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
    </section>
  );
};
