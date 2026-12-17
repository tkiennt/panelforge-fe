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
  'text-left text-studio-ink-muted hover:text-studio-ink active:text-studio-accent-dark transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-ink';

/** Mục 6 landing: footer giấy sáng, logo + mô tả, các cột link, chuyển VI / EN. */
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
    <footer className='border-t border-studio-line-soft bg-studio-paper-warm text-studio-ink'>
      <div className='mx-auto max-w-6xl px-4 py-12 sm:px-6'>
        <div className='grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,3fr)_auto]'>
          <div>
            <p className='font-serif text-2xl font-bold tracking-tight'>PanelForge</p>
            <p className='mt-3 max-w-xs text-sm leading-relaxed text-studio-ink-muted [text-wrap:pretty]'>
              {t('portal.footer.desc')}
            </p>
          </div>

          <div className='grid grid-cols-2 gap-8 sm:grid-cols-3'>
            {groups.map((group) => (
              <nav key={group.key} aria-label={t(`portal.footer.${group.key}`)}>
                <p className='mb-3 text-sm font-semibold text-studio-ink'>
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

        <p className='mt-10 border-t border-studio-line-soft pt-6 text-xs text-studio-ink-subtle'>
          {t('portal.footer.copyright', { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
};
