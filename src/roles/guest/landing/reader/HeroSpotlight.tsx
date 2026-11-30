import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Eye, Lock, Star } from 'lucide-react';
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

/** Vị trí 2 bìa phụ xếp lệch phía sau bìa chính. */
const STACK_POSITIONS = ['left-[40%] top-[4%] rotate-[7deg]', 'left-[24%] top-0 -rotate-3'];

/** Khối truyện nổi bật đầu trang: cụm bìa bên trái, thông tin + 2 nút đọc/mở khóa bên phải. */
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
      <LandingSection tone='paper' flush aria-label={t('hero.loading')} aria-busy='true'>
        <div className='grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'>
          <div className='mx-auto aspect-[3/4] w-full max-w-[220px] animate-pulse rounded-xl bg-stone-200/70 sm:max-w-xs' />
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
  const behind = [1, 2]
    .map((offset) => featured[(index + offset) % featured.length])
    .filter((s): s is LandingSeries => !!s && s.id !== current.id);
  const hasFreePreview = current.freeChapterCount !== 0;
  const isPaid = current.source === 'api' || current.hasPaidChapters;

  return (
    <LandingSection
      tone='paper'
      flush
      aria-roledescription='carousel'
      aria-label={t('hero.eyebrow')}
      containerClassName='py-12 md:py-16'
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className='grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14'>
        <div className='relative mx-auto w-full max-w-[300px] pt-6 sm:max-w-[380px] lg:max-w-[440px]'>
          {behind.map((s, i) => (
            <button
              key={s.id}
              type='button'
              tabIndex={-1}
              aria-hidden='true'
              onClick={() => setIndex(featured.indexOf(s))}
              className={cn(
                'absolute w-[58%] transition-transform duration-300 motion-safe:hover:-translate-y-1',
                STACK_POSITIONS[i],
              )}
            >
              <LandingCover
                series={s}
                className='rounded-lg shadow-[0_12px_24px_-16px_rgba(63,42,29,0.45)]'
              />
            </button>
          ))}
          <button
            type='button'
            onClick={() => onOpenSeries(current)}
            className='group relative mt-6 block w-[66%] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#171717]'
            aria-label={t('catalog.openSeries', { title: current.title })}
          >
            <LandingCover
              key={current.id}
              series={current}
              priority
              className='rounded-xl shadow-[0_28px_48px_-24px_rgba(63,42,29,0.55),0_2px_6px_rgba(63,42,29,0.08)] motion-safe:animate-[shared-backdrop-in_400ms_ease-out]'
            >
              {hasFreePreview && (
                <span className='absolute right-3 top-3 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white'>
                  {t('hero.freePreview')}
                </span>
              )}
            </LandingCover>
          </button>
        </div>

        <div className='min-w-0' aria-live='polite'>
          <p className='font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#F97316]'>
            {t('hero.eyebrow')}
          </p>
          <div className='mt-4 flex flex-wrap gap-2'>
            <span className='rounded-full border border-stone-200/80 bg-white px-3 py-1 text-xs font-medium text-stone-600'>
              {current.genreLabel}
            </span>
            <span className='rounded-full bg-[#171717] px-3 py-1 font-mono text-xs font-semibold text-white'>
              {t(`format.${current.format}`)}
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
                    'w-12 shrink-0 text-left transition-opacity sm:w-14',
                    i === index ? 'opacity-100' : 'opacity-60 hover:opacity-100',
                  )}
                >
                  <LandingCover
                    series={s}
                    compact
                    className={cn(
                      'rounded-[4px] border-2',
                      i === index ? 'border-[#171717]' : 'border-transparent',
                    )}
                  />
                  <span className='mt-1 block font-mono text-xs text-stone-500'>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </LandingSection>
  );
};
