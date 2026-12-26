import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  Paintbrush,
  PenLine,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Badge, Button, Spinner, Textarea, Pressable } from '@/shared/ui';
import { AuthenticatedImage, resolveImageUrl } from '@/shared/components/AuthenticatedImage';
import {
  aiImageDraftsService,
  type AiImageDraftDto,
  type AiImageDraftStatus,
} from '@/services/aiImageDrafts.service';
import {
  mapDraftCheckIssue,
  mapDraftFailure,
  type AiPageCtaKind,
  type AiPageMessageContext,
  type MappedAiPageMessage,
} from './artistAiPageMessages';

const INSTRUCTION_MAX_LENGTH = 500;

export interface AiPageMessageAlertProps {
  mapped: MappedAiPageMessage;
  availableCtas: readonly AiPageCtaKind[];
  panelTestIdPrefix?: string;
  testId?: string;
  onSelectPanel: (panelId: string) => void;
  onTriggerCta: (cta: AiPageCtaKind) => void;
}

export const AiPageMessageAlert: React.FC<AiPageMessageAlertProps> = ({
  mapped,
  availableCtas,
  panelTestIdPrefix = 'ai-page-panel-link',
  testId,
  onSelectPanel,
  onTriggerCta,
}) => {
  const { t } = useTranslation('artist');
  return (
    <Alert
      tone={mapped.tone}
      data-testid={testId}
      className='rounded-none border-0 bg-transparent px-0 text-xs [&>span]:text-studio-ink-muted'
    >
      <div className='space-y-2'>
        <p className='text-xs leading-relaxed text-studio-ink'>{mapped.text}</p>
        {mapped.panelRefs.length > 0 && (
          <div className='flex flex-wrap items-center gap-1.5'>
            {mapped.panelRefs.map((ref) => (
              <Pressable
                key={ref.panelId}
                type='button'
                data-testid={`${panelTestIdPrefix}-${ref.panelId}`}
                onClick={() => onSelectPanel(ref.panelId)}
                className='inline-flex items-center rounded-none border border-studio-line-control bg-studio-paper-pure px-2 py-0.5 text-xs font-semibold text-studio-ink hover:bg-studio-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-studio-focus-ring'
              >
                {ref.panelNumber != null
                  ? t('aiPage.panelChip', { number: ref.panelNumber })
                  : t('aiPage.panelGeneric')}
              </Pressable>
            ))}
          </div>
        )}
        {availableCtas.length > 0 && (
          <div className='flex flex-wrap items-center gap-1.5'>
            {availableCtas.map((cta) => (
              <Button
                key={cta}
                size='sm'
                variant='secondary'
                onClick={() => onTriggerCta(cta)}
                leadingIcon={renderCtaIcon(cta)}
                className='rounded-none'
              >
                {t(`aiPage.ctas.${cta}`)}
              </Button>
            ))}
          </div>
        )}
      </div>
    </Alert>
  );
};

export interface ArtistAiPageDraftCardProps {
  draft: AiImageDraftDto;
  draftNumber: number;
  pageNumber?: number | null;
  pageWidthPx?: number | null;
  pageHeightPx?: number | null;
  seriesId: string;
  messageContext: AiPageMessageContext;
  isUsing?: boolean;
  isDownloading?: boolean;
  isRegenerating: boolean;
  isDiscarding: boolean;
  regenerateDisabled?: boolean;
  regenerateBlockedReason?: string | null;
  onSelectPanel: (panelId: string) => void;
  onUploadManualPage: () => void;
  onOpenLayoutEditor?: () => void;
  onFocusInstruction: (prefill?: string) => void;
  onPreviewImage: (preview: { imageUrl: string; title: string }) => void;
  onUse?: (draft: AiImageDraftDto) => void;
  onDownload?: (draft: AiImageDraftDto, draftNumber: number) => void;
  onRegenerate: (draftId: string, instruction: string) => Promise<boolean>;
  onDiscard: (draftId: string) => void;
  onReloadChangeRequests?: () => void;
}

const STATUS_TONE: Record<
  AiImageDraftStatus,
  'warning' | 'brand' | 'success' | 'danger' | 'info' | 'neutral'
> = {
  Queued: 'warning',
  Running: 'brand',
  Ready: 'success',
  Failed: 'danger',
  Used: 'info',
  Discarded: 'neutral',
};

function renderStatusIcon(status: AiImageDraftStatus): React.ReactNode {
  switch (status) {
    case 'Queued':
      return <Clock3 className='size-3.5' aria-hidden='true' />;
    case 'Running':
      return <Spinner size='sm' tone='current' />;
    case 'Ready':
    case 'Used':
      return <CheckCircle2 className='size-3.5' aria-hidden='true' />;
    case 'Failed':
      return <AlertCircle className='size-3.5' aria-hidden='true' />;
    case 'Discarded':
      return <XCircle className='size-3.5' aria-hidden='true' />;
  }
}

function renderCtaIcon(cta: AiPageCtaKind): React.ReactNode {
  switch (cta) {
    case 'uploadManual':
    case 'drawManual':
      return <Upload className='size-3.5' aria-hidden='true' />;
    case 'editLayout':
      return <SlidersHorizontal className='size-3.5' aria-hidden='true' />;
    case 'editInstruction':
      return <PenLine className='size-3.5' aria-hidden='true' />;
    case 'regenerate':
    case 'retryGenerate':
      return <RotateCcw className='size-3.5' aria-hidden='true' />;
    case 'previewDraft':
      return <Eye className='size-3.5' aria-hidden='true' />;
    case 'reloadChangeRequests':
      return <RefreshCw className='size-3.5' aria-hidden='true' />;
  }
}

export const ArtistAiPageDraftCard: React.FC<ArtistAiPageDraftCardProps> = ({
  draft,
  draftNumber,
  pageNumber,
  pageWidthPx,
  pageHeightPx,
  seriesId,
  messageContext,
  isUsing = false,
  isDownloading = false,
  isRegenerating,
  isDiscarding,
  regenerateDisabled = false,
  regenerateBlockedReason = null,
  onSelectPanel,
  onUploadManualPage,
  onOpenLayoutEditor,
  onFocusInstruction,
  onPreviewImage,
  onUse,
  onDownload,
  onRegenerate,
  onDiscard,
  onReloadChangeRequests,
}) => {
  const { t, lang } = useTranslation('artist');
  const [isRegenOpen, setIsRegenOpen] = useState(false);
  const [regenInstruction, setRegenInstruction] = useState(draft.instruction ?? '');
  const [isOpeningPreview, setIsOpeningPreview] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const imagePath = aiImageDraftsService.getDraftImagePath(seriesId, draft.id);
  const isPatchDraft = draft.kind === 'Patch';
  const patchPanelId = draft.patchPanelId ?? draft.panelId ?? null;
  const patchPanelNumber = patchPanelId
    ? (messageContext.panelNumberById?.get(patchPanelId) ?? null)
    : null;
  const hasImage = draft.status === 'Ready' || draft.status === 'Used';
  const canUse = draft.status === 'Ready';
  const canDownload = draft.status === 'Ready' || draft.status === 'Used';
  const canRegenerate =
    draft.status === 'Ready' || draft.status === 'Failed' || draft.status === 'Used';
  const canDiscard = draft.status === 'Ready' || draft.status === 'Failed';
  const isCardBusy = Boolean(isUsing || isDownloading || isRegenerating || isDiscarding);
  const displayWidth = pageWidthPx && pageWidthPx > 0 ? pageWidthPx : 800;
  const displayHeight = pageHeightPx && pageHeightPx > 0 ? pageHeightPx : 1131;

  const formattedCreatedAt = React.useMemo(() => {
    const parsed = new Date(draft.createdAt);
    if (Number.isNaN(parsed.getTime())) return draft.createdAt;
    const locale = lang === 'en' ? 'en-US' : 'vi-VN';
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(parsed);
  }, [draft.createdAt, lang]);

  const handleOpenPreview = async () => {
    if (!hasImage || isOpeningPreview) return;
    setIsOpeningPreview(true);
    setPreviewFailed(false);
    try {
      const url = await resolveImageUrl(imagePath);
      onPreviewImage({
        imageUrl: url,
        title: t('aiPage.previewDraftTitle', {
          page: pageNumber ?? '?',
          index: draftNumber,
        }),
      });
    } catch {
      setPreviewFailed(true);
    } finally {
      setIsOpeningPreview(false);
    }
  };

  const isRegenerateBlocked = Boolean(regenerateDisabled);
  const regenBlockedReasonId = `ai-page-draft-regen-blocked-reason-${draft.id}`;

  const handleRegenSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isCardBusy || isRegenerateBlocked) return;
    const ok = await onRegenerate(draft.id, regenInstruction);
    if (ok) {
      setIsRegenOpen(false);
    }
  };

  const triggerCta = (cta: AiPageCtaKind) => {
    if (cta === 'uploadManual' || cta === 'drawManual') {
      onUploadManualPage();
      return;
    }
    if (cta === 'editLayout') {
      onOpenLayoutEditor?.();
      return;
    }
    if (cta === 'editInstruction') {
      onFocusInstruction(draft.instruction ?? '');
      return;
    }
    if (cta === 'regenerate' || cta === 'retryGenerate') {
      if (isCardBusy) return;
      setRegenInstruction(draft.instruction ?? '');
      setIsRegenOpen(true);
      return;
    }
    if (cta === 'previewDraft') {
      void handleOpenPreview();
      return;
    }
    if (cta === 'reloadChangeRequests') {
      onReloadChangeRequests?.();
    }
  };

  const renderMessageBlock = (mapped: MappedAiPageMessage, key: string) => {
    const availableCtas = mapped.ctas.filter((cta) => {
      if (cta === 'editLayout' && !onOpenLayoutEditor) return false;
      if (cta === 'previewDraft' && !hasImage) return false;
      if (cta === 'reloadChangeRequests' && !onReloadChangeRequests) return false;
      if ((cta === 'regenerate' || cta === 'retryGenerate') && !canRegenerate) return false;
      return true;
    });

    return (
      <AiPageMessageAlert
        key={key}
        mapped={mapped}
        availableCtas={availableCtas}
        onSelectPanel={onSelectPanel}
        onTriggerCta={triggerCta}
      />
    );
  };

  const blockingErrors = draft.checkResult?.blockingErrors ?? [];
  const warnings = draft.checkResult?.warnings ?? [];
  const hasBlockingErrors = blockingErrors.length > 0;
  const isInputOutdated = draft.inputIsCurrent === false;
  const isUseDisabled = hasBlockingErrors || isInputOutdated || isCardBusy;
  const isDownloadDisabled = isInputOutdated || isCardBusy;
  const useBlockingReasonId = `ai-page-draft-use-blocked-reason-${draft.id}`;
  const useOutdatedReasonId = `ai-page-draft-use-outdated-reason-${draft.id}`;
  const useDescribedBy =
    [
      canUse && hasBlockingErrors ? useBlockingReasonId : null,
      (canUse || canDownload) && isInputOutdated ? useOutdatedReasonId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  const failureMapped = draft.status === 'Failed' ? mapDraftFailure(draft, messageContext) : null;

  return (
    <article
      data-testid={`ai-page-draft-card-${draft.id}`}
      className='border-b border-studio-line-soft py-3 space-y-3'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-1.5'>
          <span className='text-xs font-bold text-studio-ink'>#{draftNumber}</span>
          {isPatchDraft && (
            <Badge
              className='rounded-none border-0 bg-transparent px-0 text-studio-ink-muted'
              tone='brand'
              size='sm'
              data-testid={`ai-page-draft-kind-patch-${draft.id}`}
            >
              {patchPanelNumber != null
                ? t('aiPage.patchBadgeWithPanel', { panel: patchPanelNumber })
                : t('aiPage.patchBadgeGeneric')}
            </Badge>
          )}
          <Badge
            className='rounded-none border-0 bg-transparent px-0 text-studio-ink-muted'
            tone={STATUS_TONE[draft.status]}
            size='sm'
            icon={renderStatusIcon(draft.status)}
            data-testid={`ai-page-draft-status-${draft.id}`}
          >
            {t(`aiPage.status.${draft.status}`)}
          </Badge>
          {draft.status === 'Queued' && draft.queuePosition != null && (
            <Badge
              className='rounded-none border-0 bg-transparent px-0 text-studio-ink-muted'
              tone='neutral'
              size='sm'
              data-testid={`ai-page-draft-queue-${draft.id}`}
            >
              {t('aiPage.queuePosition', { position: draft.queuePosition })}
            </Badge>
          )}
        </div>
        <time className='text-xs text-studio-ink-subtle' dateTime={draft.createdAt}>
          {formattedCreatedAt}
        </time>
      </div>

      {(draft.inputIsCurrent === false || draft.contentChanged === true) && (
        <div className='flex flex-wrap items-center gap-1.5'>
          {draft.inputIsCurrent === false && (
            <Badge
              className='rounded-none border-0 bg-transparent px-0 text-studio-ink-muted'
              tone='warning'
              size='sm'
              icon={<AlertTriangle className='size-3.5' aria-hidden='true' />}
              data-testid={`ai-page-draft-outdated-input-${draft.id}`}
            >
              {draft.inputStageName && draft.inputVersionNumber != null
                ? t('aiPage.flagInputOutdatedFrom', {
                    stage: draft.inputStageName,
                    version: draft.inputVersionNumber,
                  })
                : t('aiPage.flagInputOutdated')}
            </Badge>
          )}
          {draft.contentChanged === true && (
            <Badge
              className='rounded-none border-0 bg-transparent px-0 text-studio-ink-muted'
              tone='warning'
              size='sm'
              icon={<AlertTriangle className='size-3.5' aria-hidden='true' />}
              data-testid={`ai-page-draft-content-changed-${draft.id}`}
            >
              {t('aiPage.flagContentChanged')}
            </Badge>
          )}
        </div>
      )}

      {draft.instruction && draft.instruction.trim() !== '' && (
        <p className='rounded-none bg-studio-paper-warm px-2.5 py-1.5 text-xs text-studio-ink-muted'>
          <span className='font-semibold text-studio-ink'>{t('aiPage.instructionUsedLabel')}</span>{' '}
          {draft.instruction}
        </p>
      )}

      {hasImage && (
        <div className='space-y-2'>
          <div className='overflow-hidden rounded-none border border-studio-line-soft bg-studio-ink/5'>
            <AuthenticatedImage
              src={imagePath}
              alt={t('aiPage.imageAlt', { page: pageNumber ?? '?', index: draftNumber })}
              width={displayWidth}
              height={displayHeight}
              loading='lazy'
              showLoader
              errorText={t('aiPage.imageError')}
              retryLabel={t('aiPage.imageRetry')}
              className='max-h-64 w-full object-contain'
            />
          </div>
          {previewFailed && (
            <Alert tone='warning' className='text-xs'>
              {t('aiPage.imageError')}
            </Alert>
          )}
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <Button
              size='sm'
              variant='secondary'
              onClick={() => void handleOpenPreview()}
              loading={isOpeningPreview}
              leadingIcon={<Eye className='size-3.5' aria-hidden='true' />}
              data-testid={`ai-page-draft-preview-${draft.id}`}
              className='rounded-none'
            >
              {t('aiPage.ctas.previewDraft')}
            </Button>
          </div>
        </div>
      )}

      {failureMapped && renderMessageBlock(failureMapped, `${draft.id}-failure`)}

      {blockingErrors.length > 0 && (
        <div className='space-y-1.5' data-testid={`ai-page-draft-blocking-${draft.id}`}>
          <p className='text-xs font-semibold text-studio-danger'>
            {t('aiPage.checkBlockingLabel')}
          </p>
          {blockingErrors.map((issue, idx) =>
            renderMessageBlock(
              mapDraftCheckIssue(issue, 'blocking', draft, messageContext),
              `${draft.id}-block-${issue.code ?? idx}-${idx}`,
            ),
          )}
        </div>
      )}

      {warnings.length > 0 && (
        <div className='space-y-1.5' data-testid={`ai-page-draft-warnings-${draft.id}`}>
          <p className='text-xs font-semibold text-studio-ink'>{t('aiPage.checkWarningLabel')}</p>
          {warnings.map((issue, idx) =>
            renderMessageBlock(
              mapDraftCheckIssue(issue, 'warning', draft, messageContext),
              `${draft.id}-warn-${issue.code ?? idx}-${idx}`,
            ),
          )}
        </div>
      )}

      {(canUse || canDownload || canRegenerate || canDiscard) && (
        <div className='space-y-2 border-t border-studio-line-soft pt-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              {canUse && onUse && (
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => onUse(draft)}
                  loading={isUsing}
                  disabled={isUseDisabled}
                  aria-describedby={useDescribedBy}
                  leadingIcon={<Check className='size-3.5' aria-hidden='true' />}
                  data-testid={`ai-page-draft-use-${draft.id}`}
                  className='rounded-none'
                >
                  {isUsing ? t('aiPage.usingBtn') : t('aiPage.useBtn')}
                </Button>
              )}
              {canDownload && onDownload && (
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => onDownload(draft, draftNumber)}
                  loading={isDownloading}
                  disabled={isDownloadDisabled}
                  aria-describedby={isInputOutdated ? useOutdatedReasonId : undefined}
                  leadingIcon={<Download className='size-3.5' aria-hidden='true' />}
                  data-testid={`ai-page-draft-download-${draft.id}`}
                  className='rounded-none'
                >
                  {isDownloading ? t('aiPage.downloadingBtn') : t('aiPage.downloadBtn')}
                </Button>
              )}
              {canRegenerate && (
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => {
                    setRegenInstruction(draft.instruction ?? '');
                    setIsRegenOpen((open) => !open);
                  }}
                  disabled={isCardBusy}
                  leadingIcon={<Paintbrush className='size-3.5' aria-hidden='true' />}
                  data-testid={`ai-page-draft-regen-toggle-${draft.id}`}
                  className='rounded-none'
                >
                  {t('aiPage.regenerateBtn')}
                </Button>
              )}
            </div>
            {canDiscard && (
              <Button
                size='sm'
                variant='ghost'
                onClick={() => onDiscard(draft.id)}
                loading={isDiscarding}
                disabled={isCardBusy}
                leadingIcon={<Trash2 className='size-3.5' aria-hidden='true' />}
                data-testid={`ai-page-draft-discard-${draft.id}`}
                className='rounded-none text-studio-danger hover:bg-studio-danger-soft'
              >
                {isDiscarding ? t('aiPage.discardingBtn') : t('aiPage.discardBtn')}
              </Button>
            )}
          </div>
          {canUse && hasBlockingErrors && (
            <p
              id={useBlockingReasonId}
              data-testid={`ai-page-draft-use-blocked-reason-${draft.id}`}
              className='flex items-start gap-1.5 text-xs text-studio-danger'
            >
              <AlertCircle className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
              <span>{t('aiPage.useLockedBlockingHint')}</span>
            </p>
          )}
          {(canUse || canDownload) && isInputOutdated && (
            <p
              id={useOutdatedReasonId}
              data-testid={`ai-page-draft-use-outdated-reason-${draft.id}`}
              className='flex items-start gap-1.5 text-xs text-studio-ink'
            >
              <AlertTriangle className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
              <span>{t('aiPage.useLockedInputOutdatedHint')}</span>
            </p>
          )}
        </div>
      )}

      {isRegenOpen && canRegenerate && (
        <form
          onSubmit={(e) => void handleRegenSubmit(e)}
          className='space-y-2 border-t border-studio-line-soft pt-3'
          data-testid={`ai-page-draft-regen-form-${draft.id}`}
        >
          <p className='text-xs font-medium text-studio-ink' data-testid='ai-page-regen-cost-note'>
            {isPatchDraft
              ? t('aiPage.patch.regenerateCostNotice')
              : t('aiPage.regenerateCostNotice')}
          </p>
          <div className='space-y-1'>
            <label
              htmlFor={`regen-instruction-${draft.id}`}
              className='block text-xs font-semibold text-studio-ink-muted'
            >
              {t('aiPage.regenerateInstructionLabel')}
            </label>
            <Textarea
              id={`regen-instruction-${draft.id}`}
              rows={2}
              maxLength={INSTRUCTION_MAX_LENGTH}
              value={regenInstruction}
              onChange={(e) => setRegenInstruction(e.target.value.slice(0, INSTRUCTION_MAX_LENGTH))}
              placeholder={t('aiPage.instructionPlaceholder')}
              data-testid={`ai-page-draft-regen-input-${draft.id}`}
              className='text-xs'
            />
            <div className='text-right text-xs text-studio-ink-subtle'>
              {t('aiPage.instructionCounter', {
                count: regenInstruction.length,
                max: INSTRUCTION_MAX_LENGTH,
              })}
            </div>
          </div>
          {isRegenerateBlocked && regenerateBlockedReason && (
            <p
              id={regenBlockedReasonId}
              data-testid={`ai-page-draft-regen-blocked-reason-${draft.id}`}
              className='text-xs font-medium text-studio-danger'
            >
              {regenerateBlockedReason}
            </p>
          )}
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <Button
              size='sm'
              variant='ghost'
              onClick={() => setIsRegenOpen(false)}
              disabled={isCardBusy}
              className='rounded-none'
            >
              {t('aiPage.cancelBtn')}
            </Button>
            <Button
              type='submit'
              size='sm'
              variant='secondary'
              loading={isRegenerating}
              disabled={isCardBusy || isRegenerateBlocked}
              aria-describedby={
                isRegenerateBlocked && regenerateBlockedReason ? regenBlockedReasonId : undefined
              }
              data-testid={`ai-page-draft-regen-submit-${draft.id}`}
              className='rounded-none'
            >
              {isRegenerating
                ? t('aiPage.regenerateSubmittingBtn')
                : t('aiPage.regenerateConfirmBtn')}
            </Button>
          </div>
        </form>
      )}
    </article>
  );
};
