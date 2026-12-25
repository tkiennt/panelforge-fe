import React, { useState, useEffect } from 'react';
import { MessageSquare } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { BibleEntryRevisionDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Modal } from '@/shared/ui';

interface ReworkModalProps {
  isOpen: boolean;
  targetRev: BibleEntryRevisionDto | null;
  entityName: string;
  isSubmitting: boolean;
  titleOverride?: string;
  reasonLabelOverride?: string;
  reasonPlaceholderOverride?: string;
  reasonHelpOverride?: string;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}

export const ReworkModal: React.FC<ReworkModalProps> = React.memo(
  ({
    isOpen,
    targetRev,
    entityName,
    isSubmitting,
    titleOverride,
    reasonLabelOverride,
    reasonPlaceholderOverride,
    reasonHelpOverride,
    onClose,
    onSubmit,
  }) => {
    const { t } = useTranslation();
    const [localReason, setLocalReason] = useState('');

    useEffect(() => {
      if (isOpen) {
        setLocalReason('');
      }
    }, [isOpen]);

    if (!isOpen || !targetRev) return null;
    const conceptUrl = targetRev.conceptImageUrl || targetRev.referenceImageUrl;

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size={conceptUrl ? 'lg' : 'sm'}
        closeLabel={t('common.actions.close')}
        data-child-modal='true'
        title={titleOverride || t('bible.reworkModal.title')}
        description={t('bible.reworkModal.targetInfo', {
          version: targetRev.versionNumber,
          name: entityName,
        })}
        footer={
          <>
            <button
              type='button'
              onClick={onClose}
              className='px-3.5 py-1.5 border border-studio-line-soft rounded-lg text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover cursor-pointer'
            >
              {t('bible.reworkModal.cancel')}
            </button>
            <button
              type='button'
              disabled={!localReason.trim() || isSubmitting}
              onClick={() => void onSubmit(localReason)}
              className='px-4 py-1.5 bg-studio-danger hover:opacity-90 text-studio-paper-pure rounded-lg text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 shadow-2xs cursor-pointer'
            >
              <MessageSquare className='w-3.5 h-3.5' />
              <span>
                {isSubmitting ? t('bible.reworkModal.submitting') : t('bible.reworkModal.submit')}
              </span>
            </button>
          </>
        }
      >
        <div className={conceptUrl ? 'grid items-start gap-4 sm:grid-cols-2' : undefined}>
          {conceptUrl && (
            <AuthenticatedImage
              src={conceptUrl}
              alt={t('bible.reworkModal.conceptAlt', {
                version: targetRev.versionNumber,
                name: entityName,
              })}
              className='aspect-[3/4] max-h-[55vh] w-full rounded-lg bg-studio-hover object-contain'
            />
          )}
          <div>
            <label className='block text-xs font-semibold text-studio-ink mb-1.5'>
              {reasonLabelOverride || t('bible.reworkModal.reasonLabel')}
            </label>
            <textarea
              rows={4}
              required
              autoFocus
              placeholder={reasonPlaceholderOverride || t('bible.reworkModal.reasonPlaceholder')}
              value={localReason}
              onChange={(e) => setLocalReason(e.target.value)}
              className='w-full px-3 py-2 bg-studio-hover border border-studio-line rounded-lg text-xs text-studio-ink focus:outline-none focus:border-studio-danger resize-none'
            />
            <p className='text-xs text-studio-ink-subtle mt-1'>
              {reasonHelpOverride || t('bible.reworkModal.reasonHelp')}
            </p>
          </div>
        </div>
      </Modal>
    );
  },
);
ReworkModal.displayName = 'ReworkModal';
