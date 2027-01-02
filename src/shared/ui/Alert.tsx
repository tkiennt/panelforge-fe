import React, { forwardRef } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  dismissLabel?: string;
  onDismiss?: () => void;
  announce?: boolean;
}

const config = {
  info: { color: 'var(--studio-status-info)', icon: Info },
  success: { color: 'var(--studio-status-success)', icon: CheckCircle2 },
  warning: { color: 'var(--studio-status-warning)', icon: AlertTriangle },
  danger: { color: 'var(--studio-status-danger)', icon: AlertCircle },
  neutral: { color: 'var(--studio-ink-muted)', icon: Info },
};

export const Alert = forwardRef<HTMLDivElement, AlertProps>(function Alert(
  {
    tone = 'neutral',
    title,
    icon,
    action,
    dismissLabel,
    onDismiss,
    announce,
    className,
    style,
    children,
    ...props
  },
  ref,
) {
  const Icon = config[tone].icon;
  const role = tone === 'danger' || tone === 'warning' ? 'alert' : announce ? 'status' : undefined;
  const hasBody = React.Children.toArray(children).length > 0;
  // Callers pass `rounded-none` to pin the alert as a full-width strip across the top of a workspace.
  const strip = /(^|\s)rounded-none(\s|$)/.test(className ?? '');
  return (
    <div
      ref={ref}
      {...props}
      role={role}
      style={{ '--c': config[tone].color, ...style } as React.CSSProperties}
      className={cn(
        'flex w-full gap-2.5 border text-studio-ink',
        tone === 'warning'
          ? 'border-studio-warning-line bg-studio-amber-soft'
          : 'border-[color-mix(in_srgb,var(--c)_25%,transparent)] bg-[color-mix(in_srgb,var(--c)_6%,var(--studio-paper-pure))]',
        strip ? 'items-center px-4 py-1.5 text-sm' : 'items-start px-3 py-2.5',
        className,
      )}
    >
      <span
        className='flex h-5 shrink-0 items-center text-[var(--c)] [&_svg]:size-4'
        aria-hidden='true'
      >
        {icon ?? <Icon />}
      </span>
      <div
        className={cn('min-w-0 flex-1', strip && 'flex flex-wrap items-center gap-x-3 gap-y-1.5')}
      >
        {(title || hasBody) && (
          <div className='min-w-0'>
            {title && <b className='block text-sm font-semibold leading-5'>{title}</b>}
            {hasBody && <div>{children}</div>}
          </div>
        )}
        {action && (
          <div className={cn('flex flex-wrap items-center gap-2', strip ? 'shrink-0' : 'mt-2')}>
            {action}
          </div>
        )}
      </div>
      {onDismiss && dismissLabel && (
        <button
          type='button'
          onClick={onDismiss}
          aria-label={dismissLabel}
          className='-mt-0.5 -mr-0.5 grid size-[26px] shrink-0 place-items-center rounded-full text-studio-ink-subtle transition-colors hover:bg-[color-mix(in_srgb,var(--c)_14%,transparent)] hover:text-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--c)]'
        >
          <X className='size-3.5' aria-hidden='true' />
        </button>
      )}
    </div>
  );
});
