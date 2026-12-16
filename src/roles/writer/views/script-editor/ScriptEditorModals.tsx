import { ElementConflictModal } from '@/shared/modals/ElementConflictModal';
import { TypeToConfirmModal } from '@/shared/components/lucian';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptWorkingCopy } from './useScriptWorkingCopy';

interface ScriptEditorModalsProps {
  chapter: SelectedChapterScriptInfo;
  draft: ScriptDraft;
  workingCopy: ScriptWorkingCopy;
}

export function ScriptEditorModals({ chapter, draft, workingCopy }: ScriptEditorModalsProps) {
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

      {/* Lucian #269: Type-to-Confirm Modal Xoá Chương (Destructive Chapter Delete) */}
      {chapterToDelete && (
        <TypeToConfirmModal
          isOpen={Boolean(chapterToDelete)}
          targetName={t('writer.scriptEditor.deleteChapterTarget', {
            number: chapterToDelete.chapterNumber,
          })}
          title={t('writer.scriptEditor.deleteChapterTitle', {
            number: chapterToDelete.chapterNumber,
          })}
          description={t('writer.scriptEditor.deleteChapterDesc', {
            number: chapterToDelete.chapterNumber,
          })}
          confirmButtonText={
            isDeletingChapter
              ? t('writer.scriptEditor.deleting')
              : t('writer.scriptEditor.deleteChapterBtn')
          }
          cancelButtonText={t('writer.scriptEditor.cancel')}
          isDeleting={isDeletingChapter}
          onConfirm={handleConfirmDeleteChapter}
          onCancel={() => setChapterToDelete(null)}
        />
      )}
    </>
  );
}
