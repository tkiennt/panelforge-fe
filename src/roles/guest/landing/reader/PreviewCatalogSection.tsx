import React, { useMemo, useState } from 'react';
import { Search, Star, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { LANDING_SECTION_IDS } from '../sections';
import {
  filterLandingSeries,
  LANDING_GENRES,
  type LandingFormatFilter,
  type LandingGenre,
  type LandingSeries,
} from './landingSeries';

interface PreviewCatalogSectionProps {
  series: LandingSeries[];
  loading: boolean;
  usingSamples: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onOpenSeries: (series: LandingSeries) => void;
}

const pill = (active: boolean) =>
  cn(
    'min-h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors',
    active
      ? 'border-[#171717] bg-[#171717] text-white'
      : 'border-stone-200/80 bg-white text-stone-600 hover:border-stone-300 hover:text-[#171717]',
  );

/** Danh mục đọc thử: lọc thể loại / định dạng / có chương đọc thử, lưới bìa truyện. */
export const PreviewCatalogSection: React.FC<PreviewCatalogSectionProps> = ({
  series,
  loading,
  usingSamples,
  searchQuery,
  onSearchChange,
  onOpenSeries,
}) => {
  const { t, lang } = useTranslation('landingReader');
  const [genre, setGenre] = useState<LandingGenre | 'all'>('all');
  const [format, setFormat] = useState<LandingFormatFilter>('all');
  const [previewOnly, setPreviewOnly] = useState(false);
  const ratingFormat = useMemo(
    () => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }),
    [lang],
  );

  const visible = useMemo(
    () => filterLandingSeries(series, { genre, format, previewOnly, query: searchQuery }),
    [series, genre, format, previewOnly, searchQuery],
  );

  const resetFilters = () => {
    setGenre('all');
    setFormat('all');
    setPreviewOnly(false);
    onSearchChange('');
  };

  const badge = (s: LandingSeries) => {
    if (s.source === 'mock' && !s.hasPaidChapters)
      return { label: t('catalog.badgeFree'), className: 'bg-emerald-500 text-white' };
    if (s.freeChapterCount && s.freeChapterCount > 0)
      return {
        label:
          s.freeChapterCount === 1
            ? t('catalog.badgePreviewOne')
            : t('catalog.badgePreview', { count: s.freeChapterCount }),
        className: 'bg-emerald-500 text-white',
      };
    if (s.source === 'mock' || s.freeChapterCount === 0)
      return { label: t('catalog.badgePaid'), className: 'bg-amber-500 text-white' };
    return null;
  };

  return (
    <section
      id={LANDING_SECTION_IDS.explore}
      className='scroll-mt-20 bg-white px-4 py-14 sm:px-6 lg:py-20'
    >
      <div className='mx-auto max-w-6xl'>
        <p className='font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#F97316]'>
          {t('catalog.eyebrow')}
        </p>
        <h2 className='mt-3 font-serif text-3xl font-bold text-[#171717] sm:text-4xl'>
          {t('catalog.title')}
        </h2>
        <p className='mt-3 max-w-2xl text-base text-stone-600'>{t('catalog.subtitle')}</p>
        {usingSamples && <p className='mt-2 text-xs text-stone-500'>{t('samplesNotice')}</p>}

        <div className='mt-8 space-y-4 border-y border-stone-200/80 py-4'>
          <div
            id={LANDING_SECTION_IDS.genres}
            role='group'
            aria-label={t('catalog.genreLabel')}
            className='-mx-4 flex scroll-mt-24 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0'
          >
            {(['all', ...LANDING_GENRES] as const).map((g) => (
              <button
                key={g}
                type='button'
                aria-pressed={genre === g}
                onClick={() => setGenre(g)}
                className={pill(genre === g)}
              >
                {t(`genres.${g}`)}
              </button>
            ))}
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            <div
              role='group'
              aria-label={t('catalog.formatLabel')}
              className='inline-flex rounded-full border border-stone-200/80 bg-[#F3F3F3] p-1'
            >
              {(
                [
                  ['all', 'catalog.formatAll'],
                  ['manga', 'catalog.formatManga'],
                  ['webtoon', 'catalog.formatWebtoon'],
                ] as const
              ).map(([value, key]) => (
                <button
                  key={value}
                  type='button'
                  aria-pressed={format === value}
                  onClick={() => setFormat(value)}
                  className={cn(
                    'min-h-8 rounded-full px-3 text-xs font-semibold transition-colors',
                    format === value
                      ? 'bg-white text-[#171717] shadow-sm'
                      : 'text-stone-500 hover:text-[#171717]',
                  )}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            <label className='inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium text-stone-600'>
              <input
                type='checkbox'
                checked={previewOnly}
                onChange={(e) => setPreviewOnly(e.target.checked)}
                className='h-4 w-4 rounded border-stone-300 accent-emerald-600'
              />
              {t('catalog.previewOnly')}
            </label>
            {searchQuery.trim() && (
              <span className='inline-flex items-center gap-2 rounded-full bg-[#FAF8F5] px-3 py-1 text-sm text-stone-600'>
                <Search className='w-3.5 h-3.5' aria-hidden='true' />
                {t('catalog.searchResult', { query: searchQuery.trim() })}
                <button
                  type='button'
                  onClick={() => onSearchChange('')}
                  aria-label={t('catalog.clearSearch')}
                  className='rounded-full p-0.5 hover:bg-stone-200'
                >
                  <X className='w-3.5 h-3.5' aria-hidden='true' />
                </button>
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <ul
            className='mt-8 grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4'
            aria-busy='true'
          >
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i} className='space-y-2'>
                <div className='aspect-[3/4] animate-pulse rounded-xl bg-stone-200/70' />
                <div className='h-4 w-3/4 animate-pulse rounded bg-stone-200/70' />
              </li>
            ))}
          </ul>
        ) : visible.length === 0 ? (
          <div className='mt-10 rounded-xl border border-dashed border-stone-200 bg-[#FAF8F5] px-6 py-12 text-center'>
            <p className='text-sm text-stone-600'>{t('catalog.empty')}</p>
            <button
              type='button'
              onClick={resetFilters}
              className='mt-4 min-h-9 rounded-full border border-[#171717] px-4 text-sm font-semibold text-[#171717] hover:bg-[#171717] hover:text-white'
            >
              {t('catalog.resetFilters')}
            </button>
          </div>
        ) : (
          <ul className='mt-8 grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4'>
            {visible.map((s) => {
              const b = badge(s);
              return (
                <li key={s.id}>
                  <button
                    type='button'
                    onClick={() => onOpenSeries(s)}
                    aria-label={t('catalog.openSeries', { title: s.title })}
                    className='group block w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#171717]'
                  >
                    <SeriesCover
                      title={s.title}
                      coverUrl={s.coverUrl}
                      className='rounded-xl transition-all duration-200 group-hover:-translate-y-1 group-hover:shadow-[0_16px_32px_-16px_rgba(23,23,23,0.35)]'
                    >
                      {b && (
                        <span
                          className={cn(
                            'absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-semibold',
                            b.className,
                          )}
                        >
                          {b.label}
                        </span>
                      )}
                    </SeriesCover>
                    <p className='mt-3 truncate text-sm font-bold text-[#171717]'>{s.title}</p>
                    <p className='truncate text-xs text-stone-500'>{s.studioName}</p>
                    <p className='mt-1 flex items-center gap-2 font-mono text-xs text-stone-500'>
                      {s.chapterCount > 0 && (
                        <span>{t('catalog.latest', { number: s.chapterCount })}</span>
                      )}
                      {s.rating != null && (
                        <span className='inline-flex items-center gap-0.5'>
                          <Star
                            className='w-3.5 h-3.5 fill-amber-400 text-amber-400'
                            aria-hidden='true'
                          />
                          {ratingFormat.format(s.rating)}
                        </span>
                      )}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
