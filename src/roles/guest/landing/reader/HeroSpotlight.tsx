import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Eye, Lock, Star } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SeriesCover } from '@/shared/components/SeriesCover';
import type { LandingSeries } from './landingSeries';

const ROTATE_MS = 8000;

interface HeroSpotlightProps {
  featured: LandingSeries[];
  loading: boolean;
  onReadFirst: (series: LandingSeries) => void;
  onUnlockAll: (series: LandingSeries) => void;
  onOpenSeries: (series: LandingSeries) => void;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Khối truyện nổi bật đầu trang: bìa lớn bên trái, thông tin + 2 nút đọc/mở khóa bên phải. */
export const HeroSpotlight: React.FC<HeroSpotlightProps> = ({
  featured,
  loading,
  onReadFirst,
  onUnlockAll,
  onOpenSeries,
}) => {
  const { t, lang } = useTranslation('landingReader');
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);
  const rating = useMemo(() => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }), [lang]);

  useEffect(() => {
    if (index >= featured.length) setIndex(0);
  }, [featured.length, index]);

  // Tự chuyển truyện; dừng khi người dùng đang trỏ/focus vào khối hoặc tắt chuyển động.
  useEffect(() => {
    if (paused || featured.length < 2 || prefersReducedMotion()) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % featured.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [paused, featured.length]);

  if (loading) {
    return (
      <section aria-label={t('hero.loading')} className='bg-[#FAF8F5] px-4 py-12 sm:px-6 lg:py-16'>
        <div className='mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'>
          <div className='mx-auto aspect-[3/4] w-full max-w-sm animate-pulse rounded-xl bg-stone-200/70' />
          <div className='space-y-4 self-center'>
            <div className='h-4 w-32 animate-pulse rounded bg-stone-200/70' />
            <div className='h-12 w-3/4 animate-pulse rounded bg-stone-200/70' />
            <div className='h-4 w-full animate-pulse rounded bg-stone-200/70' />
            <div className='h-4 w-2/3 animate-pulse rounded bg-stone-200/70' />
          </div>
        </div>
      </section>
    );
  }

  const current = featured[index] ?? featured[0];
  if (!current) return null;
  const hasFreePreview = current.freeChapterCount !== 0;
  const isPaid = current.source === 'api' || current.hasPaidChapters;

  return (
    <section
      aria-roledescription='carousel'
      aria-label={t('hero.eyebrow')}
      className='bg-[#FAF8F5] px-4 py-12 sm:px-6 lg:py-16'
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className='mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14'>
        <button
          type='button'
          onClick={() => onOpenSeries(current)}
          className='group relative mx-auto w-full max-w-[220px] rounded-xl sm:max-w-xs lg:max-w-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#171717]'
          aria-label={t('catalog.openSeries', { title: current.title })}
        >
          <SeriesCover
            key={current.id}
            title={current.title}
            coverUrl={current.coverUrl}
            priority
            className='rounded-xl shadow-[0_24px_48px_-24px_rgba(23,23,23,0.45)] motion-safe:animate-[shared-backdrop-in_400ms_ease-out]'
          >
            <span className='absolute left-3 top-3 rounded-full bg-[#171717] px-2.5 py-1 font-mono text-xs font-semibold text-white'>
              {t(`format.${current.format}`)}
            </span>
            {hasFreePreview && (
              <span className='absolute bottom-3 right-3 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white'>
                {t('hero.freePreview')}
              </span>
            )}
          </SeriesCover>
        </button>

        <div className='min-w-0' aria-live='polite'>
          <p className='font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#F97316]'>
            {t('hero.eyebrow')}
          </p>
          <div className='mt-4 flex flex-wrap gap-2'>
            <span className='rounded-full border border-stone-200/80 bg-white px-3 py-1 text-xs font-medium text-stone-600'>
              {current.genreLabel}
            </span>
            <span className='rounded-full border border-stone-200/80 bg-white px-3 py-1 font-mono text-xs text-stone-600'>
              {t('chapters', { count: current.chapterCount })}
            </span>
          </div>
          <h2 className='mt-4 font-serif text-4xl font-bold leading-tight text-[#171717] sm:text-5xl'>
            {current.title}
          </h2>
          <p className='mt-2 text-sm font-medium text-stone-600'>{current.studioName}</p>
          {current.synopsis && (
            <p className='mt-4 max-w-xl text-base leading-relaxed text-stone-600 line-clamp-2'>
              {current.synopsis}
            </p>
          )}
          {(current.rating != null || current.viewCount != null) && (
            <p className='mt-4 flex items-center gap-3 text-sm tabular-nums text-stone-600'>
              {current.rating != null && (
                <span className='inline-flex items-center gap-1'>
                  <Star className='w-4 h-4 fill-amber-400 text-amber-400' aria-hidden='true' />
                  {rating.format(current.rating)}
                </span>
              )}
              {current.viewCount != null && (
                <span className='inline-flex items-center gap-1'>
                  <Eye className='w-4 h-4' aria-hidden='true' />
                  {t('views', { count: compact.format(current.viewCount) })}
                </span>
              )}
            </p>
          )}

          <div className='mt-8 flex flex-wrap gap-3'>
            <button
              type='button'
              onClick={() => onReadFirst(current)}
              className='inline-flex min-h-11 items-center gap-2 rounded-full bg-[#F97316] px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316]'
            >
              <BookOpen className='w-4 h-4' aria-hidden='true' />
              {t('hero.readFirst')}
            </button>
            {isPaid ? (
              <button
                type='button'
                onClick={() => onUnlockAll(current)}
                className='inline-flex min-h-11 items-center gap-2 rounded-full border border-[#171717] bg-transparent px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#171717] hover:text-white'
              >
                <Lock className='w-4 h-4' aria-hidden='true' />
                {t('hero.unlockAll')}
              </button>
            ) : (
              <button
                type='button'
                onClick={() => onOpenSeries(current)}
                className='inline-flex min-h-11 items-center gap-2 rounded-full border border-[#171717] bg-transparent px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#171717] hover:text-white'
              >
                {t('hero.viewChapters')}
              </button>
            )}
          </div>

          {featured.length > 1 && (
            <div role='group' aria-label={t('hero.switcherLabel')} className='mt-10 flex gap-3'>
              {featured.map((s, i) => (
                <button
                  key={s.id}
                  type='button'
                  onClick={() => setIndex(i)}
                  aria-label={t('hero.show', { title: s.title })}
                  aria-current={i === index ? 'true' : undefined}
                  className={cn(
                    'w-14 shrink-0 rounded-md border-2 transition-all sm:w-16',
                    i === index
                      ? 'border-[#171717]'
                      : 'border-transparent opacity-60 hover:opacity-100',
                  )}
                >
                  <SeriesCover title={s.title} coverUrl={s.coverUrl} className='rounded-[4px]' />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
