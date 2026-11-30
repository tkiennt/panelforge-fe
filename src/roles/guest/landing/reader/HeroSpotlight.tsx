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
  'absolute top-[calc(50%-1.25rem)] z-10 hidden h-10 w-10 items-center justify-center rounded-full border border-studio-line-soft bg-studio-paper-pure text-studio-ink shadow-sm transition-colors hover:border-studio-ink sm:inline-flex';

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
        tone='white'
        aria-label={t('hero.loading')}
        aria-busy='true'
        containerClassName='py-8 md:py-10'
      >
        <div className='grid gap-8 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]'>
          <div className='aspect-video animate-pulse rounded-2xl bg-studio-paper-deckle' />
          <div className='space-y-4 self-center'>
            <div className='h-4 w-32 animate-pulse rounded bg-studio-paper-deckle' />
            <div className='h-12 w-3/4 animate-pulse rounded bg-studio-paper-deckle' />
            <div className='h-4 w-full animate-pulse rounded bg-studio-paper-deckle' />
            <div className='h-4 w-2/3 animate-pulse rounded bg-studio-paper-deckle' />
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
      tone='white'
      aria-roledescription='carousel'
      aria-label={t('hero.eyebrow')}
      containerClassName='py-8 md:py-10'
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <h2 className='mb-6 font-serif text-2xl font-bold text-studio-ink'>{t('hero.eyebrow')}</h2>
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
            className='group relative block w-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-studio-ink'
            aria-label={t('catalog.openSeries', { title: current.title })}
          >
            <LandingCover
              key={current.id}
              series={current}
              wide
              className='aspect-video rounded-2xl shadow-studio-3 motion-safe:animate-[shared-backdrop-in_400ms_ease-out]'
            >
              <span className='absolute left-3 top-3 flex flex-wrap gap-2'>
                <span className='inline-flex items-center gap-1.5 rounded-full border border-studio-line-soft bg-studio-paper-pure/95 px-3 py-1 text-xs font-semibold text-studio-ink'>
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
              <span className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 py-1 text-xs font-medium text-studio-ink-muted'>
                {current.genreLabel}
              </span>
              <span className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 py-1 font-mono text-xs text-studio-ink-muted'>
                {t('chapters', { count: current.chapterCount })}
              </span>
            </div>
            <h3 className='mt-4 font-serif text-3xl font-bold leading-tight text-studio-ink sm:text-[2.5rem]'>
              {current.title}
            </h3>
            <p className='mt-2 text-sm text-studio-ink-muted'>
              {t('hero.by')}{' '}
              <span className='font-semibold text-studio-ink'>{current.studioName}</span>
            </p>
            {current.synopsis && (
              <p className='mt-4 max-w-xl text-sm leading-relaxed text-studio-ink-muted line-clamp-3 sm:text-base'>
                {current.synopsis}
              </p>
            )}
            {(current.rating != null || current.viewCount != null) && (
              <p className='mt-4 flex items-center gap-4 text-sm tabular-nums text-studio-ink-muted'>
                {current.rating != null && (
                  <span className='inline-flex items-center gap-1 font-semibold text-studio-ink'>
                    {rating.format(current.rating)}
                    <Star className='w-4 h-4 fill-amber-400 text-amber-400' aria-hidden='true' />
                  </span>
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
                className='inline-flex min-h-11 items-center gap-2 rounded-lg bg-studio-accent px-6 text-sm font-semibold text-studio-accent-ink shadow-sm transition-colors hover:bg-studio-accent-hover active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent'
              >
                {t('hero.readFirst')}
                <ChevronRight className='w-4 h-4' aria-hidden='true' />
              </button>
              {isPaid ? (
                <button
                  type='button'
                  onClick={() => onUnlockAll(current)}
                  className='inline-flex min-h-11 items-center gap-2 rounded-lg border border-studio-ink bg-studio-paper-pure px-6 text-sm font-semibold text-studio-ink transition-colors hover:bg-studio-ink hover:text-studio-paper-pure'
                >
                  <Lock className='w-4 h-4' aria-hidden='true' />
                  {t('hero.unlockAll')}
                </button>
              ) : (
                <button
                  type='button'
                  onClick={() => onOpenSeries(current)}
                  className='inline-flex min-h-11 items-center gap-2 rounded-lg border border-studio-ink bg-studio-paper-pure px-6 text-sm font-semibold text-studio-ink transition-colors hover:bg-studio-ink hover:text-studio-paper-pure'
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
                'flex min-w-0 items-center gap-3 rounded-xl border bg-studio-paper-pure p-2 text-left transition-colors',
                i === index
                  ? 'border-studio-accent ring-1 ring-studio-accent'
                  : 'border-studio-line-soft hover:border-studio-line',
              )}
            >
              <LandingCover series={s} compact className='aspect-[4/3] w-14 shrink-0 rounded-md' />
              <span className='truncate text-sm font-semibold text-studio-ink'>{s.title}</span>
            </button>
          ))}
        </div>
      )}
    </LandingSection>
  );
};
