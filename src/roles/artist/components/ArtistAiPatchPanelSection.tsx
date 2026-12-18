import React, { useId } from 'react';
import { ArrowLeft, Paintbrush } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button } from '@/shared/ui';

export interface ArtistAiPatchTarget {
  changeRequestId: string;
  pageId: string;
  panelId: string;
  panelNumber?: number | null;
  editorFeedback: string;
  secondaryDescription?: string | null;
}

export interface ArtistAiPatchHeaderProps {
  patchTarget: ArtistAiPatchTarget;
  onSwitchToPageMode?: () => void;
}

export const ArtistAiPatchHeader: React.FC<ArtistAiPatchHeaderProps> = ({
  patchTarget,
  onSwitchToPageMode,
}) => {
  const { t } = useTranslation('artist');

  return (
    <div className='space-y-3'>
      {onSwitchToPageMode && (
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <Button
            type='button'
            size='sm'
            variant='secondary'
            onClick={onSwitchToPageMode}
            leadingIcon={<ArrowLeft className='size-3.5' aria-hidden='true' />}
            data-testid='ai-patch-switch-to-page-btn'
            className='rounded-md'
          >
            {t('aiPage.patch.backToPageModeBtn')}
          </Button>
        </div>
      )}

      <section
        aria-label={t('aiPage.patch.editorFeedbackLabel')}
        data-testid='ai-patch-editor-feedback'
        className='space-y-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-warm p-3'
      >
        <p className='text-xs font-semibold text-studio-ink-muted'>
          {t('aiPage.patch.editorFeedbackLabel')}
        </p>
        {patchTarget.secondaryDescription && (
          <p className='text-xs font-medium leading-relaxed text-studio-ink whitespace-pre-wrap'>
            {patchTarget.secondaryDescription}
          </p>
        )}
        <p className='text-xs leading-relaxed text-studio-ink whitespace-pre-wrap'>
          {patchTarget.editorFeedback}
        </p>
      </section>
    </div>
  );
};

export interface ArtistAiPatchActionFormProps {
  canGenerate: boolean;
  isSubmitting: boolean;
  isLoading: boolean;
  activePatchNotice: string | null;
  onSubmit: (event: React.FormEvent) => void;
}

export const ArtistAiPatchActionForm: React.FC<ArtistAiPatchActionFormProps> = ({
  canGenerate,
  isSubmitting,
  isLoading,
  activePatchNotice,
  onSubmit,
}) => {
  const { t } = useTranslation('artist');
  const activeLockId = useId();
  const blockedHintId = useId();
  const describedBy =
    [activePatchNotice ? activeLockId : null, !canGenerate ? blockedHintId : null]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <form
      onSubmit={onSubmit}
      className='space-y-3 rounded-lg border border-studio-line-soft bg-studio-paper-pure p-3'
      data-testid='ai-patch-form'
    >
      <p
        className='text-xs leading-relaxed text-studio-ink-muted'
        data-testid='ai-patch-scope-note'
      >
        {t('aiPage.patch.scopeNote')}
      </p>

      {activePatchNotice && (
        <Alert tone='info' id={activeLockId} data-testid='ai-patch-active-lock' className='text-xs'>
          {activePatchNotice}
        </Alert>
      )}

      {!canGenerate && (
        <p
          id={blockedHintId}
          className='text-xs font-medium text-rose-700'
          data-testid='ai-page-blocked-hint'
        >
          {t('aiPage.patch.blockedGenerateHint')}
        </p>
      )}

      <div className='flex items-center justify-end gap-2'>
        <Button
          type='submit'
          size='md'
          variant='primary'
          loading={isSubmitting}
          disabled={!canGenerate || Boolean(activePatchNotice) || isSubmitting || isLoading}
          aria-describedby={describedBy}
          leadingIcon={<Paintbrush className='size-4' aria-hidden='true' />}
          data-testid='ai-patch-generate-btn'
          className='rounded-md'
        >
          {isSubmitting ? t('aiPage.patch.generatingBtn') : t('aiPage.patch.generateBtn')}
        </Button>
      </div>
    </form>
  );
};
