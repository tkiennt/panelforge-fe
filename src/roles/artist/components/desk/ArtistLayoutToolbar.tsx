import React, { useRef, useState } from 'react';
import { Check, LayoutTemplate, Loader2, PanelRightOpen, Scissors, Upload } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { ConfirmDialog } from '@/shared/ui';

interface ArtistLayoutToolbarProps {
  hasSketch: boolean;
  hasPanels: boolean;
  /** TASK-430: true khi ít nhất một khung trên trang đã có ảnh (cần cảnh báo trước khi cắt lại từ ảnh nguyên trang). */
  hasPanelArtworks?: boolean;
  isLayoutSaved: boolean;
  hasPendingArtwork?: boolean;
  isDetectingPanels: boolean;
  isSavingLayout: boolean;
  readOnly?: boolean;
  isInkOrColorStage?: boolean;
  uploadMode?: 'page' | 'panel';
  onUploadModeChange?: (mode: 'page' | 'panel') => void;
  onUploadSketch: (file: File) => void;
  onOpenTemplates: () => void;
  onSplitPanels: () => void;
  onSaveLayout: () => void;
  /** TASK-429: nút mở Inspector Drawer ở màn hình <1280px. */
  onOpenInspector?: () => void;
  inspectorLabel?: string;
}

const PRIMARY =
  'focus-ring inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#EA580C] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#C2410C] disabled:cursor-wait disabled:opacity-70';
const SECONDARY =
  'focus-ring inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50';

export const ArtistLayoutToolbar: React.FC<ArtistLayoutToolbarProps> = ({
  hasSketch,
  hasPanels,
  hasPanelArtworks = false,
  isLayoutSaved,
  hasPendingArtwork = false,
  isDetectingPanels,
  isSavingLayout,
  readOnly = false,
  isInkOrColorStage = false,
  uploadMode = 'page',
  onUploadModeChange,
  onUploadSketch,
  onOpenTemplates,
  onSplitPanels,
  onSaveLayout,
  onOpenInspector,
  inspectorLabel,
}) => {
  const { t } = useTranslation('artist');
  const sketchInputRef = useRef<HTMLInputElement | null>(null);
  const [resplitConfirmOpen, setResplitConfirmOpen] = useState(false);
  const canSavePageResult = hasPanels && (!isLayoutSaved || hasPendingArtwork);

  const handleRequestUploadPage = (warnIfHasArtworks: boolean) => {
    if (warnIfHasArtworks && hasPanelArtworks) {
      setResplitConfirmOpen(true);
      return;
    }
    sketchInputRef.current?.click();
  };

  const uploadButton = (primary: boolean, mode: 'upload' | 'replace' | 'resplit' = 'upload') => (
    <button
      type='button'
      onClick={() => handleRequestUploadPage(mode === 'resplit')}
      data-testid='btn-upload-sketch-simple'
      className={primary ? PRIMARY : SECONDARY}
    >
      <Upload className='h-3.5 w-3.5' aria-hidden='true' />
      {t(
        mode === 'resplit'
          ? 'layoutToolbar.uploadFullPageResplit'
          : mode === 'replace'
            ? 'layoutToolbar.replacePageImage'
            : 'layoutToolbar.uploadPageImage',
      )}
    </button>
  );

  return (
    <section
      aria-label={t('layoutToolbar.ariaLabel')}
      className='flex min-h-12 w-full shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white px-3 py-2'
      data-testid='artist-layout-toolbar'
    >
      {readOnly ? (
        <span className='rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-600'>
          {t('layoutToolbar.readOnly')}
        </span>
      ) : (
        <div
          role='group'
          aria-label={t('layoutToolbar.uploadModeLabel')}
          className='inline-flex shrink-0 rounded-lg border border-stone-200 bg-stone-100 p-0.5'
        >
          {(['page', 'panel'] as const).map((mode) => (
            <button
              key={mode}
              type='button'
              aria-pressed={uploadMode === mode}
              onClick={() => onUploadModeChange?.(mode)}
              data-testid={`upload-mode-${mode}`}
              className={`focus-ring rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                uploadMode === mode
                  ? 'bg-white text-stone-950 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              {t(`layoutToolbar.uploadMode${mode === 'page' ? 'Page' : 'Panel'}`)}
            </button>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className='flex min-w-0 flex-wrap items-center justify-end gap-1.5'>
          {uploadMode === 'page' &&
            !hasSketch &&
            (hasPanels ? uploadButton(false, 'resplit') : uploadButton(true, 'upload'))}
          {uploadMode === 'page' && hasSketch && (
            <>
              {uploadButton(false, 'replace')}
              {canSavePageResult && !isInkOrColorStage && (
                <button type='button' onClick={onSplitPanels} className={SECONDARY}>
                  <Scissors className='h-3.5 w-3.5' aria-hidden='true' />
                  {t('layoutToolbar.reExtractPanels')}
                </button>
              )}
              {!canSavePageResult && (!isInkOrColorStage || hasPanels) && (
                <button
                  type='button'
                  onClick={onSplitPanels}
                  disabled={isDetectingPanels}
                  data-testid='btn-split-panels-simple'
                  className={PRIMARY}
                >
                  {isDetectingPanels ? (
                    <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <Scissors className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  {t(
                    isDetectingPanels
                      ? 'layoutToolbar.splittingPanels'
                      : 'layoutToolbar.extractPanels',
                  )}
                </button>
              )}
              {canSavePageResult && (
                <button
                  type='button'
                  onClick={onSaveLayout}
                  disabled={isSavingLayout}
                  data-testid='canvas-btn-save-layout'
                  className={PRIMARY}
                >
                  {isSavingLayout ? (
                    <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <Check className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  {t(isInkOrColorStage ? 'layoutToolbar.saveImages' : 'layoutToolbar.saveLayout')}
                </button>
              )}
            </>
          )}

          {uploadMode === 'panel' && !isInkOrColorStage && !hasPanels && (
            <button
              type='button'
              onClick={onOpenTemplates}
              data-testid='btn-open-templates-simple'
              className={PRIMARY}
            >
              <LayoutTemplate className='h-3.5 w-3.5' aria-hidden='true' />
              {t('layoutToolbar.chooseTemplate')}
            </button>
          )}
          {uploadMode === 'panel' && !isInkOrColorStage && hasPanels && (
            <>
              <button
                type='button'
                onClick={onOpenTemplates}
                data-testid='btn-open-templates-simple'
                className={SECONDARY}
              >
                <LayoutTemplate className='h-3.5 w-3.5' aria-hidden='true' />
                {t('layoutToolbar.chooseTemplate')}
              </button>
              {!isLayoutSaved && (
                <button
                  type='button'
                  onClick={onSaveLayout}
                  disabled={isSavingLayout}
                  data-testid='canvas-btn-save-layout'
                  className={PRIMARY}
                >
                  {isSavingLayout ? (
                    <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <Check className='h-3.5 w-3.5' aria-hidden='true' />
                  )}
                  {t('layoutToolbar.saveLayout')}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {onOpenInspector && (
        <button
          type='button'
          data-testid='artist-inspector-drawer-toggle'
          onClick={onOpenInspector}
          className={`${SECONDARY} xl:hidden`}
        >
          <PanelRightOpen className='h-3.5 w-3.5 text-[#EA580C]' aria-hidden='true' />
          <span>{inspectorLabel || t('inspector.openDrawerBtn')}</span>
        </button>
      )}

      <input
        ref={sketchInputRef}
        type='file'
        accept='image/png,image/jpeg,image/webp'
        className='hidden'
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onUploadSketch(file);
          event.target.value = '';
        }}
      />

      <ConfirmDialog
        isOpen={resplitConfirmOpen}
        variant='danger'
        title={t('layoutToolbar.resplitConfirmTitle')}
        description={t('layoutToolbar.resplitConfirmDesc')}
        confirmLabel={t('layoutToolbar.resplitConfirmAction')}
        cancelLabel={t('layoutToolbar.resplitConfirmCancel')}
        closeLabel={t('layoutToolbar.resplitConfirmCancel')}
        onConfirm={() => {
          setResplitConfirmOpen(false);
          sketchInputRef.current?.click();
        }}
        onCancel={() => setResplitConfirmOpen(false)}
      />
    </section>
  );
};
