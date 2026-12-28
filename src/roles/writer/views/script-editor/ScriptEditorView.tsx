import { Navigate, useSearchParams } from 'react-router-dom';
import { buildChapterProductionUrl, buildSeriesOverviewUrl } from '@/app/routePaths';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LinkNewEntry } from '../../components/script/flow/ScreenplayFlowEditor';
import { ScriptChapterList } from '@/shared/features/script-list';
import { useScriptPages } from './useScriptPages';
import {
  useChapterScriptInfo,
  type SelectedChapterScriptInfo,
  type ScriptEditorViewProps,
} from './useChapterScriptInfo';
import { useScriptVersions } from './useScriptVersions';
import { useScriptComments } from './useScriptComments';
import { useScriptDraft } from './useScriptDraft';
import { useScriptConsistency } from './useScriptConsistency';
import { useScriptCast } from './useScriptCast';
import { useScriptSeries } from './useScriptSeries';
import { useScriptWorkingCopy } from './useScriptWorkingCopy';
import { useScriptReload } from './useScriptReload';
import { useScriptCopilot } from './useScriptCopilot';
import { useScriptHeader } from './useScriptHeader';
import { ScriptSaveAlerts } from './ScriptSaveAlerts';
import { ScriptEditorToolbar } from './ScriptEditorToolbar';
import { ScriptOutlineColumn, type OutlineTarget } from './ScriptOutlineColumn';
import { ScriptStatusBanners } from './ScriptStatusBanners';
import { ScreenplayBody } from './ScreenplayBody';
import { ScriptSidePanels } from './ScriptSidePanels';
import { ScriptConsistencyDrawer } from './ScriptConsistencyDrawer';
import { ScriptAiPanels } from './ScriptAiPanels';
import { ScriptEditorModals } from './ScriptEditorModals';
import { ReadOnlyBanner } from '@/shared/features/production/ReadOnlyBanner';
import { useWriteAccess } from '@/shared/features/production/useWriteAccess';
import { ScriptPanelMode, type PanelRef } from './ScriptPanelMode';
import { MAX_CHAPTER_PAGES } from '@/shared/features/script-list/scriptListModel';
import type { ScriptOutlinePage } from '../../components/script/flow/scriptOutline';

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = (props) => {
  const { onShowToast } = props;
  const pages = useScriptPages();
  const chapter = useChapterScriptInfo(props);
  const cast = useScriptCast(chapter, pages);
  useScriptSeries(chapter, cast);
  const {
    isArtistReference,
    canCreateChapter,
    chapters,
    currentChapter,
    loadingChapters,
    seriesDetail,
    notify,
    handleSelectChapter,
    handleCreateNewChapter,
    setChapters,
  } = chapter;
  // Spec V3 §13: Writer chọn chương ở Tổng quan series, kể cả khi chương vừa bị xoá hay link đã cũ.
  if (
    !currentChapter &&
    chapter.isWriterRole &&
    !loadingChapters &&
    !chapter.loadError &&
    chapter.workspaceId &&
    chapter.seriesId
  ) {
    return <Navigate replace to={buildSeriesOverviewUrl(chapter.workspaceId, chapter.seriesId)} />;
  }
  // Nếu chưa chọn Chapter (hoặc vừa vào trang chưa có query chapterId): Hiển thị màn hình Chọn Chương
  if (!currentChapter) {
    return (
      <div className='w-full flex-1 flex flex-col min-h-0 overflow-y-auto bg-studio-canvas text-studio-ink custom-scrollbar'>
        <ScriptChapterList
          chapters={chapters}
          seriesDetail={seriesDetail}
          canCreateChapter={canCreateChapter}
          loadingChapters={loadingChapters}
          onSelectChapter={(chap) => handleSelectChapter(chap.id)}
          onCreateChapter={canCreateChapter ? handleCreateNewChapter : undefined}
          onChapterRenumbered={(updated) =>
            setChapters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
          }
          onShowToast={notify}
          presentationMode={isArtistReference ? 'reference' : 'editor'}
        />
      </div>
    );
  }

  if (
    chapter.workspaceId &&
    chapter.seriesId &&
    chapter.isReviewRole &&
    !chapter.canEditScript &&
    !chapter.isScriptFrozen
  ) {
    return (
      <Navigate
        replace
        to={buildChapterProductionUrl(chapter.workspaceId, chapter.seriesId, {
          chapterId: currentChapter.id,
          tab: 'script',
        })}
      />
    );
  }
  return (
    <ScriptWorkspace
      chapter={{ ...chapter, currentChapter }}
      pages={pages}
      cast={cast}
      onShowToast={onShowToast}
    />
  );
};

function ScriptWorkspace({
  chapter: chapterInfo,
  pages,
  cast,
  onShowToast,
}: {
  chapter: SelectedChapterScriptInfo;
  pages: ReturnType<typeof useScriptPages>;
  cast: ReturnType<typeof useScriptCast>;
  onShowToast: ScriptEditorViewProps['onShowToast'];
}) {
  const { readOnly: writeReadOnly, markForbidden } = useWriteAccess({
    scopeKey: chapterInfo.currentChapter.id,
  });
  const chapter = useMemo(
    () => (writeReadOnly ? { ...chapterInfo, canEditScript: false } : chapterInfo),
    [chapterInfo, writeReadOnly],
  );
  const { t, isArtistReference } = chapter;
  const contentState =
    pages.content.chapterId === chapter.currentChapter.id ? pages.content.state : 'loading';
  const contentReady = contentState === 'ready';
  const versions = useScriptVersions(chapter);
  const comments = useScriptComments(chapter, versions);
  const draft = useScriptDraft(chapter);
  const consistency = useScriptConsistency(chapter, comments);
  const workingCopy = useScriptWorkingCopy(
    chapter,
    pages,
    versions,
    cast,
    draft,
    consistency,
    markForbidden,
  );
  const reload = useScriptReload(chapter, pages, versions, draft, consistency);
  const copilot = useScriptCopilot(chapter, pages, cast, draft, reload);
  const actions = useScriptHeader(chapter, versions, draft, workingCopy, contentReady);
  const panels = usePanelMode(chapter, cast, versions);
  const [outline, setOutline] = useState<ScriptOutlinePage[] | null>(null);
  const [linksHost, setLinksHost] = useState<HTMLElement | null>(null);
  const addPageRef = useRef<(() => void) | null>(null);
  const registerAddPage = useCallback((addPage: (() => void) | null) => {
    addPageRef.current = addPage;
  }, []);
  const canWrite = chapter.canEditScript && !chapter.isChapterLocked && contentReady;
  // Without content there is nothing to show by panel; the text column carries the error and the retry.
  const showPanels = panels.isOn && contentState !== 'failed';
  const goTo = ({ pageNumber, panelNumber }: OutlineTarget) =>
    panels.isOn
      ? panels.select({ pageNumber, panelNumber: panelNumber ?? 1 }, null)
      : cast.setActivePanelJump({ pageNumber, panelNumber });

  return (
    <div className='flex-1 flex flex-col bg-studio-paper-pure h-[calc(100dvh-64px)] overflow-hidden text-studio-ink'>
      <h1 className='sr-only'>
        {isArtistReference
          ? t('writer.scriptEditor.referenceSrHeading')
          : t('writer.scriptEditor.srHeading')}
      </h1>
      {writeReadOnly && <ReadOnlyBanner className='shrink-0' />}

      <ScriptSaveAlerts
        chapter={chapter}
        versions={versions}
        draft={draft}
        contentState={contentState}
        workingCopy={workingCopy}
        reload={reload}
      />
      <ScriptEditorToolbar
        chapter={chapter}
        comments={comments}
        versions={versions}
        actions={actions}
        pageCount={outline?.length ?? null}
        hasScriptLines={!contentReady || pages.chapterScriptLines.length > 0}
        panels={panels}
        onGoToPage={(pageNumber) => goTo({ pageNumber, panelNumber: null })}
      />
      <ScriptStatusBanners chapter={chapter} draft={draft} />
      {/* 3. Bàn viết: cây trang (trái) | trang viết (giữa) | Bible, góp ý, bối cảnh (phải) */}
      <div className='flex-1 flex overflow-hidden relative'>
        {outline && contentState !== 'failed' && (
          <ScriptOutlineColumn
            pages={outline}
            comments={comments.openScriptComments}
            active={panels.isOn ? panels.selected : cast.cursorPanel}
            onSelect={goTo}
            onAddPage={canWrite && !panels.isOn ? () => addPageRef.current?.() : undefined}
            addPageLockedReason={
              outline.length >= MAX_CHAPTER_PAGES
                ? t('scriptStudio.gn.pageLimitReached')
                : undefined
            }
          />
        )}
        <ScreenplayBody
          onShowToast={onShowToast}
          chapter={chapter}
          pages={pages}
          versions={versions}
          comments={comments}
          cast={cast}
          draft={draft}
          consistency={consistency}
          workingCopy={workingCopy}
          copilot={copilot}
          reload={reload}
          contentState={contentState}
          hidden={showPanels}
          registerLinkNewEntry={panels.registerLinkNewEntry}
          onOutlineChange={setOutline}
          registerAddPage={registerAddPage}
        />
        {showPanels && (
          <ScriptPanelMode
            chapterId={chapter.currentChapter.id}
            seriesId={chapter.seriesId || chapter.currentChapter.seriesId}
            isWriter={chapter.isWriterRole}
            canEdit={canWrite}
            linksHost={linksHost}
            savedLines={pages.chapterScriptLines}
            hasUnsavedText={versions.hasFlowDirty}
            selected={panels.selected}
            urlPanelId={panels.urlPanelId}
            onSelectPanel={panels.select}
            onEditPanel={(panel) => panels.switchTo('text', panel)}
            onCreateEntry={panels.createEntry}
          />
        )}
        <ScriptSidePanels
          chapter={chapter}
          versions={versions}
          comments={comments}
          cast={cast}
          draft={draft}
          workingCopy={workingCopy}
          reload={reload}
          linksOn={panels.isOn}
          linksHostRef={setLinksHost}
        />
      </div>
      <ScriptConsistencyDrawer chapter={chapter} consistency={consistency} />
      <ScriptAiPanels chapter={chapter} comments={comments} reload={reload} copilot={copilot} />
      <ScriptEditorModals chapter={chapter} draft={draft} workingCopy={workingCopy} />
    </div>
  );
}

/**
 * MIG-11: "Văn bản" / "Theo khung" switch. Deep link `?mode=panels&panelId={panelId}` opens panel mode on
 * that panel (used by the chapter storyboard board). The text editor stays mounted so there is one editor.
 */
function usePanelMode(
  chapter: SelectedChapterScriptInfo,
  cast: ReturnType<typeof useScriptCast>,
  versions: ReturnType<typeof useScriptVersions>,
) {
  const [params, setParams] = useSearchParams();
  const isOn = params.get('mode') === 'panels';
  const [selected, setSelected] = useState<PanelRef | null>(null);
  const linkRef = useRef<LinkNewEntry | null>(null);
  const registerLinkNewEntry = useCallback((link: LinkNewEntry | null) => {
    linkRef.current = link;
  }, []);
  const urlPanelId = params.get('panelId');
  const writtenPanelId = useRef(urlPanelId);
  // A panelId this hook did not write (the storyboard's "Mở trong kịch bản") replaces the selection.
  useEffect(() => {
    if (urlPanelId === writtenPanelId.current) return;
    writtenPanelId.current = urlPanelId;
    if (urlPanelId) setSelected(null);
  }, [urlPanelId]);
  const writeParams = (mode: 'text' | 'panels', panelId: string | null) => {
    writtenPanelId.current = panelId;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (mode === 'panels') next.set('mode', 'panels');
        else next.delete('mode');
        if (panelId) next.set('panelId', panelId);
        else next.delete('panelId');
        return next;
      },
      { replace: true },
    );
  };
  return {
    isOn,
    selected,
    urlPanelId,
    registerLinkNewEntry,
    select(panel: PanelRef, panelId: string | null) {
      setSelected(panel);
      writeParams('panels', panelId);
    },
    switchTo(mode: 'text' | 'panels', panel = selected) {
      if (mode === (isOn ? 'panels' : 'text') && !panel) return;
      if (mode === 'panels') {
        setSelected(cast.cursorPanel);
      } else if (panel) {
        setSelected(panel);
        cast.setActivePanelJump({ ...panel });
      }
      writeParams(mode, null);
    },
    /** Creates the entry through the working-copy save, the same path as a draft Bible ref typed in text mode. */
    async createEntry(...args: Parameters<LinkNewEntry>) {
      if (!chapter.canEditScript || !linkRef.current?.(...args)) return false;
      return (await versions.editorSaveRef.current?.()) ?? false;
    },
  };
}

export default ScriptEditorView;
