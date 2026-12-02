import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { safeHidePopover, safeShowPopover } from '@/shared/views/studio-overview/popoverMenu';

export interface AssignPopoverProps {
  /** Phần tử vừa chọn (thẻ việc hoặc nút cột); panel mở sát bên cạnh. */
  anchor: HTMLElement;
  title: string;
  description?: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}

const GAP = 8;
const MARGIN = 8;

/**
 * Panel giao việc nhỏ cạnh ô đang chọn, không phủ mờ trang: vẫn chọn thêm thẻ được khi panel mở.
 * Popover thủ công (không light-dismiss) để bấm thẻ khác không đóng panel; Esc hoặc nút đóng thì đóng.
 */
export const AssignPopover: React.FC<AssignPopoverProps> = ({
  anchor,
  title,
  description,
  closeLabel,
  onClose,
  children,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const panel = ref.current;
    if (!panel) return;
    const a = anchor.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const right = a.right + GAP;
    const left = right + width <= vw - MARGIN ? right : Math.max(MARGIN, a.left - GAP - width);
    const top = Math.max(MARGIN, Math.min(a.top, vh - height - MARGIN));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }, [anchor]);

  useLayoutEffect(() => {
    const panel = ref.current;
    safeShowPopover(panel);
    place();
    return () => safeHidePopover(panel);
  }, [place]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [place, onClose]);

  return (
    <div
      ref={ref}
      popover='manual'
      role='dialog'
      aria-label={title}
      data-testid='task-board-assign-popover'
      className='fixed m-0 w-72 rounded-xl border border-stone-200/80 bg-white p-3 text-left shadow-lg dark:border-stone-700 dark:bg-stone-900'
      style={{ inset: 'auto' }}
    >
      <div className='mb-2 flex items-start gap-2'>
        <div className='min-w-0'>
          <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100'>{title}</h3>
          {description && (
            <p className='truncate text-xs text-stone-500 dark:text-stone-400'>{description}</p>
          )}
        </div>
        <button
          type='button'
          onClick={onClose}
          aria-label={closeLabel}
          className='ml-auto inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-orange-500 dark:hover:bg-stone-800'
        >
          <X className='size-4' aria-hidden='true' />
        </button>
      </div>
      {children}
    </div>
  );
};
