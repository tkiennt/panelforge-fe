import React from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '@/shared/components/BrandMark';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';

export interface LandingFooterLink {
  key: string;
  /** id của section trên landing để cuộn tới. */
  target: string;
}

interface LandingFooterProps {
  readLinks: LandingFooterLink[];
  studioLinks: LandingFooterLink[];
  onNavigate: (targetId: string) => void;
  onLogin: () => void;
  onRegister: () => void;
}

const linkClass =
  'text-stone-600 hover:text-[#171717] transition-colors focus-visible:outline-none focus-visible:underline underline-offset-4';

/** Mục 6 landing: footer giấy sáng, nhiều cột, có chuyển ngôn ngữ VI / EN. */
export const LandingFooter: React.FC<LandingFooterProps> = ({
  readLinks,
  studioLinks,
  onNavigate,
  onLogin,
  onRegister,
}) => {
  const { t } = useTranslation('landing');

  const renderLinks = (links: LandingFooterLink[]) =>
    links.map(({ key, target }) => (
      <li key={key}>
        <a
          href={`#${target}`}
          className={linkClass}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(target);
          }}
        >
          {t(`portal.footer.${key}`)}
        </a>
      </li>
    ));

  return (
    <footer className='border-t border-stone-200/80 bg-[#FAF8F5] text-[#171717]'>
      <div className='mx-auto max-w-6xl px-4 py-12 sm:px-6'>
        <div className='grid gap-10 md:grid-cols-12'>
          <div className='md:col-span-5'>
            <div className='inline-flex items-center gap-2.5'>
              <BrandMark size={28} className='shrink-0' />
              <span className='font-serif text-xl font-bold tracking-tight'>PanelForge</span>
            </div>
            <p className='mt-4 max-w-sm text-sm leading-relaxed text-stone-600 [text-wrap:pretty]'>
              {t('portal.footer.desc')}
            </p>
            <LanguageSwitcher className='mt-5' />
          </div>

          <nav aria-label={t('portal.footer.readTitle')} className='md:col-span-2'>
            <p className='mb-4 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-stone-500'>
              {t('portal.footer.readTitle')}
            </p>
            <ul className='space-y-2.5 text-sm'>{renderLinks(readLinks)}</ul>
          </nav>

          <nav aria-label={t('portal.footer.studioTitle')} className='md:col-span-3'>
            <p className='mb-4 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-stone-500'>
              {t('portal.footer.studioTitle')}
            </p>
            <ul className='space-y-2.5 text-sm'>{renderLinks(studioLinks)}</ul>
          </nav>

          <div className='md:col-span-2'>
            <p className='mb-4 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-stone-500'>
              {t('portal.footer.accountTitle')}
            </p>
            <ul className='space-y-2.5 text-sm'>
              <li>
                <button type='button' onClick={onLogin} className={`${linkClass} cursor-pointer`}>
                  {t('portal.footer.login')}
                </button>
              </li>
              <li>
                <button
                  type='button'
                  onClick={onRegister}
                  className={`${linkClass} cursor-pointer`}
                >
                  {t('portal.footer.register')}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className='mt-10 flex flex-col gap-2 border-t border-stone-200/80 pt-6 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between'>
          <p>{t('portal.footer.copyright', { year: new Date().getFullYear() })}</p>
          <div className='flex items-center gap-4'>
            <Link to='/terms' className={linkClass}>
              {t('portal.footer.terms')}
            </Link>
            <span>{t('portal.footer.rights')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
