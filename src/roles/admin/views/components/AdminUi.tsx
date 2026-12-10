// Admin-only UI primitives. AdminButton wraps shared ui/Button and only swaps in
// the admin light variants and sizes (SUI-07), so no raw <button> lives here.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Inbox,
  SearchX,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { adminFocusRing, type AdminToastState } from './adminUiStyles';
import { Button, Modal, PageHeader, Spinner, Toast } from '@/shared/ui';
import { Odometer } from '@/shared/ui/dashboard/Odometer';
import { SkeletonBone } from '@/shared/ui/dashboard/Skeleton';
import { DashboardEmptyState } from '@/shared/ui/dashboard/DashboardEmptyState';

const BUTTON_VARIANTS = {
  primary:
    'bg-admin-accent text-admin-on-accent hover:bg-admin-accent-hover border border-transparent',
  secondary:
    'bg-admin-field text-admin-ink border border-admin-line hover:bg-admin-hover hover:border-[#d5bfa9]',
  ghost:
    'bg-transparent text-admin-muted border border-transparent hover:bg-admin-hover hover:text-admin-ink',
  danger: 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100',
} as const;

export interface AdminButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: 'sm' | 'md' | 'icon';
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export const AdminButton = React.forwardRef<HTMLButtonElement, AdminButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'md',
      isLoading,
      icon,
      className,
      children,
      disabled,
      type = 'button',
      ...props
    },
    ref,
  ) => (
    <Button
      ref={ref}
      type={type}
      variant='ghost'
      disabled={disabled}
      loading={isLoading}
      leadingIcon={icon}
      className={cn(
        'rounded-xl whitespace-nowrap cursor-pointer',
        adminFocusRing,
        BUTTON_VARIANTS[variant],
        size === 'md' && 'min-h-11 px-4 py-0 text-sm',
        size === 'sm' && 'min-h-9 px-3 py-0 text-xs',
        size === 'icon' && 'h-11 w-11 p-0 shrink-0',
        className,
      )}
      {...props}
    >
      {children}
    </Button>
  ),
);
AdminButton.displayName = 'AdminButton';

export const AdminField: React.FC<{
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  className?: string;
  children: React.ReactNode;
}> = ({ label, htmlFor, required, hint, error, className, children }) => (
  <div className={cn('space-y-1.5 min-w-0', className)}>
    <label htmlFor={htmlFor} className='block text-sm font-semibold text-admin-ink'>
      {label}
      {required && (
        <span className='text-red-600 ml-0.5' aria-hidden>
          *
        </span>
      )}
    </label>
    {children}
    {error ? (
      <p className='text-xs text-red-700 flex items-center gap-1' role='alert'>
        <AlertCircle className='w-3.5 h-3.5 shrink-0' aria-hidden />
        {error}
      </p>
    ) : (
      hint && <p className='text-xs text-admin-muted'>{hint}</p>
    )}
  </div>
);

export const AdminPageHeader: React.FC<{
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <PageHeader title={title} description={description} actions={actions} accentRule={false} />
);

export const AdminCard: React.FC<{
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}> = ({ title, description, actions, className, bodyClassName, children }) => (
  <section
    className={cn(
      'bg-admin-card border border-admin-line rounded-2xl shadow-soft-sm min-w-0',
      className,
    )}
  >
    {(title || actions) && (
      <header className='flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-admin-line'>
        <div className='min-w-0'>
          {title && <h2 className='text-base font-semibold text-admin-ink-strong'>{title}</h2>}
          {description && <p className='mt-0.5 text-sm text-admin-muted'>{description}</p>}
        </div>
        {actions && (
          <div className='flex flex-wrap items-center gap-2 min-w-0 max-w-full'>{actions}</div>
        )}
      </header>
    )}
    <div className={cn('p-5 min-w-0', bodyClassName)}>{children}</div>
  </section>
);

const STAT_TONES = {
  neutral: {
    card: 'border-admin-line bg-admin-card',
    icon: 'bg-admin-subtle text-admin-muted',
  },
  accent: {
    card: 'border-admin-accent/35 bg-admin-card',
    icon: 'bg-admin-accent-soft text-admin-accent-text',
  },
  warning: {
    card: 'border-amber-200 bg-admin-card',
    icon: 'bg-amber-50 text-amber-700',
  },
  danger: {
    card: 'border-red-200 bg-admin-card',
    icon: 'bg-red-50 text-red-700',
  },
} as const;

export interface AdminAnchorMetric {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'default' | 'warning' | 'danger';
}

// Lucian #426: a count rolls in, with any unit after a space ("600.000 ₫", "59,5 GB") kept static.
// Anything else ("2 / 3", "—") renders as is: the odometer draws each non-digit as its own column.
const ROLLABLE = /^(\$?\d[\d.,]*%?)(\s\S+)?$/;
const renderMetric = (value: React.ReactNode): React.ReactNode => {
  if (typeof value === 'number') return <Odometer value={value} />;
  const match = typeof value === 'string' ? ROLLABLE.exec(value) : null;
  if (!match) return value;
  return (
    <>
      <Odometer value={match[1]} />
      {match[2]}
    </>
  );
};

export const AdminAnchorStrip: React.FC<{
  title?: React.ReactNode;
  items: AdminAnchorMetric[];
  columns?: 3 | 4;
}> = ({ title, items, columns = 4 }) => (
  <section className='rounded-2xl bg-[#3b2d22] text-[#fcfbf8] shadow-soft-sm overflow-hidden'>
    {title && (
      <div className='px-6 pt-5 pb-1'>
        <h2 className='text-sm font-semibold text-[#f5ebe0]'>{title}</h2>
      </div>
    )}
    <div
      className={cn(
        'grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/10',
        columns === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4',
      )}
    >
      {items.map((item) => (
        <div key={item.label} className='px-6 py-5 flex items-start gap-3.5'>
          {item.icon && (
            <span
              className={cn(
                'inline-flex size-10 shrink-0 items-center justify-center rounded-xl',
                item.tone === 'danger'
                  ? 'bg-red-500/20 text-red-300'
                  : item.tone === 'warning'
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-orange-400/15 text-orange-300',
              )}
              aria-hidden='true'
            >
              {item.icon}
            </span>
          )}
          <div className='min-w-0'>
            <div className='text-xs text-[#d6c5b3]'>{item.label}</div>
            <div className='mt-1 text-2xl font-bold tabular-nums text-white'>
              {renderMetric(item.value)}
            </div>
            {item.hint && <div className='mt-1 text-xs text-[#cbb8a4]'>{item.hint}</div>}
          </div>
        </div>
      ))}
    </div>
  </section>
);

export const AdminStat: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: keyof typeof STAT_TONES;
}> = ({ label, value, hint, icon, tone = 'neutral' }) => {
  const styles = STAT_TONES[tone];
  return (
    <div className={cn('border rounded-2xl p-5 shadow-soft-sm', styles.card)}>
      <div className='flex items-center justify-between gap-2'>
        <span className='text-sm font-medium text-admin-muted'>{label}</span>
        {icon && (
          <span
            className={cn('inline-flex size-9 items-center justify-center rounded-xl', styles.icon)}
            aria-hidden
          >
            {icon}
          </span>
        )}
      </div>
      <div className='mt-2.5 text-2xl font-semibold text-admin-ink-strong tabular-nums'>
        {value}
      </div>
      {hint && <div className='mt-1 text-xs text-admin-muted'>{hint}</div>}
    </div>
  );
};

const TONES = {
  neutral: 'bg-admin-subtle text-admin-ink border-admin-line',
  accent: 'bg-admin-accent-soft text-admin-accent-text border-studio-accent-border',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  info: 'bg-blue-50 text-blue-800 border-blue-200',
} as const;
export type AdminTone = keyof typeof TONES;

export const AdminBadge: React.FC<{
  tone?: AdminTone;
  className?: string;
  title?: string;
  children: React.ReactNode;
}> = ({ tone = 'neutral', className, title, children }) => (
  <span
    title={title}
    className={cn(
      'inline-flex items-center gap-1 max-w-full min-w-0 px-2 py-0.5 rounded-md border text-xs font-medium whitespace-normal [overflow-wrap:anywhere] [&>svg]:shrink-0',
      TONES[tone],
      className,
    )}
  >
    {children}
  </span>
);

/** Table body row for loading / empty / filtered-empty / error states. */
const SKELETON_ROWS = [
  ['w-40', 'w-24', 'w-16', 'w-28'],
  ['w-32', 'w-20', 'w-24', 'w-16'],
  ['w-44', 'w-28', 'w-14', 'w-24'],
  ['w-36', 'w-16', 'w-20', 'w-20'],
];

export const AdminTableState: React.FC<{
  colSpan: number;
  kind: 'loading' | 'empty' | 'no-results' | 'error';
  message: string;
  hint?: string;
  action?: React.ReactNode;
}> = ({ colSpan, kind, message, hint, action }) => {
  if (kind === 'loading') {
    // Lucian #439: bones hold the table's shape instead of a spinner; the message stays for screen readers.
    return (
      <>
        {SKELETON_ROWS.map((widths, row) => (
          <tr key={row} aria-hidden={row > 0 || undefined}>
            <td colSpan={colSpan} className='px-4 py-3.5'>
              {row === 0 && (
                <span role='status' className='sr-only'>
                  {message}
                </span>
              )}
              <div className='flex items-center gap-4' aria-hidden='true'>
                <SkeletonBone className='size-8 shrink-0 rounded-full' />
                {widths.map((w, i) => (
                  <SkeletonBone key={i} className={cn('h-3 rounded-full', w)} />
                ))}
              </div>
            </td>
          </tr>
        ))}
      </>
    );
  }
  if (kind === 'empty') {
    return (
      <tr>
        <td colSpan={colSpan} className='px-4 py-6'>
          <DashboardEmptyState title={message} description={hint} testId='admin-table-empty' />
          {action && <div className='-mt-2 mb-2 flex justify-center'>{action}</div>}
        </td>
      </tr>
    );
  }
  const Icon = kind === 'error' ? AlertCircle : SearchX;
  return (
    <tr>
      <td colSpan={colSpan} className='py-12 px-4 text-center'>
        <Icon
          className={cn(
            'w-6 h-6 mx-auto mb-2',
            kind === 'error' ? 'text-red-600' : 'text-admin-muted',
          )}
          aria-hidden
        />
        <div
          className={cn(
            'text-sm font-semibold',
            kind === 'error' ? 'text-red-700' : 'text-admin-ink',
          )}
        >
          {message}
        </div>
        {hint && <div className='text-xs text-admin-muted mt-1'>{hint}</div>}
        {action && <div className='mt-3 flex justify-center'>{action}</div>}
      </td>
    </tr>
  );
};

export const AdminPagination: React.FC<{
  page: number;
  totalPages: number;
  shown: number;
  total: number;
  unit: string;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}> = ({ page, totalPages, shown, total, unit, disabled, onPageChange }) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  return (
    <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-5 py-3 border-t border-admin-line text-sm text-admin-muted'>
      <div>
        {t('admin.ui.pagination.showing')}{' '}
        <span className='font-semibold text-admin-ink tabular-nums'>{shown}</span> /{' '}
        <span className='font-semibold text-admin-ink tabular-nums'>
          {total.toLocaleString(locale)}
        </span>{' '}
        {unit}
      </div>
      <nav className='flex items-center gap-2' aria-label={t('admin.ui.pagination.ariaLabel')}>
        <AdminButton
          size='icon'
          variant='secondary'
          aria-label={t('admin.ui.pagination.prevPage')}
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          icon={<ChevronLeft className='w-4 h-4' />}
        />
        <span className='px-2 font-medium text-admin-ink tabular-nums'>
          {t('admin.ui.pagination.pageOf', { page, totalPages: Math.max(1, totalPages) })}
        </span>
        <AdminButton
          size='icon'
          variant='secondary'
          aria-label={t('admin.ui.pagination.nextPage')}
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          icon={<ChevronRight className='w-4 h-4' />}
        />
      </nav>
    </div>
  );
};

export const AdminModal: React.FC<{
  title: string;
  description?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  size?: 'md' | 'lg';
  children: React.ReactNode;
}> = ({ title, description, onClose, footer, size = 'md', children }) => {
  const { t } = useTranslation();
  return (
    <Modal
      isOpen={true}
      title={title}
      description={description}
      onClose={onClose}
      footer={footer}
      size={size === 'lg' ? 'lg' : 'md'}
      closeLabel={t('admin.ui.modal.close')}
      className='bg-admin-field border-admin-line text-admin-ink'
    >
      {children}
    </Modal>
  );
};

export const AdminToast: React.FC<{ toast: AdminToastState; onClose: () => void }> = ({
  toast,
  onClose,
}) => {
  const { t } = useTranslation();
  if (!toast) return null;
  return createPortal(
    <div className='fixed bottom-5 right-5 z-[var(--studio-z-toast)] max-w-sm'>
      <Toast
        toast={{
          id: 'admin-toast',
          title: toast.message,
          description: '',
          tone: toast.type === 'error' ? 'danger' : toast.type,
        }}
        closeLabel={t('admin.ui.toast.close')}
        onClose={onClose}
      />
    </div>,
    document.body,
  );
};
