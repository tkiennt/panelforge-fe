import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { safeHidePopover, safeShowPopover } from '@/shared/views/studio-overview/popoverMenu';
import { Pressable } from '@/shared/ui/Pressable';

export interface AssignBarProps {
  title: string;
  chapterWork?: boolean;
  description?: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Thanh giao việc nổi ở đáy màn hình, không phủ mờ trang và không đè lên cột nào, nên vẫn tích
 * thêm thẻ hoặc bấm tên công đoạn khác khi thanh đang mở. Popover thủ công: chỉ Esc hoặc nút đóng.
 */
export const AssignBar: React.FC<AssignBarProps> = ({
  title,
  chapterWork,
  description,
  closeLabel,
  onClose,
  children,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (chapterWork) return;
    const bar = ref.current;
    safeShowPopover(bar);
    return () => safeHidePopover(bar);
  }, [chapterWork]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Esc lúc ngăn chi tiết hay hộp thoại khác đang mở là để đóng chúng, không bỏ chọn thẻ.
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (chapterWork)
    return (
      <div
        role='region'
        aria-label={title}
        data-testid='task-board-assign-bar'
        className='sticky bottom-3 z-20 flex min-w-0 max-h-[60dvh] flex-wrap items-center gap-2.5 overflow-auto border-2 border-studio-ink bg-studio-paper-pure px-3.5 py-2.5 text-studio-ink [overflow-wrap:anywhere]'
      >
        {children}
        <Pressable
          type='button'
          onClick={onClose}
          className='focus-ring min-h-9 cursor-pointer text-control underline'
        >
          {closeLabel}
        </Pressable>
      </div>
    );
  return (
    <div
      ref={ref}
      popover='manual'
      role='dialog'
      aria-label={title}
      data-testid='task-board-assign-bar'
      className='fixed m-0 w-max max-w-[calc(100vw-2rem)] rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure px-4 py-3 text-left dark:border-stone-700 dark:bg-studio-paper-pure'
      style={{ inset: 'auto', bottom: '1rem', left: '50%', translate: '-50% 0' }}
    >
      <div className='flex flex-wrap items-end gap-x-5 gap-y-2'>
        <div className='min-w-0 max-w-64 self-center'>
          <h3 className='text-sm font-bold text-studio-ink'>{title}</h3>
          {description && (
            <p className='truncate text-xs text-studio-ink-subtle' title={description}>
              {description}
            </p>
          )}
        </div>
        {children}
        <Pressable
          type='button'
          onClick={onClose}
          aria-label={closeLabel}
          className='inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-studio-ink-subtle hover:bg-studio-hover focus-visible:outline-2 focus-visible:outline-studio-accent'
        >
          <X className='size-4' aria-hidden='true' />
        </Pressable>
      </div>
    </div>
  );
};
