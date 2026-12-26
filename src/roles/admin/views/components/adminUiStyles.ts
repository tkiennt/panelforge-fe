// Class strings and hooks shared by admin UI.
import React from 'react';
import { cn } from '@/lib/utils';
import { useToast } from '@/shared/context/ToastContext';

export const adminChartColors = [
  'var(--studio-accent)',
  'var(--studio-ink)',
  'var(--studio-ink-subtle)',
  'var(--studio-line-control)',
  'var(--studio-accent-text)',
  'var(--studio-ink-muted)',
];

export const adminFocusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent focus-visible:ring-offset-2 focus-visible:ring-offset-studio-paper-card';

export const adminFieldClass = cn(
  'w-full max-w-full min-w-0 min-h-10 px-3 rounded-none border border-studio-line-control bg-studio-paper-pure text-sm text-studio-ink placeholder:text-studio-ink-subtle/80',
  'focus:outline-none focus:border-studio-accent focus:ring-2 focus:ring-studio-accent/25 disabled:opacity-60 disabled:cursor-not-allowed',
);

export const adminTable = {
  wrap: 'relative overflow-x-auto',
  table: 'w-full min-w-[760px] text-left text-control',
  thead: 'bg-studio-hover border-b border-studio-line text-xs text-studio-ink-subtle',
  th: 'py-3 px-4 font-semibold whitespace-nowrap',
  tbody: 'divide-y divide-studio-line-soft',
  tr: 'hover:bg-studio-hover transition-colors',
  td: 'py-3 px-4 align-middle text-studio-ink-muted',
};

/** Admin dùng chung hệ toast của app (ToastProvider), không dựng toast riêng. */
export const useAdminToast = () => {
  const toast = useToast();
  const show = React.useCallback(
    (message: string, type: 'success' | 'warning' | 'error' = 'success') => {
      toast[type === 'error' ? 'danger' : type](message);
    },
    [toast],
  );
  return { show };
};
