/* Lucian UX/UI Prompt #039 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/ */
import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import {
  Eye,
  EyeOff,
  User,
  Upload,
  CheckCircle2,
  BookmarkCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { BibleEntryDto } from '@/services/bible.service';
import { Spinner } from '@/shared/ui';

interface Props {
  onlyUploadButton?: boolean;
  // Storyboard Overlay
  storyboardOpacity: number;
  onStoryboardOpacityChange: (val: number) => void;
  showStoryboardOverlay: boolean;
  onToggleStoryboardOverlay: () => void;
  hasStoryboard: boolean;

  // Model Sheet Quick-Picker
  bibleEntries: BibleEntryDto[];
  selectedBibleEntryId: string | null;
  onSelectBibleEntry: (id: string | null) => void;

  // Two-Tone Sketch Palette / Display Filter
  sketchColor: 'blue' | 'graphite';
  onSketchColorChange: (color: 'blue' | 'graphite') => void;

  // Dedicated Artwork Upload Action & Status (Upload-focused Stage 1)
  onTriggerUpload?: () => void;
  hasPencilArtwork?: boolean;
  pencilArtworkVersion?: number | null;
  isUploading?: boolean;

  // Action Handoff
  onHandoffToInk: () => void;
  isSubmitting?: boolean;
}

export const PencilStageWorkspaceBar: React.FC<Props> = ({
  onlyUploadButton = false,
  storyboardOpacity,
  onStoryboardOpacityChange,
  showStoryboardOverlay,
  onToggleStoryboardOverlay,
  hasStoryboard,
  bibleEntries,
  selectedBibleEntryId,
  onSelectBibleEntry,
  sketchColor,
  onSketchColorChange,
  onTriggerUpload,
  hasPencilArtwork = false,
  pencilArtworkVersion,
  isUploading = false,
  onHandoffToInk,
  isSubmitting = false,
}) => {
  const { t } = useTranslation('artist');
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [refMenuOpen, setRefMenuOpen] = useState(false);

  return (
    <div
      data-testid='pencil-stage-workspace-bar'
      className='flex items-center gap-2 text-xs shrink-0 select-none'
    >
      {/* Badge định hướng gọn gàng */}
      <div
        data-testid='badge-pencil-upload-mode'
        className='sr-only'
        title={t('pencilBar.stageBadgeTitle')}
      >
        <span>{t('pencilBar.stageBadgeText')}</span>
      </div>

      {/* =========================================================================
          NÚT UPLOAD ẢNH NÉT CHÌ (CTA CHÍNH TRUNG TÂM CỦA PENCIL STAGE)
         ========================================================================= */}
      {onTriggerUpload && (
        <button
          type='button'
          data-testid='btn-upload-pencil-art'
          onClick={onTriggerUpload}
          disabled={isUploading}
          title={t('pencilBar.uploadTitle')}
          className={`h-7 px-3 flex items-center gap-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50 ${
            hasPencilArtwork
              ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300'
              : 'bg-amber-600 hover:bg-amber-700 text-white'
          }`}
        >
          {isUploading ? (
            <Spinner size='sm' tone='current' />
          ) : hasPencilArtwork ? (
            <CheckCircle2 className='w-3.5 h-3.5 text-amber-700' />
          ) : (
            <Upload className='w-3.5 h-3.5' />
          )}
          <span>
            {isUploading
              ? t('pencilBar.uploading')
              : hasPencilArtwork
                ? t('pencilBar.uploadNewVersion', { version: pencilArtworkVersion ?? 1 })
                : t('pencilBar.uploadPencilArt')}
          </span>
        </button>
      )}

      <div className={onlyUploadButton ? 'sr-only' : 'flex items-center gap-1.5'}>
        {/* =========================================================================
          REFERENCE TOOLS: STORYBOARD OVERLAY
         ========================================================================= */}
        <div className='flex items-center gap-1 bg-studio-paper-warm px-2 py-0.5 rounded-lg border border-studio-line text-xs h-7'>
          <button
            type='button'
            data-testid='btn-toggle-storyboard-overlay'
            onClick={onToggleStoryboardOverlay}
            disabled={!hasStoryboard}
            title={
              hasStoryboard ? t('pencilBar.toggleStoryboardTitle') : t('pencilBar.noStoryboard')
            }
            className={`flex items-center gap-1 font-semibold cursor-pointer ${
              showStoryboardOverlay && hasStoryboard
                ? 'text-orange-700 font-bold'
                : 'text-studio-ink-subtle hover:text-studio-ink'
            } ${!hasStoryboard ? 'opacity-40 cursor-not-allowed' : ''}`}
          >
            {showStoryboardOverlay && hasStoryboard ? (
              <Eye className='w-3 h-3 text-orange-600' />
            ) : (
              <EyeOff className='w-3 h-3' />
            )}
            <span className='hidden sm:inline'>{t('pencilBar.storyboardLabel')}</span>
          </button>

          <input
            type='range'
            data-testid='input-storyboard-opacity'
            min={0}
            max={100}
            value={storyboardOpacity}
            onChange={(e) => onStoryboardOpacityChange(Number(e.target.value))}
            disabled={!hasStoryboard || !showStoryboardOverlay}
            className='w-14 accent-orange-600 h-1 bg-stone-300 rounded cursor-pointer disabled:opacity-40'
          />
          <span className='font-mono text-xs text-studio-ink-muted w-6 text-right'>
            {showStoryboardOverlay && hasStoryboard ? `${storyboardOpacity}%` : '0%'}
          </span>
        </div>

        {/* =========================================================================
          REFERENCE TOOLS: MODEL SHEET QUICK-PICKER
         ========================================================================= */}
        <div className='relative'>
          <button
            type='button'
            data-testid='btn-model-sheet-picker'
            onClick={() => setModelSheetOpen(!modelSheetOpen)}
            className={`h-7 flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              selectedBibleEntryId || modelSheetOpen
                ? 'bg-purple-50 text-purple-900 border-purple-300 font-bold'
                : 'bg-studio-paper-warm text-studio-ink border-studio-line hover:bg-studio-hover'
            }`}
          >
            <User className='w-3 h-3 text-purple-600' />
            <span>Model Sheet ({bibleEntries.length})</span>
          </button>

          {modelSheetOpen && (
            <div
              data-testid='model-sheet-dropdown'
              className='absolute top-full left-0 mt-1 w-64 bg-studio-paper-pure border border-studio-line-soft rounded-xl shadow-lg p-2.5 z-50 space-y-1.5'
            >
              <div className='text-xs font-bold text-studio-ink-faint uppercase px-1 pb-1 border-b border-studio-line-soft flex items-center justify-between'>
                <span>{t('pencilBar.characterDesignRef')}</span>
                {selectedBibleEntryId && (
                  <button
                    type='button'
                    onClick={() => onSelectBibleEntry(null)}
                    className='text-orange-600 hover:underline text-xs cursor-pointer'
                  >
                    {t('pencilBar.unpin')}
                  </button>
                )}
              </div>
              <div className='max-h-48 overflow-y-auto space-y-1 py-1'>
                {bibleEntries.length === 0 ? (
                  <p className='text-xs text-studio-ink-subtle p-2 italic'>
                    {t('pencilBar.noModelSheet')}
                  </p>
                ) : (
                  bibleEntries.map((b) => (
                    <button
                      key={b.id}
                      type='button'
                      onClick={() => {
                        onSelectBibleEntry(b.id === selectedBibleEntryId ? null : b.id);
                        setModelSheetOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 p-1.5 rounded-lg text-xs text-left cursor-pointer transition-colors ${
                        selectedBibleEntryId === b.id
                          ? 'bg-purple-100 text-purple-900 font-bold'
                          : 'hover:bg-studio-paper-warm text-studio-ink'
                      }`}
                    >
                      {b.referenceImageUrl ? (
                        <img
                          src={b.referenceImageUrl}
                          alt={b.name}
                          className='w-6 h-6 rounded object-cover border border-studio-line-soft'
                        />
                      ) : (
                        <div className='w-6 h-6 rounded bg-studio-hover flex items-center justify-center text-studio-ink-faint'>
                          <User className='w-3 h-3' />
                        </div>
                      )}
                      <span className='truncate flex-1'>{b.name}</span>
                      {selectedBibleEntryId === b.id && (
                        <BookmarkCheck className='w-3 h-3 text-purple-700 shrink-0' />
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bộ lọc xem chì xanh/chì đen (Thu gọn để không gây rối giao diện) */}
      <div className='sr-only'>
        <button
          type='button'
          data-testid='btn-pencil-blue'
          onClick={() => onSketchColorChange('blue')}
          title={t('pencilBar.bluePencilTitle')}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-all cursor-pointer ${
            sketchColor === 'blue'
              ? 'bg-sky-600 text-white shadow-2xs font-bold'
              : 'text-studio-ink-muted hover:text-studio-ink'
          }`}
        >
          <span className='w-1.5 h-1.5 rounded-full bg-sky-400 border border-white' />
          <span>{t('pencilBar.bluePencil')}</span>
        </button>
        <button
          type='button'
          data-testid='btn-pencil-graphite'
          onClick={() => onSketchColorChange('graphite')}
          title={t('pencilBar.graphitePencilTitle')}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-all cursor-pointer ${
            sketchColor === 'graphite'
              ? 'bg-stone-800 text-white shadow-2xs font-bold'
              : 'text-studio-ink-muted hover:text-studio-ink'
          }`}
        >
          <span className='w-1.5 h-1.5 rounded-full bg-stone-700 border border-white' />
          <span>{t('pencilBar.graphitePencil')}</span>
        </button>
      </div>

      {/* Nút bàn giao nội bộ test compatibility */}
      <button
        type='button'
        data-testid='btn-handoff-pencil-ink-direct'
        onClick={onHandoffToInk}
        disabled={isSubmitting}
        title={t('pencilBar.handoffTitle')}
        className='sr-only'
      >
        <span>{t('pencilBar.handoffButton')}</span>
      </button>
    </div>
  );
};
