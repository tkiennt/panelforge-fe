import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Layers } from 'lucide-react';
import { resolveCatalogImageUrl, type PublicSeriesDto } from '@/services/catalog.service';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';
import './catalog-banner.css';

interface CatalogHeroProps {
  /** Truyện nổi bật theo lượt đọc tuần (đã xếp hạng sẵn), tối đa vài bộ. */
  items: PublicSeriesDto[];
  onOpen: (seriesId: string) => void;
  /** Thông tin số chương / cập nhật của một truyện. */
  metaLine: (item: PublicSeriesDto) => string;
  /** Danh sách thể loại hiển thị trên dải nổi phía dưới banner. */
  genres?: string[];
  onSelectGenre?: (genre: string) => void;
  onBrowseAll?: () => void;
}

const ROTATE_MS = 7000;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Banner trưng bày từng bộ truyện nổi bật (căn thẳng khung 80rem) kèm thanh chọn nhanh bên phải
 * và dải thể loại nổi phía dưới.
 */
export const CatalogHero: React.FC<CatalogHeroProps> = ({
  items,
  onOpen,
  metaLine,
  genres = [],
  onSelectGenre,
  onBrowseAll,
}) => {
  const { t, lang } = useTranslation();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = items.length;
  const current = items[Math.min(index, count - 1)];
  const views = new Intl.NumberFormat(lang, { notation: 'compact' });

  useEffect(() => {
    if (count < 2 || paused || prefersReducedMotion()) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (!current) return null;
  const go = (delta: number) => setIndex((i) => (i + delta + count) % count);
  const bg = current.coverUrl ? resolveCatalogImageUrl(current.coverUrl) : null;
  const showRibbon = genres.length > 0 && (onSelectGenre || onBrowseAll);

  return (
    <div className='pf-banner-wrap'>
      <section
        aria-roledescription='carousel'
        aria-label={t('workspace.reader.catalog.featuredLabel')}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
        className='pf-banner-stage'
      >
        {bg && (
          <img
            key={`bg-${current.id}`}
            src={bg}
            alt=''
            aria-hidden='true'
            width={1440}
            height={480}
            className='pf-banner-backdrop'
          />
        )}
        <div className='pf-banner-scrim' aria-hidden='true' />

        <div className='pf-banner-inner'>
          <div key={current.id} className='pf-banner-main pf-banner-slide'>
            <button
              type='button'
              onClick={() => onOpen(current.id)}
              className='pf-banner-art-btn'
              aria-label={current.title}
            >
              <SeriesCover title={current.title} coverUrl={current.coverUrl} priority />
            </button>

            <div className='pf-banner-copy'>
              <span className='pf-banner-rank'>
                {t('workspace.reader.catalog.featuredRank', { rank: index + 1 })}
              </span>
              <h2 className='pf-banner-title'>{current.title}</h2>
              <div className='pf-banner-meta-row'>
                <span className='pf-banner-tag'>{current.genre}</span>
                <span className='pf-banner-tag'>{current.format}</span>
                {current.isCompleted && (
                  <span className='pf-banner-tag pf-banner-tag-done'>
                    {t('workspace.reader.catalog.statusCompleted')}
                  </span>
                )}
                <span>{current.studioName}</span>
              </div>
              <p className='pf-banner-synopsis'>
                {current.synopsis || t('workspace.reader.catalog.noSynopsis')}
              </p>
              <div className='pf-banner-actions'>
                <button type='button' onClick={() => onOpen(current.id)} className='pf-banner-cta'>
                  {t('workspace.reader.catalog.readNow')}
                </button>
                <span className='pf-banner-stat'>
                  <Layers className='w-3.5 h-3.5' aria-hidden='true' />
                  {metaLine(current)}
                </span>
                {(current.viewsLast7Days ?? 0) > 0 && (
                  <span className='pf-banner-stat'>
                    <Eye className='w-3.5 h-3.5' aria-hidden='true' />
                    {t('workspace.reader.catalog.weeklyViews', {
                      count: views.format(current.viewsLast7Days ?? 0),
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          {count > 1 && (
            <div className='pf-banner-rail'>
              <div className='pf-banner-rail-head'>
                <span className='pf-banner-rail-label'>
                  {t('workspace.reader.catalog.featuredLabel')}
                </span>
                <div className='pf-banner-rail-nav'>
                  <button
                    type='button'
                    onClick={() => go(-1)}
                    aria-label={t('workspace.reader.catalog.heroPrev')}
                    className='pf-banner-arrow'
                  >
                    <ChevronLeft className='w-4 h-4' aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    onClick={() => go(1)}
                    aria-label={t('workspace.reader.catalog.heroNext')}
                    className='pf-banner-arrow'
                  >
                    <ChevronRight className='w-4 h-4' aria-hidden='true' />
                  </button>
                </div>
              </div>
              <ul className='pf-banner-rail-list'>
                {items.map((item, i) => (
                  <li key={item.id}>
                    <button
                      type='button'
                      onClick={() => setIndex(i)}
                      aria-current={i === index ? 'true' : undefined}
                      className='pf-banner-rail-item'
                    >
                      <span className='pf-banner-rail-num'>{i + 1}</span>
                      <span className='pf-banner-rail-text'>
                        <span className='pf-banner-rail-title'>{item.title}</span>
                        <span className='pf-banner-rail-genre'>{item.genre}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {showRibbon && (
        <div className='pf-genre-ribbon-outer'>
          <GenreRibbon genres={genres} onSelect={onSelectGenre} onBrowseAll={onBrowseAll} />
        </div>
      )}
    </div>
  );
};

interface GenreRibbonProps {
  genres: string[];
  /** Thể loại đang lọc; '' = tất cả. Không truyền thì không đánh dấu mục nào. */
  active?: string;
  onSelect?: (genre: string) => void;
  onBrowseAll?: () => void;
  variant?: 'ribbon' | 'filter';
}

/** Liên kết thể loại trên trang chủ và bộ lọc trong danh sách truyện. */
export const GenreRibbon: React.FC<GenreRibbonProps> = ({
  genres,
  active,
  onSelect,
  onBrowseAll,
  variant = 'ribbon',
}) => {
  const { t } = useTranslation();
  const isFilter = variant === 'filter';
  const browseAll = onBrowseAll && (
    <button
      type='button'
      onClick={onBrowseAll}
      aria-pressed={active === undefined ? undefined : active === ''}
      className='pf-genre-all-btn'
    >
      {t('workspace.reader.catalog.genreAll')}
    </button>
  );
  return (
    <nav
      className={`pf-genre-ribbon${isFilter ? ' pf-genre-ribbon--filter' : ''}`}
      aria-label={t('workspace.reader.catalog.exploreGenres')}
    >
      {isFilter && browseAll}
      <ul className='pf-genre-list'>
        {genres.map((g) => (
          <li key={g}>
            <button
              type='button'
              onClick={() => onSelect?.(g)}
              aria-pressed={active === undefined ? undefined : active === g}
              className='pf-genre-btn'
            >
              {g}
            </button>
          </li>
        ))}
      </ul>
      {!isFilter && browseAll}
    </nav>
  );
};
