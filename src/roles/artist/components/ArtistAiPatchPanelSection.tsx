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
            className='rounded-none'
          >
            {t('aiPage.patch.backToPageModeBtn')}
          </Button>
        </div>
      )}

      <section
        aria-label={t('aiPage.patch.editorFeedbackLabel')}
        data-testid='ai-patch-editor-feedback'
        className='border-t border-studio-line pt-4 space-y-1.5'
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
  costSummary: React.ReactNode;
  onSubmit: (event: React.FormEvent) => void;
}

export const ArtistAiPatchActionForm: React.FC<ArtistAiPatchActionFormProps> = ({
  canGenerate,
  isSubmitting,
  isLoading,
  activePatchNotice,
  costSummary,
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
      className='border-t border-studio-line pt-4 space-y-3'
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
          className='text-xs font-medium text-studio-danger'
          data-testid='ai-page-blocked-hint'
        >
          {t('aiPage.patch.blockedGenerateHint')}
        </p>
      )}

      <div className='flex flex-wrap items-end justify-between gap-3'>
        {costSummary}
        <Button
          type='submit'
          size='md'
          variant='secondary'
          loading={isSubmitting}
          disabled={!canGenerate || Boolean(activePatchNotice) || isSubmitting || isLoading}
          aria-describedby={describedBy}
          leadingIcon={<Paintbrush className='size-4' aria-hidden='true' />}
          data-testid='ai-patch-generate-btn'
          className='ml-auto rounded-none'
        >
          {isSubmitting ? t('aiPage.patch.generatingBtn') : t('aiPage.patch.generateBtn')}
        </Button>
      </div>
    </form>
  );
};
