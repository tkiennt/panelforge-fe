import React, { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { ConfirmDialog, Field, Textarea } from '@/shared/ui';

export const RELEASE_REASON_MIN_LENGTH = 10;

interface ReleaseReviewLockDialogProps {
  isOpen: boolean;
  holderName: string;
  pageNumber: number | null;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export function ReleaseReviewLockDialog({
  isOpen,
  holderName,
  pageNumber,
  onConfirm,
  onCancel,
}: ReleaseReviewLockDialogProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  const trimmed = reason.trim();
  const tooShort = trimmed.length < RELEASE_REASON_MIN_LENGTH;

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={t('collaboration.releaseReviewLock.title', { name: holderName })}
      description={
        pageNumber != null
          ? t('collaboration.releaseReviewLock.body', { page: pageNumber })
          : undefined
      }
      confirmLabel={t('collaboration.releaseReviewLock.confirm')}
      cancelLabel={t('collaboration.releaseReviewLock.keep')}
      closeLabel={t('common.close')}
      confirmDisabled={tooShort}
      onConfirm={() => onConfirm(trimmed)}
      onCancel={onCancel}
    >
      <Field
        label={t('collaboration.releaseReviewLock.reasonLabel')}
        required
        error={reason && tooShort ? t('collaboration.releaseReviewLock.reasonTooShort') : undefined}
      >
        <Textarea
          rows={3}
          value={reason}
          placeholder={t('collaboration.releaseReviewLock.reasonPlaceholder')}
          onChange={(event) => setReason(event.target.value)}
          data-testid='release-review-reason'
        />
      </Field>
    </ConfirmDialog>
  );
}
