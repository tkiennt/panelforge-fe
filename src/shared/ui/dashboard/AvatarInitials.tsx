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
  '#ea580c', // orange-600
  '#0284c7', // sky-600
  '#059669', // emerald-600
  '#7c3aed', // violet-600
  '#db2777', // pink-600
  '#0891b2', // cyan-600
  '#d97706', // amber-600
  '#4f46e5', // indigo-600
  '#e11d48', // rose-600
  '#475569', // slate-600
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
    const initials = extractInitials(name);
    const bgColor = getAvatarColor(id ?? name);

    return (
      <span
        ref={ref}
        title={name}
        aria-label={name}
        className={cn(
          'inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold text-white select-none',
          className,
        )}
        style={{
          width: size,
          height: size,
          fontSize: 12,
          backgroundColor: src ? 'transparent' : bgColor,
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
