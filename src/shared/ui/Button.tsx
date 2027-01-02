import React, { forwardRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Link, type LinkProps } from 'react-router-dom';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  'primary' | 'secondary' | 'ai' | 'success' | 'warning' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'icon';
export type ButtonRadius = 'full' | 'xl';
export type ButtonDensity = 'default' | 'comfortable';

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--studio-action)] text-[color:var(--studio-accent-ink)] shadow-soft-sm hover:bg-[var(--studio-action-hover)] active:scale-[0.98] focus-visible:outline-studio-focus-ring disabled:bg-studio-line disabled:text-studio-ink-muted disabled:opacity-100 disabled:shadow-none',
  secondary:
    'border border-studio-line-control bg-studio-paper-pure text-studio-ink shadow-soft-sm hover:bg-studio-hover focus-visible:outline-studio-ink-subtle',
  ai: 'bg-studio-ai text-studio-paper-pure shadow-soft-sm hover:opacity-90 focus-visible:outline-studio-ai',
  success:
    'bg-studio-success text-studio-paper-pure shadow-soft-sm hover:opacity-90 focus-visible:outline-studio-success',
  warning:
    'border border-studio-warning-line bg-studio-warning-soft text-studio-warning hover:opacity-90 focus-visible:outline-studio-warning',
  danger:
    'border border-studio-danger/40 bg-studio-paper-pure text-studio-danger hover:bg-studio-danger-soft focus-visible:outline-studio-danger',
  ghost:
    'bg-transparent text-studio-ink-muted hover:bg-studio-hover focus-visible:outline-studio-ink-subtle',
};

const sizeClasses: Record<ButtonDensity, Record<ButtonSize, string>> = {
  default: {
    sm: 'min-h-8 px-3 py-1 text-xs',
    md: 'min-h-9 px-4 py-1.5 text-sm',
    icon: 'h-9 w-9 p-0 shrink-0',
  },
  comfortable: {
    sm: 'min-h-9 px-3 py-0 text-xs',
    md: 'min-h-11 px-4 py-0 text-sm',
    icon: 'h-11 w-11 p-0 shrink-0',
  },
};

const radiusClasses: Record<ButtonRadius, string> = {
  full: 'rounded-full',
  xl: 'rounded-xl whitespace-nowrap',
};

const buttonBase =
  'inline-flex cursor-pointer items-center justify-center gap-2 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  radius?: ButtonRadius;
  density?: ButtonDensity;
  loading?: boolean;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    radius = 'full',
    density = 'default',
    loading = false,
    leadingIcon,
    trailingIcon,
    disabled,
    className,
    children,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-variant={variant}
      data-size={size}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        buttonBase,
        radiusClasses[radius],
        variantClasses[variant],
        sizeClasses[density][size],
        className,
      )}
      {...props}
    >
      {loading ? <LoaderCircle aria-hidden='true' className='animate-spin' /> : leadingIcon}
      {children}
      {!loading && trailingIcon}
    </button>
  );
});

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  radius?: ButtonRadius;
  density?: ButtonDensity;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

/** Điều hướng trông như nút (vd "Mở trình soạn" trong bảng): `<Link>` thật, không phải `<button>` + navigate. */
export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(function ButtonLink(
  {
    variant = 'secondary',
    size = 'md',
    radius = 'full',
    density = 'default',
    leadingIcon,
    trailingIcon,
    className,
    children,
    ...props
  },
  ref,
) {
  return (
    <Link
      ref={ref}
      data-variant={variant}
      data-size={size}
      className={cn(
        buttonBase,
        radiusClasses[radius],
        variantClasses[variant],
        sizeClasses[density][size],
        className,
      )}
      {...props}
    >
      {leadingIcon}
      {children}
      {trailingIcon}
    </Link>
  );
});

export type IconButtonSize = 'xs' | 'sm' | 'md';

const iconButtonSizeClasses: Record<IconButtonSize, string> = {
  xs: 'size-7 min-h-7 p-0 [&_svg]:size-3.5',
  sm: 'size-8 min-h-8 p-0',
  md: 'size-9 min-h-9 p-0',
};

export interface IconButtonProps extends Omit<
  ButtonProps,
  'children' | 'leadingIcon' | 'trailingIcon' | 'variant' | 'size'
> {
  'aria-label': string;
  icon: React.ReactNode;
  /** `toolbar`: nút vuông bo nhẹ cho thanh công cụ; dùng `aria-pressed` để hiện trạng thái đang bật. */
  variant?: Extract<ButtonVariant, 'ghost' | 'secondary'> | 'toolbar';
  size?: IconButtonSize;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, size = 'md', variant = 'ghost', className, ...props },
  ref,
) {
  const isToolbar = variant === 'toolbar';
  return (
    <Button
      ref={ref}
      size={size === 'xs' ? 'sm' : size}
      variant={isToolbar ? 'ghost' : variant}
      className={cn(
        iconButtonSizeClasses[size],
        isToolbar &&
          'rounded-md aria-pressed:bg-studio-accent-soft aria-pressed:text-studio-accent-text',
        className,
      )}
      {...props}
    >
      {icon}
    </Button>
  );
});
