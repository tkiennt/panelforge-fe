import type React from 'react';
import { useCallback, useState } from 'react';

type Side = 'top' | 'bottom' | 'left' | 'right';
/** Cạnh của nút mở và cách canh; giữ kiểu riêng để thay lõi định vị mà nơi gọi không đổi. */
export type FloatingPlacement = Side | `${Side}-start` | `${Side}-end`;

export function splitPlacement(placement: FloatingPlacement) {
  const [side, align = 'center'] = placement.split('-') as [Side, 'start' | 'end' | undefined];
  return { side, align } as const;
}

/**
 * Modal và Drawer mở bằng `showModal()`: phần ngoài `<dialog>` bị inert và nằm dưới top layer.
 * Lớp nổi mở từ bên trong một dialog phải portal vào chính dialog đó, nếu không sẽ bị che và không bấm được.
 */
export function useLayerContainer() {
  const [container, setContainer] = useState<HTMLElement | undefined>();
  const anchorRef = useCallback((el: Element | null) => {
    setContainer(el?.closest('dialog') ?? undefined);
  }, []);
  return [anchorRef, container] as const;
}

/** Enter đang chốt chữ của bộ gõ (tiếng Việt, IME) thì không được chọn mục. */
export function skipComposingEnter(
  event: React.KeyboardEvent & { preventBaseUIHandler?: () => void },
) {
  if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventBaseUIHandler?.();
}

/** Khung ô nhập/ô chọn, cùng hệ với `Input`/`Select` của Field nhưng tô bằng token. */
export const controlClass =
  'flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-studio-line-control bg-studio-paper-pure px-3 text-left text-studio-ink focus-ring ' +
  'data-disabled:cursor-not-allowed data-disabled:bg-studio-hover data-disabled:text-studio-ink-subtle';

export const positionerClass = 'z-50 outline-none';

/** Phẳng: nền trắng, viền 1px, không bóng; hiện/ẩn bằng opacity, tắt khi người dùng giảm chuyển động. */
export const popupClass =
  'rounded-lg border border-studio-line-soft bg-studio-paper-pure text-studio-ink outline-none ' +
  'transition-opacity duration-150 ease-out data-starting-style:opacity-0 data-ending-style:opacity-0 ' +
  'motion-reduce:transition-none';

export const listPopupClass = `${popupClass} max-h-[min(22rem,var(--available-height))] overflow-y-auto overscroll-contain p-1`;

export const itemClass =
  'flex min-h-8 cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-studio-ink outline-none select-none ' +
  'data-highlighted:bg-studio-hover data-disabled:cursor-not-allowed data-disabled:text-studio-ink-faint';
