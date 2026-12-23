import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';
import { Input } from './Field';
import { Modal } from './Modal';

export type ConfirmDialogVariant = 'default' | 'danger' | 'type-to-confirm';

export interface ConfirmDialogProps {
  isOpen: boolean;
  variant?: ConfirmDialogVariant;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  closeLabel: string;
  confirmationText?: string;
  confirmationInputLabel?: string;
  dismissible?: boolean;
  confirmDisabled?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  variant = 'default',
  title,
  description,
  confirmLabel,
  cancelLabel,
  closeLabel,
  confirmationText,
  confirmationInputLabel,
  dismissible = true,
  confirmDisabled = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typedValue, setTypedValue] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);
  const settledRef = useRef(false);
  const requiresText = variant === 'type-to-confirm';
  const matched = !requiresText || (!!confirmationText && typedValue === confirmationText);
  useEffect(() => {
    if (!isOpen) settledRef.current = false;
    else setTypedValue('');
  }, [isOpen]);
  const settle = (result: boolean) => {
    if (settledRef.current) return;
    settledRef.current = true;
    (result ? onConfirm : onCancel)();
  };

  const isDestructive = variant === 'danger' || requiresText;

  return (
    <Modal
      isOpen={isOpen}
      title={
        variant === 'danger' ? (
          <span className='inline-flex items-center gap-2'>
            <AlertTriangle
              className='size-5 shrink-0 text-[var(--studio-status-danger)]'
              aria-hidden='true'
            />
            <span>{title}</span>
          </span>
        ) : (
          title
        )
      }
      description={description}
      size='sm'
      layer='confirm'
      dismissible={dismissible}
      closeLabel={closeLabel}
      onClose={() => settle(false)}
      initialFocusRef={cancelRef}
      data-testid={requiresText ? 'type-to-confirm-modal' : 'lucian-confirm-modal'}
      footer={
        <>
          <Button
            ref={cancelRef}
            type='button'
            variant='secondary'
            size='md'
            onClick={() => settle(false)}
            data-testid={requiresText ? 'confirm-delete-cancel-btn' : 'confirm-cancel-btn'}
          >
            {cancelLabel}
          </Button>
          <Button
            type='button'
            variant={isDestructive ? 'danger' : 'primary'}
            size='md'
            disabled={!matched || confirmDisabled}
            onClick={() => settle(true)}
            className={
              isDestructive ? 'border-rose-700 bg-rose-700 text-white hover:bg-rose-800' : undefined
            }
            data-testid={requiresText ? 'confirm-delete-submit-btn' : 'confirm-accept-btn'}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {requiresText && confirmationText && (
        <div className='space-y-3'>
          <code
            className='block select-none break-all rounded-[var(--studio-radius-md)] border border-studio-line-soft bg-studio-paper px-3 py-2 font-mono text-[13px] font-bold text-studio-ink-muted'
            data-testid='target-name-preview'
          >
            {confirmationText}
          </code>
          <label className='block text-sm font-semibold'>
            <span>{confirmationInputLabel}</span>
            <Input
              className='mt-2 font-mono font-semibold focus:border-rose-500 focus:ring-rose-100'
              value={typedValue}
              onChange={(event) => setTypedValue(event.target.value)}
              autoComplete='off'
              data-testid='confirm-delete-input'
            />
          </label>
        </div>
      )}
    </Modal>
  );
}
