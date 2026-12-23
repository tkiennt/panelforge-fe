import React from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import {
  type FloatingPlacement,
  positionerClass,
  splitPlacement,
  useLayerContainer,
} from './floating';

export interface TooltipProps {
  /** Chữ phụ; không đặt thông tin bắt buộc ở đây vì máy cảm ứng không hiện tooltip. */
  content: React.ReactNode;
  /** Một phần tử nhận được ref và props (nút, link). Nút chỉ có icon vẫn cần `aria-label` riêng. */
  children: React.ReactElement;
  placement?: FloatingPlacement;
  /** Chờ bao lâu khi rê chuột, ms. */
  delay?: number;
}

/** Nhãn nhỏ hiện khi rê chuột hoặc focus bằng bàn phím; Esc tắt. */
export function Tooltip({ content, children, placement = 'top', delay = 400 }: TooltipProps) {
  const [anchorRef, container] = useLayerContainer();
  const { side, align } = splitPlacement(placement);
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger ref={anchorRef} delay={delay} render={children} />
      <BaseTooltip.Portal container={container}>
        <BaseTooltip.Positioner
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={positionerClass}
        >
          <BaseTooltip.Popup className='max-w-64 rounded-md bg-studio-ink px-2 py-1 text-xs text-studio-paper-pure transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none'>
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
