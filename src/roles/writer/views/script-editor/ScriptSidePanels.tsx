import { useMemo, useState } from 'react';
import { GitCompareArrows, X } from 'lucide-react';
import { ScriptReviewSidePanel } from '@/shared/features/script-review/ScriptReviewSidePanel';
import {
  filterCommentsByVersion,
  type VersionCommentKind,
} from '@/shared/features/script-review/versionCommentFilter';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import { ScriptRightBiblePanel } from '../../components/script/ScriptRightBiblePanel';
import { PanelStageModal } from '../../components/script/PanelStageModal';
import { ScriptVersionsDrawer } from '../../components/script/versions/ScriptVersionsDrawer';
import { SCRIPT_TOOL_TILE, SCRIPT_TOOL_TONE } from '../../components/script/scriptToolTone';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptComments } from './useScriptComments';
import { ScriptContextPanel } from './ScriptContextPanel';
import type { ScriptCast } from './useScriptCast';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptWorkingCopy } from './useScriptWorkingCopy';
import type { ScriptReload } from './useScriptReload';

interface ScriptSidePanelsProps {
  chapter: SelectedChapterScriptInfo;
  versions: ScriptVersions;
  comments: ScriptComments;
  cast: ScriptCast;
  draft: ScriptDraft;
  workingCopy: ScriptWorkingCopy;
  reload: ScriptReload;
}

export function ScriptSidePanels({
  chapter,
  versions,
  comments,
  cast,
  draft,
  workingCopy,
  reload,
}: ScriptSidePanelsProps) {
  const {
    t,
    tReview,
    workspaceId,
    seriesId,
    effectiveUserId,
    currentChapter,
    isChapterLocked,
    setActiveRightDrawer,
    canEditScript,
    chapterCast,
    activeRightDrawer,
    notify,
    isWriterRole,
  } = chapter;
  const { versionsTick, drawerRefreshTick, flowDirtyRef, hasFlowDirty, expectedRevisionId } =
    versions;
  const {
    scriptComments,
    activeCommentLineId,
    setActiveCommentLineId,
    pushedVersion,
    handleScrollToLine,
    handleCloseComment,
    handleWithdrawComment,
    handleResolveComment,
  } = comments;
  const {
    characters,
    allBibleEntries,
    isPanelStageModalOpen,
    setIsPanelStageModalOpen,
    cursorPanel,
    panelStageOverrides,
    handlePreviewChapterRevision,
    handleChangeChapterRevision,
    handleCreateChapterEra,
    handleCreatePanelEra,
    canEditCast,
    panelStageTargets,
    currentPanelStages,
    handleApplyPanelStage,
  } = cast;
  const entryNames = useMemo(
    () => new Map(allBibleEntries.map((entry) => [entry.id, entry.name])),
    [allBibleEntries],
  );
  const { setConcurrencyError } = draft;
  const { triggerManualSave } = workingCopy;
  const { reloadScriptWorkingCopy, handleScriptRestored } = reload;
  const [commentFilter, setCommentFilter] = useState<{
    versionId: string;
    versionNumber: number;
    kind: VersionCommentKind;
  } | null>(null);
  const filteredComments = commentFilter
    ? filterCommentsByVersion(scriptComments, commentFilter.versionId, commentFilter.kind)
    : scriptComments;

  return (
    <>
      {activeRightDrawer === 'context' && currentChapter?.id && (
        <ScriptContextPanel
          workspaceId={workspaceId}
          seriesId={seriesId || currentChapter.seriesId}
          chapterId={currentChapter.id}
          chapterNumber={currentChapter.chapterNumber}
          chapterOutline={currentChapter.outline}
          seriesStoryArc={chapter.seriesDetail?.storyArc}
          cast={chapterCast?.entities ?? []}
          entryNames={entryNames}
          onClose={() => setActiveRightDrawer(null)}
        />
      )}
      {activeRightDrawer === 'bible' && (
        <aside
          id='script-right-drawer'
          className='w-80 border-l border-studio-line-soft/80 flex flex-col shrink-0 h-full z-20'
        >
          <ScriptRightBiblePanel
            characters={characters}
            chapterCast={chapterCast}
            allBibleEntries={allBibleEntries}
            seriesId={seriesId || currentChapter?.seriesId}
            workspaceId={workspaceId}
            onClose={() => setActiveRightDrawer(null)}
            canEditCast={canEditCast}
            onChangeChapterRevision={handleChangeChapterRevision}
            onPreviewChapterRevision={handlePreviewChapterRevision}
            onOpenPanelStage={() => setIsPanelStageModalOpen(true)}
            onCreateChapterEra={handleCreateChapterEra}
            panelTargets={panelStageTargets}
            activePanel={cursorPanel}
            currentPanelStages={currentPanelStages}
            onChangePanelRevision={(panelKey, entryId, revId) =>
              handleApplyPanelStage([panelKey], entryId, revId)
            }
            onCreatePanelEra={async (panelKey, entryId, values) => {
              const revision = await handleCreatePanelEra(entryId, values);
              const entityName =
                chapterCast?.entities?.find((e) => e.bibleEntryId === entryId)?.name ?? '';
              handleApplyPanelStage([panelKey], entryId, revision.id, {
                bibleEntryId: entryId,
                revisionId: revision.id,
                entryName: entityName,
                variantLabel: revision.stageName ?? values.stageName,
                versionNumber: revision.versionNumber,
                status: revision.reviewStatus ?? 'Draft',
              });
            }}
            hasUnsavedChanges={hasFlowDirty || Object.keys(panelStageOverrides).length > 0}
            onSaveChanges={triggerManualSave}
          />
        </aside>
      )}

      {canEditCast && (
        <PanelStageModal
          isOpen={isPanelStageModalOpen}
          onClose={() => setIsPanelStageModalOpen(false)}
          targets={panelStageTargets}
          entities={chapterCast?.entities?.filter((e) => !e.isCrowd) ?? []}
          currentStages={currentPanelStages}
          onApply={handleApplyPanelStage}
          onCreateEra={handleCreatePanelEra}
        />
      )}

      {activeRightDrawer === 'comments' && (
        <ScriptReviewSidePanel
          chapter={currentChapter}
          comments={filteredComments}
          filterLabel={
            commentFilter
              ? t(
                  commentFilter.kind === 'open'
                    ? 'scriptStudio.versions.commentFilterOpen'
                    : 'scriptStudio.versions.commentFilterResolved',
                  { n: commentFilter.versionNumber },
                )
              : undefined
          }
          onClearFilter={() => setCommentFilter(null)}
          pushedVersion={pushedVersion}
          activeLineId={activeCommentLineId}
          currentUserId={effectiveUserId || undefined}
          isWriter={isWriterRole}
          canResolve={isWriterRole}
          onResolveComment={handleResolveComment}
          onCloseComment={handleCloseComment}
          onWithdrawComment={handleWithdrawComment}
          onSelectComment={(c) => {
            if (c.scriptLineId) {
              setActiveCommentLineId(c.scriptLineId);
              handleScrollToLine(c.scriptLineId);
            }
          }}
          onClose={() => {
            setCommentFilter(null);
            setActiveRightDrawer(null);
          }}
        />
      )}

      {activeRightDrawer === 'changes' && currentChapter?.id && (
        <aside
          id='script-right-drawer'
          className='w-96 border-l border-studio-line-soft/80 bg-studio-raised flex flex-col shrink-0 h-full z-20 overflow-y-auto'
        >
          <div className='flex items-center justify-between px-4 py-3 border-b border-studio-line-soft shrink-0'>
            <span className='flex items-center gap-2 text-sm font-bold text-studio-ink'>
              <span className={`${SCRIPT_TOOL_TILE} ${SCRIPT_TOOL_TONE.changes.tile}`}>
                <GitCompareArrows aria-hidden='true' />
              </span>
              {tReview('scriptReview.tabs.versions')}
            </span>
            <button
              type='button'
              onClick={() => setActiveRightDrawer(null)}
              aria-label={t('writer.scriptEditor.close')}
              className='p-1.5 rounded-lg hover:bg-studio-hover text-studio-ink-muted cursor-pointer'
            >
              <X className='w-4 h-4' />
            </button>
          </div>
          {pushedVersion ? (
            <>
              <p className='border-b border-studio-line-soft px-3 py-2 text-xs text-studio-ink-subtle'>
                {currentChapter.previousSubmittedVersionId
                  ? tReview('scriptReview.pushed.sincePrevious')
                  : tReview('scriptReview.pushed.firstSubmitVsSaved')}
              </p>
              <ScriptVersionDiff
                key={`${currentChapter.previousSubmittedVersionId ?? 'prev'}>${pushedVersion.version.id}`}
                chapterId={currentChapter.id}
                defaultFromId={currentChapter.previousSubmittedVersionId ?? null}
                defaultToId={pushedVersion.version.id}
              />
            </>
          ) : (
            <p className='p-4 text-xs text-studio-ink-subtle'>
              {tReview('scriptReview.pushed.none')}
            </p>
          )}
        </aside>
      )}

      {activeRightDrawer === 'versions' && currentChapter?.id && (
        <ScriptVersionsDrawer
          chapterId={currentChapter.id}
          expectedRevisionId={expectedRevisionId}
          canRestore={canEditScript && !isChapterLocked}
          pushedVersionId={currentChapter.lastSubmittedVersionId}
          refreshKey={versionsTick + drawerRefreshTick}
          onRestored={handleScriptRestored}
          onConflict={async (msg) => {
            setConcurrencyError(msg);
            notify(msg, '');
            await reloadScriptWorkingCopy(currentChapter.id, {
              forceEditorSync: !flowDirtyRef.current,
            });
          }}
          onShowComments={(v, kind) => {
            setCommentFilter({ versionId: v.id, versionNumber: v.versionNumber, kind });
            setActiveRightDrawer('comments');
          }}
          onClose={() => setActiveRightDrawer(null)}
        />
      )}
    </>
  );
}
