/* eslint-disable react-refresh/only-export-components */
import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export function extractInitials(name: string): string {
  if (!name || typeof name !== 'string') return '';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const firstLetters = words.map((w) => w[0]?.toUpperCase() ?? '');
  if (firstLetters.length >= 2) {
    return firstLetters.slice(-2).join('');
  }
  return firstLetters[0] ?? '';
}

const AVATAR_PALETTE = [
  'bg-studio-chart-1',
  'bg-studio-chart-2',
  'bg-studio-chart-3',
  'bg-studio-chart-4',
  'bg-studio-chart-10',
  'bg-studio-chart-8',
  'bg-studio-chart-11',
  'bg-studio-chart-5',
  'bg-studio-chart-9',
  'bg-studio-chart-6',
];

export function getAvatarColor(key: string | number): string {
  const str = String(key ?? '');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export interface AvatarInitialsProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'id'> {
  id?: string | number;
  name: string;
  src?: string | null;
  size?: number;
}

export const AvatarInitials = forwardRef<HTMLSpanElement, AvatarInitialsProps>(
  function AvatarInitials({ id, name, src, size = 26, className, style, ...props }, ref) {
    // Text stays at the 12px floor, so a circle under 24px only has room for one letter.
    const initials = size < 24 ? extractInitials(name).charAt(0) : extractInitials(name);
    const bgClass = getAvatarColor(id ?? name);

    return (
      <span
        ref={ref}
        title={name}
        aria-label={name}
        className={cn(
          'inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-studio-paper-pure select-none',
          !src && bgClass,
          className,
        )}
        style={{
          width: size,
          height: size,
          fontSize: 12,
          ...style,
        }}
        {...props}
      >
        {src ? (
          <img
            src={src}
            alt={name}
            width={size}
            height={size}
            loading='lazy'
            className='size-full object-cover'
          />
        ) : (
          <span>{initials}</span>
        )}
      </span>
    );
  },
);
