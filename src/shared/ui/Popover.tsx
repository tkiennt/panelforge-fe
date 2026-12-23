import React, { useCallback, useRef, useState } from 'react';
import { Popover as BasePopover } from '@base-ui/react/popover';
import { cn } from '@/lib/utils';
import {
  type FloatingPlacement,
  popupClass,
  positionerClass,
  splitPlacement,
  useLayerContainer,
} from './floating';

export type PopoverPlacement = FloatingPlacement;

/** Rải hết lên nút mở; tên từng thuộc tính là chi tiết bên trong, nơi gọi không dùng riêng. */
export type PopoverTriggerProps = React.HTMLAttributes<HTMLElement> & {
  ref: (el: HTMLElement | null) => void;
};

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

/** Lớp nổi neo vào một nút. Base UI lo định vị, bấm ra ngoài, Esc và trả focus về nút mở. */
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
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const [anchorRef, container] = useLayerContainer();
  const openRef = useRef(open);
  openRef.current = open;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    if (openRef.current !== next) onOpenChangeRef.current?.(next);
  }, []);
  const close = useCallback(() => setOpen(false), [setOpen]);

  const ctx: PopoverRenderContext = { open, close };
  const { side, align } = splitPlacement(placement);

  return (
    <BasePopover.Root open={open} onOpenChange={setOpen}>
      <BasePopover.Trigger
        ref={anchorRef}
        render={(props) => trigger(props as PopoverTriggerProps, ctx) as React.ReactElement}
      />
      <BasePopover.Portal keepMounted container={container}>
        <BasePopover.Positioner
          side={side}
          align={align}
          sideOffset={offset}
          collisionPadding={8}
          className={positionerClass}
        >
          <BasePopover.Popup
            initialFocus={initialFocusRef ?? false}
            role={role}
            aria-label={ariaLabel}
            data-testid={testId}
            data-state={open ? 'open' : 'closed'}
            onKeyDown={onKeyDown}
            className={cn(
              popupClass,
              'max-h-(--available-height) max-w-(--available-width) overflow-auto',
              className,
            )}
          >
            {typeof children === 'function' ? children(ctx) : children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
