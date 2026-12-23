import React from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { cn } from '@/lib/utils';
import {
  type FloatingPlacement,
  itemClass,
  listPopupClass,
  positionerClass,
  splitPlacement,
  useLayerContainer,
} from './floating';

export interface MenuAction {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Việc không hoàn tác được (xoá, gỡ): chữ đỏ. */
  danger?: boolean;
}

export type MenuEntry = MenuAction | { id: string; separator: true };

/** Rải hết lên nút mở. */
export type MenuTriggerProps = React.HTMLAttributes<HTMLElement> & {
  ref: (el: HTMLElement | null) => void;
};

export interface MenuProps {
  trigger: (props: MenuTriggerProps, ctx: { open: boolean }) => React.ReactNode;
  items: MenuEntry[];
  placement?: FloatingPlacement;
  offset?: number;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

/** Menu lệnh một cấp: mũi tên lên/xuống, Home/End, gõ chữ để nhảy, Enter chọn, Esc đóng và trả focus về nút mở. */
export function Menu({
  trigger,
  items,
  placement = 'bottom-start',
  offset = 6,
  className,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: MenuProps) {
  const [anchorRef, container] = useLayerContainer();
  const { side, align } = splitPlacement(placement);
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger
        ref={anchorRef}
        render={(props, state) =>
          trigger(props as MenuTriggerProps, { open: state.open }) as React.ReactElement
        }
      />
      <BaseMenu.Portal container={container}>
        <BaseMenu.Positioner
          side={side}
          align={align}
          sideOffset={offset}
          collisionPadding={8}
          className={positionerClass}
        >
          <BaseMenu.Popup
            aria-label={ariaLabel}
            data-testid={testId}
            className={cn(listPopupClass, 'min-w-44', className)}
          >
            {items.map((entry) =>
              'separator' in entry ? (
                <BaseMenu.Separator key={entry.id} className='my-1 h-px bg-studio-line-soft' />
              ) : (
                <BaseMenu.Item
                  key={entry.id}
                  disabled={entry.disabled}
                  onClick={entry.onSelect}
                  className={cn(itemClass, entry.danger && 'text-studio-danger')}
                >
                  {entry.icon && (
                    <span aria-hidden='true' className='flex size-4 shrink-0 items-center'>
                      {entry.icon}
                    </span>
                  )}
                  <span className='min-w-0 flex-1 truncate'>{entry.label}</span>
                </BaseMenu.Item>
              ),
            )}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
