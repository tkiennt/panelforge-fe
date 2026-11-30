import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingSection } from './LandingSection';
import { LandingCover } from './reader/LandingCover';
import type { LandingSeries } from './reader/landingSeries';

/** Khung tranh manga: viền mực dày + bóng lệch cứng, dùng chung cho hai lối của hero. */
const PANEL =
  'grid h-full grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 rounded-xl border-2 border-studio-ink bg-studio-paper-pure p-3 shadow-[6px_6px_0_0_var(--color-studio-ink)] sm:gap-5 sm:p-4';

const BTN_BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-[background-color,color,translate] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2';

const LINK =
  'self-start text-sm font-semibold text-studio-ink underline decoration-studio-line underline-offset-4 transition-colors hover:decoration-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink';

/** Ảnh tạm cho lối Studio; thay bằng ảnh chụp màn Studio thật khi có. */
const STUDIO_IMAGE = '/images/auth-manga-script.jpg';

interface HeroSplitProps {
  /** Truyện dẫn đầu lối độc giả (bộ nổi bật nhất); null khi danh mục chưa tải xong. */
  lead: LandingSeries | null;
  loading: boolean;
  onReadLead: (series: LandingSeries) => void;
  onBrowseCatalog: () => void;
  onOpenStudio: () => void;
  onSeePricing: () => void;
}

/**
 * Màn đầu trang chủ: một câu nói PanelForge là gì, rồi hai lối ngang nhau.
 * Lối độc giả đọc thử không cần tài khoản (BR-24); lối Studio là hành động chính (nút cam duy nhất của màn đầu).
 */
export const HeroSplit: React.FC<HeroSplitProps> = ({
  lead,
  loading,
  onReadLead,
  onBrowseCatalog,
  onOpenStudio,
  onSeePricing,
}) => {
  const { t } = useTranslation('landing');

  return (
    <LandingSection tone='paper' flush aria-labelledby='landing-hero-title' containerClassName='py-8 md:py-10'>
      <h1
        id='landing-hero-title'
        className='max-w-4xl font-serif text-4xl font-bold leading-tight text-studio-ink [overflow-wrap:break-word] sm:text-5xl'
      >
        {t('split.title')}
      </h1>
      <p className='mt-3 max-w-2xl text-base text-studio-ink-muted sm:text-lg'>{t('split.lead')}</p>

      <div className='mt-8 grid gap-6 lg:grid-cols-2 lg:gap-8'>
        <article aria-labelledby='landing-hero-reader' className={PANEL}>
          {lead ? (
            <LandingCover series={lead} priority className='rounded-lg' />
          ) : (
            <div
              className={cn(
                'aspect-[3/4] w-full rounded-lg bg-studio-paper-deckle',
                loading && 'motion-safe:animate-pulse',
              )}
              aria-hidden='true'
            />
          )}
          <div className='flex min-w-0 flex-col gap-3 py-1'>
            <h2 id='landing-hero-reader' className='text-sm font-semibold text-studio-ink-subtle'>
              {t('split.reader.label')}
            </h2>
            <p className='font-serif text-xl font-bold leading-snug sm:text-2xl text-studio-ink [overflow-wrap:break-word]'>
              {lead ? lead.title : t('split.reader.fallbackTitle')}
            </p>
            <p className='text-sm leading-relaxed text-studio-ink-muted'>{t('split.reader.desc')}</p>
            <div className='mt-auto flex flex-col gap-3'>
              <button
                type='button'
                disabled={!lead}
                onClick={() => lead && onReadLead(lead)}
                className={cn(
                  BTN_BASE,
                  'border border-studio-ink bg-studio-paper-pure text-studio-ink hover:bg-studio-ink hover:text-studio-paper-pure focus-visible:outline-studio-ink',
                )}
              >
                {t('split.reader.cta')}
              </button>
              <button type='button' onClick={onBrowseCatalog} className={LINK}>
                {t('split.reader.browse')}
              </button>
            </div>
          </div>
        </article>

        <article aria-labelledby='landing-hero-studio' className={cn(PANEL, 'max-lg:order-first')}>
          <img
            src={STUDIO_IMAGE}
            alt={t('split.studio.imageAlt')}
            width={768}
            height={1024}
            loading='eager'
            decoding='async'
            className='aspect-[3/4] w-full rounded-lg border border-studio-line-soft object-cover object-top'
          />
          <div className='flex min-w-0 flex-col gap-3 py-1'>
            <h2 id='landing-hero-studio' className='text-sm font-semibold text-studio-ink-subtle'>
              {t('split.studio.label')}
            </h2>
            <p className='font-serif text-xl font-bold leading-snug sm:text-2xl text-studio-ink [overflow-wrap:break-word]'>
              {t('split.studio.title')}
            </p>
            <p className='text-sm leading-relaxed text-studio-ink-muted'>{t('split.studio.desc')}</p>
            <div className='mt-auto flex flex-col gap-3'>
              <button
                type='button'
                onClick={onOpenStudio}
                data-testid='hero-open-studio'
                className={cn(
                  BTN_BASE,
                  'bg-studio-accent text-studio-accent-ink shadow-studio-1 hover:bg-studio-accent-hover focus-visible:outline-studio-accent',
                )}
              >
                {t('split.studio.cta')}
                <ChevronRight className='w-4 h-4' aria-hidden='true' />
              </button>
              <button type='button' onClick={onSeePricing} className={LINK}>
                {t('split.studio.pricing')}
              </button>
            </div>
          </div>
        </article>
      </div>
    </LandingSection>
  );
};
