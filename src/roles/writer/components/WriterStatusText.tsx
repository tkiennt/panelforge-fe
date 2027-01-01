import React from 'react';
import { cn } from '@/lib/utils';

export type StatusToneKey =
  | 'neutral'
  | 'warning'
  | 'success'
  | 'danger'
  | 'coProduced'
  | 'studioOwned';

const STATUS_TONE_STYLE: Record<StatusToneKey, { text: string; dot: string }> = {
  neutral: { text: 'text-studio-ink-muted', dot: 'bg-studio-line-control' },
  warning: { text: 'text-studio-amber', dot: 'bg-studio-amber' },
  success: { text: 'text-studio-mint', dot: 'bg-studio-mint' },
  danger: { text: 'text-studio-danger', dot: 'bg-studio-danger' },
  coProduced: { text: 'text-studio-accent-text', dot: 'bg-studio-accent' },
  studioOwned: { text: 'text-studio-info', dot: 'bg-studio-info' },
};

export interface WriterStatusTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone: StatusToneKey;
  label: React.ReactNode;
  showDot?: boolean;
}

/** Trạng thái nghiệp vụ vai Writer: chấm tròn 6px + chữ màu ngữ nghĩa, không dùng pill nền tô màu. */
export const WriterStatusText: React.FC<WriterStatusTextProps> = ({
  tone,
  label,
  showDot = true,
  className,
  ...rest
}) => {
  const cfg = STATUS_TONE_STYLE[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap',
        cfg.text,
        className,
      )}
      {...rest}
    >
      {showDot && (
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', cfg.dot)} aria-hidden='true' />
      )}
      <span>{label}</span>
    </span>
  );
};
