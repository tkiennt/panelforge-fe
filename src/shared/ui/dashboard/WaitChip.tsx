import React, { forwardRef } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatRelativeWait } from './format';

export interface WaitChipProps extends React.HTMLAttributes<HTMLElement> {
  since: Date | string | number;
  now?: Date;
  href?: string;
  onClick?: () => void;
  locale?: string;
}

export const WaitChip = forwardRef<HTMLElement, WaitChipProps>(function WaitChip(
  { since, now, href, onClick, locale, className, ...props },
  ref,
) {
  const { lang } = useTranslation();
  const currentLocale = locale ?? (lang === 'vi' ? 'vi-VN' : 'en-US');

  const waitText = formatRelativeWait(since, now, currentLocale);
  const displayText = waitText ? `${waitText} ›` : '›';

  const baseClasses = cn(
    'inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-850 text-stone-600 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors whitespace-nowrap cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-orange-500',
    className,
  );

  if (href) {
    return (
      <a
        ref={ref as React.Ref<HTMLAnchorElement>}
        href={href}
        onClick={onClick}
        className={baseClasses}
        {...props}
      >
        {displayText}
      </a>
    );
  }

  return (
    <button
      ref={ref as React.Ref<HTMLButtonElement>}
      type='button'
      onClick={onClick}
      className={baseClasses}
      {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {displayText}
    </button>
  );
});
