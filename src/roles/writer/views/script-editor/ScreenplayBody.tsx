import { Sparkles } from 'lucide-react';
import { SuggestionCard } from '@/shared/features/ai-agents/SuggestionCard';
import { ScriptDiffPreview } from '../../components/script/flow/ScriptDiffPreview';
import {
  ScreenplayFlowEditor,
  type LinkNewEntry,
} from '../../components/script/flow/ScreenplayFlowEditor';
import { SubmittedScriptPane } from '@/shared/features/script-review/SubmittedScriptPane';
import { Spinner } from '@/shared/ui';
import type { ScriptOutlinePage } from '../../components/script/flow/scriptOutline';
import type { ScriptEditorViewProps, SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptContentState, ScriptPages } from './useScriptPages';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptComments } from './useScriptComments';
import type { ScriptCast } from './useScriptCast';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptConsistency } from './useScriptConsistency';
import type { ScriptWorkingCopy } from './useScriptWorkingCopy';
import type { ScriptCopilot } from './useScriptCopilot';
import type { ScriptReload } from './useScriptReload';
import { formatAutosaveTime } from './formatAutosaveTime';
import { ScriptContentLoadAlert } from './ScriptContentLoadAlert';

interface ScreenplayBodyProps {
  onShowToast?: ScriptEditorViewProps['onShowToast'];
  chapter: SelectedChapterScriptInfo;
  pages: ScriptPages;
  versions: ScriptVersions;
  comments: ScriptComments;
  cast: ScriptCast;
  draft: ScriptDraft;
  consistency: ScriptConsistency;
  workingCopy: ScriptWorkingCopy;
  copilot: ScriptCopilot;
  reload: ScriptReload;
  contentState: ScriptContentState;
  /** Chế độ Theo khung đang mở: ẩn bàn viết nhưng giữ nó sống để chỉ có một trình soạn. */
  hidden?: boolean;
  registerLinkNewEntry?: (link: LinkNewEntry | null) => void;
  onOutlineChange: (pages: ScriptOutlinePage[]) => void;
  registerAddPage: (addPage: (() => void) | null) => void;
}

export function ScreenplayBody({
  onShowToast,
  chapter,
  pages,
  versions,
  comments,
  cast,
  draft,
  consistency,
  workingCopy,
  copilot,
  reload,
  contentState,
  hidden = false,
  registerLinkNewEntry,
  onOutlineChange,
  registerAddPage,
}: ScreenplayBodyProps) {
  const {
    t,
    tReview,
    seriesId,
    isReviewRole,
    currentChapter,
    scriptStatus,
    isChapterLocked,
    setActiveRightDrawer,
    chapterCast,
    activeRightDrawer,
    columnTab,
    toggleRightDrawer,
    isWriterRole,
  } = chapter;
  const canEditScript = chapter.canEditScript && contentState === 'ready';
  const { chapterPages, chapterScriptLines } = pages;
  const {
    workingCopySyncTick,
    flowDirtyRef,
    setHasFlowDirty,
    editorGetPayloadRef,
    registerEditorSave,
  } = versions;
  const {
    scriptComments,
    openScriptComments,
    activeCommentLineId,
    setActiveCommentLineId,
    commentComposer,
    setCommentComposer,
    pushedVersion,
    handleResolveComment,
    canReviewComment,
    renderSubmittedRow,
    submittedRows,
    reviewMarks,
    handleSaveReviewComment,
  } = comments;
  const {
    allBibleEntries,
    bibleLoaded,
    setCursorPanel,
    activePanelJump,
    registerSetPanelStage,
    canEditCast,
    flowPanels,
  } = cast;
  const { autosaveStatus, registerEditorLoadDraft } = draft;
  const {
    consistencyFindings,
    highlightedFindingLineId,
    findingJumpSeq,
    openConsistencyFindings,
    blockingFindingsCount,
  } = consistency;
  const { handleSaveScript, scheduleAutosave } = workingCopy;
  const {
    rewritingLineId,
    runningNextLineKind,
    decidingLineId,
    activeCopilotLineId,
    lineCopilotSuggestions,
    lineCopilotErrors,
    lineCopilotRerunable,
    handleRewriteLineById,
    handleRunNextLine,
    handleDecideLineCopilot,
    handleRerunLineCopilot,
    scriptPreviewSuggestion,
    aiNameById,
  } = copilot;

  return (
    <div
      className={`flex-1 flex-col overflow-hidden min-w-0 bg-studio-canvas ${hidden ? 'hidden' : 'flex'}`}
    >
      {isReviewRole && pushedVersion ? (
        <main className='min-h-0 min-w-0 flex-1 overflow-y-auto'>
          <div className='mx-auto mt-4 max-w-[740px]'>
            <div className='border border-studio-line-soft bg-studio-paper-pure px-4 py-2'>
              <p className='text-xs leading-normal text-studio-ink-muted'>
                {scriptStatus === 'Draft'
                  ? tReview('scriptReview.lifecycle.draftNotice')
                  : scriptStatus === 'Frozen'
                    ? tReview('scriptReview.lifecycle.frozenNotice')
                    : tReview('scriptReview.lifecycle.inReviewNotice')}
              </p>
            </div>
          </div>
          <SubmittedScriptPane
            rows={submittedRows}
            renderText={renderSubmittedRow}
            marks={reviewMarks}
            comments={scriptComments}
            canComment={canReviewComment}
            activeLineId={activeCommentLineId}
            onSelectLine={setActiveCommentLineId}
            composer={commentComposer}
            onStartComment={setCommentComposer}
            onSaveComment={handleSaveReviewComment}
            onCancelComment={() => setCommentComposer(null)}
            writerName={
              pushedVersion?.version?.authorName ||
              currentChapter?.createdBy ||
              tReview('scriptReview.manuscript.defaultWriter', 'Writer')
            }
            cast={chapterCast}
            bibleEntries={allBibleEntries}
          />
        </main>
      ) : contentState === 'failed' ? (
        <div className='mx-auto w-full max-w-[740px] p-6'>
          <ScriptContentLoadAlert
            chapter={chapter}
            state='failed'
            onRetry={reload.retryContentLoad}
          />
        </div>
      ) : contentState === 'loading' ? (
        <div className='flex-1 flex flex-col items-center justify-center text-center p-12 text-studio-ink-subtle'>
          <Spinner size='lg' tone='brand' className='mx-auto mb-3 flex w-fit' />
          <p className='text-base font-semibold text-studio-ink'>
            {t('writer.scriptEditor.loadingScript')}
          </p>
        </div>
      ) : (
        <ScreenplayFlowEditor
          key={currentChapter?.id || 'flow-editor'}
          chapterId={currentChapter?.id}
          scriptLines={chapterScriptLines}
          pages={chapterPages}
          panels={flowPanels}
          canEditScript={canEditScript}
          registerSetPanelStage={canEditCast ? registerSetPanelStage : undefined}
          isChapterLocked={isChapterLocked}
          comments={openScriptComments}
          canResolveComment={isWriterRole && scriptStatus !== 'Frozen'}
          onResolveComment={handleResolveComment}
          isCommentsSidePanelOpen={columnTab === 'comments'}
          onToggleCommentsSidePanel={() => setActiveRightDrawer('comments')}
          activeLineId={activeCommentLineId}
          activePanel={activePanelJump}
          onCursorPanelChange={setCursorPanel}
          allBibleEntries={allBibleEntries}
          bibleLoaded={bibleLoaded}
          onRewriteLineId={canEditScript && !isChapterLocked ? handleRewriteLineById : undefined}
          rewritingLineId={rewritingLineId}
          diffPreview={
            scriptPreviewSuggestion ? (
              <ScriptDiffPreview
                suggestion={scriptPreviewSuggestion}
                scriptLines={chapterScriptLines}
                nameById={aiNameById}
              />
            ) : undefined
          }
          flowAiSlot={
            activeCopilotLineId &&
            (lineCopilotErrors[activeCopilotLineId] ||
              (canEditScript &&
                !isChapterLocked &&
                lineCopilotSuggestions[activeCopilotLineId])) ? (
              <div className='space-y-2'>
                {lineCopilotErrors[activeCopilotLineId] && (
                  <div
                    role='alert'
                    data-testid='copilot-ai-error'
                    className='flex flex-wrap items-center justify-between gap-2 border border-studio-danger/30 bg-studio-danger-soft px-3 py-2 text-xs text-studio-danger'
                  >
                    <span className='min-w-0 flex-1'>{lineCopilotErrors[activeCopilotLineId]}</span>
                    {lineCopilotRerunable[activeCopilotLineId] &&
                      canEditScript &&
                      !isChapterLocked &&
                      lineCopilotSuggestions[activeCopilotLineId] && (
                        <button
                          type='button'
                          data-testid='copilot-rerun-ai-btn'
                          disabled={
                            rewritingLineId === activeCopilotLineId ||
                            runningNextLineKind !== null ||
                            decidingLineId === activeCopilotLineId
                          }
                          onClick={() => void handleRerunLineCopilot(activeCopilotLineId)}
                          className='shrink-0 inline-flex items-center gap-1 border border-studio-danger/30 bg-studio-paper-pure px-2.5 py-1 text-xs font-semibold text-studio-danger hover:bg-studio-danger-soft disabled:cursor-not-allowed disabled:opacity-50'
                        >
                          <Sparkles className='h-3 w-3' aria-hidden='true' />
                          {t('features.aiAgents.assist.rerunAi', 'Chạy lại AI')}
                        </button>
                      )}
                  </div>
                )}
                {canEditScript &&
                  !isChapterLocked &&
                  lineCopilotSuggestions[activeCopilotLineId] && (
                    <SuggestionCard
                      suggestion={lineCopilotSuggestions[activeCopilotLineId]}
                      seriesId={seriesId || currentChapter?.seriesId}
                      busy={decidingLineId === activeCopilotLineId}
                      nameById={aiNameById}
                      onDecide={(decision, reason) =>
                        void handleDecideLineCopilot(
                          activeCopilotLineId,
                          lineCopilotSuggestions[activeCopilotLineId],
                          decision,
                          reason,
                        )
                      }
                    />
                  )}
              </div>
            ) : undefined
          }
          onSave={handleSaveScript}
          syncRevision={workingCopySyncTick}
          holdServerSync={contentState === 'stale'}
          onDirtyChange={(dirty) => {
            flowDirtyRef.current = dirty;
            setHasFlowDirty(dirty);
          }}
          onContentChange={scheduleAutosave}
          autosaveStatusNode={
            canEditScript && !isChapterLocked && autosaveStatus.kind !== 'idle' ? (
              <span
                data-testid='script-autosave-status'
                title={autosaveStatus.kind === 'error' ? autosaveStatus.message : undefined}
                className={`min-w-0 max-w-56 truncate text-xs font-medium ${
                  autosaveStatus.kind === 'error'
                    ? 'text-studio-danger'
                    : autosaveStatus.kind === 'conflict'
                      ? 'text-studio-warning'
                      : autosaveStatus.kind === 'saving' || autosaveStatus.kind === 'pending'
                        ? 'text-studio-ink-muted'
                        : 'text-studio-ink-muted'
                }`}
              >
                {autosaveStatus.kind === 'saving'
                  ? t('scriptStudio.autosave.saving', 'Đang tự lưu nháp...')
                  : autosaveStatus.kind === 'pending'
                    ? t('scriptStudio.autosave.pending')
                    : autosaveStatus.kind === 'error'
                      ? autosaveStatus.message
                      : autosaveStatus.kind === 'conflict'
                        ? t('scriptStudio.autosave.pausedConflict', 'Đã tạm dừng tự lưu')
                        : t('scriptStudio.autosave.savedAt', {
                            time: formatAutosaveTime(autosaveStatus.updatedAt),
                            defaultValue: `Đã tự lưu lúc ${formatAutosaveTime(autosaveStatus.updatedAt)}`,
                          })}
              </span>
            ) : null
          }
          registerSave={registerEditorSave}
          registerGetPayload={(fn) => {
            editorGetPayloadRef.current = fn;
          }}
          registerLoadDraft={registerEditorLoadDraft}
          registerLinkNewEntry={registerLinkNewEntry}
          onOutlineChange={onOutlineChange}
          registerAddPage={registerAddPage}
          onShowToast={onShowToast}
          onRunNextLine={canEditScript && !isChapterLocked ? handleRunNextLine : undefined}
          runningNextLineKind={runningNextLineKind}
          onOpenAiDraft={
            canEditScript && !isChapterLocked ? () => setActiveRightDrawer('ai-draft') : undefined
          }
          onOpenAiStoryboard={
            canEditScript && !isChapterLocked
              ? () => setActiveRightDrawer('ai-storyboard')
              : undefined
          }
          activeRightDrawer={activeRightDrawer}
          onToggleRightDrawer={toggleRightDrawer}
          openFindingsCount={openConsistencyFindings.length}
          blockingFindingsCount={blockingFindingsCount}
          findings={consistencyFindings}
          highlightedFindingLineId={highlightedFindingLineId}
          findingJumpSeq={findingJumpSeq}
          onOpenConsistencyDrawer={() => toggleRightDrawer('consistency')}
        />
      )}
    </div>
  );
}
