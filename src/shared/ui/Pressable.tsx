import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Nút không có kiểu dáng sẵn, cho thẻ, dòng danh sách hay chip bấm được, nơi khuôn của `Button`
 * không hợp. Có sẵn vòng focus, con trỏ và trạng thái khoá; màu và khung do nơi dùng đặt.
 */
export const Pressable = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(function Pressable({ className, type = 'button', ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'focus-ring cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
});

/** Ô chọn một (radio) hoặc nhiều (checkbox) theo màu nhấn của studio. Tự gắn `<label>` ở nơi dùng. */
export const ChoiceInput = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { type: 'radio' | 'checkbox' }
>(function ChoiceInput({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn('focus-ring size-4 shrink-0 cursor-pointer accent-studio-accent', className)}
      {...props}
    />
  );
});

/** Thanh kéo chọn giá trị theo màu nhấn của studio. Tự gắn `<label>` ở nơi dùng. */
export const RangeInput = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>
>(function RangeInput({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      type='range'
      className={cn('focus-ring cursor-pointer accent-studio-accent', className)}
      {...props}
    />
  );
});
