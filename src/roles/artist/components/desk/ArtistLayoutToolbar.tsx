import React, { useRef, useState } from 'react';
import { Crop, LayoutTemplate, Lock, Paintbrush, Scissors, Upload } from 'lucide-react';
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
  /** TASK-429: nút mở Inspector Drawer ở màn hình <1280px. */
  /** Lỗi tách đang hiện trên trang kèm nút Thử lại, nên nút tách ở đây lùi thành phụ. */
  splitFailed?: boolean;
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
  splitFailed = false,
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
      variant={mode === 'upload' ? 'primary' : 'secondary'}
      onClick={() => handleRequestUploadPage(mode === 'resplit')}
      data-testid='btn-upload-sketch-simple'
      leadingIcon={<Upload className='h-3.5 w-3.5' aria-hidden='true' />}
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
      className='flex min-h-12 w-full shrink-0 flex-wrap items-center gap-2 border-b border-studio-line-soft bg-studio-paper-warm px-3 py-1.5'
      data-testid='artist-layout-toolbar'
    >
      {readOnly ? (
        <span className='inline-flex items-center gap-1.5 text-xs font-semibold text-studio-ink-muted'>
          <Lock className='size-3.5' aria-hidden='true' />
          {t('layoutToolbar.readOnly')}
        </span>
      ) : (
        <div
          role='group'
          aria-label={t('layoutToolbar.uploadModeLabel')}
          className='inline-flex shrink-0 rounded-full border border-studio-line-soft bg-studio-track p-0.5'
        >
          {(['page', 'panel'] as const).map((mode) => (
            <button
              key={mode}
              type='button'
              aria-pressed={uploadMode === mode}
              onClick={() => onUploadModeChange?.(mode)}
              data-testid={`upload-mode-${mode}`}
              className={`focus-ring cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                uploadMode === mode
                  ? 'bg-studio-paper-pure text-studio-accent-text shadow-2xs'
                  : 'text-studio-ink-muted hover:text-studio-ink'
              }`}
            >
              {t(`layoutToolbar.uploadMode${mode === 'page' ? 'Page' : 'Panel'}`)}
            </button>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
          {uploadMode === 'page' && !hasSketch && hasPanels && uploadButton('resplit')}
          {uploadMode === 'page' && hasSketch && (
            <>
              {isReferenceSketch ? uploadButton('upload') : uploadButton('replace')}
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
                    variant={hasPanels || splitFailed ? 'secondary' : 'primary'}
                    onClick={onSplitPanels}
                    disabled={isDetectingPanels || isSavingLayout}
                    data-testid='btn-split-panels-simple'
                    leadingIcon={
                      isDetectingPanels ? (
                        <Spinner size='sm' tone='current' />
                      ) : (
                        <Scissors className='h-3.5 w-3.5' aria-hidden='true' />
                      )
                    }
                  >
                    {t(
                      isDetectingPanels
                        ? 'layoutToolbar.splittingPanels'
                        : 'layoutToolbar.extractPanels',
                    )}
                  </Button>
                )}
              {showServerSplit && !isReferenceSketch && (
                <Button
                  size='sm'
                  variant={hasPanels || splitFailed ? 'secondary' : 'primary'}
                  onClick={onRecutPanels}
                  disabled={isDetectingPanels || isSavingLayout}
                  data-testid='recut-panels-btn'
                  title={t(
                    hasPanels ? 'layoutToolbar.recutPanelsTitle' : 'layoutToolbar.serverSplitTitle',
                  )}
                  leadingIcon={
                    isDetectingPanels ? (
                      <Spinner size='sm' tone='current' label={t('common.loading')} />
                    ) : (
                      <Crop className='h-3.5 w-3.5' aria-hidden='true' />
                    )
                  }
                >
                  {t(
                    isDetectingPanels
                      ? 'layoutToolbar.splittingPanels'
                      : hasPanels
                        ? 'layoutToolbar.recutPanels'
                        : 'layoutToolbar.extractPanels',
                  )}
                </Button>
              )}
            </>
          )}

          {uploadMode === 'panel' && !isInkOrColorStage && !hasPanels && (
            <Button
              size='sm'
              variant='primary'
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
              variant='secondary'
              onClick={onOpenAiPageDrawer}
              data-testid='artist-ai-page-open-btn'
              leadingIcon={<Paintbrush className='h-3.5 w-3.5' aria-hidden='true' />}
            >
              {t('aiPage.openBtn')}
            </Button>
          )}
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
          <p
            className='max-w-56 min-w-0 flex-1 basis-0 truncate text-xs text-studio-ink-subtle'
            title={originalFileName}
            data-testid='canvas-page-source'
          >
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
