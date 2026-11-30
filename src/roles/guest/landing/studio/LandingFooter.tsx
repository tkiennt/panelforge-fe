import React from 'react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';

/** Một link footer: cuộn tới khối trên trang chủ, mở trang khác, hoặc chạy một hành động (đăng nhập...). */
export type LandingFooterLink =
  | { key: string; target: string }
  | { key: string; to: string }
  | { key: string; onClick: () => void };

export interface LandingFooterGroup {
  key: string;
  links: LandingFooterLink[];
}

interface LandingFooterProps {
  groups: LandingFooterGroup[];
  onNavigate: (targetId: string) => void;
}

const linkClass =
  'text-left text-stone-600 hover:text-[#171717] transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline underline-offset-4';

/** Mục 6 landing: footer giấy sáng, logo + mô tả, 4 cột link, chuyển VI / EN. */
export const LandingFooter: React.FC<LandingFooterProps> = ({ groups, onNavigate }) => {
  const { t } = useTranslation('landing');

  const renderLink = (link: LandingFooterLink) => {
    const label = t(`portal.footer.${link.key}`);
    if ('to' in link) {
      return (
        <Link to={link.to} className={linkClass}>
          {label}
        </Link>
      );
    }
    if ('onClick' in link) {
      return (
        <button type='button' onClick={link.onClick} className={linkClass}>
          {label}
        </button>
      );
    }
    return (
      <a
        href={`#${link.target}`}
        className={linkClass}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(link.target);
        }}
      >
        {label}
      </a>
    );
  };

  return (
    <footer className='border-t border-stone-200/80 bg-[#FAF8F5] text-[#171717]'>
      <div className='mx-auto max-w-6xl px-4 py-12 sm:px-6'>
        <div className='grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,3fr)_auto]'>
          <div>
            <p className='font-serif text-2xl font-bold tracking-tight'>PanelForge</p>
            <p className='mt-3 max-w-xs text-sm leading-relaxed text-stone-600 [text-wrap:pretty]'>
              {t('portal.footer.desc')}
            </p>
          </div>

          <div className='grid grid-cols-2 gap-8 sm:grid-cols-4'>
            {groups.map((group) => (
              <nav key={group.key} aria-label={t(`portal.footer.${group.key}`)}>
                <p className='mb-3 text-sm font-semibold text-[#171717]'>
                  {t(`portal.footer.${group.key}`)}
                </p>
                <ul className='space-y-2 text-sm'>
                  {group.links.map((link) => (
                    <li key={link.key}>{renderLink(link)}</li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>

          <div className='lg:justify-self-end'>
            <LanguageSwitcher />
          </div>
        </div>

        <p className='mt-10 border-t border-stone-200/80 pt-6 text-xs text-stone-500'>
          {t('portal.footer.copyright', { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
};
