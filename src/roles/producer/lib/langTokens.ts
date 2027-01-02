import { getThemeColor } from '@/shared/lib/themeColors';
export interface LanguageToken {
  code: string;
  label: string;
  bgClass: string;
  /** Cùng màu dạng hex cho recharts. */
  hex: string;
}

export const LANGUAGE_TOKENS: Record<string, LanguageToken> = {
  vi: {
    code: 'vi',
    label: 'Tiếng Việt',
    bgClass: 'bg-studio-accent',
    get hex() {
      return getThemeColor('chartLanguageVietnamese');
    },
  },
  en: {
    code: 'en',
    label: 'English',
    bgClass: 'bg-studio-info',
    hex: '#2563EB',
  },
  ja: {
    code: 'ja',
    label: '日本語',
    bgClass: 'bg-studio-danger',
    hex: '#DC2626',
  },
  ko: {
    code: 'ko',
    label: '한국어',
    bgClass: 'bg-studio-ai',
    hex: '#7C3AED',
  },
};

export function getLanguageToken(code: string): LanguageToken {
  return (
    LANGUAGE_TOKENS[code] || {
      code,
      label: code.toUpperCase(),
      bgClass: 'bg-studio-ink-faint',
      hex: '#78716C',
    }
  );
}
