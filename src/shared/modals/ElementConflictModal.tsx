import React from 'react';
import { RefreshCw, ArrowRight, ShieldAlert } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';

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
        <button
          type='button'
          onClick={onClose}
          className='px-4 py-1.5 bg-studio-hover hover:bg-studio-track text-studio-ink-muted text-xs font-semibold rounded-xl transition-colors cursor-pointer'
        >
          {t('common.actions.close')}
        </button>
      }
    >
      <div className='space-y-4'>
        {/* Content */}
        <div className='space-y-3 text-xs'>
          <div className='p-3.5 bg-studio-warning-soft border border-studio-warning-line rounded-xl text-studio-warning space-y-1.5'>
            <div className='font-bold flex items-center gap-1.5'>
              <ShieldAlert className='w-4 h-4 text-studio-warning' />
              <span>
                {t('common.modals.elementConflict.updatedByOther', { entity: currentEntity })}
              </span>
            </div>
            <p className='text-xs text-studio-warning leading-relaxed'>
              {t('common.modals.elementConflict.description')}
            </p>
            {elementId && (
              <div className='text-xs font-mono text-studio-warning bg-studio-warning-soft px-2 py-0.5 rounded'>
                {entityType ? `${entityType} ID:` : 'Element ID:'} {elementId}
              </div>
            )}
          </div>

          {errorMessage && (
            <div className='p-2.5 bg-studio-hover border border-studio-line-soft rounded-lg text-studio-ink-muted font-mono text-xs'>
              {t('common.modals.elementConflict.serverMessage', { message: errorMessage })}
            </div>
          )}

          <p className='text-studio-ink-muted font-medium'>
            {t('common.modals.elementConflict.chooseResolution')}
          </p>

          <div className='space-y-2 pt-1'>
            {/* Option 1: Reload */}
            <button
              type='button'
              onClick={() => {
                onReload();
                onClose();
              }}
              className='w-full p-3 bg-studio-info/10 hover:bg-studio-info/10 border border-studio-info/30 rounded-xl text-left flex items-center justify-between group transition-all cursor-pointer'
            >
              <div>
                <div className='font-bold text-studio-info flex items-center gap-1.5'>
                  <RefreshCw className='w-3.5 h-3.5 text-studio-info group-hover:rotate-180 transition-transform duration-300' />
                  <span>{t('common.modals.elementConflict.reloadTitle')}</span>
                </div>
                <div className='text-xs text-studio-info mt-0.5'>
                  {t('common.modals.elementConflict.reloadDesc')}
                </div>
              </div>
              <ArrowRight className='w-4 h-4 text-studio-info group-hover:translate-x-1 transition-transform' />
            </button>

            {/* Option 2: Force Overwrite (if supported) */}
            {onForceOverwrite && (
              <button
                type='button'
                onClick={() => {
                  onForceOverwrite();
                  onClose();
                }}
                className='w-full p-3 bg-studio-danger-soft hover:bg-studio-danger-soft border border-studio-danger/40 rounded-xl text-left flex items-center justify-between group transition-all cursor-pointer'
              >
                <div>
                  <div className='font-bold text-studio-danger'>
                    {t('common.modals.elementConflict.overwriteTitle')}
                  </div>
                  <div className='text-xs text-studio-danger mt-0.5'>
                    {t('common.modals.elementConflict.overwriteDesc')}
                  </div>
                </div>
                <ArrowRight className='w-4 h-4 text-studio-danger group-hover:translate-x-1 transition-transform' />
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

export const ConflictResolutionModal = ElementConflictModal;
export default ElementConflictModal;
