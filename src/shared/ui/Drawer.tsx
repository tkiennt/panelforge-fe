import React, { forwardRef, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getOverlayRoot, useEscapeKey, useFocusTrap } from './hooks';

export interface DrawerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  isOpen: boolean;
  title: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  placement?: 'left' | 'right';
  size?: 'sm' | 'md' | 'lg';
  dismissible?: boolean;
  closeLabel: string;
  onClose: () => void;
  backdropTestId?: string;
}

const widths = { sm: 'max-w-[360px]', md: 'max-w-[420px]', lg: 'max-w-[560px]' };

export const Drawer = forwardRef<HTMLDivElement, DrawerProps>(function Drawer(
  {
    isOpen,
    title,
    children,
    footer,
    placement = 'right',
    size = 'md',
    dismissible = true,
    closeLabel,
    onClose,
    className,
    backdropTestId,
    ...nativeProps
  },
  forwardedRef,
) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeOnce = useRef(false);
  const titleId = useId();
  const close = () => {
    if (closeOnce.current) return;
    closeOnce.current = true;
    onClose();
  };
  if (isOpen) closeOnce.current = false;
  useEscapeKey(isOpen && dismissible, close);
  useFocusTrap(panelRef, isOpen);

  // <dialog> + showModal(): top layer, trang phía sau inert, khoá cuộn qua html:has(dialog:modal).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      role='dialog'
      aria-modal='true'
      aria-labelledby={titleId}
      closedby={dismissible ? 'any' : 'none'}
      data-testid={backdropTestId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) close();
      }}
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) close();
      }}
      className={cn(
        'fixed inset-y-0 m-0 h-full max-h-none w-full overflow-visible border-0 bg-transparent p-0',
        'backdrop:bg-[var(--studio-scrim)] overscroll-contain backdrop:overscroll-contain',
        'z-[var(--studio-z-drawer)]',
        placement === 'left' ? 'left-0 right-auto' : 'right-0 left-auto',
        widths[size],
      )}
    >
      <div
        {...nativeProps}
        ref={(node) => {
          panelRef.current = node;
          if (typeof forwardedRef === 'function') forwardedRef(node);
          else if (forwardedRef) forwardedRef.current = node;
        }}
        tabIndex={-1}
        className={cn(
          'flex h-full w-full flex-col border-studio-ink bg-[var(--studio-surface-3)] text-[var(--studio-ink)]',
          placement === 'left' ? 'border-r-2' : 'border-l-2',
          placement === 'left'
            ? 'motion-safe:animate-[shared-drawer-left-in_var(--studio-motion-overlay)_var(--studio-ease-standard)]'
            : 'motion-safe:animate-[shared-drawer-right-in_var(--studio-motion-overlay)_var(--studio-ease-standard)]',
          className,
        )}
      >
        <header className='flex min-h-14 items-center justify-between border-b border-head-line bg-studio-paper-pure px-5 v3:min-h-16 v3:px-6'>
          <h2 id={titleId} className='text-base font-semibold v3:text-lg'>
            {title}
          </h2>
          {dismissible && (
            <button
              type='button'
              aria-label={closeLabel}
              onClick={close}
              className='grid size-9 place-items-center rounded-[var(--studio-radius-sm)] text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
            >
              <X className='size-4' aria-hidden='true' />
            </button>
          )}
        </header>
        <div className='min-h-0 flex-1 overflow-y-auto'>{children}</div>
        {footer && (
          <footer className='border-t border-[var(--studio-line)] p-4 v3:bg-studio-paper-warm v3:px-6'>
            {footer}
          </footer>
        )}
      </div>
    </dialog>,
    getOverlayRoot(),
  );
});
