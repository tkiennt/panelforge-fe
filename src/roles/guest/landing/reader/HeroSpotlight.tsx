import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Lock, Star } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingSection } from '../LandingSection';
import { LandingCover } from './LandingCover';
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

const arrowClass =
  'absolute top-[calc(50%-1.25rem)] z-10 hidden h-10 w-10 items-center justify-center rounded-full border border-stone-200/80 bg-white text-[#171717] shadow-sm transition-colors hover:border-[#171717] sm:inline-flex';

/** Truyện nổi bật đầu trang: thẻ ngang (ảnh lớn trái, thông tin phải), mũi tên và hàng thẻ chọn truyện. */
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

  // Tự chuyển truyện; dừng khi người dùng đang trỏ/focus vào khối hoặc chọn giảm chuyển động.
  useEffect(() => {
    if (paused || featured.length < 2 || prefersReducedMotion()) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % featured.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [paused, featured.length]);

  if (loading) {
    return (
      <LandingSection
        tone='paper'
        flush
        aria-label={t('hero.loading')}
        aria-busy='true'
        containerClassName='py-8 md:py-10'
      >
        <div className='grid gap-8 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]'>
          <div className='aspect-video animate-pulse rounded-2xl bg-stone-200/70' />
          <div className='space-y-4 self-center'>
            <div className='h-4 w-32 animate-pulse rounded bg-stone-200/70' />
            <div className='h-12 w-3/4 animate-pulse rounded bg-stone-200/70' />
            <div className='h-4 w-full animate-pulse rounded bg-stone-200/70' />
            <div className='h-4 w-2/3 animate-pulse rounded bg-stone-200/70' />
          </div>
        </div>
      </LandingSection>
    );
  }

  const current = featured[index] ?? featured[0];
  if (!current) return null;
  const hasFreePreview = current.freeChapterCount !== 0;
  const isPaid = current.source === 'api' || current.hasPaidChapters;
  const step = (delta: number) => setIndex((i) => (i + delta + featured.length) % featured.length);

  return (
    <LandingSection
      tone='paper'
      flush
      aria-roledescription='carousel'
      aria-label={t('hero.eyebrow')}
      containerClassName='py-8 md:py-10'
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className='relative'>
        {featured.length > 1 && (
          <>
            <button
              type='button'
              onClick={() => step(-1)}
              aria-label={t('hero.prev')}
              className={cn(arrowClass, '-left-3 lg:-left-5')}
            >
              <ChevronLeft className='w-4 h-4' aria-hidden='true' />
            </button>
            <button
              type='button'
              onClick={() => step(1)}
              aria-label={t('hero.next')}
              className={cn(arrowClass, '-right-3 lg:-right-5')}
            >
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </button>
          </>
        )}

        <div className='grid items-center gap-6 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-10'>
          <button
            type='button'
            onClick={() => onOpenSeries(current)}
            className='group relative block w-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#171717]'
            aria-label={t('catalog.openSeries', { title: current.title })}
          >
            <LandingCover
              key={current.id}
              series={current}
              priority
              wide
              className='aspect-video rounded-2xl shadow-[0_24px_48px_-28px_rgba(63,42,29,0.5)] motion-safe:animate-[shared-backdrop-in_400ms_ease-out]'
            >
              <span className='absolute left-3 top-3 flex flex-wrap gap-2'>
                <span className='inline-flex items-center gap-1.5 rounded-full border border-stone-200/80 bg-white/95 px-3 py-1 text-xs font-semibold text-[#171717]'>
                  <BookOpen className='w-3.5 h-3.5' aria-hidden='true' />
                  {t(`format.${current.format}`)}
                </span>
                {hasFreePreview && (
                  <span className='rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800'>
                    {t('hero.freePreview')}
                  </span>
                )}
              </span>
            </LandingCover>
          </button>

          <div className='min-w-0 sm:pr-8' aria-live='polite'>
            <div className='flex flex-wrap gap-2'>
              <span className='rounded-full border border-stone-200/80 bg-white px-3 py-1 text-xs font-medium text-stone-600'>
                {current.genreLabel}
              </span>
              <span className='rounded-full border border-stone-200/80 bg-white px-3 py-1 font-mono text-xs text-stone-600'>
                {t('chapters', { count: current.chapterCount })}
              </span>
            </div>
            <h2 className='mt-4 font-serif text-3xl font-bold leading-tight text-[#171717] sm:text-[2.5rem]'>
              {current.title}
            </h2>
            <p className='mt-2 text-sm text-stone-600'>
              {t('hero.by')}{' '}
              <span className='font-semibold text-[#171717]'>{current.studioName}</span>
            </p>
            {current.synopsis && (
              <p className='mt-4 max-w-xl text-sm leading-relaxed text-stone-600 line-clamp-3 sm:text-base'>
                {current.synopsis}
              </p>
            )}
            {(current.rating != null || current.viewCount != null) && (
              <p className='mt-4 flex items-center gap-2 text-sm tabular-nums text-stone-600'>
                {current.rating != null && (
                  <span className='inline-flex items-center gap-1 font-semibold text-[#171717]'>
                    {rating.format(current.rating)}
                    <Star className='w-4 h-4 fill-amber-400 text-amber-400' aria-hidden='true' />
                  </span>
                )}
                {current.rating != null && current.viewCount != null && (
                  <span aria-hidden='true'>·</span>
                )}
                {current.viewCount != null && (
                  <span>{t('views', { count: compact.format(current.viewCount) })}</span>
                )}
              </p>
            )}

            <div className='mt-6 flex flex-wrap gap-3'>
              <button
                type='button'
                onClick={() => onReadFirst(current)}
                className='inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#F97316] px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316]'
              >
                {t('hero.readFirst')}
                <ChevronRight className='w-4 h-4' aria-hidden='true' />
              </button>
              {isPaid ? (
                <button
                  type='button'
                  onClick={() => onUnlockAll(current)}
                  className='inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#171717] bg-white px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#171717] hover:text-white'
                >
                  <Lock className='w-4 h-4' aria-hidden='true' />
                  {t('hero.unlockAll')}
                </button>
              ) : (
                <button
                  type='button'
                  onClick={() => onOpenSeries(current)}
                  className='inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#171717] bg-white px-6 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#171717] hover:text-white'
                >
                  {t('hero.viewChapters')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {featured.length > 1 && (
        <div
          role='group'
          aria-label={t('hero.switcherLabel')}
          className='mt-6 grid grid-cols-2 gap-3 md:grid-cols-4'
        >
          {featured.map((s, i) => (
            <button
              key={s.id}
              type='button'
              onClick={() => setIndex(i)}
              aria-label={t('hero.show', { title: s.title })}
              aria-current={i === index ? 'true' : undefined}
              className={cn(
                'flex min-w-0 items-center gap-3 rounded-xl border bg-white p-2 text-left transition-colors',
                i === index
                  ? 'border-[#F97316] ring-1 ring-[#F97316]'
                  : 'border-stone-200/80 hover:border-stone-300',
              )}
            >
              <LandingCover series={s} compact className='aspect-[4/3] w-14 shrink-0 rounded-md' />
              <span className='truncate text-sm font-semibold text-[#171717]'>{s.title}</span>
            </button>
          ))}
        </div>
      )}
    </LandingSection>
  );
};
