import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronRight, GalleryVerticalEnd, Search, Star, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LANDING_SECTION_IDS } from '../sections';
import { LandingSection } from '../LandingSection';
import { LandingCover } from './LandingCover';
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
  genre: LandingGenre | '';
  onGenreChange: (genre: LandingGenre | '') => void;
  selectedId: string | null;
  onOpenSeries: (series: LandingSeries) => void;
  /** Panel chi tiết cố định bên phải lưới (desktop). */
  aside?: React.ReactNode;
}

const chip = (active: boolean) =>
  cn(
    'min-h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors',
    active
      ? 'border-[#F97316] bg-[#F97316] text-white'
      : 'border-stone-200/80 bg-white text-stone-600 hover:border-stone-300 hover:text-[#171717]',
  );

/** Danh mục đọc thử: lọc thể loại / định dạng / có chương đọc thử, lưới bìa truyện. */
export const PreviewCatalogSection: React.FC<PreviewCatalogSectionProps> = ({
  series,
  loading,
  usingSamples,
  searchQuery,
  onSearchChange,
  genre,
  onGenreChange,
  selectedId,
  onOpenSeries,
  aside,
}) => {
  const { t, lang } = useTranslation('landingReader');
  const [format, setFormat] = useState<LandingFormatFilter>('all');
  const [previewOnly, setPreviewOnly] = useState(false);
  const ratingFormat = useMemo(
    () => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }),
    [lang],
  );

  const visible = useMemo(
    () =>
      filterLandingSeries(series, {
        genre: genre || 'all',
        format,
        previewOnly,
        query: searchQuery,
      }),
    [series, genre, format, previewOnly, searchQuery],
  );

  const resetFilters = () => {
    onGenreChange('');
    setFormat('all');
    setPreviewOnly(false);
    onSearchChange('');
  };

  const badge = (s: LandingSeries) => {
    if (s.freeChapterCount === 0)
      return { label: t('catalog.badgePaid'), className: 'bg-amber-100 text-amber-800' };
    if (s.freeChapterCount && !s.hasPaidChapters)
      return { label: t('catalog.badgeFree'), className: 'bg-emerald-100 text-emerald-800' };
    if (s.freeChapterCount)
      return {
        label:
          s.freeChapterCount === 1
            ? t('catalog.badgePreviewOne')
            : t('catalog.badgePreview', { count: s.freeChapterCount }),
        className: 'bg-emerald-100 text-emerald-800',
      };
    return null;
  };

  const toggleFormat = (value: Exclude<LandingFormatFilter, 'all'>) =>
    setFormat((f) => (f === value ? 'all' : value));

  return (
    <LandingSection id={LANDING_SECTION_IDS.explore} tone='white'>
      <div className='flex items-end justify-between gap-4'>
        <h2 className='font-serif text-2xl font-bold text-[#171717] sm:text-[1.75rem]'>
          {t('catalog.title')}
        </h2>
        <Link
          to='/catalog?tab=browse'
          className='inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-stone-600 hover:text-[#171717]'
        >
          {t('catalog.viewAll')}
          <ChevronRight className='w-4 h-4' aria-hidden='true' />
        </Link>
      </div>
      {usingSamples && <p className='mt-2 text-xs text-stone-500'>{t('samplesNotice')}</p>}

      <div className='mt-6 space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div
            id={LANDING_SECTION_IDS.genres}
            role='group'
            aria-label={t('catalog.genreLabel')}
            className='-mx-4 flex min-w-0 scroll-mt-24 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0'
          >
            {(['', ...LANDING_GENRES] as const).map((g) => (
              <button
                key={g || 'all'}
                type='button'
                aria-pressed={genre === g}
                onClick={() => onGenreChange(g)}
                className={chip(genre === g)}
              >
                {t(`genres.${g || 'all'}`)}
              </button>
            ))}
          </div>
          <label className='sr-only' htmlFor='landing-format-select'>
            {t('catalog.formatLabel')}
          </label>
          <select
            id='landing-format-select'
            value={format}
            onChange={(e) => setFormat(e.target.value as LandingFormatFilter)}
            className='min-h-9 rounded-lg border border-stone-200/80 bg-white px-3 text-sm text-[#171717] focus-visible:outline-2 focus-visible:outline-[#171717]'
          >
            <option value='all'>{t('catalog.formatAll')}</option>
            <option value='manga'>{t('catalog.formatManga')}</option>
            <option value='webtoon'>{t('catalog.formatWebtoon')}</option>
          </select>
        </div>

        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex flex-wrap items-center gap-2'>
            {(
              [
                ['manga', 'catalog.formatManga', BookOpen],
                ['webtoon', 'catalog.formatWebtoon', GalleryVerticalEnd],
              ] as const
            ).map(([value, key, Icon]) => (
              <button
                key={value}
                type='button'
                aria-pressed={format === value}
                onClick={() => toggleFormat(value)}
                className={cn(
                  'inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors',
                  format === value
                    ? 'border-[#171717] bg-[#171717] text-white'
                    : 'border-stone-200/80 bg-white text-stone-600 hover:text-[#171717]',
                )}
              >
                <Icon className='w-4 h-4' aria-hidden='true' />
                {t(key)}
              </button>
            ))}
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
          <button
            type='button'
            role='switch'
            aria-checked={previewOnly}
            onClick={() => setPreviewOnly((v) => !v)}
            className='inline-flex min-h-9 items-center gap-3 text-sm font-medium text-stone-600'
          >
            {t('catalog.previewOnly')}
            <span
              aria-hidden='true'
              className={cn(
                'relative h-6 w-11 rounded-full transition-colors',
                previewOnly ? 'bg-[#F97316]' : 'bg-stone-300',
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-[left]',
                  previewOnly ? 'left-[22px]' : 'left-0.5',
                )}
              />
            </span>
          </button>
        </div>
      </div>

      <div
        className={cn(
          'mt-6 grid items-start gap-6',
          aside && 'lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]',
        )}
      >
        {loading ? (
          <ul className='grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4' aria-busy='true'>
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i} className='space-y-2'>
                <div className='aspect-[3/4] animate-pulse rounded-md bg-stone-200/70' />
                <div className='h-4 w-3/4 animate-pulse rounded bg-stone-200/70' />
              </li>
            ))}
          </ul>
        ) : visible.length === 0 ? (
          <div className='rounded-xl border border-dashed border-stone-200 bg-[#FAF8F5] px-6 py-12 text-center'>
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
          <ul className='grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4'>
            {visible.map((s) => {
              const b = badge(s);
              const active = s.id === selectedId;
              return (
                <li key={s.id}>
                  <button
                    type='button'
                    onClick={() => onOpenSeries(s)}
                    aria-label={t('catalog.openSeries', { title: s.title })}
                    aria-current={active ? 'true' : undefined}
                    className='group block w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#171717]'
                  >
                    <LandingCover
                      series={s}
                      className={cn(
                        'rounded-md shadow-[0_1px_2px_rgba(63,42,29,0.08)] transition-[translate,box-shadow] duration-200 motion-safe:group-hover:-translate-y-0.5 group-hover:shadow-[0_10px_24px_-14px_rgba(63,42,29,0.35)]',
                        active && 'ring-2 ring-[#F97316] ring-offset-2',
                      )}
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
                    </LandingCover>
                    <p className='mt-2 truncate text-sm font-bold text-[#171717]'>{s.title}</p>
                    <p className='truncate text-xs text-stone-500'>{s.studioName}</p>
                    {s.chapterCount > 0 && (
                      <p className='font-mono text-xs text-stone-500'>
                        {t('catalog.latestOf', { number: s.chapterCount })}
                      </p>
                    )}
                    {s.rating != null && (
                      <p className='inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#171717]'>
                        <Star
                          className='w-3.5 h-3.5 fill-amber-400 text-amber-400'
                          aria-hidden='true'
                        />
                        {ratingFormat.format(s.rating)}
                      </p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {aside && <div className='hidden lg:block'>{aside}</div>}
      </div>
    </LandingSection>
  );
};
