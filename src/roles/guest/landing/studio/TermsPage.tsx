import React, { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/shared/components/BrandMark';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';

/** Thứ tự mục và số đoạn của từng mục; nội dung ở landing.portal.terms.sections.* (vi/en). */
const SECTIONS = [
  ['service', 2],
  ['account', 2],
  ['chapters', 3],
  ['wallet', 3],
  ['unlock', 2],
  ['studio', 4],
  ['content', 4],
  ['refund', 2],
  ['copyright', 3],
  ['deletion', 2],
  ['changes', 1],
] as const;

const UPDATED_AT = new Date(2026, 10, 30);

/** Trang Điều khoản sử dụng công khai (/terms), soạn theo đúng những gì Ví, mở khóa chương và gói Studio đang làm. */
export const TermsPage: React.FC = () => {
  const { t, lang } = useTranslation('landing');
  const updated = useMemo(
    () => new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(UPDATED_AT),
    [lang],
  );

  useEffect(() => {
    document.title = t('portal.terms.metaTitle');
  }, [t]);

  return (
    <div className='min-h-screen bg-studio-canvas text-studio-ink'>
      <header className='sticky top-0 z-10 border-b border-studio-line-soft bg-studio-paper-warm/95 backdrop-blur-sm'>
        <div className='mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6'>
          <Link to='/' className='inline-flex items-center gap-2.5' aria-label='PanelForge'>
            <BrandMark size={28} className='shrink-0' />
            <span className='font-serif text-lg font-bold tracking-tight'>PanelForge</span>
          </Link>
          <div className='flex items-center gap-3'>
            <LanguageSwitcher />
            <Link
              to='/'
              className='inline-flex items-center gap-1.5 text-sm font-semibold text-studio-ink-muted hover:text-studio-ink focus-visible:underline underline-offset-4'
            >
              <ArrowLeft className='w-4 h-4' aria-hidden='true' />
              {t('portal.terms.back')}
            </Link>
          </div>
        </div>
      </header>

      <main className='mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[220px_1fr] lg:py-16'>
        <nav aria-label={t('portal.terms.tocTitle')} className='hidden lg:block'>
          <div className='sticky top-24'>
            <p className='mb-3 text-sm font-semibold text-studio-ink-subtle'>
              {t('portal.terms.tocTitle')}
            </p>
            <ol className='space-y-2 text-sm'>
              {SECTIONS.map(([key], i) => (
                <li key={key}>
                  <a
                    href={`#terms-${key}`}
                    className='flex gap-2 text-studio-ink-muted hover:text-studio-ink focus-visible:underline underline-offset-4'
                  >
                    <span className='font-mono text-xs text-studio-ink-subtle pt-0.5'>
                      {i + 1}.
                    </span>
                    {t(`portal.terms.sections.${key}.title`)}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <article className='max-w-3xl'>
          <h1 className='font-serif text-4xl font-bold leading-tight sm:text-5xl'>
            {t('portal.terms.title')}
          </h1>
          <p className='mt-3 font-mono text-xs text-studio-ink-subtle'>
            {t('portal.terms.updated', { date: updated })}
          </p>
          <p className='mt-6 text-base leading-relaxed text-studio-ink-muted [text-wrap:pretty]'>
            {t('portal.terms.intro')}
          </p>

          <div className='mt-10 space-y-10'>
            {SECTIONS.map(([key, count], i) => (
              <section
                key={key}
                id={`terms-${key}`}
                aria-labelledby={`terms-${key}-title`}
                className='scroll-mt-24 border-t border-studio-line-soft pt-6'
              >
                <h2 id={`terms-${key}-title`} className='font-serif text-2xl font-bold'>
                  <span className='mr-2 font-mono text-base text-studio-ink-subtle'>{i + 1}.</span>
                  {t(`portal.terms.sections.${key}.title`)}
                </h2>
                <div className='mt-3 space-y-3 text-[15px] leading-relaxed text-studio-ink-muted'>
                  {Array.from({ length: count }, (_, p) => (
                    <p key={p}>{t(`portal.terms.sections.${key}.p${p + 1}`)}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </article>
      </main>
    </div>
  );
};
