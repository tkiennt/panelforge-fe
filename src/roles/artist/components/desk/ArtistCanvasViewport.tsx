import React, { useRef, useState } from 'react';
import { CircleAlert, ImageUp, LayoutTemplate } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { ArtistLayoutToolbar } from './ArtistLayoutToolbar';
import { resolveCanvasPageFrame } from '../../lib/artistDeskHelpers';
import { Button, Spinner } from '@/shared/ui';

export interface PageSketch {
  /** Trống khi ảnh vừa chọn từ máy, chưa lưu. */
  id?: string;
  imageUrl: string;
  fileName: string;
  isVisible: boolean;
  /** Đã tách thành khung: canvas hiện kết quả tách thay cho ảnh gốc. */
  isSplit?: boolean;
}

interface ArtistCanvasViewportProps {
  pageKey: string;
  pageWidth?: number | null;
  pageHeight?: number | null;
  zoomScale: number;
  sketch: PageSketch | null;
  /** Có giá trị khi `sketch` là ảnh công đoạn trước (nền để vẽ tiếp), chưa phải ảnh công đoạn này. */
  referenceLabel?: string;
  hasPanels: boolean;
  /** TASK-430: true khi ít nhất một khung đã có ảnh. */
  hasPanelArtworks?: boolean;
  isLayoutSaved: boolean;
  hasPendingArtwork?: boolean;
  isDetectingPanels: boolean;
  isSavingLayout: boolean;
  readOnly?: boolean;
  isInkOrColorStage?: boolean;
  hideArtTools?: boolean;
  uploadMode?: 'page' | 'panel';
  onUploadModeChange?: (mode: 'page' | 'panel') => void;
  onCanvasClick: () => void;
  onUploadSketch: (file: File) => void;
  onSplitPanels: () => void;
  /** Ẩn ảnh cả trang vì các khung vừa tách đã hiện trên canvas. */
  showSplitResult?: boolean;
  onRecutPanels?: () => void;
  onOpenTemplates: () => void;
  panelCount?: number;
  /** Lần tách khung gần nhất của ảnh này thất bại. */
  splitFailed?: boolean;
  /** Cụm xem trang ở cuối thanh trên trang. */
  controls?: React.ReactNode;
  /** TASK-429: mở Inspector Drawer ở màn hình <1280px. */
  onOpenAiPageDrawer?: () => void;
  children?: React.ReactNode;
}

const CROP_MARKS = [
  'top-[1.8%] left-[1.8%] border-t border-l',
  'top-[1.8%] right-[1.8%] border-t border-r',
  'bottom-[1.8%] left-[1.8%] border-b border-l',
  'bottom-[1.8%] right-[1.8%] border-b border-r',
];

export const ArtistCanvasViewport: React.FC<ArtistCanvasViewportProps> = ({
  pageKey,
  pageWidth,
  pageHeight,
  zoomScale,
  sketch,
  referenceLabel,
  hasPanels,
  hasPanelArtworks = false,
  isLayoutSaved,
  hasPendingArtwork = false,
  isDetectingPanels,
  isSavingLayout,
  readOnly = false,
  isInkOrColorStage = false,
  hideArtTools = false,
  uploadMode = 'page',
  onUploadModeChange,
  onCanvasClick,
  onUploadSketch,
  onSplitPanels,
  showSplitResult = false,
  onRecutPanels,
  onOpenTemplates,
  panelCount,
  splitFailed = false,
  controls,
  onOpenAiPageDrawer,
  children,
}) => {
  const { t } = useTranslation('artist');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  // Trang đã có tranh thì phải qua nút trên thanh công cụ để được hỏi trước khi thay.
  const acceptDrop =
    !hideArtTools && uploadMode === 'page' && !readOnly && !(hasPanels && hasPanelArtworks);
  const pageFrame = resolveCanvasPageFrame(pageWidth, pageHeight);

  return (
    <main
      className='relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
      data-testid='artist-canvas-shell'
    >
      {hideArtTools && controls && (
        <div className='flex min-h-12 shrink-0 items-center border-b border-studio-line-soft bg-studio-paper-warm px-3 py-1.5'>
          {controls}
        </div>
      )}
      {!hideArtTools && (
        <ArtistLayoutToolbar
          hasSketch={Boolean(sketch)}
          isReferenceSketch={Boolean(referenceLabel)}
          hasPanels={hasPanels}
          hasPanelArtworks={hasPanelArtworks}
          isLayoutSaved={isLayoutSaved}
          hasPendingArtwork={hasPendingArtwork}
          isDetectingPanels={isDetectingPanels}
          isSavingLayout={isSavingLayout}
          readOnly={readOnly}
          isInkOrColorStage={isInkOrColorStage}
          uploadMode={uploadMode}
          onUploadModeChange={onUploadModeChange}
          onUploadSketch={onUploadSketch}
          onOpenTemplates={onOpenTemplates}
          onSplitPanels={onSplitPanels}
          onRecutPanels={onRecutPanels}
          panelCount={panelCount}
          originalFileName={
            sketch && !showSplitResult ? (referenceLabel ?? sketch.fileName) : undefined
          }
          controls={controls}
          splitFailed={splitFailed}
          onOpenAiPageDrawer={onOpenAiPageDrawer}
        />
      )}
      <div
        className={`flex min-h-0 flex-1 items-center justify-center bg-studio-zone p-2 sm:p-3 md:p-4 ${
          zoomScale > 1 ? 'overflow-auto' : 'overflow-hidden'
        }`}
        style={{ containerType: 'size' }}
        data-testid='artist-canvas-fit-area'
        onClick={onCanvasClick}
      >
        <div
          className='m-auto flex shrink-0 items-center justify-center transition-transform duration-200 ease-out'
          style={{
            transform: `scale(${zoomScale})`,
            transformOrigin: 'center center',
          }}
        >
          <div
            data-testid='artist-canvas-frame'
            data-aspect-ratio={pageFrame.aspectRatio}
            data-height-css={pageFrame.heightCss}
            className='relative flex max-h-[1132px] w-auto shrink-0 items-center justify-center'
            style={{
              aspectRatio: pageFrame.aspectRatio,
              height: pageFrame.heightCss,
            }}
          >
            <div
              key={pageKey}
              data-testid='artist-blank-sheet'
              className='pf-paper-light relative h-full w-full overflow-hidden rounded-[2px] border border-studio-line/80 bg-studio-paper-pure shadow-md'
            >
              <div
                className={`relative h-full w-full overflow-hidden bg-studio-paper-pure ${isDragging ? 'ring-2 ring-inset ring-studio-accent' : ''}`}
                data-testid='artist-canvas-surface'
                onDragEnter={(event) => {
                  if (!acceptDrop || !event.dataTransfer.types.includes('Files')) return;
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragOver={(event) => {
                  if (acceptDrop) event.preventDefault();
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget === event.target) setIsDragging(false);
                }}
                onDrop={(event) => {
                  setIsDragging(false);
                  if (!acceptDrop) return;
                  event.preventDefault();
                  const file = event.dataTransfer.files?.[0];
                  if (file) onUploadSketch(file);
                }}
              >
                <div
                  className='pointer-events-none absolute inset-[1.8%] z-10 border border-dashed border-studio-line/50'
                  title={t('canvasViewport.trimLineTitle')}
                />
                <div
                  className='pointer-events-none absolute inset-[2.8%] z-10 border border-dotted border-studio-line-soft/60'
                  title={t('canvasViewport.safeAreaTitle')}
                />
                {CROP_MARKS.map((position) => (
                  <div
                    key={position}
                    className={`pointer-events-none absolute z-10 h-3 w-3 border-stone-400/80 ${position}`}
                  />
                ))}
                {uploadMode === 'page' && sketch && (
                  <img
                    src={sketch.imageUrl}
                    alt={sketch.fileName}
                    width={pageFrame.widthPx}
                    height={pageFrame.heightPx}
                    className='pointer-events-none absolute inset-0 z-5 h-full w-full select-none object-contain transition-opacity duration-300'
                    style={{ opacity: sketch.isVisible && !showSplitResult ? 1 : 0 }}
                  />
                )}
                {uploadMode === 'page' && sketch && isInkOrColorStage && !hasPanels && (
                  <span className='absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-md bg-stone-900/85 px-3 py-1.5 text-xs font-semibold text-white'>
                    {t('canvasViewport.noPanelsTitle')}
                  </span>
                )}
                {isDetectingPanels && (
                  <div className='pointer-events-none absolute inset-0 z-35 flex items-center justify-center bg-studio-paper-pure/60'>
                    <div
                      role='status'
                      className='flex items-center gap-2 rounded-xl border border-studio-line-card bg-studio-paper-pure px-4 py-3 text-sm font-semibold text-studio-ink shadow-lg'
                    >
                      <Spinner size='sm' tone='brand' />
                      <span>{t('canvasViewport.detectingPanels')}</span>
                    </div>
                  </div>
                )}
                {splitFailed && !isDetectingPanels && !readOnly && (
                  <div className='absolute inset-0 z-35 flex items-center justify-center bg-studio-paper-pure/60 p-6'>
                    <div
                      role='alert'
                      data-testid='canvas-split-failed'
                      className='space-y-3 rounded-xl border border-studio-danger/30 bg-studio-paper-pure p-4 text-center shadow-lg'
                    >
                      <p className='flex items-center justify-center gap-2 text-sm font-semibold text-studio-danger'>
                        <CircleAlert className='size-4 shrink-0' aria-hidden='true' />
                        {t('canvasViewport.splitFailedTitle')}
                      </p>
                      <div className='flex flex-wrap justify-center gap-2'>
                        <Button size='sm' variant='primary' onClick={onSplitPanels}>
                          {t('canvasViewport.splitRetry')}
                        </Button>
                        {!isInkOrColorStage && (
                          <Button size='sm' variant='secondary' onClick={onOpenTemplates}>
                            {t('layoutToolbar.chooseTemplate')}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {acceptDrop && !sketch && (
                  <div
                    data-testid='canvas-drop-zone'
                    className={`absolute flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                      isDragging
                        ? 'border-studio-accent bg-studio-accent-soft'
                        : 'border-studio-line bg-studio-paper-warm'
                    } ${hasPanels ? 'inset-x-[14%] top-1/2 z-30 -translate-y-1/2' : 'inset-[8%] z-20'}`}
                  >
                    <span className='mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-studio-accent-soft text-studio-accent-text'>
                      <ImageUp className='h-6 w-6' aria-hidden='true' />
                    </span>
                    <p className='text-base font-bold text-studio-ink'>
                      {t('canvasViewport.dropPageTitle')}
                    </p>
                    <p className='mt-1 text-sm text-studio-ink-muted'>
                      {t('canvasViewport.dropHint')}
                    </p>
                    <p className='mt-1 text-xs text-studio-ink-subtle'>
                      {t('canvasViewport.dropFormats')}
                    </p>
                    <Button
                      variant='primary'
                      className='mt-4'
                      data-testid='canvas-drop-page-upload-btn'
                      onClick={(event) => {
                        event.stopPropagation();
                        inputRef.current?.click();
                      }}
                    >
                      {t('layoutToolbar.uploadPageImage')}
                    </Button>
                    {!hasPanels && !isInkOrColorStage && (
                      <Button
                        size='sm'
                        variant='ghost'
                        className='mt-2'
                        data-testid='canvas-drop-open-templates'
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenTemplates();
                        }}
                      >
                        {t('canvasViewport.useTemplate')}
                      </Button>
                    )}
                  </div>
                )}
                {uploadMode === 'panel' && !hasPanels && (
                  <div className='absolute inset-[8%] z-20 flex flex-col items-center justify-center rounded-xl border border-studio-line-soft bg-studio-paper-warm p-6 text-center'>
                    <span className='mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-studio-hover text-studio-ink-muted'>
                      <LayoutTemplate className='h-6 w-6' aria-hidden='true' />
                    </span>
                    <p className='text-sm font-bold text-studio-ink'>
                      {t('canvasViewport.noPanelsTitle')}
                    </p>
                    {!hideArtTools && !readOnly && !isInkOrColorStage && (
                      <Button
                        size='sm'
                        variant='secondary'
                        className='mt-3'
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenTemplates();
                        }}
                      >
                        {t('layoutToolbar.chooseTemplate')}
                      </Button>
                    )}
                  </div>
                )}
                {children}
              </div>
            </div>
          </div>
        </div>
      </div>
      <input
        ref={inputRef}
        type='file'
        accept='image/png,image/jpeg,image/webp'
        className='hidden'
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onUploadSketch(file);
          event.target.value = '';
        }}
      />
    </main>
  );
};
