import React, { useId } from 'react';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from './Button';

export interface LockedButtonProps extends ButtonProps {
  /** Lý do nút đang khoá. Có lý do thì nút tắt và lý do hiện cạnh nút; không có thì là nút thường. */
  lockedReason?: React.ReactNode;
  /** `below`: lý do nằm dưới nút, canh phải. `before`: lý do nằm bên trái, dùng ở chân hộp thoại. */
  reasonPlacement?: 'below' | 'before';
  wrapperClassName?: string;
}

/** Nút hành động nói rõ vì sao chưa bấm được, thay cho nút mờ không lời giải thích. */
export function LockedButton({
  lockedReason,
  reasonPlacement = 'below',
  wrapperClassName,
  disabled,
  ...props
}: LockedButtonProps) {
  const reasonId = useId();
  if (!lockedReason) return <Button disabled={disabled} {...props} />;
  return (
    <div
      className={cn(
        'inline-flex gap-1.5',
        reasonPlacement === 'below' ? 'flex-col items-end' : 'flex-row-reverse items-center gap-3',
        wrapperClassName,
      )}
    >
      <Button {...props} disabled aria-describedby={reasonId} />
      <span id={reasonId} className='text-xs font-medium text-studio-ink-muted'>
        {lockedReason}
      </span>
    </div>
  );
}
