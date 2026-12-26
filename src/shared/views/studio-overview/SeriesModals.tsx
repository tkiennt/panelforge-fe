import React, { useRef } from 'react';
import { X, Sparkles, Edit2, BookOpen, Check, Upload } from 'lucide-react';
import {
  AI_TRIES_MAX,
  AI_TRIES_MIN,
  DEFAULT_AI_TRIES_PER_PAGE_STAGE,
  parseAiTriesPerPageStage,
  SeriesDto,
  type AiImageLevel,
  type ReaderLayout,
  type SeriesColorMode,
} from '@/services/series.service';
import { AiImageSeriesSwitch } from '@/shared/features/ai-agents/AiImageSeriesSwitch';
import { AI_IMAGE_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';
import { SYSTEM_COVERS, type SystemImage } from '@/shared/utils/systemImages';
import { Button, Modal, Spinner } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

export interface CoverPickerModalProps {
  series: { id: string; title: string } | null;
  savingCoverId: string | null;
  onClose: () => void;
  onPickSystemCover: (img: SystemImage) => void;
  /** Ảnh từ máy người dùng; khi đang lưu, savingCoverId = UPLOAD_COVER_ID. */
  onUploadCover: (file: File) => void;
}

export const UPLOAD_COVER_ID = 'upload';

export const CoverPickerModal: React.FC<CoverPickerModalProps> = ({
  series,
  savingCoverId,
  onClose,
  onPickSystemCover,
  onUploadCover,
}) => {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  if (!series) return null;

  return (
    <Modal
      className='rounded-none border border-studio-ink max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10 [&_button]:rounded-none [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-studio-focus-ring'
      isOpen={Boolean(series)}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='lg'
      title={t('workspace.seriesModals.coverTitleFor', { title: series.title })}
      data-testid='system-cover-picker'
      dismissible={!savingCoverId}
    >
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center gap-3'>
          {/* Khớp định dạng SetSeriesCoverCommand nhận (PNG/JPEG/WebP); dung lượng do BE kiểm theo upload-limits. */}
          <input
            ref={fileRef}
            type='file'
            accept='image/png,image/jpeg,image/webp'
            aria-label={t('workspace.seriesModals.uploadCover')}
            className='hidden'
            data-testid='series-cover-upload-input'
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onUploadCover(file);
            }}
          />
          <Button
            variant='primary'
            disabled={Boolean(savingCoverId)}
            loading={savingCoverId === UPLOAD_COVER_ID}
            leadingIcon={<Upload aria-hidden='true' />}
            onClick={() => fileRef.current?.click()}
          >
            {t('workspace.seriesModals.uploadCover')}
          </Button>
          <span className='text-xs text-studio-ink-muted'>
            {t('workspace.seriesModals.uploadCoverHint')}
          </span>
        </div>
        <div className='grid grid-cols-2 sm:grid-cols-4 gap-3'>
          {SYSTEM_COVERS.map((img) => (
            <button
              key={img.id}
              type='button'
              data-testid={`system-cover-${img.id}`}
              onClick={() => onPickSystemCover(img)}
              disabled={Boolean(savingCoverId)}
              className='relative p-1.5 rounded-none border border-studio-line hover:border-studio-accent bg-studio-paper-pure flex flex-col items-center gap-1.5 cursor-pointer disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-studio-accent'
            >
              <img
                src={img.url}
                alt={img.name}
                className='w-full aspect-[366/594] object-cover rounded-none'
              />
              <span className='text-xs font-semibold text-studio-ink-muted'>
                {savingCoverId === img.id ? t('workspace.seriesModals.savingEllipsis') : img.name}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
};

interface SeriesColorModeFieldProps {
  idPrefix: string;
  colorMode: SeriesColorMode;
  onColorModeChange: (v: SeriesColorMode) => void;
  colorFirstPageCount: number;
  onColorFirstPageCountChange: (v: number) => void;
  hint?: string;
}

/** Q46 / TASK-36: kiểu màu dùng chung cho modal tạo và sửa Series. */
const SeriesColorModeField: React.FC<SeriesColorModeFieldProps> = ({
  idPrefix,
  colorMode,
  onColorModeChange,
  colorFirstPageCount,
  onColorFirstPageCountChange,
  hint,
}) => {
  const { t } = useTranslation();
  const countId = `${idPrefix}-color-first-page-count`;
  return (
    <div className='flex flex-col gap-1.5'>
      <label className='font-semibold text-studio-ink-muted'>
        {t('workspace.seriesModals.colorLabel')}
      </label>
      <div className='grid sm:grid-cols-3 gap-2'>
        {(
          [
            {
              value: 'Monochrome',
              label: t('workspace.seriesModals.colorMonochrome'),
              description: t('workspace.seriesModals.colorMonochromeDesc'),
            },
            {
              value: 'FullColor',
              label: t('workspace.seriesModals.colorFull'),
              description: t('workspace.seriesModals.colorFullDesc'),
            },
            {
              value: 'ColorFirstPages',
              label: t('workspace.seriesModals.colorFirstPages'),
              description: t('workspace.seriesModals.colorFirstPagesDesc', {
                count: colorFirstPageCount,
              }),
            },
          ] as const
        ).map((option) => (
          <label
            key={option.value}
            className={`border rounded-none p-3 flex flex-col gap-1 cursor-pointer transition-all ${
              colorMode === option.value
                ? 'border-studio-accent bg-studio-accent-soft/50'
                : 'border-studio-line-soft hover:bg-studio-hover'
            }`}
          >
            <div className='flex items-center justify-between gap-2'>
              <span className='font-semibold text-studio-ink'>{option.label}</span>
              <input
                type='radio'
                name={`${idPrefix}-color-mode`}
                value={option.value}
                checked={colorMode === option.value}
                onChange={() => onColorModeChange(option.value)}
                className='accent-studio-accent'
              />
            </div>
            <span className='text-xs text-studio-ink-subtle'>{option.description}</span>
          </label>
        ))}
      </div>
      {colorMode === 'ColorFirstPages' && (
        <div className='flex flex-col gap-1 mt-1'>
          <label htmlFor={countId} className='font-semibold text-studio-ink-muted'>
            {t('workspace.seriesModals.colorFirstPageCountLabel')}
          </label>
          <input
            id={countId}
            type='number'
            min={1}
            max={100}
            required
            value={colorFirstPageCount}
            onChange={(e) => onColorFirstPageCountChange(Number(e.target.value))}
            className='w-full bg-studio-paper-pure border border-studio-line-soft rounded-none px-3 py-2 text-studio-ink text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-accent font-medium'
          />
        </div>
      )}
      {hint && <p className='text-xs text-studio-ink-subtle'>{hint}</p>}
    </div>
  );
};

/** Hướng sản xuất (RTL/LTR) và kiểu hiển thị (lật trang/cuộn dọc) là hai lựa chọn riêng. */
const SeriesDirectionLayoutFields: React.FC<{
  idPrefix: string;
  direction: number;
  onDirectionChange: (v: number) => void;
  readerLayout: ReaderLayout;
  onReaderLayoutChange: (v: ReaderLayout) => void;
  /** Series đã có chương: BE từ chối đổi hướng đọc. */
  directionLocked?: boolean;
}> = ({
  idPrefix,
  direction,
  onDirectionChange,
  readerLayout,
  onReaderLayoutChange,
  directionLocked = false,
}) => {
  const { t } = useTranslation();
  return (
    <>
      <div>
        <label
          htmlFor={`${idPrefix}-direction`}
          className='block font-semibold text-studio-ink mb-1'
        >
          {t('workspace.seriesModals.directionLabel')}
        </label>
        <select
          id={`${idPrefix}-direction`}
          value={direction}
          onChange={(e) => onDirectionChange(parseInt(e.target.value, 10))}
          disabled={directionLocked}
          aria-describedby={directionLocked ? `${idPrefix}-direction-locked` : undefined}
          className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
        >
          <option value={0}>{t('workspace.seriesModals.dirRtl')}</option>
          <option value={1}>{t('workspace.seriesModals.dirLtr')}</option>
        </select>
        {directionLocked && (
          <p id={`${idPrefix}-direction-locked`} className='mt-1 text-xs text-studio-ink-muted'>
            {t('workspace.seriesModals.directionLockedHint')}
          </p>
        )}
      </div>
      <div>
        <label
          htmlFor={`${idPrefix}-reader-layout`}
          className='block font-semibold text-studio-ink mb-1'
        >
          {t('workspace.seriesModals.readerLayoutLabel')}
        </label>
        <select
          id={`${idPrefix}-reader-layout`}
          value={readerLayout}
          onChange={(e) => onReaderLayoutChange(e.target.value as ReaderLayout)}
          className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
        >
          <option value='Paged'>{t('workspace.seriesModals.layoutPaged')}</option>
          <option value='VerticalScroll'>{t('workspace.seriesModals.layoutVerticalScroll')}</option>
        </select>
      </div>
    </>
  );
};

export interface CreateSeriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  title: string;
  onTitleChange: (v: string) => void;
  format: string;
  onFormatChange: (v: string) => void;
  direction?: number;
  onDirectionChange: (v: number) => void;
  readerLayout?: ReaderLayout;
  /** Không truyền thì ẩn hai ô hướng đọc / kiểu hiển thị; chọn định dạng vẫn đặt sẵn cả hai. */
  onReaderLayoutChange?: (v: ReaderLayout) => void;
  colorMode: SeriesColorMode;
  onColorModeChange: (v: SeriesColorMode) => void;
  colorFirstPageCount: number;
  onColorFirstPageCountChange: (v: number) => void;
  genre: string;
  onGenreChange: (v: string) => void;
  synopsis: string;
  onSynopsisChange: (v: string) => void;
  /** Q45 / TASK-445: bật AI sinh ảnh ngay khi tạo Series; không truyền onAiImageEnabledChange thì ẩn. */
  aiImageEnabled?: boolean;
  onAiImageEnabledChange?: (v: boolean) => void;
  creating: boolean;
}

export const CreateSeriesModal: React.FC<CreateSeriesModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  title,
  onTitleChange,
  format,
  onFormatChange,
  direction = 0,
  onDirectionChange,
  readerLayout = 'Paged',
  onReaderLayoutChange,
  colorMode,
  onColorModeChange,
  colorFirstPageCount,
  onColorFirstPageCountChange,
  genre,
  onGenreChange,
  synopsis,
  onSynopsisChange,
  aiImageEnabled = false,
  onAiImageEnabledChange,
  creating,
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  return (
    <Modal
      className='rounded-none border border-studio-ink max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10 [&_button]:rounded-none [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-studio-focus-ring'
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='lg'
      title={t('workspace.seriesModals.createTitle')}
    >
      <div className='flex flex-col text-xs'>
        <form onSubmit={onSubmit} className='flex flex-col gap-4 text-xs'>
          <div className='flex flex-col gap-3.5'>
            <h4 className='font-semibold text-studio-ink pb-1 border-b border-studio-line-soft text-sm'>
              {t('workspace.seriesModals.sectionPubInfo')}
            </h4>

            {/* Title */}
            <div className='flex flex-col gap-1'>
              <label htmlFor='series-new-title' className='font-semibold text-studio-ink-muted'>
                {t('workspace.seriesModals.seriesNameLabel')}
              </label>
              <input
                id='series-new-title'
                type='text'
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder={t('workspace.seriesModals.seriesNamePlaceholder')}
                className='w-full bg-studio-paper-pure border border-studio-line-soft rounded-none px-3 py-2 text-studio-ink text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-accent font-medium'
                required
              />
            </div>

            {/* Genre */}
            <div className='flex flex-col gap-1'>
              <label htmlFor='series-new-genre' className='font-semibold text-studio-ink-muted'>
                {t('workspace.seriesModals.genreLabel')}
              </label>
              <input
                id='series-new-genre'
                type='text'
                value={genre}
                onChange={(e) => onGenreChange(e.target.value)}
                placeholder={t('workspace.seriesModals.genrePlaceholder')}
                className='w-full bg-studio-paper-pure border border-studio-line-soft rounded-none px-3 py-2 text-studio-ink text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-accent'
                required
              />
            </div>

            {/* Format Radio Cards */}
            <div className='flex flex-col gap-1.5'>
              <label className='font-semibold text-studio-ink-muted'>
                {t('workspace.seriesModals.formatLabel')}
              </label>
              <div className='grid grid-cols-2 gap-2'>
                <label
                  className={`border rounded-none p-3 flex flex-col gap-1 cursor-pointer transition-all ${
                    format === 'MANGA'
                      ? 'border-studio-accent bg-studio-accent-soft/50'
                      : 'border-studio-line-soft hover:bg-studio-hover'
                  }`}
                >
                  <div className='flex items-center justify-between'>
                    <span className='font-semibold text-studio-ink'>
                      {t('workspace.seriesModals.formatMangaB5')}
                    </span>
                    <input
                      type='radio'
                      name='format_choice'
                      value='MANGA'
                      checked={format === 'MANGA'}
                      onChange={() => {
                        onFormatChange('MANGA');
                        // BE ReadingDirection: 0 = RightToLeft, 1 = LeftToRight
                        onDirectionChange(0);
                        onReaderLayoutChange?.('Paged');
                        onColorModeChange('Monochrome');
                      }}
                      className='accent-studio-accent'
                    />
                  </div>
                  <span className='text-xs text-studio-ink-subtle'>
                    {t('workspace.seriesModals.mangaDesc')}
                  </span>
                </label>

                <label
                  className={`border rounded-none p-3 flex flex-col gap-1 cursor-pointer transition-all ${
                    format === 'WEBTOON'
                      ? 'border-studio-accent bg-studio-accent-soft/50'
                      : 'border-studio-line-soft hover:bg-studio-hover'
                  }`}
                >
                  <div className='flex items-center justify-between'>
                    <span className='font-semibold text-studio-ink'>
                      {t('workspace.seriesModals.formatWebtoon')}
                    </span>
                    <input
                      type='radio'
                      name='format_choice'
                      value='WEBTOON'
                      checked={format === 'WEBTOON'}
                      onChange={() => {
                        onFormatChange('WEBTOON');
                        onDirectionChange(1);
                        onReaderLayoutChange?.('VerticalScroll');
                        onColorModeChange('FullColor');
                      }}
                      className='accent-studio-accent'
                    />
                  </div>
                  <span className='text-xs text-studio-ink-subtle'>
                    {t('workspace.seriesModals.webtoonDesc')}
                  </span>
                </label>
              </div>
            </div>

            {onReaderLayoutChange && (
              <div className='grid sm:grid-cols-2 gap-3'>
                <SeriesDirectionLayoutFields
                  idPrefix='create-series'
                  direction={direction}
                  onDirectionChange={onDirectionChange}
                  readerLayout={readerLayout}
                  onReaderLayoutChange={onReaderLayoutChange}
                />
              </div>
            )}

            <SeriesColorModeField
              idPrefix='create-series'
              colorMode={colorMode}
              onColorModeChange={onColorModeChange}
              colorFirstPageCount={colorFirstPageCount}
              onColorFirstPageCountChange={onColorFirstPageCountChange}
            />

            {/* Synopsis */}
            <div className='flex flex-col gap-1'>
              <label htmlFor='series-new-synopsis' className='font-semibold text-studio-ink-muted'>
                {t('workspace.seriesModals.synopsisLabel')}
              </label>
              <textarea
                id='series-new-synopsis'
                rows={2}
                value={synopsis}
                onChange={(e) => onSynopsisChange(e.target.value)}
                placeholder={t('workspace.seriesModals.synopsisPlaceholder')}
                className='w-full bg-studio-paper-pure border border-studio-line-soft rounded-none px-3 py-2 text-studio-ink text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-accent resize-none'
              />
            </div>

            {AI_IMAGE_UI_ENABLED && onAiImageEnabledChange && (
              <AiImageSeriesSwitch
                checked={aiImageEnabled}
                onChange={onAiImageEnabledChange}
                testId='create-series-ai-image-switch'
              />
            )}
          </div>

          <div className='pt-3 border-t border-studio-line-soft flex items-center justify-end gap-2.5'>
            <button
              type='button'
              onClick={onClose}
              className='px-4 py-2 rounded-none border border-studio-line-soft bg-studio-paper-pure font-medium text-studio-ink-muted hover:bg-studio-hover cursor-pointer transition-colors'
            >
              {t('workspace.seriesModals.cancelBtn')}
            </button>
            <button
              type='submit'
              disabled={creating}
              className='px-5 py-2 rounded-none bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors'
            >
              {creating ? (
                <>
                  <Spinner size='sm' className='text-current' />
                  <span>{t('workspace.seriesModals.creatingBtn')}</span>
                </>
              ) : (
                <>
                  <Check className='w-4 h-4 stroke-[2.5]' />
                  <span>{t('workspace.seriesModals.submitCreateBtn')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};

export interface EditSeriesModalProps {
  series: SeriesDto | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  title: string;
  onTitleChange: (v: string) => void;
  synopsis: string;
  onSynopsisChange: (v: string) => void;
  storyArc: string;
  onStoryArcChange: (v: string) => void;
  genre: string;
  onGenreChange: (v: string) => void;
  format: string;
  onFormatChange: (v: string) => void;
  direction: number;
  onDirectionChange: (v: number) => void;
  /** BE quyết định: Series đã có chương; Series nhập từ Writer thì khi có chương vào sản xuất. */
  directionLocked?: boolean;
  readerLayout?: ReaderLayout;
  onReaderLayoutChange?: (v: ReaderLayout) => void;
  schedule: string;
  onScheduleChange: (v: string) => void;
  isCompleted: boolean;
  onCompletedChange: (v: boolean) => void;
  /** TASK-36: kiểu màu; không truyền onColorModeChange thì ẩn phần chọn màu. */
  colorMode?: SeriesColorMode;
  onColorModeChange?: (v: SeriesColorMode) => void;
  colorFirstPageCount?: number;
  onColorFirstPageCountChange?: (v: number) => void;
  /** Plan 28 AIU-11: công tắc AI của Series; không truyền onAiEnabledChange thì ẩn (chỉ Producer đổi được). */
  aiEnabled?: boolean;
  onAiEnabledChange?: (v: boolean) => void;
  /** Q45 / TASK-445: công tắc AI sinh ảnh của Series; không truyền onAiImageLevelChange thì ẩn (chỉ Producer đổi được). */
  aiImageLevel?: AiImageLevel;
  onAiImageLevelChange?: (v: AiImageLevel) => void;
  /** Giới hạn lượt AI vẽ cho mỗi trang ở mỗi công đoạn (chuỗi để cho phép xoá trống khi đang gõ); không truyền onAiTriesPerPageStageChange thì ẩn. */
  aiTriesPerPageStage?: string;
  onAiTriesPerPageStageChange?: (v: string) => void;
  updating: boolean;
}

export const EditSeriesModal: React.FC<EditSeriesModalProps> = ({
  series,
  onClose,
  onSubmit,
  title,
  onTitleChange,
  synopsis,
  onSynopsisChange,
  storyArc,
  onStoryArcChange,
  genre,
  onGenreChange,
  format,
  onFormatChange,
  direction,
  onDirectionChange,
  directionLocked = false,
  readerLayout = 'Paged',
  onReaderLayoutChange = () => {},
  schedule,
  onScheduleChange,
  isCompleted,
  onCompletedChange,
  colorMode,
  onColorModeChange,
  colorFirstPageCount = 4,
  onColorFirstPageCountChange,
  aiEnabled = true,
  onAiEnabledChange,
  aiImageLevel = 'Off',
  onAiImageLevelChange,
  aiTriesPerPageStage = String(DEFAULT_AI_TRIES_PER_PAGE_STAGE),
  onAiTriesPerPageStageChange,
  updating,
}) => {
  const { t } = useTranslation();
  if (!series) return null;

  const showAiTriesField =
    AI_IMAGE_UI_ENABLED &&
    Boolean(onAiImageLevelChange) &&
    Boolean(onAiTriesPerPageStageChange) &&
    aiImageLevel === 'DraftPerStep';
  const aiTriesInvalid = showAiTriesField && parseAiTriesPerPageStage(aiTriesPerPageStage) === null;

  const handleFormSubmit = (event: React.FormEvent) => {
    if (aiTriesInvalid) {
      event.preventDefault();
      return;
    }
    onSubmit(event);
  };

  return (
    <Modal
      className='rounded-none border border-studio-ink max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10 [&_button]:rounded-none [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-studio-focus-ring'
      isOpen={Boolean(series)}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='lg'
      title={t('workspace.seriesModals.editTitle')}
      footer={
        <>
          <button
            type='button'
            onClick={onClose}
            className='px-3 py-1.5 rounded-none text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper'
          >
            {t('common.actions.cancel')}
          </button>
          <button
            type='submit'
            form='edit-series-form'
            disabled={updating || !title.trim() || aiTriesInvalid}
            className='px-4 py-1.5 rounded-none bg-studio-accent hover:bg-studio-accent-hover text-xs text-studio-accent-ink font-semibold disabled:opacity-50'
          >
            {updating ? t('common.actions.saving') : t('workspace.seriesModals.saveChangesBtn')}
          </button>
        </>
      }
    >
      <div className='space-y-4'>
        <form id='edit-series-form' onSubmit={handleFormSubmit} className='space-y-3.5 text-xs'>
          <div>
            <label htmlFor='series-edit-title' className='block font-semibold text-studio-ink mb-1'>
              {t('workspace.seriesModals.editNameLabel')}
            </label>
            <input
              id='series-edit-title'
              type='text'
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
              required
            />
          </div>

          <div>
            <label
              htmlFor='series-edit-synopsis'
              className='block font-semibold text-studio-ink mb-1'
            >
              {t('workspace.seriesModals.synopsisLabel')}
            </label>
            <textarea
              id='series-edit-synopsis'
              rows={2}
              value={synopsis}
              onChange={(e) => onSynopsisChange(e.target.value)}
              placeholder={t('workspace.seriesModals.editSynopsisPlaceholder')}
              className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
            />
          </div>

          <div>
            <div className='flex items-center justify-between mb-1'>
              <label htmlFor='series-edit-arc' className='block font-semibold text-studio-ink'>
                {t('workspace.seriesModals.storyArcLabel')}
              </label>
              <span className='text-xs text-studio-ink-subtle font-mono'>
                {t('workspace.seriesModals.aiWriterInput')}
              </span>
            </div>
            <textarea
              id='series-edit-arc'
              rows={3}
              value={storyArc}
              onChange={(e) => onStoryArcChange(e.target.value)}
              placeholder={t('workspace.seriesModals.storyArcPlaceholder')}
              className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
            />
          </div>

          <div className='grid sm:grid-cols-2 gap-3'>
            <div>
              <label
                htmlFor='series-edit-genre'
                className='block font-semibold text-studio-ink mb-1'
              >
                {t('workspace.seriesModals.editGenreLabel')}
              </label>
              <select
                id='series-edit-genre'
                value={genre}
                onChange={(e) => onGenreChange(e.target.value)}
                className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
              >
                {!genre && <option value=''>{t('workspace.seriesModals.genreUnset')}</option>}
                <option value='Action / Sci-Fi'>{t('workspace.seriesModals.genreAction')}</option>
                <option value='Fantasy / Isekai'>{t('workspace.seriesModals.genreFantasy')}</option>
                <option value='Mystery / Detective'>
                  {t('workspace.seriesModals.genreMystery')}
                </option>
                <option value='Horror / Supernatural'>
                  {t('workspace.seriesModals.genreHorror')}
                </option>
                <option value='Slice of Life / Drama'>
                  {t('workspace.seriesModals.genreSliceOfLife')}
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor='series-edit-format'
                className='block font-semibold text-studio-ink mb-1'
              >
                {t('workspace.seriesModals.editFormatLabel')}
              </label>
              <select
                id='series-edit-format'
                value={format}
                onChange={(e) => onFormatChange(e.target.value)}
                className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
              >
                <option value='Manga (B&W Standard)'>
                  {t('workspace.seriesModals.editFormatManga')}
                </option>
                <option value='Webtoon (Vertical Scroll)'>
                  {t('workspace.seriesModals.editFormatWebtoon')}
                </option>
                <option value='Comic (Color Format)'>
                  {t('workspace.seriesModals.editFormatComic')}
                </option>
              </select>
            </div>
          </div>

          <div className='grid sm:grid-cols-2 gap-3'>
            <SeriesDirectionLayoutFields
              idPrefix='edit-series'
              direction={direction}
              onDirectionChange={onDirectionChange}
              directionLocked={directionLocked}
              readerLayout={readerLayout}
              onReaderLayoutChange={onReaderLayoutChange}
            />

            <div>
              <label
                htmlFor='series-edit-schedule'
                className='block font-semibold text-studio-ink mb-1'
              >
                {t('workspace.seriesModals.scheduleLabel')}
              </label>
              <input
                id='series-edit-schedule'
                type='text'
                value={schedule}
                onChange={(e) => onScheduleChange(e.target.value)}
                placeholder={t('workspace.seriesModals.schedulePlaceholder')}
                className='w-full px-3 py-2 bg-studio-hover border border-studio-line-soft rounded-none focus:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent/35 focus:border-studio-accent'
              />
            </div>

            <label className='flex min-h-10 items-center gap-2 font-semibold text-studio-ink cursor-pointer'>
              <input
                type='checkbox'
                checked={isCompleted}
                onChange={(e) => onCompletedChange(e.target.checked)}
                className='w-4 h-4 accent-studio-accent'
                data-testid='edit-series-completed'
              />
              {t('workspace.seriesModals.completedLabel')}
            </label>
          </div>

          {colorMode && onColorModeChange && onColorFirstPageCountChange && (
            <SeriesColorModeField
              idPrefix='edit-series'
              colorMode={colorMode}
              onColorModeChange={onColorModeChange}
              colorFirstPageCount={colorFirstPageCount}
              onColorFirstPageCountChange={onColorFirstPageCountChange}
              hint={t('workspace.seriesModals.colorEditHint')}
            />
          )}

          {onAiEnabledChange && (
            <div className='space-y-1'>
              <label className='flex min-h-10 items-center gap-2 font-semibold text-studio-ink cursor-pointer'>
                <input
                  type='checkbox'
                  checked={aiEnabled}
                  onChange={(e) => onAiEnabledChange(e.target.checked)}
                  className='w-4 h-4 accent-studio-accent'
                  aria-describedby='edit-series-ai-enabled-hint'
                  data-testid='edit-series-ai-enabled'
                />
                {t('workspace.seriesModals.aiEnabledLabel')}
              </label>
              <p id='edit-series-ai-enabled-hint' className='text-xs text-studio-ink-subtle'>
                {t('workspace.seriesModals.aiEnabledHint')}
              </p>
            </div>
          )}

          {AI_IMAGE_UI_ENABLED && onAiImageLevelChange && (
            <div className='space-y-1.5'>
              <AiImageSeriesSwitch
                checked={aiImageLevel === 'DraftPerStep'}
                onChange={(next) => onAiImageLevelChange(next ? 'DraftPerStep' : 'Off')}
                adminDisabled={series.aiImageDisabledByAdmin === true}
                testId='edit-series-ai-image-switch'
              />
              {aiImageLevel === 'SuggestOnly' && (
                <p data-testid='edit-series-ai-legacy-suggest' className='text-xs text-studio-ink'>
                  {t('features.aiStudio.switch.legacySuggest')}
                </p>
              )}
              {showAiTriesField && onAiTriesPerPageStageChange && (
                <div className='flex flex-col gap-1 mt-1'>
                  <label
                    htmlFor='edit-series-ai-tries-per-page-stage'
                    className='font-semibold text-studio-ink-muted'
                  >
                    {t('workspace.seriesModals.aiTriesPerPageStageLabel')}
                  </label>
                  <input
                    id='edit-series-ai-tries-per-page-stage'
                    data-testid='edit-series-ai-tries'
                    type='number'
                    inputMode='numeric'
                    min={AI_TRIES_MIN}
                    max={AI_TRIES_MAX}
                    step={1}
                    required
                    value={aiTriesPerPageStage}
                    onChange={(e) => onAiTriesPerPageStageChange(e.target.value)}
                    aria-invalid={aiTriesInvalid || undefined}
                    aria-describedby={
                      aiTriesInvalid
                        ? 'edit-series-ai-tries-hint edit-series-ai-tries-error'
                        : 'edit-series-ai-tries-hint'
                    }
                    className={`w-full bg-studio-paper-pure border rounded-none px-3 py-2 text-studio-ink text-xs focus:outline-none focus-visible:ring-2  font-medium ${
                      aiTriesInvalid
                        ? 'border-studio-danger focus-visible:ring-studio-danger focus:ring-1 focus:ring-studio-danger'
                        : 'border-studio-line-soft focus-visible:ring-studio-accent/35 focus:ring-1 focus:ring-studio-line-soft'
                    }`}
                  />
                  <p id='edit-series-ai-tries-hint' className='text-xs text-studio-ink-subtle'>
                    {t('workspace.seriesModals.aiTriesPerPageStageHint')}
                  </p>
                  {aiTriesInvalid && (
                    <p
                      id='edit-series-ai-tries-error'
                      role='alert'
                      data-testid='edit-series-ai-tries-error'
                      className='text-xs font-medium text-studio-danger'
                    >
                      {t('workspace.seriesModals.aiTriesPerPageStageError')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </Modal>
  );
};
