export interface LanguageToken {
  code: string;
  label: string;
  bgClass: string;
}

export const LANGUAGE_TOKENS: Record<string, LanguageToken> = {
  vi: {
    code: 'vi',
    label: 'Tiếng Việt',
    bgClass: 'bg-orange-600',
  },
  en: {
    code: 'en',
    label: 'English',
    bgClass: 'bg-blue-600',
  },
  ja: {
    code: 'ja',
    label: '日本語',
    bgClass: 'bg-red-600',
  },
  ko: {
    code: 'ko',
    label: '한국어',
    bgClass: 'bg-violet-600',
  },
};

export function getLanguageToken(code: string): LanguageToken {
  return (
    LANGUAGE_TOKENS[code] || {
      code,
      label: code.toUpperCase(),
      bgClass: 'bg-stone-500',
    }
  );
}
