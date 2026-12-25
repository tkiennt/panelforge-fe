import React, { forwardRef, useId } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const controlClasses =
  'w-full min-h-9 rounded-lg border border-studio-line-control bg-studio-paper-pure px-3 py-2 text-sm text-studio-ink outline-none placeholder:text-studio-ink-faint focus:border-orange-500 focus:ring-2 focus:ring-orange-100 disabled:cursor-not-allowed disabled:bg-studio-hover disabled:text-studio-ink-subtle aria-[invalid=true]:border-rose-500 aria-[invalid=true]:ring-rose-100';

export interface FieldProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  label: React.ReactNode;
  htmlFor?: string;
  labelSize?: 'xs' | 'sm';
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  /** Bộ đếm ký tự bên phải nhãn, vd `0/500`. */
  counter?: { value: number; max: number };
  children: React.ReactNode;
}

export const Field = forwardRef<HTMLDivElement, FieldProps>(function Field(
  {
    label,
    htmlFor,
    labelSize = 'xs',
    hint,
    error,
    required,
    counter,
    className,
    children,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const childEl = React.isValidElement<{
    id?: string;
    'aria-describedby'?: string;
    'aria-invalid'?: React.AriaAttributes['aria-invalid'];
  }>(children)
    ? children
    : null;
  const controlId = htmlFor ?? childEl?.props.id ?? `${generatedId}-control`;
  const hintId = hint ? `${generatedId}-hint` : undefined;
  const errorId = error ? `${generatedId}-error` : undefined;
  const describedBy = [childEl?.props['aria-describedby'], hintId, errorId]
    .filter(Boolean)
    .join(' ');
  const labelNode = (
    <label
      htmlFor={controlId}
      className={cn(
        'block font-semibold text-studio-ink-muted v3:text-studio-ink',
        labelSize === 'sm' ? 'text-sm' : 'text-xs',
      )}
    >
      {label}
      {required && (
        <span aria-hidden='true' className='ml-1 text-rose-600'>
          *
        </span>
      )}
    </label>
  );
  return (
    <div ref={ref} className={cn('space-y-1.5 min-w-0', className)} {...props}>
      {counter ? (
        <div className='flex items-baseline justify-between gap-3'>
          {labelNode}
          <span
            className={cn(
              'shrink-0 font-mono text-xs tabular-nums',
              counter.value > counter.max
                ? 'font-semibold text-studio-danger'
                : 'text-studio-ink-subtle',
            )}
          >
            {counter.value}/{counter.max}
          </span>
        </div>
      ) : (
        labelNode
      )}
      {childEl && !htmlFor
        ? React.cloneElement(childEl, {
            id: controlId,
            'aria-describedby': describedBy || undefined,
            'aria-invalid': error ? true : (childEl.props['aria-invalid'] ?? false),
          })
        : children}
      {hint && (
        <p id={hintId} className='text-xs text-studio-ink-subtle'>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className='text-xs font-medium text-rose-700' role='alert'>
          {error}
        </p>
      )}
    </div>
  );
});

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(controlClasses, className)} {...props} />;
  },
);
export const Textarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, rows = 4, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(controlClasses, 'resize-y', className)}
      {...props}
    />
  );
});
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return <select ref={ref} className={cn(controlClasses, className)} {...props} />;
  },
);

export const Radio = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>
>(function Radio({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      type='radio'
      className={cn('shrink-0 accent-studio-accent', className)}
      {...rest}
    />
  );
});

export interface SearchInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'size'
> {
  clearLabel: string;
  onClear?: () => void;
  /** `sm` cho ô tìm gọn trên thanh công cụ (cao 32px, chữ 12px). */
  size?: 'sm' | 'md';
  /** `sidebar` dùng biến `--sb-*` của Sidebar để không đè theme sidebar. */
  tone?: 'default' | 'sidebar';
}
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { className, clearLabel, onClear, value, size = 'md', tone = 'default', ...props },
  ref,
) {
  const hasValue = value !== undefined && String(value).length > 0;
  const compact = size === 'sm';
  const isSidebar = tone === 'sidebar';
  return (
    <div className={cn('relative', className)}>
      <Search
        aria-hidden='true'
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2',
          isSidebar ? 'text-[var(--sb-muted)]' : 'text-studio-ink-subtle',
          compact ? 'left-2.5 size-3.5' : 'left-3 size-4',
        )}
      />
      <Input
        ref={ref}
        type='search'
        value={value}
        className={cn(
          compact ? 'min-h-8 py-1.5 pl-8 pr-8 text-xs' : 'pl-9 pr-9',
          isSidebar &&
            'border-[var(--sb-border)] bg-[var(--sb-hover)] text-[var(--sb-text)] placeholder:text-[var(--sb-muted)] focus:border-[var(--sb-accent)]',
        )}
        {...props}
      />
      {onClear && hasValue && (
        <button
          type='button'
          aria-label={clearLabel}
          onClick={onClear}
          className={cn(
            'absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-orange-600',
            isSidebar
              ? 'text-[var(--sb-muted)] hover:bg-[var(--sb-hover)] hover:text-[var(--sb-text)]'
              : 'text-studio-ink-subtle hover:bg-studio-hover',
          )}
        >
          <X aria-hidden='true' className='size-4' />
        </button>
      )}
    </div>
  );
});
