import { Navigate, useSearchParams } from 'react-router-dom';
import { buildChapterProductionUrl } from '@/app/routePaths';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, LayoutGrid } from 'lucide-react';
import { Button } from '@/shared/ui';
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
import { ScriptStoryStrip } from './ScriptStoryStrip';
import { ScriptStatusBanners } from './ScriptStatusBanners';
import { ScreenplayBody } from './ScreenplayBody';
import { ScriptSidePanels } from './ScriptSidePanels';
import { ScriptConsistencyDrawer } from './ScriptConsistencyDrawer';
import { ScriptAiPanels } from './ScriptAiPanels';
import { ScriptEditorModals } from './ScriptEditorModals';
import { ScriptPanelMode, type PanelRef } from './ScriptPanelMode';

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = (props) => {
  const { onShowToast } = props;
  const pages = useScriptPages();
  const chapter = useChapterScriptInfo(props, pages);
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
  // Nếu chưa chọn Chapter (hoặc vừa vào trang chưa có query chapterId): Hiển thị màn hình Chọn Chương
  if (!currentChapter) {
    return (
      <div className='w-full flex-1 flex flex-col min-h-0 overflow-y-auto bg-studio-paper-warm text-studio-ink custom-scrollbar'>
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
  chapter,
  pages,
  cast,
  onShowToast,
}: {
  chapter: SelectedChapterScriptInfo;
  pages: ReturnType<typeof useScriptPages>;
  cast: ReturnType<typeof useScriptCast>;
  onShowToast: ScriptEditorViewProps['onShowToast'];
}) {
  const { t, isArtistReference } = chapter;
  const versions = useScriptVersions(chapter);
  const comments = useScriptComments(chapter, versions);
  const draft = useScriptDraft(chapter);
  const consistency = useScriptConsistency(chapter, comments);
  const workingCopy = useScriptWorkingCopy(chapter, pages, versions, cast, draft, consistency);
  const reload = useScriptReload(chapter, pages, versions, draft, consistency);
  const copilot = useScriptCopilot(chapter, pages, cast, draft, reload);
  useScriptHeader(chapter, versions, draft, workingCopy);
  const panels = usePanelMode(chapter, cast, versions);

  return (
    <div className='flex-1 flex flex-col bg-studio-paper h-[calc(100dvh-64px)] overflow-hidden text-studio-ink'>
      <h1 className='sr-only'>
        {isArtistReference
          ? t('writer.scriptEditor.referenceSrHeading')
          : t('writer.scriptEditor.srHeading')}
      </h1>

      <ScriptSaveAlerts
        chapter={chapter}
        versions={versions}
        draft={draft}
        pages={pages}
        workingCopy={workingCopy}
        reload={reload}
      />
      <ScriptEditorToolbar
        chapter={chapter}
        comments={comments}
        hasScriptLines={pages.chapterScriptLines.length > 0}
      />
      <ScriptStatusBanners chapter={chapter} draft={draft} />
      {(chapter.seriesId || chapter.currentChapter.seriesId) && (
        <ScriptStoryStrip
          workspaceId={chapter.workspaceId}
          seriesId={chapter.seriesId || chapter.currentChapter.seriesId}
          chapterId={chapter.currentChapter.id}
          chapterNumber={chapter.currentChapter.chapterNumber}
          seriesStoryArc={chapter.seriesDetail?.storyArc}
          chapterOutline={chapter.currentChapter.outline}
          chapterVersion={chapter.currentChapter.versionVector}
          canEditStoryMeta={chapter.isWriterRole || chapter.isProducer}
          isChapterLocked={chapter.isChapterLocked}
          onSeriesStoryArcUpdated={(storyArc) =>
            chapter.setSeriesDetail((prev) => (prev ? { ...prev, storyArc } : prev))
          }
          onChapterUpdated={(updated) => {
            chapter.setCurrentChapter((prev) => (prev ? { ...prev, ...updated } : updated));
            chapter.setChapters((prev) =>
              prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
            );
          }}
          onReloadChapter={() => chapter.refreshChapterDetail(chapter.currentChapter.id)}
        />
      )}
      <div
        role='group'
        aria-label={t('writer.panelMode.modeLabel')}
        className='flex shrink-0 items-center gap-1 border-b border-studio-line-soft bg-studio-paper px-4 py-1.5'
      >
        <Button
          size='sm'
          variant={panels.isOn ? 'ghost' : 'primary'}
          aria-pressed={!panels.isOn}
          data-testid='script-mode-text'
          onClick={() => panels.switchTo('text')}
        >
          <FileText aria-hidden='true' />
          {t('writer.panelMode.modeText')}
        </Button>
        <Button
          size='sm'
          variant={panels.isOn ? 'primary' : 'ghost'}
          aria-pressed={panels.isOn}
          data-testid='script-mode-panels'
          onClick={() => panels.switchTo('panels')}
        >
          <LayoutGrid aria-hidden='true' />
          {t('writer.panelMode.modePanels')}
        </Button>
      </div>
      {/* 3. Bàn viết: editor surface (giữa) | drawers (phải) */}
      <div className='flex-1 flex overflow-hidden relative'>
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
          hidden={panels.isOn}
          registerLinkNewEntry={panels.registerLinkNewEntry}
        />
        {panels.isOn && (
          <ScriptPanelMode
            chapterId={chapter.currentChapter.id}
            seriesId={chapter.seriesId || chapter.currentChapter.seriesId}
            isWriter={chapter.isWriterRole}
            canEdit={chapter.canEditScript && !chapter.isChapterLocked}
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
