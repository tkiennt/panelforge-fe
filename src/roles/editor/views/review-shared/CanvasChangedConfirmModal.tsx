import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import type { SubmissionChangedPage } from '@/lib/api-error';

export interface CanvasChangedConfirmModalProps {
  isOpen: boolean;
  mode: 'single' | 'batch';
  changedPages: SubmissionChangedPage[];
  busy?: boolean;
  onClose: () => void;
  onAcceptCurrentCanvas?: () => void;
  onReturnForChanges?: () => void;
}

export const CanvasChangedConfirmModal: React.FC<CanvasChangedConfirmModalProps> = ({
  isOpen,
  mode,
  changedPages,
  busy = false,
  onClose,
  onAcceptCurrentCanvas,
  onReturnForChanges,
}) => {
  const { t } = useTranslation();

  const sortedPages = [...changedPages].sort((a, b) => a.pageNumber - b.pageNumber);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      layer='confirm'
      size='sm'
      dismissible={!busy}
      data-testid='canvas-changed-confirm-modal'
      title={
        <span className='inline-flex items-center gap-2 text-studio-warning'>
          <AlertTriangle className='h-4 w-4 shrink-0 text-studio-warning' aria-hidden='true' />
          <span>{t('production.review.canvasChanged.title')}</span>
        </span>
      }
      footer={
        mode === 'single' ? (
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              disabled={busy}
              onClick={onClose}
              data-testid='canvas-changed-cancel-btn'
            >
              {t('common.cancel')}
            </Button>
            {onReturnForChanges && (
              <Button
                type='button'
                variant='danger'
                size='sm'
                disabled={busy}
                onClick={onReturnForChanges}
                data-testid='canvas-changed-return-btn'
              >
                {t('production.review.canvasChanged.returnAction')}
              </Button>
            )}
            {onAcceptCurrentCanvas && (
              <Button
                type='button'
                variant='primary'
                size='sm'
                loading={busy}
                disabled={busy}
                onClick={onAcceptCurrentCanvas}
                data-testid='canvas-changed-accept-btn'
              >
                {t('production.review.canvasChanged.acceptAction')}
              </Button>
            )}
          </div>
        ) : (
          <div className='flex justify-end'>
            <Button
              type='button'
              variant='primary'
              size='sm'
              onClick={onClose}
              data-testid='canvas-changed-close-btn'
            >
              {t('common.close')}
            </Button>
          </div>
        )
      }
    >
      <div className='space-y-3 text-xs text-studio-ink'>
        <p className='leading-relaxed text-studio-ink-muted'>
          {mode === 'single'
            ? t('production.review.canvasChanged.singleDesc')
            : t('production.review.canvasChanged.batchDesc')}
        </p>
        {sortedPages.length > 0 && (
          <ul
            className='space-y-1 rounded-lg border border-studio-warning-line bg-studio-warning-soft px-3 py-2 text-xs text-studio-warning'
            data-testid='canvas-changed-pages-list'
          >
            {sortedPages.map((p) => (
              <li
                key={p.pageId || p.pageNumber}
                className='flex items-center justify-between gap-2 font-medium'
              >
                <span>{t('production.review.canvasChanged.pageItem', { page: p.pageNumber })}</span>
                {p.submittedVersion !== undefined && p.currentVersion !== undefined && (
                  <span className='font-mono text-xs text-studio-warning'>
                    v{p.submittedVersion} → v{p.currentVersion}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};
