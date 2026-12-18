import React, { forwardRef } from 'react';
import {
  Ban,
  CheckCircle2,
  Circle,
  CircleX,
  Clock3,
  Lock,
  Send,
  ShieldCheck,
  Snowflake,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { getStatusTone, type StatusIconName, type StatusKind } from '@/shared/lib/statusTone';
import type { SurfaceTone } from './Surface';
import { surfaceToneTokens } from './dashboard/statusTokens';

const statusIcons = {
  circle: Circle,
  clock: Clock3,
  'circle-check': CheckCircle2,
  'circle-x': CircleX,
  lock: Lock,
  send: Send,
  'shield-check': ShieldCheck,
  'triangle-alert': TriangleAlert,
  ban: Ban,
  snowflake: Snowflake,
  sparkles: Sparkles,
} satisfies Record<
  StatusIconName,
  React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
>;

export type BadgeAppearance = 'soft' | 'solid';
export type BadgeSize = 'sm' | 'md';
export type BadgeRadius = 'full' | 'md';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: SurfaceTone;
  icon?: React.ReactNode;
  /** `soft` (mặc định): nền nhạt có viền. `solid`: nền đậm chữ trắng, cho nhãn cần nổi trên ảnh/thumbnail. */
  appearance?: BadgeAppearance;
  /** `md` (mặc định) giữ kích thước cũ; `sm` gọn hơn cho hàng dày đặc. */
  size?: BadgeSize;
  /** `full` (mặc định) cho viên tròn; `md` cho nhãn bảng gọn góc. */
  radius?: BadgeRadius;
  /** Cho phép xuống dòng với nội dung dài trong bảng. */
  wrap?: boolean;
  /** Chấm màu trước nhãn. `true` dùng màu của `tone`; chuỗi là class màu riêng (vd từ `taskStatusTokens`). */
  dot?: boolean | string;
}

const sizeClasses: Record<BadgeSize, string> = {
  sm: 'gap-1.5 px-2 py-0.5',
  md: 'gap-1 px-2.5 py-0.5',
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  {
    tone = 'neutral',
    icon,
    appearance = 'soft',
    size = 'md',
    radius = 'full',
    wrap = false,
    dot,
    className,
    children,
    ...props
  },
  ref,
) {
  const token = surfaceToneTokens[tone];
  return (
    <span
      ref={ref}
      data-tone={tone}
      className={cn(
        'inline-flex items-center border text-xs font-medium',
        radius === 'md' ? 'rounded-md px-2 py-0.5' : 'rounded-full',
        wrap
          ? 'max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere] [&>svg]:shrink-0'
          : 'shrink-0 whitespace-nowrap',
        sizeClasses[size],
        token[appearance],
        className,
      )}
      {...props}
    >
      {dot && (
        <span
          aria-hidden='true'
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            typeof dot === 'string' ? dot : appearance === 'solid' ? 'bg-current' : token.dot,
          )}
        />
      )}
      {icon && <span className='inline-flex shrink-0 items-center [&_svg]:size-3.5'>{icon}</span>}
      {children}
    </span>
  );
});

export interface StatusBadgeProps extends Omit<BadgeProps, 'tone' | 'icon' | 'children'> {
  kind: StatusKind;
  status: string | number | null | undefined;
  label?: React.ReactNode;
  showIcon?: boolean;
}

export const StatusBadge = forwardRef<HTMLSpanElement, StatusBadgeProps>(function StatusBadge(
  { kind, status, label, showIcon = true, ...props },
  ref,
) {
  const { t } = useTranslation('common');
  const definition = getStatusTone(kind, status);
  const Icon = statusIcons[definition.icon];
  return (
    <Badge
      ref={ref}
      tone={definition.tone}
      icon={showIcon ? <Icon aria-hidden='true' /> : undefined}
      {...props}
    >
      {label ?? t(definition.labelKey)}
    </Badge>
  );
});
