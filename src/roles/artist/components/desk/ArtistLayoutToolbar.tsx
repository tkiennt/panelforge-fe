import React, { useRef, useState } from 'react';
import { Crop, LayoutTemplate, Paintbrush, Scissors, Upload } from 'lucide-react';
import { features } from '@/config/features';
import { useTranslation } from '@/lib/i18n';
import { Button, ConfirmDialog, Spinner } from '@/shared/ui';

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
  /** Ảnh đang hiện là của công đoạn trước: mời tải ảnh mới, ẩn tách/cắt để không lưu nhầm ảnh cũ. */
  isReferenceSketch?: boolean;
  uploadMode?: 'page' | 'panel';
  onUploadModeChange?: (mode: 'page' | 'panel') => void;
  onUploadSketch: (file: File) => void;
  onOpenTemplates: () => void;
  onSplitPanels: () => void;
  onRecutPanels?: () => void;
  /** Số khung đang có trên trang. */
  panelCount?: number;
  /** Tên file ảnh cả trang đang mở, chỉ truyền khi canvas đang hiện ảnh gốc. */
  originalFileName?: string;
  /** Cụm xem trang (thoại, thu phóng, toàn màn hình) ở cuối thanh. */
  controls?: React.ReactNode;
  /** Hiện nút tách khung trong trình duyệt (XY-cut). Tắt thì nút OpenCV đảm nhận cả lần tách đầu. */
  browserSplitEnabled?: boolean;
  /** TASK-456.16: nút mở ngăn "AI vẽ trang" ở bàn Artist. */
  onOpenAiPageDrawer?: () => void;
}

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
  isReferenceSketch = false,
  uploadMode = 'page',
  onUploadModeChange,
  onUploadSketch,
  onOpenTemplates,
  onSplitPanels,
  onRecutPanels,
  panelCount = 0,
  originalFileName,
  controls,
  onOpenAiPageDrawer,
  browserSplitEnabled = features.browserPanelSplit,
}) => {
  const { t } = useTranslation('artist');
  const sketchInputRef = useRef<HTMLInputElement | null>(null);
  const [resplitConfirmOpen, setResplitConfirmOpen] = useState(false);
  const canSavePageResult = hasPanels && (!isLayoutSaved || hasPendingArtwork);
  const showServerSplit =
    Boolean(onRecutPanels) && (hasPanels || (!browserSplitEnabled && !isInkOrColorStage));

  const handleRequestUploadPage = (warnIfHasArtworks: boolean) => {
    if (warnIfHasArtworks && hasPanelArtworks) {
      setResplitConfirmOpen(true);
      return;
    }
    sketchInputRef.current?.click();
  };

  const uploadButton = (mode: 'upload' | 'replace' | 'resplit') => (
    <Button
      size='sm'
      variant='secondary'
      onClick={() => handleRequestUploadPage(mode === 'resplit')}
      data-testid='btn-upload-sketch-simple'
      leadingIcon={<Upload className='h-3.5 w-3.5 lg:max-xl:hidden' aria-hidden='true' />}
    >
      {t(
        mode === 'resplit'
          ? 'layoutToolbar.uploadFullPageResplit'
          : mode === 'replace'
            ? 'layoutToolbar.replacePageImage'
            : 'layoutToolbar.uploadPageImage',
      )}
    </Button>
  );

  return (
    <section
      aria-label={t('layoutToolbar.ariaLabel')}
      className='flex min-h-12 w-full shrink-0 flex-wrap items-center gap-1.5 max-lg:[&_button]:min-w-10 lg:max-xl:[&_button]:px-1 xl:max-2xl:[&_button]:px-2 lg:max-xl:gap-1 lg:max-xl:px-1 border-b border-studio-line-soft bg-studio-paper-pure px-2 py-1.5 [&_button]:rounded-none'
      title={originalFileName}
      data-testid='artist-layout-toolbar'
    >
      {!readOnly && (
        <div
          role='group'
          aria-label={t('layoutToolbar.uploadModeLabel')}
          className='inline-flex shrink-0 border border-studio-ink'
        >
          {(['page', 'panel'] as const).map((mode) => (
            <button
              key={mode}
              type='button'
              aria-pressed={uploadMode === mode}
              onClick={() => onUploadModeChange?.(mode)}
              data-testid={`upload-mode-${mode}`}
              className={`focus-ring cursor-pointer min-h-8 px-2 py-1 text-xs font-semibold transition-colors ${
                uploadMode === mode
                  ? 'bg-studio-ink text-studio-paper-pure'
                  : 'text-studio-ink-muted hover:text-studio-ink'
              }`}
            >
              {t(`layoutToolbar.uploadMode${mode === 'page' ? 'Page' : 'Panel'}`)}
            </button>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className='contents'>
          {uploadMode === 'page' && !hasSketch && hasPanels && uploadButton('resplit')}
          {uploadMode === 'page' &&
            hasSketch &&
            (isReferenceSketch ? uploadButton('upload') : uploadButton('replace'))}
          <div className='flex flex-wrap items-center gap-1 lg:max-xl:gap-0 empty:hidden'>
            {uploadMode === 'page' && hasSketch && (
              <>
                {browserSplitEnabled && canSavePageResult && !isInkOrColorStage && (
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={onSplitPanels}
                    disabled={isDetectingPanels || isSavingLayout}
                    leadingIcon={<Scissors className='h-3.5 w-3.5' aria-hidden='true' />}
                  >
                    {t('layoutToolbar.reExtractPanels')}
                  </Button>
                )}
                {browserSplitEnabled &&
                  !isReferenceSketch &&
                  !canSavePageResult &&
                  (!isInkOrColorStage || hasPanels) && (
                    <Button
                      size='sm'
                      variant='ghost'
                      onClick={onSplitPanels}
                      disabled={isDetectingPanels || isSavingLayout}
                      data-testid='btn-split-panels-simple'
                      title={t('layoutToolbar.extractPanels')}
                      leadingIcon={
                        isDetectingPanels ? (
                          <Spinner size='sm' tone='current' />
                        ) : (
                          <Scissors className='h-3.5 w-3.5' aria-hidden='true' />
                        )
                      }
                    >
                      <span className='max-xl:sr-only'>
                        {t(
                          isDetectingPanels
                            ? 'layoutToolbar.splittingPanels'
                            : 'layoutToolbar.extractPanels',
                        )}
                      </span>
                    </Button>
                  )}
                {showServerSplit && !isReferenceSketch && (
                  <Button
                    size='sm'
                    variant='ghost'
                    onClick={onRecutPanels}
                    disabled={isDetectingPanels || isSavingLayout}
                    data-testid='recut-panels-btn'
                    title={t(
                      hasPanels
                        ? 'layoutToolbar.recutPanelsTitle'
                        : 'layoutToolbar.serverSplitTitle',
                    )}
                    leadingIcon={
                      isDetectingPanels ? (
                        <Spinner size='sm' tone='current' label={t('common.loading')} />
                      ) : (
                        <Crop className='h-3.5 w-3.5' aria-hidden='true' />
                      )
                    }
                  >
                    <span className='max-xl:sr-only'>
                      {t(
                        isDetectingPanels
                          ? 'layoutToolbar.splittingPanels'
                          : hasPanels
                            ? 'layoutToolbar.recutPanels'
                            : 'layoutToolbar.extractPanels',
                      )}
                    </span>
                  </Button>
                )}
              </>
            )}

            {uploadMode === 'panel' && !isInkOrColorStage && !hasPanels && (
              <Button
                size='sm'
                variant='secondary'
                onClick={onOpenTemplates}
                data-testid='btn-open-templates-simple'
                leadingIcon={<LayoutTemplate className='h-3.5 w-3.5' aria-hidden='true' />}
              >
                {t('layoutToolbar.chooseTemplate')}
              </Button>
            )}
            {uploadMode === 'panel' && !isInkOrColorStage && hasPanels && (
              <>
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={onOpenTemplates}
                  data-testid='btn-open-templates-simple'
                  leadingIcon={<LayoutTemplate className='h-3.5 w-3.5' aria-hidden='true' />}
                >
                  {t('layoutToolbar.chooseTemplate')}
                </Button>
              </>
            )}
            {onOpenAiPageDrawer && (
              <Button
                size='sm'
                variant='ghost'
                onClick={onOpenAiPageDrawer}
                data-testid='artist-ai-page-open-btn'
                title={t('aiPage.openBtn')}
                leadingIcon={<Paintbrush className='h-3.5 w-3.5' aria-hidden='true' />}
              >
                <span className='max-xl:sr-only'>{t('aiPage.openBtn')}</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {uploadMode === 'page' && hasPanels && canSavePageResult && !readOnly ? (
        <p
          role='status'
          data-testid='artist-split-status'
          className='text-xs font-medium text-studio-accent-text'
        >
          {t(isInkOrColorStage ? 'layoutToolbar.cutUnsaved' : 'layoutToolbar.splitUnsaved', {
            count: panelCount,
          })}
        </p>
      ) : (
        originalFileName && (
          <p className='sr-only' title={originalFileName} data-testid='canvas-page-source'>
            {originalFileName}
          </p>
        )
      )}

      {controls}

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
