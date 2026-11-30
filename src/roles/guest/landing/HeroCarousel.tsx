import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { CTA_PRIMARY, CTA_SECONDARY } from './cta';
import { LandingSection } from './LandingSection';
import { LandingCover } from './reader/LandingCover';
import type { LandingSeries } from './reader/landingSeries';

const ROTATE_MS = 8000;
/** Ảnh tạm cho slide Studio; thay bằng ảnh chụp màn Studio thật khi có. */
const STUDIO_IMAGE = '/images/auth-manga-script.jpg';
const HERO_BACKDROP = '/images/landing/hero-collage.webp';

/** Khung tranh manga: viền mực dày + bóng lệch cứng. */
const FRAME =
  'rounded-xl border-2 border-studio-ink bg-studio-paper-pure shadow-[6px_6px_0_0_var(--color-studio-ink)]';

const LINK =
  'text-sm font-semibold text-studio-ink underline decoration-studio-line underline-offset-4 transition-colors hover:decoration-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink';
const ARROW =
  'inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-studio-ink bg-studio-paper-pure text-studio-ink transition-[background-color,color,translate] hover:bg-studio-ink hover:text-studio-paper-pure active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface HeroCarouselProps {
  featured: LandingSeries[];
  loading: boolean;
  onReadFirst: (series: LandingSeries) => void;
  onUnlockAll: (series: LandingSeries) => void;
  onOpenSeries: (series: LandingSeries) => void;
  onOpenStudio: () => void;
  onSeePricing: () => void;
  /** Cột phải cạnh dải trượt (xếp hạng). */
  aside?: React.ReactNode;
  /** Nội dung ngay dưới dải trượt (hàng mới cập nhật). */
  below?: React.ReactNode;
}

/**
 * Màn đầu trang chủ: tiêu đề + dải trượt ngang. Slide đầu giới thiệu Studio (nút cam "Mua gói & Mở Studio",
 * hành động chính của trang), các slide sau giới thiệu truyện nổi bật để đọc thử không cần tài khoản (BR-24).
 * Trượt bằng scroll-snap (vuốt được trên điện thoại), mũi tên và chấm chọn; tự chuyển, dừng khi trỏ/focus.
 */
export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  featured,
  loading,
  onReadFirst,
  onUnlockAll,
  onOpenSeries,
  onOpenStudio,
  onSeePricing,
  aside,
  below,
}) => {
  const { t } = useTranslation('landing');
  const { t: tr, lang } = useTranslation('landingReader');
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // Chưa có truyện thật: giữ một khung truyện nổi bật để dữ liệu tự lấp vào khi có, không dùng truyện mẫu.
  const showSlot = featured.length === 0;
  const count = 1 + (showSlot ? 1 : featured.length);
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: 'compact' }), [lang]);

  const goTo = useCallback(
    (i: number) => {
      const track = trackRef.current;
      if (!track) return;
      const next = (i + count) % count;
      track.scrollTo({
        left: next * track.clientWidth,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
      setIndex(next);
    },
    [count],
  );

  // Đồng bộ chấm chọn khi người dùng tự vuốt.
  const onScroll = () => {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== index) setIndex(i);
  };

  useEffect(() => {
    if (paused || count < 2 || prefersReducedMotion()) return;
    const timer = window.setInterval(() => goTo(index + 1), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [paused, count, index, goTo]);

  const slideLabel = (i: number) => tr('hero.slideOf', { index: i + 1, count });

  return (
    <LandingSection
      tone='paper'
      flush
      aria-labelledby='landing-hero-title'
      className='pf-band-dark overflow-hidden border-b-2 border-studio-line'
      containerClassName='py-8 md:py-12'
    >
      {/* Nền ghép tranh manga đen trắng (ảnh đã tối sẵn), dải hero luôn tối; phủ nhẹ phía dưới để nối vào nền. */}
      <img
        src={HERO_BACKDROP}
        alt=''
        aria-hidden='true'
        width={1671}
        height={940}
        decoding='async'
        fetchPriority='low'
        className='pointer-events-none absolute inset-0 h-full w-full object-cover'
      />
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-0 bg-linear-to-b from-studio-paper/55 via-studio-paper/35 to-studio-paper/85'
      />
      <div className='relative flex flex-wrap items-end justify-between gap-4'>
        <div className='min-w-0'>
          <h1
            id='landing-hero-title'
            className='font-serif text-4xl font-bold leading-tight text-studio-ink [overflow-wrap:break-word] sm:text-5xl'
          >
            {t('split.title')}
          </h1>
          <p className='mt-3 max-w-2xl text-base font-medium text-studio-ink sm:text-lg'>
            {t('split.lead')}
          </p>
        </div>
        {count > 1 && (
          <div className='hidden gap-3 sm:flex'>
            <button
              type='button'
              onClick={() => goTo(index - 1)}
              aria-label={tr('hero.prev')}
              className={ARROW}
            >
              <ChevronLeft className='w-4 h-4' aria-hidden='true' />
            </button>
            <button
              type='button'
              onClick={() => goTo(index + 1)}
              aria-label={tr('hero.next')}
              className={ARROW}
            >
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </button>
          </div>
        )}
      </div>

      <div className='relative mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]'>
        <div className='min-w-0'>
          <div
            aria-roledescription='carousel'
            aria-label={tr('hero.switcherLabel')}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <div
              ref={trackRef}
              onScroll={onScroll}
              className='flex snap-x snap-mandatory overflow-x-auto pb-3 [scrollbar-width:none]'
            >
              <article
                aria-roledescription='slide'
                aria-label={slideLabel(0)}
                className='w-full shrink-0 snap-start pr-3'
              >
                <div
                  className={cn(
                    FRAME,
                    'grid gap-5 p-3 sm:p-4 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-8',
                  )}
                >
                  <img
                    src={STUDIO_IMAGE}
                    alt={t('split.studio.imageAlt')}
                    width={768}
                    height={1024}
                    loading='eager'
                    fetchPriority='high'
                    decoding='async'
                    className='aspect-video w-full rounded-lg border border-studio-line-soft object-cover object-top'
                  />
                  <div className='flex min-w-0 flex-col gap-3 self-center pb-2 lg:pr-4'>
                    <p className='text-sm font-semibold text-studio-ink-subtle'>
                      {t('split.studio.label')}
                    </p>
                    <h2 className='font-serif text-2xl font-bold leading-snug text-studio-ink [overflow-wrap:break-word] sm:text-3xl'>
                      {t('split.studio.title')}
                    </h2>
                    <p className='text-sm leading-relaxed text-studio-ink-muted sm:text-base'>
                      {t('split.studio.desc')}
                    </p>
                    <div className='mt-3 flex flex-wrap items-center gap-4'>
                      <button
                        type='button'
                        onClick={onOpenStudio}
                        data-testid='hero-open-studio'
                        className={CTA_PRIMARY}
                      >
                        {t('split.studio.cta')}
                        <ChevronRight className='w-4 h-4' aria-hidden='true' />
                      </button>
                      <button type='button' onClick={onSeePricing} className={LINK}>
                        {t('split.studio.pricing')}
                      </button>
                    </div>
                  </div>
                </div>
              </article>

              {featured.map((s, i) => {
                const isPaid = s.source === 'api' || s.hasPaidChapters;
                return (
                  <article
                    key={s.id}
                    aria-roledescription='slide'
                    aria-label={slideLabel(i + 1)}
                    className='w-full shrink-0 snap-start pr-3'
                  >
                    <div
                      className={cn(
                        FRAME,
                        'grid gap-5 p-3 sm:p-4 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-8',
                      )}
                    >
                      <button
                        type='button'
                        onClick={() => onOpenSeries(s)}
                        aria-label={tr('catalog.openSeries', { title: s.title })}
                        className='block w-full rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-studio-ink'
                      >
                        <LandingCover series={s} wide className='aspect-video rounded-lg'>
                          <span className='absolute left-3 top-3 flex flex-wrap gap-2'>
                            <span className='inline-flex items-center gap-1.5 rounded-full border border-studio-line-soft bg-studio-paper-pure/95 px-3 py-1 text-xs font-semibold text-studio-ink'>
                              <BookOpen className='w-3.5 h-3.5' aria-hidden='true' />
                              {tr(`format.${s.format}`)}
                            </span>
                            {s.freeChapterCount !== 0 && (
                              <span className='rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800'>
                                {tr('hero.freePreview')}
                              </span>
                            )}
                          </span>
                        </LandingCover>
                      </button>
                      <div className='flex min-w-0 flex-col gap-3 self-center pb-2 lg:pr-4'>
                        <p className='text-sm font-semibold text-studio-ink-subtle'>
                          {t('split.reader.label')}
                          <span className='ml-3 font-normal'>{s.genreLabel}</span>
                        </p>
                        <h2 className='font-serif text-2xl font-bold leading-snug text-studio-ink [overflow-wrap:break-word] sm:text-3xl'>
                          {s.title}
                        </h2>
                        <p className='text-sm text-studio-ink-muted'>
                          {tr('hero.by')}{' '}
                          <span className='font-semibold text-studio-ink'>{s.studioName}</span>
                          <span className='ml-3'>{tr('chapters', { count: s.chapterCount })}</span>
                          {s.viewCount != null && (
                            <span className='ml-3'>
                              {tr('views', { count: compact.format(s.viewCount) })}
                            </span>
                          )}
                        </p>
                        {s.synopsis && (
                          <p className='line-clamp-3 text-sm leading-relaxed text-studio-ink-muted sm:text-base'>
                            {s.synopsis}
                          </p>
                        )}
                        <div className='mt-3 flex flex-wrap items-center gap-3'>
                          <button
                            type='button'
                            onClick={() => onReadFirst(s)}
                            className={CTA_SECONDARY}
                          >
                            {tr('hero.readFirst')}
                          </button>
                          {isPaid ? (
                            <button type='button' onClick={() => onUnlockAll(s)} className={LINK}>
                              <Lock className='mr-1 inline w-3.5 h-3.5' aria-hidden='true' />
                              {tr('hero.unlockAll')}
                            </button>
                          ) : (
                            <button type='button' onClick={() => onOpenSeries(s)} className={LINK}>
                              {tr('hero.viewChapters')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}

              {showSlot && (
                <article
                  aria-roledescription='slide'
                  aria-label={slideLabel(1)}
                  aria-busy={loading || undefined}
                  className='w-full shrink-0 snap-start pr-3'
                >
                  <div
                    className={cn(
                      FRAME,
                      'grid gap-5 p-3 sm:p-4 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-8',
                    )}
                  >
                    <div
                      aria-hidden='true'
                      className={cn(
                        'aspect-video w-full rounded-lg border-2 border-dashed border-studio-line bg-studio-paper-warm',
                        loading && 'motion-safe:animate-pulse',
                      )}
                    />
                    <div className='flex min-w-0 flex-col gap-3 self-center pb-2 lg:pr-4'>
                      <p className='text-sm font-semibold text-studio-ink-subtle'>
                        {t('split.reader.label')}
                      </p>
                      <h2 className='font-serif text-2xl font-bold leading-snug text-studio-ink sm:text-3xl'>
                        {tr('hero.slotTitle')}
                      </h2>
                      <p className='text-sm leading-relaxed text-studio-ink-muted sm:text-base'>
                        {tr('hero.slotDesc')}
                      </p>
                    </div>
                  </div>
                </article>
              )}
            </div>

            {count > 1 && (
              <div
                role='group'
                aria-label={tr('hero.switcherLabel')}
                className='mt-3 flex justify-center gap-1'
              >
                {Array.from({ length: count }, (_, i) => (
                  <button
                    key={i}
                    type='button'
                    onClick={() => goTo(i)}
                    aria-label={
                      i === 0
                        ? t('split.studio.label')
                        : featured[i - 1]
                          ? tr('hero.show', { title: featured[i - 1].title })
                          : tr('hero.slotTitle')
                    }
                    aria-current={i === index ? 'true' : undefined}
                    className='group inline-flex h-11 w-8 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink'
                  >
                    <span
                      className={cn(
                        'block h-2 rounded-full transition-[background-color,transform] duration-200',
                        i === index
                          ? 'w-6 bg-studio-accent'
                          : 'w-2 bg-studio-line group-hover:bg-studio-ink-subtle',
                      )}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
          {below}
        </div>
        {aside}
      </div>
    </LandingSection>
  );
};
