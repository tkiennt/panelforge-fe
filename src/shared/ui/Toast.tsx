import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, LogOut, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AlertTone } from './Alert';

export type ToastType = AlertTone | 'error' | 'logout';

export interface ToastAction {
  label: string;
  onClick: () => void;
}
export interface ToastData {
  id: string;
  title: string;
  description: string;
  tone: AlertTone;
  type?: ToastType;
  duration?: number;
  action?: ToastAction;
  iconTestId?: string;
}

export interface ToastProps {
  toast: ToastData;
  closeLabel: string;
  onClose: (id: string) => void;
}

const icons = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
  neutral: Info,
  error: AlertCircle,
  logout: LogOut,
};
const colors = {
  info: 'var(--studio-status-info)',
  success: 'var(--studio-status-success)',
  warning: 'var(--studio-status-warning)',
  danger: 'var(--studio-status-danger)',
  neutral: 'var(--studio-ink-muted)',
};

export function Toast({ toast, closeLabel, onClose }: ToastProps) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.duration ?? 5000);
  const toastType = toast.type ?? toast.tone;
  const Icon = icons[toastType];

  useEffect(() => {
    if (toast.tone === 'danger' || paused) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => onClose(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [onClose, paused, toast.id, toast.tone]);

  return (
    <div
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-[var(--studio-radius-md)] border bg-[var(--studio-surface-3)] p-3 text-[var(--studio-ink)]',
        `u070-type-${toast.tone}`,
      )}
      style={{ borderColor: `color-mix(in srgb, ${colors[toast.tone]} 35%, var(--studio-line))` }}
      role={toast.tone === 'danger' ? 'alert' : 'status'}
      aria-atomic='true'
      data-testid={`toast-item-${toastType}`}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <span
        className='flex h-5 shrink-0 items-center'
        style={{ color: colors[toast.tone] }}
        aria-hidden='true'
        data-testid={toast.iconTestId ?? `toast-icon-${toastType}`}
      >
        <Icon className='size-4' />
      </span>
      <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
        <b className='whitespace-pre-line break-words text-sm font-semibold leading-5'>
          {toast.title}
        </b>
        {toast.description && (
          <small className='line-clamp-3 whitespace-pre-line break-words text-xs leading-relaxed text-[var(--studio-ink-muted)]'>
            {toast.description}
          </small>
        )}
        {toast.action && (
          <button
            type='button'
            className='mt-1 self-start text-xs font-semibold text-[var(--studio-accent-text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
            onClick={toast.action.onClick}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type='button'
        className='grid size-7 shrink-0 place-items-center rounded-[var(--studio-radius-sm)] text-[var(--studio-ink-subtle)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
        aria-label={closeLabel}
        onClick={() => onClose(toast.id)}
      >
        <X className='size-4' aria-hidden='true' />
      </button>
    </div>
  );
}

export function ToastStack({
  toasts,
  closeLabel,
  regionLabel,
  onClose,
}: {
  toasts: ToastData[];
  closeLabel: string;
  regionLabel: string;
  onClose: (id: string) => void;
}) {
  const stackRef = useRef<HTMLDivElement>(null);

  // Modern Web Guidance (MWG-10): Promotes Toast container to Top Layer using popover="manual"
  // so toasts remain visible and interactive above native modal dialogs without backdrop interception.
  useEffect(() => {
    const el = stackRef.current;
    if (!el) return;
    if (toasts.length > 0) {
      if (typeof el.showPopover === 'function') {
        try {
          el.showPopover();
        } catch {
          // ignore
        }
      }
    } else {
      if (typeof el.hidePopover === 'function') {
        try {
          el.hidePopover();
        } catch {
          // ignore
        }
      }
    }
  }, [toasts.length]);

  if (!toasts.length) return null;
  return (
    <div
      ref={stackRef}
      popover='manual'
      className='fixed top-auto left-auto bottom-5 right-5 m-0 flex w-[380px] max-w-[calc(100vw-32px)] flex-col gap-2 overflow-visible border-0 bg-transparent p-0 pointer-events-none'
      role='region'
      aria-label={regionLabel}
    >
      {[...toasts].reverse().map((toast) => (
        <Toast key={toast.id} toast={toast} closeLabel={closeLabel} onClose={onClose} />
      ))}
    </div>
  );
}
