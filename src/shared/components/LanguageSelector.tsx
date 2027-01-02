import React from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';

export interface LanguageSelectorProps {
  languages: string[];
  activeLang: string;
  onChange: (lang: string) => void;
  originalLang?: string;
  counts?: Record<string, number>;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

const LANGUAGE_DISPLAY_NAMES: Record<string, string> = {
  vi: 'Tiếng Việt',
  en: 'English',
  ko: '한국어',
  zh: '中文',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
};

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  languages,
  activeLang,
  onChange,
  originalLang,
  counts,
  disabled = false,
  className = '',
  size = 'sm',
}) => {
  const { t } = useTranslation();

  const getLanguageLabel = (code: string) => {
    const upper = code.toUpperCase();
    const isOriginal = originalLang && code.toLowerCase() === originalLang.toLowerCase();
    if (isOriginal) {
      return `${upper} (${t('production.lettering.originalBadge', 'Gốc')})`;
    }
    return upper;
  };

  const isSmall = size === 'sm';

  return (
    <div
      data-testid='lettering-language-selector'
      className={`inline-flex items-center gap-1 bg-studio-paper p-1 rounded-xl border border-studio-line ${
        disabled ? 'opacity-60 pointer-events-none' : ''
      } ${className}`}
    >
      <div className='flex items-center gap-1 px-1.5 text-studio-ink-muted'>
        <Globe className='w-3.5 h-3.5 text-studio-accent-text shrink-0' />
        <span className='text-xs font-medium font-mono text-studio-ink-subtle whitespace-nowrap hidden sm:inline'>
          {t('production.lettering.languageLabel', 'Ngôn ngữ')}:
        </span>
      </div>

      <div className='flex items-center gap-0.5'>
        {languages.map((lang) => {
          const isActive = activeLang.toLowerCase() === lang.toLowerCase();
          const count = counts?.[lang];
          const hasMissing = count !== undefined && count > 0;
          const fullName = LANGUAGE_DISPLAY_NAMES[lang.toLowerCase()] || lang.toUpperCase();

          return (
            <button
              key={lang}
              type='button'
              disabled={disabled}
              onClick={() => onChange(lang)}
              title={`${fullName} (${lang.toUpperCase()})`}
              className={`relative flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? 'bg-studio-ink text-studio-paper-pure font-bold shadow-xs'
                  : 'text-studio-ink-muted hover:bg-studio-track hover:text-studio-ink'
              } ${isSmall ? 'text-xs' : 'text-sm'}`}
            >
              <span>{getLanguageLabel(lang)}</span>
              {hasMissing && (
                <span
                  title={t(
                    'production.lettering.missingCountTooltip',
                    { count },
                    '{count} bóng thoại chưa dịch',
                  )}
                  className={`inline-flex items-center justify-center px-1 py-0.2 rounded-full text-xs font-bold leading-none ${
                    isActive
                      ? 'bg-studio-warning text-studio-ink'
                      : 'bg-studio-warning-soft text-studio-warning'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
