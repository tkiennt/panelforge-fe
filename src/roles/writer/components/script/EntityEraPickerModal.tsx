import React, { useEffect, useState } from 'react';
import { Check, Plus, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Modal } from '@/shared/ui';
import type {
  ChapterCastItemDto,
  SetChapterCastRevisionResultDto,
} from '@/services/chapterCast.service';
import { visibleRevisionOptions } from './ChapterCastEntityCard';
import { NewEraForm, type NewEraFormValues } from './NewEraForm';

export interface EntityEraPickerModalProps {
  isOpen: boolean;
  entity: ChapterCastItemDto | null;
  activePanelLabel?: string | null;
  currentPanelRevisionId?: string | null;
  onClose: () => void;
  onSavePanelRevision?: (entryId: string, revisionId: string | null) => void;
  onCreatePanelEra?: (entryId: string, values: NewEraFormValues) => Promise<void>;
  onSaveChapterRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  onPreviewChapterRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  onCreateChapterEra?: (entryId: string, values: NewEraFormValues) => Promise<void>;
}

export const EntityEraPickerModal: React.FC<EntityEraPickerModalProps> = ({
  isOpen,
  entity,
  activePanelLabel,
  currentPanelRevisionId = null,
  onClose,
  onSavePanelRevision,
  onCreatePanelEra,
  onSaveChapterRevision,
  onPreviewChapterRevision,
  onCreateChapterEra,
}) => {
  const { t } = useTranslation('production');
  const isPanelMode = Boolean(activePanelLabel && onSavePanelRevision);

  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [showNewEraForm, setShowNewEraForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingPreview, setPendingPreview] = useState<{
    revisionId: string | null;
    preview: SetChapterCastRevisionResultDto;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !entity) return;
    setSelectedRevisionId(
      isPanelMode ? currentPanelRevisionId : (entity.boundRevision?.revisionId ?? null),
    );
    setShowNewEraForm(false);
    setBusy(false);
    setPendingPreview(null);
  }, [isOpen, entity, isPanelMode, currentPanelRevisionId]);

  if (!isOpen || !entity) return null;

  const bound = entity.boundRevision;
  const revisionText = (rev: { variantLabel?: string | null }) =>
    rev.variantLabel || t('production.cast.defaultVariant', 'Mặc định');
  const revisions = visibleRevisionOptions(entity.availableRevisions, bound?.revisionId);

  const canCreateEra = isPanelMode ? Boolean(onCreatePanelEra) : Boolean(onCreateChapterEra);

  const handleSave = async () => {
    if (isPanelMode && onSavePanelRevision) {
      onSavePanelRevision(entity.bibleEntryId, selectedRevisionId);
      onClose();
      return;
    }

    if (!onSaveChapterRevision) {
      onClose();
      return;
    }

    setBusy(true);
    try {
      if (onPreviewChapterRevision && !pendingPreview) {
        const preview = await onPreviewChapterRevision(entity.bibleEntryId, selectedRevisionId);
        if (
          preview &&
          ((preview.affectedChapterNumbers?.length ?? 0) > 0 || (preview.warnings?.length ?? 0) > 0)
        ) {
          setPendingPreview({ revisionId: selectedRevisionId, preview });
          return;
        }
      }
      await onSaveChapterRevision(entity.bibleEntryId, selectedRevisionId);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPreview = async () => {
    if (!onSaveChapterRevision || !pendingPreview) return;
    setBusy(true);
    try {
      await onSaveChapterRevision(entity.bibleEntryId, pendingPreview.revisionId);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      closeLabel={t('production.cast.close', 'Đóng')}
      title={entity.name}
      description={
        activePanelLabel
          ? t(
              'production.cast.pickEraForPanel',
              { panel: activePanelLabel },
              `Chọn thời kỳ cho ${activePanelLabel}`,
            )
          : t('production.cast.pickEraForChapter', 'Chọn thời kỳ mặc định cho chương')
      }
      footer={
        pendingPreview ? (
          <div className='flex w-full justify-end gap-2'>
            <Button
              size='sm'
              variant='ghost'
              disabled={busy}
              onClick={() => setPendingPreview(null)}
            >
              {t('production.cast.cancel', 'Huỷ')}
            </Button>
            <Button
              size='sm'
              variant='primary'
              loading={busy}
              onClick={() => void handleConfirmPreview()}
            >
              {t('production.cast.confirmChange', 'Xác nhận đổi')}
            </Button>
          </div>
        ) : (
          <div className='flex w-full items-center justify-between gap-2'>
            {!isPanelMode && entity.chosenByWriter && onSaveChapterRevision ? (
              <Button
                size='sm'
                variant='ghost'
                disabled={busy}
                leadingIcon={<RotateCcw className='h-3.5 w-3.5' />}
                onClick={() => {
                  setSelectedRevisionId(null);
                  setShowNewEraForm(false);
                }}
              >
                {t('production.cast.resetToInherited', 'Về bản kế thừa')}
              </Button>
            ) : (
              <span />
            )}
            <div className='flex justify-end gap-2'>
              <Button size='sm' variant='ghost' disabled={busy} onClick={onClose}>
                {t('production.cast.cancel', 'Huỷ')}
              </Button>
              {!showNewEraForm && (
                <Button
                  size='sm'
                  variant='primary'
                  loading={busy}
                  disabled={!isPanelMode && selectedRevisionId === null && !entity.chosenByWriter}
                  onClick={() => void handleSave()}
                >
                  {t('production.cast.saveEra', 'Lưu')}
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      <div className='space-y-3'>
        {pendingPreview ? (
          <Alert
            tone='warning'
            title={t('production.cast.confirmChangeTitle', 'Xác nhận đổi bản tạo hình')}
          >
            <div className='space-y-1 text-xs'>
              {(pendingPreview.preview.affectedChapterNumbers?.length ?? 0) > 0 && (
                <p>
                  {t(
                    'production.cast.affectedChaptersInherit',
                    { chapters: pendingPreview.preview.affectedChapterNumbers.join(', ') },
                    `Các chương phía sau sẽ kế thừa: Ch. ${pendingPreview.preview.affectedChapterNumbers.join(', ')}`,
                  )}
                </p>
              )}
              {pendingPreview.preview.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          </Alert>
        ) : (
          <>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-xs font-semibold text-studio-ink-muted'>
                {t('production.cast.selectRevision', 'Thời kỳ / Phiên bản')}
              </span>
              {canCreateEra && (
                <button
                  type='button'
                  onClick={() => setShowNewEraForm((v) => !v)}
                  className='inline-flex items-center gap-1 text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer'
                >
                  <Plus className='h-3.5 w-3.5' aria-hidden='true' />
                  <span>
                    {t('production.cast.newEraOption', '+ Thời kỳ mới…').replace(/^\+\s*/, '')}
                  </span>
                </button>
              )}
            </div>

            {showNewEraForm ? (
              <NewEraForm
                onCancel={() => setShowNewEraForm(false)}
                onSubmit={async (values) => {
                  if (isPanelMode && onCreatePanelEra) {
                    await onCreatePanelEra(entity.bibleEntryId, values);
                  } else if (onCreateChapterEra) {
                    await onCreateChapterEra(entity.bibleEntryId, values);
                  }
                  onClose();
                }}
              />
            ) : (
              <div className='max-h-64 overflow-y-auto space-y-1.5 custom-scrollbar'>
                {isPanelMode && (
                  <button
                    type='button'
                    onClick={() => setSelectedRevisionId(null)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      selectedRevisionId === null
                        ? 'border-studio-accent bg-studio-accent-soft/35 text-studio-ink'
                        : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink hover:border-studio-line'
                    }`}
                  >
                    <div className='flex items-center gap-1.5 font-semibold'>
                      {selectedRevisionId === null && (
                        <Check className='h-3.5 w-3.5 text-studio-accent shrink-0' />
                      )}
                      <span>
                        {bound
                          ? t(
                              'production.cast.followChapterDefault',
                              { revision: revisionText(bound) },
                              `Mặc định theo chương (${revisionText(bound)})`,
                            )
                          : t('production.cast.followChapterNone', 'Mặc định theo chương')}
                      </span>
                    </div>
                  </button>
                )}

                {revisions.length === 0 ? (
                  <p className='rounded-lg border border-dashed border-studio-line-soft p-3 text-center text-xs text-studio-ink-subtle'>
                    {t(
                      'production.cast.noRevisionsYet',
                      'Chưa có thời kỳ nào. Bấm "Thời kỳ mới…" để tạo.',
                    )}
                  </p>
                ) : (
                  revisions.map((rev) => {
                    const selected = selectedRevisionId === rev.revisionId;
                    return (
                      <button
                        key={rev.revisionId}
                        type='button'
                        onClick={() => setSelectedRevisionId(rev.revisionId)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'border-studio-accent bg-studio-accent-soft/35 text-studio-ink'
                            : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink hover:border-studio-line'
                        }`}
                      >
                        <div className='flex items-center gap-1.5 font-semibold'>
                          {selected && (
                            <Check className='h-3.5 w-3.5 text-studio-accent shrink-0' />
                          )}
                          <span className='truncate'>{revisionText(rev)}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
