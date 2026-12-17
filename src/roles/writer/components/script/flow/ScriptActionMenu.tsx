import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, type ButtonVariant } from '@/shared/ui';
import { cn } from '@/lib/utils';

export interface ScriptActionItem {
  id: string;
  label: string;
  /** Longer explanation shown as the native tooltip. */
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  testId?: string;
  variant?: Extract<ButtonVariant, 'secondary' | 'ai'>;
}

export interface ScriptActionMenuProps {
  label: string;
  openLabel: string;
  closeLabel: string;
  actions: ScriptActionItem[];
  triggerTestId?: string;
}

export function ScriptActionMenu({
  label,
  openLabel,
  closeLabel,
  actions,
  triggerTestId,
}: ScriptActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const close = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [close, isOpen]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const direction =
      event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!direction) return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-script-action]:not([disabled])'),
    );
    if (buttons.length === 0) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      current < 0
        ? direction > 0
          ? 0
          : buttons.length - 1
        : (current + direction + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={rootRef}
      className='flex flex-col items-end gap-2'
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (isOpen && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          close();
        }
      }}
    >
      <div
        id={listId}
        role='group'
        aria-label={label}
        className={cn(
          'flex flex-col items-end gap-2 transition-[opacity,translate] duration-150 ease-out motion-reduce:transition-none',
          isOpen ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible translate-y-2 opacity-0',
        )}
      >
        {actions.map((action) => (
          <Button
            key={action.id}
            data-script-action=''
            variant={action.variant ?? 'secondary'}
            size='sm'
            className='shadow-soft-md'
            leadingIcon={action.icon}
            title={action.hint}
            tabIndex={isOpen ? 0 : -1}
            disabled={action.disabled}
            data-testid={action.testId}
            onClick={() => {
              close();
              action.onSelect();
            }}
          >
            {action.label}
          </Button>
        ))}
      </div>
      <Button
        ref={triggerRef}
        variant='primary'
        size='icon'
        className='h-14 w-14 shadow-soft-md [&_svg]:size-6'
        aria-label={isOpen ? closeLabel : openLabel}
        title={isOpen ? closeLabel : openLabel}
        aria-expanded={isOpen}
        aria-controls={listId}
        data-testid={triggerTestId}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
      >
        <Plus
          aria-hidden='true'
          className={cn(
            'transition-transform duration-150 motion-reduce:transition-none',
            isOpen && 'rotate-45',
          )}
        />
      </Button>
    </div>
  );
}
