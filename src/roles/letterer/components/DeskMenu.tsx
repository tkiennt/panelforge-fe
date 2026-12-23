import React, { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from '@/shared/ui/Button';
import { positionPopoverFallback } from '@/shared/views/studio-overview/popoverMenu';

/**
 * Menu thả xuống của bàn dịch: Popover API (light-dismiss sẵn), neo vào nút bấm
 * bằng anchor positioning, trình duyệt chưa hỗ trợ thì đặt toạ độ tay.
 */
export const DeskMenu: React.FC<{
  label: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  leadingIcon?: React.ReactNode;
  variant?: ButtonProps['variant'];
  placement?: 'bottom-start' | 'bottom-end';
  /** Chấm cam ở nút khi menu đang giữ một lựa chọn khác mặc định. */
  active?: boolean;
  testId?: string;
  menuClassName?: string;
  children: React.ReactNode;
}> = ({
  label,
  ariaLabel,
  title,
  leadingIcon,
  variant = 'ghost',
  placement = 'bottom-start',
  active,
  testId,
  menuClassName,
  children,
}) => {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const isOpen = (e as ToggleEvent).newState === 'open';
      setOpen(isOpen);
      if (isOpen) positionPopoverFallback(triggerRef.current, menu);
    };
    menu.addEventListener('toggle', onToggle);
    return () => menu.removeEventListener('toggle', onToggle);
  }, []);

  return (
    <>
      <Button
        ref={triggerRef}
        size='sm'
        variant={variant}
        aria-label={ariaLabel}
        title={title}
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        leadingIcon={leadingIcon}
        data-testid={testId}
        className='relative'
      >
        {label}
        {active && (
          <span
            aria-hidden='true'
            className='absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-studio-accent'
          />
        )}
      </Button>
      <div
        ref={menuRef}
        id={id}
        popover='auto'
        data-placement={placement === 'bottom-end' ? 'bottom-end' : undefined}
        data-testid={testId ? `${testId}-menu` : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'pf-sb-popover-menu w-60 rounded-xl border border-studio-line-soft bg-studio-paper-pure p-1.5 text-xs text-studio-ink shadow-xl',
          menuClassName,
        )}
      >
        {children}
      </div>
    </>
  );
};

/** Một dòng trong DeskMenu: chạy hành động rồi đóng menu. */
export const DeskMenuItem: React.FC<{
  icon?: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
  checked?: boolean;
  role?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio';
  testId?: string;
  /** Có thì mục kéo được ra trang; thả xong menu tự đóng. */
  onDragStart?: (e: React.DragEvent) => void;
  children: React.ReactNode;
}> = ({
  icon,
  onSelect,
  disabled,
  tone = 'default',
  checked,
  role,
  testId,
  onDragStart,
  children,
}) => (
  <button
    type='button'
    draggable={Boolean(onDragStart)}
    onDragStart={onDragStart}
    onDragEnd={(e) => (e.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover?.()}
    role={role}
    aria-checked={role && role !== 'menuitem' ? Boolean(checked) : undefined}
    disabled={disabled}
    data-testid={testId}
    onClick={(e) => {
      (e.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover?.();
      onSelect();
    }}
    className={cn(
      'focus-ring flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium transition-studio hover:bg-head-wash disabled:cursor-not-allowed disabled:opacity-50',
      tone === 'danger' ? 'text-studio-danger' : 'text-studio-ink-muted hover:text-studio-ink',
      checked && 'bg-studio-accent-soft/60 text-studio-ink',
    )}
  >
    <span className='flex h-3.5 w-3.5 shrink-0 items-center justify-center'>{icon}</span>
    <span className='flex-1'>{children}</span>
  </button>
);

export const DeskMenuLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className='px-2.5 pb-1 pt-2 text-xs font-semibold text-studio-ink-subtle first:pt-1'>
    {children}
  </p>
);
