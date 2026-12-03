import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, Loader2, RotateCcw, Upload, X } from 'lucide-react';
import { workspaceService } from '@/services/workspace.service';
import { WorkspaceDto } from '@/types';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { StudioCoverFallback } from '@/shared/components/StudioCoverFallback';
import { useTranslation } from '@/lib/i18n';
import { useUploadLimit } from '@/hooks/useUploadLimit';
import { Alert, Modal } from '@/shared/ui';

interface WorkspaceCoverPickerDialogProps {
  isOpen: boolean;
  workspace: WorkspaceDto;
  tone?: string;
  onClose: () => void;
  onSuccess: (newCoverUrl: string | null) => void;
}

type CoverChoice = { type: 'upload'; file: File } | { type: 'remove' } | null;

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export const WorkspaceCoverPickerDialog: React.FC<WorkspaceCoverPickerDialogProps> = ({
  isOpen,
  workspace,
  tone = '#F97316',
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const coverLimit = useUploadLimit('coverImage');
  const [choice, setChoice] = useState<CoverChoice>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setChoice(null);
    setFilePreview(null);
    setFileError(null);
    setSaveError(null);
    setSaving(false);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (filePreview) {
        URL.revokeObjectURL(filePreview);
      }
    };
  }, [filePreview]);

  if (!isOpen) return null;

  const handleFileChange = (file: File | undefined) => {
    setFileError(null);
    setSaveError(null);
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setFileError(t('common.components.workspaceCoverPicker.invalidType'));
      return;
    }

    if (file.size > coverLimit.maxBytes) {
      setFileError(
        t('common.components.workspaceCoverPicker.fileTooLarge', {
          size: (file.size / 1024 / 1024).toFixed(1),
          max: coverLimit.maxMb,
        }),
      );
      return;
    }

    if (filePreview) {
      URL.revokeObjectURL(filePreview);
    }

    setFilePreview(URL.createObjectURL(file));
    setChoice({ type: 'upload', file });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileChange(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleApply = async () => {
    if (!choice || saving) return;
    setSaving(true);
    setSaveError(null);

    try {
      if (choice.type === 'upload') {
        const newUrl = await workspaceService.setWorkspaceCover(workspace.id, choice.file);
        onSuccess(newUrl);
        onClose();
      } else if (choice.type === 'remove') {
        await workspaceService.clearWorkspaceCover(workspace.id);
        onSuccess(null);
        onClose();
      }
    } catch (err: any) {
      setSaveError(err.message || t('common.components.workspaceCoverPicker.saveError'));
    } finally {
      setSaving(false);
    }
  };

  // Preview content
  const renderPreview = () => {
    if (choice?.type === 'remove') {
      return (
        <div className='relative w-full h-full'>
          <StudioCoverFallback name={workspace.name} tone={tone} id={workspace.id} />
          <div className='absolute inset-0 bg-[#1C1917]/20 flex items-center justify-center'>
            <span className='px-3 py-1 rounded-full text-xs font-semibold bg-studio-paper-card text-studio-ink shadow-sm'>
              {t('workspace.shelf.willUseDefault')}
            </span>
          </div>
        </div>
      );
    }

    if (choice?.type === 'upload' && filePreview) {
      return <img src={filePreview} alt={workspace.name} className='w-full h-full object-cover' />;
    }

    if (workspace.coverUrl) {
      return (
        <AuthenticatedImage
          src={workspace.coverUrl}
          alt={workspace.name}
          className='w-full h-full object-cover'
          fallback={<StudioCoverFallback name={workspace.name} tone={tone} id={workspace.id} />}
        />
      );
    }

    return <StudioCoverFallback name={workspace.name} tone={tone} id={workspace.id} />;
  };

  const hasExistingCover = !!workspace.coverUrl;
  const canRevert = hasExistingCover || choice?.type === 'upload';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('workspace.shelf.cancel')}
      size='md'
      title={t('workspace.shelf.changeCoverTitle')}
      dismissible={!saving}
    >
      <div className='relative w-full max-w-lg bg-studio-paper-card rounded-2xl border border-studio-line shadow-xl overflow-hidden text-studio-ink flex flex-col font-sans'>
        {/* Header */}
        <div className='flex items-center justify-between px-6 py-4 border-b border-studio-line-soft bg-studio-paper-warm'>
          <div className='min-w-0 pr-3'>
            <h2
              id='cover-picker-title'
              className='font-serif font-bold text-lg text-studio-ink truncate'
            >
              {t('workspace.shelf.changeCoverTitle')}
            </h2>
            <p className='text-xs text-studio-ink-muted truncate mt-0.5'>
              Studio: <strong className='font-semibold text-studio-ink'>{workspace.name}</strong>
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            disabled={saving}
            title={t('workspace.shelf.cancel')}
            aria-label={t('workspace.shelf.cancel')}
            className='ws-focus p-1.5 rounded-lg text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-paper transition-colors disabled:opacity-50'
          >
            <X className='w-5 h-5' aria-hidden='true' />
          </button>
        </div>

        {/* Body */}
        <div className='p-6 space-y-5 overflow-y-auto max-h-[calc(85vh-140px)]'>
          {/* Live Preview (2:1 aspect ratio) */}
          <div>
            <div className='flex items-center justify-between mb-2'>
              <span className='text-xs font-semibold text-studio-ink-muted uppercase tracking-wider'>
                {t('workspace.shelf.coverPreview') ||
                  t('common.components.workspaceCoverPicker.previewFallback')}
              </span>
              {choice && (
                <span className='inline-flex items-center gap-1 text-xs font-medium text-studio-accent-text'>
                  <Check className='w-3.5 h-3.5' aria-hidden='true' />
                  <span>{t('common.components.workspaceCoverPicker.hasChanges')}</span>
                </span>
              )}
            </div>
            <div className='relative aspect-[2/1] w-full rounded-xl overflow-hidden border border-studio-line bg-studio-paper shadow-inner'>
              {renderPreview()}
            </div>
          </div>

          {/* Upload Dropzone */}
          <div>
            <input
              ref={fileInputRef}
              type='file'
              accept='image/png,image/jpeg,image/webp'
              className='sr-only'
              onChange={(e) => handleFileChange(e.target.files?.[0])}
              disabled={saving}
            />

            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onClick={() => fileInputRef.current?.click()}
              className='cursor-pointer border-2 border-dashed border-studio-line hover:border-studio-accent rounded-xl p-5 text-center bg-studio-paper-warm hover:bg-studio-accent-soft/40 transition-colors group'
            >
              <div className='w-10 h-10 rounded-full bg-studio-paper group-hover:bg-studio-accent-soft text-studio-ink-subtle group-hover:text-studio-accent-text mx-auto flex items-center justify-center mb-2.5 transition-colors'>
                <Upload className='w-5 h-5' aria-hidden='true' />
              </div>
              <p className='text-xs font-semibold text-studio-ink mb-1'>
                {choice?.type === 'upload'
                  ? t('workspace.shelf.chooseDifferent')
                  : t('workspace.shelf.coverDropzone')}
              </p>
              <p className='text-xs text-studio-ink-subtle leading-normal'>
                {t('workspace.shelf.coverHint', { max: coverLimit.maxMb })}
              </p>
            </div>
          </div>

          {/* Option to revert to default */}
          {canRevert && (
            <div className='flex items-center justify-between pt-1'>
              <button
                type='button'
                onClick={() => {
                  setFileError(null);
                  setSaveError(null);
                  if (filePreview) {
                    URL.revokeObjectURL(filePreview);
                    setFilePreview(null);
                  }
                  setChoice({ type: 'remove' });
                }}
                disabled={saving || choice?.type === 'remove'}
                className='ws-focus inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] hover:text-[#9A3412] hover:underline disabled:opacity-40 disabled:no-underline'
              >
                <RotateCcw className='w-3.5 h-3.5' aria-hidden='true' />
                <span>{t('workspace.shelf.removeCover')}</span>
              </button>
            </div>
          )}

          {/* Error messages */}
          {fileError && (
            <Alert tone='danger' className='text-xs'>
              {fileError}
            </Alert>
          )}
          {saveError && (
            <Alert tone='danger' className='text-xs'>
              {saveError}
            </Alert>
          )}
        </div>

        {/* Footer Actions */}
        <div className='flex items-center justify-end gap-3 px-6 py-4 border-t border-studio-line-soft bg-studio-paper-warm'>
          <button
            type='button'
            onClick={onClose}
            disabled={saving}
            className='ws-btn-secondary px-4 h-9 text-xs font-semibold ws-focus'
          >
            {t('workspace.shelf.cancel')}
          </button>
          <button
            type='button'
            onClick={handleApply}
            disabled={saving || choice === null}
            className='ws-btn-primary inline-flex items-center gap-2 px-5 h-9 text-xs font-semibold ws-focus disabled:opacity-50 disabled:cursor-not-allowed'
          >
            {saving ? (
              <>
                <Loader2 className='w-3.5 h-3.5 animate-spin' aria-hidden='true' />
                <span>{t('workspace.shelf.saving')}</span>
              </>
            ) : (
              <span>{t('workspace.shelf.apply')}</span>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
