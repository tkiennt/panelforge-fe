import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  autoUpdate,
  flip,
  offset as offsetMiddleware,
  shift,
  size,
  useFloating,
} from '@floating-ui/react';
import { cn } from '@/lib/utils';

type Side = 'top' | 'bottom' | 'left' | 'right';
/** Cạnh của nút mở và cách canh; giữ kiểu riêng để thay lõi định vị mà nơi gọi không đổi. */
export type PopoverPlacement = Side | `${Side}-start` | `${Side}-end`;

/** Rải hết lên nút mở; tên từng thuộc tính là chi tiết bên trong, nơi gọi không dùng riêng. */
export interface PopoverTriggerProps {
  ref: (el: HTMLElement | null) => void;
  popoverTarget: string;
  'aria-expanded': boolean;
  'aria-controls': string;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
}

export interface PopoverRenderContext {
  open: boolean;
  close: () => void;
}

export interface PopoverProps {
  trigger: (props: PopoverTriggerProps, ctx: PopoverRenderContext) => React.ReactNode;
  children: React.ReactNode | ((ctx: PopoverRenderContext) => React.ReactNode);
  placement?: PopoverPlacement;
  /** Có thì popover chạy theo kiểu điều khiển (controlled); bỏ trống thì tự giữ trạng thái. */
  open?: boolean;
  /** Khoảng cách tới nút mở, px. */
  offset?: number;
  onOpenChange?: (open: boolean) => void;
  /** Phần tử nhận focus khi mở; mặc định giữ focus ở nút mở. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  role?: React.AriaRole;
  'aria-label'?: string;
  'data-testid'?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
}

// jsdom và trình duyệt rất cũ không có Popover API: khi đó nút mở tự bật/tắt bằng JS.
const hasNativePopover = () =>
  typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

/**
 * Lớp nổi neo vào một nút: `popover="auto"` của trình duyệt lo top layer, bấm ra ngoài và Esc để đóng;
 * `@floating-ui/react` đặt vị trí (lật khi chạm mép, co theo màn hình) vì CSS Anchor Positioning chưa đủ phổ biến.
 */
export function Popover({
  trigger,
  children,
  placement = 'bottom-start',
  offset = 6,
  open: openProp,
  onOpenChange,
  initialFocusRef,
  className,
  role,
  'aria-label': ariaLabel,
  'data-testid': testId,
  onKeyDown,
}: PopoverProps) {
  const id = useId();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const triggerRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const { refs, floatingStyles, isPositioned } = useFloating({
    open,
    placement,
    strategy: 'fixed',
    // Chỉ theo dõi cuộn/đổi cỡ khi đang mở.
    whileElementsMounted: open ? autoUpdate : undefined,
    middleware: [
      offsetMiddleware(offset),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableWidth, availableHeight, elements }) {
          elements.floating.style.maxWidth = `${Math.max(0, availableWidth)}px`;
          elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
        },
      }),
    ],
  });

  const openRef = useRef(open);
  openRef.current = open;
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    if (openRef.current !== next) onOpenChangeRef.current?.(next);
  }, []);

  // Kiểu điều khiển: đưa lớp nổi theo `open` của nơi gọi.
  useEffect(() => {
    const panel = panelRef.current;
    if (openProp === undefined || !panel) return;
    const shown = hasNativePopover() ? panel.matches(':popover-open') : openState;
    if (openProp && !shown) {
      panel.showPopover?.();
      if (!hasNativePopover()) setOpenState(true);
    } else if (!openProp && shown) {
      panel.hidePopover?.();
      if (!hasNativePopover()) setOpenState(false);
    }
  }, [openProp, openState]);

  const restoreFocus = () => {
    const active = document.activeElement;
    if (!active || active === document.body || panelRef.current?.contains(active)) {
      triggerRef.current?.focus();
    }
  };

  const close = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    restoreFocus();
    if (hasNativePopover()) {
      if (panel.matches(':popover-open')) panel.hidePopover();
    } else {
      panel.hidePopover?.();
      setOpen(false);
    }
  }, [setOpen]);

  const onToggle = (e: React.ToggleEvent<HTMLDivElement>) => {
    const next = e.newState === 'open';
    if (!next) restoreFocus();
    setOpen(next);
  };

  useEffect(() => {
    if (open && isPositioned) initialFocusRef?.current?.focus();
  }, [open, isPositioned, initialFocusRef]);

  const triggerProps: PopoverTriggerProps = {
    ref: (el) => {
      triggerRef.current = el;
      refs.setReference(el);
    },
    popoverTarget: id,
    'aria-expanded': open,
    'aria-controls': id,
    onClick: () => {
      if (hasNativePopover()) return;
      const panel = panelRef.current;
      if (!panel) return;
      if (open) {
        panel.hidePopover?.();
        setOpen(false);
      } else {
        panel.showPopover?.();
        setOpen(true);
      }
    },
  };

  const ctx: PopoverRenderContext = { open, close };

  return (
    <>
      {trigger(triggerProps, ctx)}
      <div
        ref={(el) => {
          panelRef.current = el;
          refs.setFloating(el);
        }}
        id={id}
        popover='auto'
        role={role}
        aria-label={ariaLabel}
        data-testid={testId}
        data-state={open ? 'open' : 'closed'}
        onToggle={onToggle}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          // Popover API gốc tự đóng khi bấm Esc; nhánh này cho môi trường không có API.
          if (e.key === 'Escape' && !hasNativePopover()) {
            e.preventDefault();
            close();
          }
        }}
        style={{ ...floatingStyles, visibility: open && !isPositioned ? 'hidden' : undefined }}
        className={cn(
          'm-0 overflow-auto rounded-lg border border-studio-line-soft bg-studio-paper-pure p-0 text-studio-ink',
          'opacity-0 open:opacity-100 starting:open:opacity-0',
          'transition-[opacity,display,overlay] transition-discrete duration-150 ease-out motion-reduce:transition-none',
          className,
        )}
      >
        {typeof children === 'function' ? children(ctx) : children}
      </div>
    </>
  );
}
