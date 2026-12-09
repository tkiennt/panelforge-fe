import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  GitCommit,
  CheckCircle2,
  AlertCircle,
  Lock,
  Upload,
  Trash2,
  Palette,
  Layers,
} from 'lucide-react';
import type { BibleEntity } from '@/types';
import type { BibleEntryRevisionDto } from '@/services/bible.service';
import type { CharacterVariant } from './BibleEntityDetailModal';
import { useTranslation } from '@/lib/i18n';
import { useUploadLimit } from '@/hooks/useUploadLimit';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert, Modal, Spinner, Badge } from '@/shared/ui';
import { SpecFieldsEditor } from './SpecFieldsEditor';
import {
  SPEC_SCHEMA,
  getFieldLabel,
  getFieldPlaceholder,
  getGroupTitle,
  mergeSpecAttributes,
  parseBibleDetails,
  specCategoryOf,
  specFields,
  type SpecCategory,
} from './bibleSpec';

export interface AddRevisionModalProps {
  isOpen: boolean;
  revisionTarget: BibleEntity | null;
  supersedeTarget: BibleEntryRevisionDto | null;
  isNewVariantInitial?: boolean;
  existingVariants?: CharacterVariant[];
  isArtistConceptSubmit: boolean;
  isArtistResubmit: boolean;
  isArtist: boolean;
  isProducer: boolean;
  revisionReworkFeedback: string | null;
  initialVariantLabel: string;
  initialName: string;
  initialSubtitle?: string;
  initialSummary: string;
  initialDescription: string;
  initialReferenceImageUrl: string;
  expectedVersionNumber: number | null;
  savingRevision: boolean;
  uploadingRevImage: boolean;
  onUploadImage: (file: File) => Promise<string | void>;
  onClose: () => void;
  onSubmit: (content: {
    expectedVersionNumber?: number;
    name: string;
    subtitle?: string;
    description: string;
    referenceImageUrl?: string;
    variantLabel: string;
    stageName?: string;
    summary: string;
    detailsJson?: string;
    age?: string;
    attributes?: Record<string, any>;
    isNewVariant?: boolean;
  }) => Promise<void>;
  onConfirmArtistSubmit?: (content: {
    expectedVersionNumber?: number;
    name: string;
    subtitle?: string;
    description: string;
    referenceImageUrl?: string;
    variantLabel: string;
    stageName?: string;
    summary: string;
    detailsJson?: string;
    age?: string;
    attributes?: Record<string, any>;
    isNewVariant?: boolean;
  }) => void;
}

export const AddRevisionModal: React.FC<AddRevisionModalProps> = React.memo(
  ({
    isOpen,
    revisionTarget,
    supersedeTarget,
    isNewVariantInitial = false,
    existingVariants = [],
    isArtistConceptSubmit,
    isArtistResubmit,
    isArtist,
    isProducer,
    revisionReworkFeedback,
    initialVariantLabel,
    initialName,
    initialSubtitle,
    initialSummary,
    initialDescription,
    initialReferenceImageUrl,
    expectedVersionNumber,
    savingRevision,
    uploadingRevImage,
    onUploadImage,
    onClose,
    onSubmit,
    onConfirmArtistSubmit,
  }) => {
    const { t } = useTranslation();
    const referenceLimit = useUploadLimit('referenceImage');
    const [variantMode, setVariantMode] = useState<'existing' | 'new'>(() => {
      if (isNewVariantInitial) return 'new';
      if (existingVariants.length > 0) return 'existing';
      return 'new';
    });
    const [selectedExistingVariantKey, setSelectedExistingVariantKey] = useState<string>('');
    const [variantLabel, setVariantLabel] = useState(initialVariantLabel);
    const [entryName, setEntryName] = useState(revisionTarget?.name || initialName);
    const name = entryName || revisionTarget?.name || initialName;
    const [summary, setSummary] = useState(initialSummary);
    const description = initialDescription;
    const [referenceImageUrl, setReferenceImageUrl] = useState(initialReferenceImageUrl);
    const [specValues, setSpecValues] = useState<Record<string, string>>({});
    // Preserve legacy age data until it is manually moved into Artist Notes.
    const [legacyAge, setLegacyAge] = useState<string>(revisionTarget?.age ?? '');
    const specCategory: SpecCategory = revisionTarget
      ? specCategoryOf(revisionTarget)
      : 'character';
    const [isDragging, setIsDragging] = useState(false);
    const revFileInputRef = useRef<HTMLInputElement>(null);
    const isInitRef = useRef(false);

    // Global Clipboard Paste listener (Ctrl+V) for instant image submission
    useEffect(() => {
      if (!isOpen || !isArtist) return;
      const handlePaste = (e: ClipboardEvent) => {
        if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
          const file = e.clipboardData.files[0];
          if (file.type.startsWith('image/')) {
            e.preventDefault();
            void (async () => {
              const uploadedUrl = await onUploadImage(file);
              if (uploadedUrl) setReferenceImageUrl(uploadedUrl);
            })();
          }
        }
      };
      window.addEventListener('paste', handlePaste);
      return () => window.removeEventListener('paste', handlePaste);
    }, [isOpen, isArtist, onUploadImage]);

    useEffect(() => {
      if (!isOpen) {
        isInitRef.current = false;
        return;
      }
      if (!isInitRef.current) {
        isInitRef.current = true;
        const mode = isNewVariantInitial || existingVariants.length === 0 ? 'new' : 'existing';
        setVariantMode(mode);
        setEntryName(revisionTarget?.name || initialName);
        setLegacyAge(
          parseBibleDetails(
            supersedeTarget?.snapshotJson || (revisionTarget as any)?.detailsJson || '{}',
            revisionTarget?.attributes,
          ).age ||
            revisionTarget?.age ||
            '',
        );
        setSummary(initialSummary);
        setReferenceImageUrl(initialReferenceImageUrl);
        setVariantLabel(initialVariantLabel);

        let initialAttrs: Record<string, any> = revisionTarget?.attributes || {};
        if (supersedeTarget?.snapshotJson) {
          try {
            const snap = JSON.parse(supersedeTarget.snapshotJson);
            const snapAttrs = snap.Attributes || snap.attributes;
            if (snapAttrs && typeof snapAttrs === 'object') {
              initialAttrs = { ...initialAttrs, ...snapAttrs };
            } else if (snap.DetailsJson || snap.detailsJson) {
              const inner = JSON.parse(snap.DetailsJson || snap.detailsJson);
              if (inner.attributes) initialAttrs = { ...initialAttrs, ...inner.attributes };
            }
          } catch {
            // ignore
          }
        }
        if (revisionTarget) {
          const cat = specCategoryOf(revisionTarget);
          const rawDetails =
            supersedeTarget?.snapshotJson ||
            (revisionTarget as any).detailsJson ||
            JSON.stringify(revisionTarget.attributes || {});
          const parsed = parseBibleDetails(rawDetails, revisionTarget.attributes);
          const combinedAttrs: Record<string, any> = {
            ...initialAttrs,
            artistNotes:
              parsed.artistNotes ||
              initialAttrs.artistNotes ||
              revisionTarget.artistNotes ||
              initialDescription ||
              '',
          };
          setSpecValues(
            Object.fromEntries(
              specFields(cat).map((fd) => [fd.key, String(combinedAttrs[fd.key] ?? '')]),
            ),
          );
        }

        if (mode === 'existing' && existingVariants.length > 0) {
          const matching =
            existingVariants.find(
              (variant) =>
                initialVariantLabel &&
                (variant.variantLabel || '').toLowerCase() === initialVariantLabel.toLowerCase(),
            ) || existingVariants[0];
          setSelectedExistingVariantKey(matching.variantKey);
          setVariantLabel(matching.variantLabel);
        } else {
          setVariantLabel(initialVariantLabel);
        }
      }
    }, [
      isOpen,
      isNewVariantInitial,
      existingVariants,
      initialVariantLabel,
      initialName,
      initialSubtitle,
      initialSummary,
      initialDescription,
      initialReferenceImageUrl,
      revisionTarget,
      supersedeTarget,
      isArtistConceptSubmit,
    ]);

    if (!isOpen || !revisionTarget) return null;

    const modalTitle = supersedeTarget
      ? t('bible.addRevisionModal.headerSupersede', {
          version: supersedeTarget.versionNumber,
          name: revisionTarget.name,
        })
      : variantMode === 'new'
        ? t('bible.addRevisionModal.headerNewVariant', { name: revisionTarget.name })
        : isArtistResubmit
          ? t('bible.addRevisionModal.headerResubmit', { name: revisionTarget.name })
          : isArtistConceptSubmit && isArtist
            ? t('bible.addRevisionModal.headerArtistSubmit', { name: revisionTarget.name })
            : isProducer
              ? t('bible.addRevisionModal.headerProducerNewVer', { name: revisionTarget.name })
              : t('bible.addRevisionModal.headerDraftNewVer', { name: revisionTarget.name });
    const modalDescription = isArtistConceptSubmit
      ? t('bible.addRevisionModal.descArtistSubmit')
      : variantMode === 'new' && !variantLabel.trim()
        ? undefined
        : t('bible.addRevisionModal.descVariant', {
            variant: variantLabel || t('bible.addRevisionModal.unlabeledVariant'),
          });
    const isWideVariantForm = variantMode === 'new' && !isArtistConceptSubmit;

    const handleSubmit = () => {
      const updatedAttrs = mergeSpecAttributes(
        specCategory,
        revisionTarget.attributes || {},
        specValues,
      ) as Record<string, any>;

      const rawDetails =
        supersedeTarget?.snapshotJson ||
        (revisionTarget as any).detailsJson ||
        JSON.stringify(revisionTarget.attributes || {});
      const parsedDetails = parseBibleDetails(rawDetails, revisionTarget.attributes);
      const effectiveNotes =
        specValues.artistNotes?.trim() ||
        parsedDetails.artistNotes ||
        revisionTarget.artistNotes ||
        '';

      const detailsPayload = JSON.stringify({
        age: legacyAge || undefined,
        artistNotes: effectiveNotes || undefined,
        attributes: updatedAttrs,
      });

      // Biến thể có sẵn: gửi stageName gốc, không gửi nhãn hiển thị. Biến thể mặc định có stageName null,
      // nhãn hiển thị là chữ đã dịch ("Mặc định") nên gửi lên sẽ bị BE coi là đổi biến thể và trả 409.
      const selectedExistingVariant =
        variantMode === 'existing' && !supersedeTarget
          ? existingVariants.find((variant) => variant.variantKey === selectedExistingVariantKey)
          : undefined;
      const payloadVariantLabel = selectedExistingVariant
        ? (selectedExistingVariant.latestRevision.stageName ?? '').trim()
        : variantLabel.trim();

      const canEditName = Boolean(
        revisionTarget &&
        !revisionTarget.isLocked &&
        !isArtist &&
        !isArtistConceptSubmit &&
        !supersedeTarget &&
        variantMode !== 'new',
      );
      const submissionPayload = {
        expectedVersionNumber: expectedVersionNumber ?? undefined,
        name: canEditName ? entryName.trim() || revisionTarget.name : revisionTarget.name,
        subtitle: '',
        description: effectiveNotes || description.trim() || revisionTarget.description || '',
        referenceImageUrl: referenceImageUrl || undefined,
        variantLabel: payloadVariantLabel,
        stageName: payloadVariantLabel,
        summary:
          variantMode === 'new' && !isArtistConceptSubmit && !supersedeTarget
            ? ''
            : summary.trim(),
        detailsJson: detailsPayload,
        artistNotes: effectiveNotes || undefined,
        age: legacyAge || undefined,
        attributes: updatedAttrs,
        isNewVariant: variantMode === 'new' && !supersedeTarget,
      };

      if (isArtistConceptSubmit && isArtist && onConfirmArtistSubmit) {
        onConfirmArtistSubmit(submissionPayload);
      } else {
        void onSubmit(submissionPayload);
      }
    };

    return (
      <Modal
        isOpen={isOpen}
        title={modalTitle}
        description={modalDescription}
        size={isWideVariantForm ? 'xl' : isArtistConceptSubmit ? 'lg' : 'md'}
        closeLabel={t('common.actions.close')}
        onClose={onClose}
        data-child-modal='true'
        footer={
          <div className='flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
            <div className='text-xs'>
              {isArtistConceptSubmit &&
                (referenceImageUrl ? (
                  <span className='flex items-center gap-1.5 font-semibold text-emerald-700'>
                    <CheckCircle2 className='h-4 w-4' />
                    {t('bible.addRevisionModal.artworkAttached')}
                  </span>
                ) : (
                  <span className='flex items-center gap-1.5 font-medium text-amber-700'>
                    <AlertCircle className='h-4 w-4' />
                    {t('bible.addRevisionModal.noArtworkSelected')}
                  </span>
                ))}
            </div>
            <div className='flex items-center justify-end gap-2'>
              <button
                type='button'
                onClick={onClose}
                className='rounded-full border border-studio-line px-4 py-2 text-xs font-semibold text-studio-ink-muted transition hover:bg-studio-hover'
              >
                {t('bible.addRevisionModal.cancel')}
              </button>
              <button
                type='button'
                disabled={
                  ((supersedeTarget || isArtistConceptSubmit || variantMode !== 'new') &&
                    !summary.trim()) ||
                  savingRevision ||
                  !variantLabel.trim() ||
                  (isArtistConceptSubmit && !referenceImageUrl)
                }
                onClick={handleSubmit}
                className={`flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold text-studio-accent-ink shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                  isArtistConceptSubmit
                    ? 'bg-studio-accent-hover hover:bg-studio-accent-dark active:scale-[0.98]'
                    : 'bg-[#059669] hover:bg-[#047857] active:scale-[0.98]'
                }`}
                data-testid='save-revision-submit-btn'
              >
                {isArtistConceptSubmit ? (
                  <Palette className='h-4 w-4' />
                ) : (
                  <CheckCircle2 className='h-4 w-4' />
                )}
                <span>
                  {savingRevision
                    ? t('bible.addRevisionModal.saving')
                    : supersedeTarget
                      ? t('bible.addRevisionModal.btnSupersede')
                      : isArtistConceptSubmit && isArtist
                        ? isArtistResubmit
                          ? t('bible.addRevisionModal.btnResubmit')
                          : t('bible.addRevisionModal.btnSubmitConcept')
                        : variantMode === 'new'
                          ? isProducer
                            ? t('bible.addRevisionModal.btnCreateVariantSave')
                            : t('bible.addRevisionModal.btnCreateVariantSend')
                          : isProducer
                            ? t('bible.addRevisionModal.btnSaveVersion')
                            : t('bible.addRevisionModal.btnSendDraft')}
                </span>
              </button>
            </div>
          </div>
        }
      >
        {(isArtistConceptSubmit || variantMode === 'new') && (
          <div className='flex flex-wrap items-center gap-2'>
            {isArtistConceptSubmit && isArtist && (
              <Badge tone='brand' size='sm'>
                {t('bible.addRevisionModal.badgeArtist')}
              </Badge>
            )}
            {variantMode === 'new' && (
              <Badge tone='warning' size='sm'>
                {t('bible.addRevisionModal.badgeNewVariant')}
              </Badge>
            )}
          </div>
        )}

        {isArtistConceptSubmit && (
          <ol
            className='mt-4 grid grid-cols-3 gap-2 rounded-xl border border-studio-line-soft bg-studio-paper-warm p-2'
            aria-label={t('bible.addRevisionModal.submissionStepsAria')}
          >
            {[
              t('bible.addRevisionModal.submissionStepArtwork'),
              t('bible.addRevisionModal.submissionStepVariant'),
              t('bible.addRevisionModal.submissionStepNote'),
            ].map((label, index) => (
              <li
                key={label}
                className='flex items-center gap-2 rounded-lg bg-studio-paper-pure px-2.5 py-2 text-xs font-semibold text-studio-ink-muted'
              >
                <span className='flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 font-mono text-xs font-bold text-orange-700'>
                  {index + 1}
                </span>
                <span>{label}</span>
              </li>
            ))}
          </ol>
        )}

        {/* ================= MODAL BODY (SCROLLABLE) ================= */}
        <div className='mt-4 space-y-4'>
          {/* Context Alert for Rework or Resubmit */}
          {revisionReworkFeedback ? (
            <Alert tone='warning' title={t('bible.addRevisionModal.reworkAlertTitle')}>
              “{revisionReworkFeedback}” {t('bible.addRevisionModal.reworkAlertSuffix')}
            </Alert>
          ) : isArtistResubmit ? (
            <Alert tone='info' title={t('bible.addRevisionModal.resubmitAlertTitle')}>
              {t('bible.addRevisionModal.resubmitAlertBody')}
            </Alert>
          ) : null}

          {/* ================= HERO CONCEPT ART UPLOAD (FOR ARTISTS) ================= */}
          {isArtistConceptSubmit && (
            <div className='bg-studio-accent-soft/40 border border-orange-200/80 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs'>
              <div className='flex items-center justify-between'>
                <div className='flex items-center gap-2'>
                  <Palette className='w-4 h-4 text-studio-accent-hover' />
                  <label className='text-xs sm:text-sm font-bold text-studio-ink'>
                    {t('bible.addRevisionModal.heroArtworkLabel')}
                  </label>
                  <span className='px-2 py-0.5 rounded text-xs font-bold bg-studio-accent-hover text-studio-accent-ink shadow-2xs'>
                    {t('bible.addRevisionModal.heroFocusBadge')}
                  </span>
                </div>
                <span className='text-xs text-studio-ink-subtle font-medium'>
                  {t('bible.addRevisionModal.formatsShort', { max: referenceLimit.maxMb })}
                </span>
              </div>

              <input
                type='file'
                ref={revFileInputRef}
                accept='image/png,image/jpeg,image/webp'
                className='hidden'
                onChange={async (e) => {
                  if (e.target.files && e.target.files[0]) {
                    const uploadedUrl = await onUploadImage(e.target.files[0]);
                    if (uploadedUrl) setReferenceImageUrl(uploadedUrl);
                  }
                }}
              />

              {referenceImageUrl ? (
                <div className='bg-studio-paper-pure border border-studio-line-soft rounded-2xl p-3 flex items-center gap-4 shadow-2xs'>
                  <div className='w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-studio-line-soft bg-stone-950 shrink-0 relative group'>
                    <AuthenticatedImage
                      src={referenceImageUrl}
                      alt={name || 'Concept Art'}
                      className='w-full h-full object-cover'
                    />
                  </div>
                  <div className='min-w-0 flex-1 space-y-1.5'>
                    <div className='flex items-center gap-1.5 text-xs font-bold text-emerald-700'>
                      <CheckCircle2 className='w-4 h-4 shrink-0' />
                      <span>{t('bible.addRevisionModal.uploadSuccessText')}</span>
                    </div>
                    <p className='text-xs text-studio-ink-subtle'>
                      {t('bible.addRevisionModal.artworkReadyLabel', 'Tệp hình ảnh đã sẵn sàng')}
                    </p>
                    <div className='flex items-center gap-2 pt-1'>
                      <button
                        type='button'
                        onClick={() => revFileInputRef.current?.click()}
                        disabled={uploadingRevImage}
                        className='px-2.5 py-1 text-xs font-semibold rounded-lg bg-studio-hover hover:bg-studio-track/80 text-studio-ink-muted transition cursor-pointer'
                      >
                        {t('bible.addRevisionModal.changeAnotherImage')}
                      </button>
                      <button
                        type='button'
                        onClick={() => setReferenceImageUrl('')}
                        className='px-2.5 py-1 text-xs font-semibold rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer flex items-center gap-1'
                      >
                        <Trash2 className='w-3.5 h-3.5' />
                        <span>{t('bible.addRevisionModal.removeImageBtn')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      const uploadedUrl = await onUploadImage(e.dataTransfer.files[0]);
                      if (uploadedUrl) setReferenceImageUrl(uploadedUrl);
                    }
                  }}
                  onClick={() => revFileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-6 sm:p-7 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-2 ${
                    isDragging
                      ? 'border-studio-accent-hover bg-orange-100/60 scale-[1.01]'
                      : 'border-studio-accent-border/80 bg-studio-paper-pure hover:border-studio-accent-hover hover:bg-studio-accent-soft/40'
                  }`}
                >
                  {uploadingRevImage ? (
                    <>
                      <Spinner size='xl' tone='current' className='text-studio-accent-hover' />
                      <span className='text-xs font-semibold text-studio-ink-muted'>
                        {t('bible.addRevisionModal.uploadingToServer')}
                      </span>
                    </>
                  ) : (
                    <>
                      <div className='w-12 h-12 rounded-2xl bg-orange-100 text-[#EA580C] flex items-center justify-center mb-0.5 shadow-2xs'>
                        <Upload className='w-6 h-6' />
                      </div>
                      <p className='text-xs sm:text-sm font-semibold text-studio-ink'>
                        {t('bible.addRevisionModal.heroDropzonePrefix')}{' '}
                        <span className='text-studio-accent-hover underline font-bold'>
                          {t('bible.addRevisionModal.heroDropzoneBrowse')}
                        </span>
                      </p>
                      <p className='text-xs text-studio-ink-faint'>
                        {t('bible.addRevisionModal.heroDropzoneHint', {
                          max: referenceLimit.maxMb,
                        })}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            className={
              isWideVariantForm ? 'grid gap-4 lg:grid-cols-12 lg:items-start' : 'space-y-4'
            }
            data-testid='revision-form-layout'
          >
            {/* ================= DESIGN VARIANT ================= */}
            <div
              className={`bg-studio-paper-warm border border-studio-line-soft rounded-2xl p-4 space-y-3 ${
                isWideVariantForm ? 'lg:col-span-5 lg:row-start-1' : ''
              }`}
              data-testid='variant-config-block'
            >
              <div className='flex items-center justify-between gap-2 flex-wrap'>
                <div className='flex items-center gap-2'>
                  <Layers className='w-4 h-4 text-studio-accent-hover' />
                  <span className='text-xs font-bold text-studio-ink'>
                    {t('bible.addRevisionModal.designVariantTitle')}
                  </span>
                </div>
                {!supersedeTarget &&
                  !isNewVariantInitial &&
                  !isArtist &&
                  existingVariants.length > 0 && (
                  <div className='inline-flex rounded-xl bg-studio-track/70 p-0.5 text-xs font-medium'>
                    <button
                      type='button'
                      onClick={() => {
                        setVariantMode('existing');
                        const variant =
                          existingVariants.find(
                            (item) => item.variantKey === selectedExistingVariantKey,
                          ) || existingVariants[0];
                        setSelectedExistingVariantKey(variant.variantKey);
                        setVariantLabel(variant.variantLabel);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        variantMode === 'existing'
                          ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                          : 'text-studio-ink-muted hover:text-studio-ink'
                      }`}
                      data-testid='switch-to-existing-variant'
                    >
                      {t('bible.addRevisionModal.existingVariantTab')}
                    </button>
                    <button
                      type='button'
                      onClick={() => {
                        setVariantMode('new');
                        setVariantLabel('');
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        variantMode === 'new'
                          ? 'bg-studio-accent-hover text-studio-accent-ink shadow-2xs'
                          : 'text-studio-ink-muted hover:text-studio-ink'
                      }`}
                      data-testid='switch-to-new-variant'
                    >
                      {t('bible.addRevisionModal.newVariantTab')}
                    </button>
                  </div>
                )}
              </div>

              {variantMode === 'existing' && existingVariants.length > 0 && !supersedeTarget ? (
                <div className='space-y-2 pt-1'>
                  <label
                    htmlFor='existing-variant-select'
                    className='block text-xs font-semibold text-studio-ink-muted'
                  >
                    {t('bible.addRevisionModal.selectVariantLabel')}
                  </label>
                  <select
                    id='existing-variant-select'
                    value={selectedExistingVariantKey}
                    onChange={(e) => {
                      setSelectedExistingVariantKey(e.target.value);
                      const variant = existingVariants.find(
                        (item) => item.variantKey === e.target.value,
                      );
                      if (variant) setVariantLabel(variant.variantLabel);
                    }}
                    className='w-full px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-xl text-xs font-medium text-studio-ink focus:outline-none focus:border-studio-accent cursor-pointer'
                    data-testid='existing-variant-select'
                  >
                    {existingVariants.map((variant) => (
                      <option key={variant.variantKey} value={variant.variantKey}>
                        {variant.variantLabel}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className='space-y-1 pt-1'>
                  <label
                    htmlFor='revision-variant-label'
                    className='text-xs font-semibold text-studio-ink'
                  >
                    {t('bible.addRevisionModal.newVariantLabel')}{' '}
                    <span className='text-red-500' aria-hidden='true'>
                      *
                    </span>
                  </label>
                  <input
                    id='revision-variant-label'
                    type='text'
                    maxLength={100}
                    placeholder={t('bible.addRevisionModal.newVariantPlaceholder')}
                    value={variantLabel}
                    onChange={(e) => setVariantLabel(e.target.value)}
                    className='w-full px-3 py-2 bg-studio-paper-pure border border-studio-line rounded-xl text-xs text-studio-ink focus:outline-none focus:border-studio-accent'
                    data-testid='revision-variant-label-input'
                    required
                    aria-required='true'
                  />
                  <p className='text-xs text-studio-ink-subtle'>
                    {t('bible.addRevisionModal.newVariantHelp')}
                  </p>
                </div>
              )}
            </div>

            {/* ================= SUMMARY / REVISION NOTE ================= */}
            {(supersedeTarget || isArtistConceptSubmit || variantMode !== 'new') && (
              <div className={isWideVariantForm ? 'lg:col-span-5 lg:row-start-2' : ''}>
                <label
                  htmlFor='revision-summary-input'
                  className='block text-xs font-semibold text-studio-ink mb-1'
                >
                  {supersedeTarget
                    ? t('bible.addRevisionModal.summaryLabelSupersede')
                    : isArtistConceptSubmit
                      ? t('bible.addRevisionModal.summaryLabelArtist')
                      : t('bible.addRevisionModal.summaryLabelDefault')}
                </label>
                <input
                  id='revision-summary-input'
                  type='text'
                  maxLength={supersedeTarget ? 400 : undefined}
                  placeholder={
                    isArtistConceptSubmit
                      ? t('bible.addRevisionModal.summaryPlaceholderArtist')
                      : t('bible.addRevisionModal.summaryPlaceholderDefault')
                  }
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  data-testid='revision-summary-input'
                  className='w-full px-3 py-2 bg-studio-paper-warm border border-studio-line-soft rounded-xl text-xs text-studio-ink focus:outline-none focus:border-studio-accent'
                  required
                  aria-required='true'
                />
              </div>
            )}

            {/* Artist chỉ đọc nội dung do Writer định nghĩa; chỉ thao tác ảnh concept và phần ghi chú nộp bài. */}
            {isArtist ? (
              <div className='space-y-4'>
                <div
                  className='rounded-2xl border border-studio-line-soft bg-studio-paper-pure p-4 space-y-3'
                  data-testid='artist-writer-content-readonly'
                >
                  <div className='flex items-center justify-between gap-2 pb-2 border-b border-studio-line-soft'>
                    <div className='flex items-center gap-2'>
                      <FileText className='h-4 w-4 text-studio-ink-subtle' aria-hidden='true' />
                      <h3 className='text-xs font-bold text-studio-ink'>
                        {t('bible.spec.fields.artistNotes.label')}
                      </h3>
                    </div>
                    <span className='inline-flex items-center gap-1 text-xs text-studio-ink-muted'>
                      <Lock className='h-3 w-3' aria-hidden='true' />
                      {t(
                        'bible.addRevisionModal.writerContentReadOnly',
                        'Nội dung do Writer định nghĩa (chỉ đọc)',
                      )}
                    </span>
                  </div>

                  <div className='space-y-1'>
                    <span className='block text-xs font-semibold text-studio-ink-muted'>
                      {t('bible.addRevisionModal.entryNameLabel')}
                    </span>
                    <div
                      className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-xl text-xs font-medium text-studio-ink-muted'
                      data-testid='revision-name-readonly'
                    >
                      {revisionTarget.name}
                    </div>
                  </div>

                  {specCategory === 'character' && legacyAge && (
                    <p
                      className='rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900'
                      data-testid='legacy-variant-age'
                    >
                      {t('bible.addRevisionModal.legacyAge', { age: legacyAge })}
                    </p>
                  )}

                  <p
                    className='whitespace-pre-line text-sm leading-relaxed text-studio-ink-muted'
                    data-testid='artist-writer-notes-readonly'
                  >
                    {specValues.artistNotes || description || t('bible.detailModal.noSpecValue')}
                  </p>

                  {specFields(specCategory)
                    .filter((fd) => fd.key !== 'artistNotes' && specValues[fd.key]?.trim())
                    .map((fd) => (
                      <div key={fd.key} className='space-y-0.5 text-xs'>
                        <span className='font-semibold text-studio-ink-muted'>
                          {getFieldLabel(fd, t)}:
                        </span>{' '}
                        <span className='text-studio-ink-muted'>{specValues[fd.key]}</span>
                      </div>
                    ))}
                </div>

                {!isArtistConceptSubmit && (
                  <div>
                    <div className='flex items-center justify-between mb-1'>
                      <label className='text-xs font-semibold text-studio-ink'>
                        {t('bible.addRevisionModal.moodboardLabel')}
                      </label>
                      <span className='text-xs text-studio-ink-faint font-normal'>
                        {t('bible.addRevisionModal.forArtistHint')}
                      </span>
                    </div>
                    <input
                      type='file'
                      ref={revFileInputRef}
                      accept='image/png,image/jpeg,image/webp'
                      className='hidden'
                      onChange={async (e) => {
                        if (e.target.files && e.target.files[0]) {
                          const uploadedUrl = await onUploadImage(e.target.files[0]);
                          if (uploadedUrl) setReferenceImageUrl(uploadedUrl);
                        }
                      }}
                    />
                    {referenceImageUrl ? (
                      <div className='p-2.5 bg-studio-paper-warm border border-studio-line-soft rounded-xl flex items-center justify-between gap-3'>
                        <div className='flex items-center gap-2.5 min-w-0'>
                          <div className='w-12 h-12 rounded-lg overflow-hidden border border-studio-line-soft bg-stone-900 shrink-0 relative'>
                            <AuthenticatedImage
                              src={referenceImageUrl}
                              alt={name || 'Reference Sheet'}
                              className='w-full h-full object-cover'
                            />
                          </div>
                          <div className='min-w-0'>
                            <span className='text-xs text-studio-ink-subtle block'>
                              {t(
                                'bible.addRevisionModal.artworkReadyLabel',
                                'Tệp hình ảnh đã sẵn sàng',
                              )}
                            </span>
                          </div>
                        </div>
                        <div className='flex items-center gap-1 shrink-0'>
                          <button
                            type='button'
                            onClick={() => revFileInputRef.current?.click()}
                            className='px-2 py-1 text-xs font-semibold rounded bg-studio-paper-pure border border-studio-line-soft hover:bg-studio-paper-warm text-studio-ink-muted'
                          >
                            {t('bible.addEntityModal.changeImage')}
                          </button>
                          <button
                            type='button'
                            onClick={() => setReferenceImageUrl('')}
                            className='p-1 text-red-600 hover:bg-red-50 rounded'
                            title={t('bible.addRevisionModal.removeImageBtn')}
                          >
                            <Trash2 className='w-3.5 h-3.5' />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type='button'
                        onClick={() => revFileInputRef.current?.click()}
                        disabled={uploadingRevImage}
                        className='w-full p-3 rounded-xl border border-dashed border-studio-line hover:border-studio-accent bg-studio-paper-warm text-center text-xs text-studio-ink-muted hover:text-studio-ink flex items-center justify-center gap-2 cursor-pointer transition-colors'
                      >
                        {uploadingRevImage ? (
                          <>
                            <Spinner size='sm' tone='brand' />
                            <span>{t('bible.addRevisionModal.uploadingImage')}</span>
                          </>
                        ) : (
                          <>
                            <Upload className='w-3.5 h-3.5 text-studio-accent' />
                            <span>
                              {t('bible.addRevisionModal.uploadModelSheetBtn', {
                                max: referenceLimit.maxMb,
                              })}
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div
                className={
                  isWideVariantForm
                    ? 'space-y-3 lg:col-span-7 lg:row-span-2 lg:row-start-1'
                    : 'space-y-4'
                }
              >
                <div
                  className={
                    isWideVariantForm ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : 'space-y-4'
                  }
                >
                  <div>
                    <label
                      htmlFor='revision-name-input'
                      className='block text-xs font-semibold text-studio-ink mb-1'
                    >
                      {t('bible.addRevisionModal.entryNameLabel')}
                    </label>
                    {!revisionTarget.isLocked &&
                    !isArtistConceptSubmit &&
                    !supersedeTarget &&
                    variantMode !== 'new' ? (
                      <input
                        id='revision-name-input'
                        type='text'
                        value={entryName}
                        onChange={(e) => setEntryName(e.target.value)}
                        data-testid='revision-name-input'
                        className='w-full px-3 py-2 bg-studio-paper-warm border border-studio-line-soft rounded-xl text-xs font-medium text-studio-ink focus:outline-none focus:border-studio-accent'
                      />
                    ) : (
                      <div
                        id='revision-name-input'
                        className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-xl text-xs font-medium text-studio-ink-muted'
                        data-testid='revision-name-readonly'
                      >
                        {revisionTarget.name}
                      </div>
                    )}
                  </div>

                  {specCategory === 'character' && legacyAge && (
                    <p
                      className='rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900'
                      data-testid='legacy-variant-age'
                    >
                      {t('bible.addRevisionModal.legacyAge', { age: legacyAge })}
                    </p>
                  )}
                </div>

                {/* Một editor ghi chú tự do duy nhất; parser vẫn giữ dữ liệu legacy. */}
                <SpecFieldsEditor
                  category={specCategory}
                  values={specValues}
                  onChange={(key, value) => setSpecValues((prev) => ({ ...prev, [key]: value }))}
                />

                {/* Upload reference sheet image for Artist (or preview existing image) */}
                {(isArtist || referenceImageUrl) && (
                <div>
                  <div className='flex items-center justify-between mb-1'>
                    <label className='text-xs font-semibold text-studio-ink'>
                      {t('bible.addRevisionModal.moodboardLabel')}
                    </label>
                    <span className='text-xs text-studio-ink-faint font-normal'>
                      {isArtist
                        ? t('bible.addRevisionModal.forArtistHint')
                        : t('bible.addRevisionModal.artistUploadOnlyHint')}
                    </span>
                  </div>
                  <input
                    type='file'
                    ref={revFileInputRef}
                    accept='image/png,image/jpeg,image/webp'
                    className='hidden'
                    onChange={async (e) => {
                      if (e.target.files && e.target.files[0]) {
                        const uploadedUrl = await onUploadImage(e.target.files[0]);
                        if (uploadedUrl) setReferenceImageUrl(uploadedUrl);
                      }
                    }}
                  />
                  {referenceImageUrl ? (
                    <div className='p-2.5 bg-studio-paper-warm border border-studio-line-soft rounded-xl flex items-center justify-between gap-3'>
                      <div className='flex items-center gap-2.5 min-w-0'>
                        <div className='w-12 h-12 rounded-lg overflow-hidden border border-studio-line-soft bg-stone-900 shrink-0 relative'>
                          <AuthenticatedImage
                            src={referenceImageUrl}
                            alt={name || 'Reference Sheet'}
                            className='w-full h-full object-cover'
                          />
                        </div>
                        <div className='min-w-0'>
                          <span className='text-xs text-studio-ink-subtle block'>
                            {t(
                              'bible.addRevisionModal.artworkReadyLabel',
                              'Tệp hình ảnh đã sẵn sàng',
                            )}
                          </span>
                        </div>
                      </div>
                      <div className='flex items-center gap-1 shrink-0'>
                        <button
                          type='button'
                          onClick={() => revFileInputRef.current?.click()}
                          className='px-2 py-1 text-xs font-semibold rounded bg-studio-paper-pure border border-studio-line-soft hover:bg-studio-paper-warm text-studio-ink-muted'
                        >
                          {t('bible.addEntityModal.changeImage')}
                        </button>
                        <button
                          type='button'
                          onClick={() => setReferenceImageUrl('')}
                          className='p-1 text-red-600 hover:bg-red-50 rounded'
                          title={t('bible.addRevisionModal.removeImageBtn')}
                        >
                          <Trash2 className='w-3.5 h-3.5' />
                        </button>
                      </div>
                    </div>
                  ) : !isArtist ? (
                    <div className='p-3 rounded-xl border border-dashed border-studio-line-soft bg-studio-paper-warm text-center text-xs text-studio-ink-subtle flex items-center justify-center gap-2'>
                      <Lock className='w-3.5 h-3.5 text-studio-ink-faint' />
                      <span>{t('bible.addRevisionModal.artistUploadOnlyNotice')}</span>
                    </div>
                  ) : (
                    <button
                      type='button'
                      onClick={() => revFileInputRef.current?.click()}
                      disabled={uploadingRevImage}
                      className='w-full p-3 rounded-xl border border-dashed border-studio-line hover:border-studio-accent bg-studio-paper-warm text-center text-xs text-studio-ink-muted hover:text-studio-ink flex items-center justify-center gap-2 cursor-pointer transition-colors'
                    >
                      {uploadingRevImage ? (
                        <>
                          <Spinner size='sm' tone='brand' />
                          <span>{t('bible.addRevisionModal.uploadingImage')}</span>
                        </>
                      ) : (
                        <>
                          <Upload className='w-3.5 h-3.5 text-studio-accent' />
                          <span>
                            {t('bible.addRevisionModal.uploadModelSheetBtn', {
                              max: referenceLimit.maxMb,
                            })}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                )}
              </div>
            )}
          </div>
        </div>
      </Modal>
    );
  },
);
AddRevisionModal.displayName = 'AddRevisionModal';
