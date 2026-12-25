import { useMemo, useState } from 'react';
import { Tabs, type TabItem } from '@/shared/ui';
import type { ColumnTab } from '../../components/script/useScriptDrawers';
import { ScriptReviewSidePanel } from '@/shared/features/script-review/ScriptReviewSidePanel';
import {
  filterCommentsByVersion,
  type VersionCommentKind,
} from '@/shared/features/script-review/versionCommentFilter';
import { canViewProvenanceReport } from '@/shared/features/provenance/provenanceRules';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import { ScriptRightBiblePanel } from '../../components/script/ScriptRightBiblePanel';
import { PanelStageModal } from '../../components/script/PanelStageModal';
import { ScriptVersionsDrawer } from '../../components/script/versions/ScriptVersionsDrawer';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptComments } from './useScriptComments';
import { ScriptContextPanel } from './ScriptContextPanel';
import { ScriptStoryStrip } from './ScriptStoryStrip';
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
  /** Chế độ Theo khung đang mở: thêm tab Liên kết khung. */
  linksOn: boolean;
  /** Nơi chế độ Theo khung vẽ cột Liên kết khung vào. */
  linksHostRef: (host: HTMLElement | null) => void;
}

export function ScriptSidePanels({
  chapter,
  versions,
  comments,
  cast,
  draft,
  workingCopy,
  reload,
  linksOn,
  linksHostRef,
}: ScriptSidePanelsProps) {
  const {
    t,
    tReview,
    workspaceId,
    seriesId,
    effectiveUserId,
    effectiveRole,
    currentChapter,
    isChapterLocked,
    setActiveRightDrawer,
    canEditScript,
    chapterCast,
    activeRightDrawer,
    columnTab,
    isReviewRole,
    notify,
    isWriterRole,
  } = chapter;
  const { versionsTick, drawerRefreshTick, flowDirtyRef, hasFlowDirty, expectedRevisionId } =
    versions;
  const {
    scriptComments,
    openScriptComments,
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

  // Vào Theo khung thì mở ngay Liên kết khung; tab khác vẫn chọn được.
  const [showLinks, setShowLinks] = useState(linksOn);
  const [prevLinksOn, setPrevLinksOn] = useState(linksOn);
  if (prevLinksOn !== linksOn) {
    setPrevLinksOn(linksOn);
    setShowLinks(linksOn);
  }
  const tab = linksOn && showLinks ? 'links' : columnTab;
  const tabs: TabItem[] = [
    ...(linksOn
      ? [
          {
            id: 'links',
            label: t('writer.panelMode.linksTab'),
            testId: 'rail-links-btn',
          },
        ]
      : []),
    { id: 'bible', label: t('writer.scriptEditor.bibleTab'), testId: 'rail-characters-btn' },
    {
      id: 'comments',
      label: t('writer.scriptEditor.commentsTab'),
      count: openScriptComments.length || undefined,
      testId: 'rail-comments-btn',
    },
    { id: 'context', label: t('writer.scriptEditor.context.tab'), testId: 'rail-context-btn' },
    ...(isReviewRole
      ? [
          {
            id: 'changes',
            label: tReview('scriptReview.tabs.changes'),
            testId: 'right-tab-btn-changes',
          },
        ]
      : []),
  ];

  return (
    <>
      <div className='flex w-80 max-md:hidden shrink-0 flex-col border-l border-studio-line-soft bg-studio-raised'>
        <Tabs
          items={tabs}
          value={tab}
          aria-label={t('writer.scriptEditor.sideColumn')}
          className='shrink-0 px-3 v3:gap-4'
          onChange={(id) => {
            setShowLinks(id === 'links');
            if (id !== 'links') setActiveRightDrawer(id as ColumnTab);
          }}
        />
        <div
          ref={linksHostRef}
          hidden={tab !== 'links'}
          className='min-h-0 flex-1 overflow-y-auto px-4 py-4'
        />
        {tab === 'context' && currentChapter?.id && (
          <ScriptContextPanel
            workspaceId={workspaceId}
            seriesId={seriesId || currentChapter.seriesId}
            chapterId={currentChapter.id}
            chapterNumber={currentChapter.chapterNumber}
            cast={chapterCast?.entities ?? []}
            entryNames={entryNames}
            header={
              <ScriptStoryStrip
                workspaceId={workspaceId}
                seriesId={seriesId || currentChapter.seriesId}
                chapterId={currentChapter.id}
                chapterNumber={currentChapter.chapterNumber}
                seriesStoryArc={chapter.seriesDetail?.storyArc}
                chapterTitle={currentChapter.title ?? null}
                chapterReleaseDate={currentChapter.targetReleaseDate ?? null}
                chapterOutline={currentChapter.outline}
                chapterVersion={currentChapter.versionVector}
                canEditStoryMeta={isWriterRole || chapter.isProducer}
                isChapterLocked={isChapterLocked}
                onSeriesStoryArcUpdated={(storyArc) =>
                  chapter.setSeriesDetail((prev) => (prev ? { ...prev, storyArc } : prev))
                }
                onChapterUpdated={(updated) => {
                  chapter.setCurrentChapter((prev) => (prev ? { ...prev, ...updated } : updated));
                  chapter.setChapters((prev) =>
                    prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
                  );
                }}
                onReloadChapter={() => chapter.refreshChapterDetail(currentChapter.id)}
              />
            }
          />
        )}
        {tab === 'bible' && (
          <ScriptRightBiblePanel
            characters={characters}
            chapterCast={chapterCast}
            allBibleEntries={allBibleEntries}
            seriesId={seriesId || currentChapter?.seriesId}
            workspaceId={workspaceId}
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
        )}

        {tab === 'comments' && (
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
            embedded
          />
        )}

        {tab === 'changes' && currentChapter?.id && (
          <div className='min-h-0 flex-1 overflow-y-auto'>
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
          </div>
        )}
      </div>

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
            setShowLinks(false);
            setActiveRightDrawer('comments');
          }}
          // F-19: vai được đọc báo cáo nguồn gốc xem luôn trong ngăn này
          provenanceSeriesId={canViewProvenanceReport(effectiveRole) ? seriesId : undefined}
          onClose={() => setActiveRightDrawer(null)}
        />
      )}
    </>
  );
}
