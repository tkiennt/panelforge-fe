import { ElementConflictModal } from '@/shared/modals/ElementConflictModal';
import { useTranslation } from '@/lib/i18n';
import { ConfirmDialog } from '@/shared/ui';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptWorkingCopy } from './useScriptWorkingCopy';

interface ScriptEditorModalsProps {
  chapter: SelectedChapterScriptInfo;
  draft: ScriptDraft;
  workingCopy: ScriptWorkingCopy;
}

export function ScriptEditorModals({ chapter, draft, workingCopy }: ScriptEditorModalsProps) {
  const { t: tCommon } = useTranslation();
  const {
    t,
    currentChapter,
    chapterToDelete,
    setChapterToDelete,
    isDeletingChapter,
    refreshChapterDetail,
    handleConfirmDeleteChapter,
  } = chapter;
  const {
    setConcurrencyError,
    conflictModalOpen,
    setConflictModalOpen,
    conflictErrorMsg,
    conflictEntityId,
  } = draft;
  const { loadScript } = workingCopy;

  return (
    <>
      {/* Concurrency Conflict Modal (BR-11 / NFR-09) */}
      <ElementConflictModal
        isOpen={conflictModalOpen}
        title={t('writer.scriptEditor.conflictModalTitle')}
        entityType={t('writer.scriptEditor.conflictEntityType')}
        elementId={conflictEntityId}
        errorMessage={conflictErrorMsg}
        onReload={async () => {
          if (currentChapter?.id) await refreshChapterDetail(currentChapter.id);
          await loadScript();
          setConcurrencyError(null);
        }}
        onClose={() => setConflictModalOpen(false)}
      />

      {chapterToDelete && (
        <ConfirmDialog
          isOpen={Boolean(chapterToDelete)}
          variant='type-to-confirm'
          confirmationText={t('writer.scriptEditor.deleteChapterTarget', {
            number: chapterToDelete.chapterNumber,
          })}
          title={t('writer.scriptEditor.deleteChapterTitle', {
            number: chapterToDelete.chapterNumber,
          })}
          description={t('writer.scriptEditor.deleteChapterDesc', {
            number: chapterToDelete.chapterNumber,
          })}
          confirmationInputLabel={tCommon(
            'common.dangerZone.typeInputLabel',
            'Type name to confirm',
          )}
          confirmLabel={
            isDeletingChapter
              ? t('writer.scriptEditor.deleting')
              : t('writer.scriptEditor.deleteChapterBtn')
          }
          cancelLabel={t('writer.scriptEditor.cancel')}
          closeLabel={tCommon('common.actions.close', 'Close')}
          dismissible={!isDeletingChapter}
          onConfirm={() => void handleConfirmDeleteChapter()}
          onCancel={() => setChapterToDelete(null)}
        />
      )}
    </>
  );
}
