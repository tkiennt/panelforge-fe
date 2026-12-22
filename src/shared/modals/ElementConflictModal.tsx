import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Modal } from '@/shared/ui';

export interface ElementConflictModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  entityType?: string;
  elementId?: string;
  errorMessage?: string;
  onReload: () => void;
  onForceOverwrite?: () => void;
  onClose: () => void;
}

export const ElementConflictModal: React.FC<ElementConflictModalProps> = ({
  isOpen,
  title,
  subtitle,
  entityType,
  elementId,
  errorMessage,
  onReload,
  onForceOverwrite,
  onClose,
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const currentEntity = entityType || t('common.modals.elementConflict.defaultEntity');

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='md'
      title={title || t('common.modals.elementConflict.title')}
      description={subtitle}
      footer={
        <div className='flex flex-wrap justify-end gap-2'>
          <Button variant='ghost' onClick={onClose}>
            {t('common.actions.close')}
          </Button>
          {onForceOverwrite && (
            <Button
              variant='danger'
              onClick={() => {
                onForceOverwrite();
                onClose();
              }}
            >
              {t('common.modals.elementConflict.overwriteTitle')}
            </Button>
          )}
          <Button
            variant='primary'
            leadingIcon={<RefreshCw className='h-3.5 w-3.5' aria-hidden='true' />}
            onClick={() => {
              onReload();
              onClose();
            }}
          >
            {t('common.modals.elementConflict.reloadTitle')}
          </Button>
        </div>
      }
    >
      <div className='space-y-3 text-xs'>
        <Alert
          tone='warning'
          icon={<ShieldAlert className='size-4' />}
          title={t('common.modals.elementConflict.updatedByOther', { entity: currentEntity })}
        >
          <p>{t('common.modals.elementConflict.description')}</p>
          {elementId && (
            <p className='mt-1 font-mono'>
              {entityType ? `${entityType} ID:` : 'Element ID:'} {elementId}
            </p>
          )}
        </Alert>

        {errorMessage && (
          <p className='rounded-lg border border-studio-line-soft bg-studio-paper-warm p-2.5 font-mono text-xs text-studio-ink-muted'>
            {t('common.modals.elementConflict.serverMessage', { message: errorMessage })}
          </p>
        )}

        <p className='font-medium text-studio-ink-muted'>
          {t('common.modals.elementConflict.chooseResolution')}
        </p>
        <ul className='list-disc space-y-1 pl-4 text-studio-ink-muted'>
          <li>{t('common.modals.elementConflict.reloadDesc')}</li>
          {onForceOverwrite && <li>{t('common.modals.elementConflict.overwriteDesc')}</li>}
        </ul>
      </div>
    </Modal>
  );
};

export const ConflictResolutionModal = ElementConflictModal;
export default ElementConflictModal;
