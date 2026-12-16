import React from 'react';
import { ScriptChapterList } from '@/shared/features/script-list';
import { useScriptPages } from './useScriptPages';
import { useChapterScriptInfo, type ScriptEditorViewProps } from './useChapterScriptInfo';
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
import { ScriptStatusBanners } from './ScriptStatusBanners';
import { ScreenplayBody } from './ScreenplayBody';
import { ScriptSidePanels } from './ScriptSidePanels';
import { ScriptConsistencyDrawer } from './ScriptConsistencyDrawer';
import { ScriptAiPanels } from './ScriptAiPanels';
import { ScriptEditorModals } from './ScriptEditorModals';

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = (props) => {
  const { onShowToast } = props;
  const pages = useScriptPages();
  const chapter = useChapterScriptInfo(props, pages);
  const versions = useScriptVersions(chapter);
  const comments = useScriptComments(chapter, versions);
  const draft = useScriptDraft(chapter);
  const consistency = useScriptConsistency(chapter, comments);
  const cast = useScriptCast(chapter, pages);
  useScriptSeries(chapter, cast);
  const workingCopy = useScriptWorkingCopy(chapter, pages, versions, cast, draft, consistency);
  const reload = useScriptReload(chapter, pages, versions, draft, consistency);
  const copilot = useScriptCopilot(chapter, pages, cast, draft, reload);
  useScriptHeader(chapter, versions, draft, workingCopy);

  const {
    t,
    isArtistReference,
    canCreateChapter,
    chapters,
    currentChapter,
    loadingChapters,
    seriesDetail,
    notify,
    handleSelectChapter,
    handleCreateNewChapter,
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
          onShowToast={notify}
          presentationMode={isArtistReference ? 'reference' : 'editor'}
        />
      </div>
    );
  }

  const selectedChapter = { ...chapter, currentChapter };
  return (
    <div className='flex-1 flex flex-col bg-studio-paper h-[calc(100dvh-64px)] overflow-hidden text-studio-ink'>
      <h1 className='sr-only'>
        {isArtistReference
          ? t('writer.scriptEditor.referenceSrHeading')
          : t('writer.scriptEditor.srHeading')}
      </h1>

      <ScriptSaveAlerts
        chapter={selectedChapter}
        versions={versions}
        draft={draft}
        pages={pages}
        workingCopy={workingCopy}
        reload={reload}
      />
      <ScriptEditorToolbar chapter={selectedChapter} comments={comments} />
      <ScriptStatusBanners chapter={selectedChapter} draft={draft} />
      {/* 3. Bàn viết: editor surface (giữa) | drawers (phải) */}
      <div className='flex-1 flex overflow-hidden relative'>
        <ScreenplayBody
          onShowToast={onShowToast}
          chapter={selectedChapter}
          pages={pages}
          versions={versions}
          comments={comments}
          cast={cast}
          draft={draft}
          consistency={consistency}
          workingCopy={workingCopy}
          copilot={copilot}
        />
        <ScriptSidePanels
          chapter={selectedChapter}
          versions={versions}
          comments={comments}
          cast={cast}
          draft={draft}
          workingCopy={workingCopy}
          reload={reload}
        />
      </div>
      <ScriptConsistencyDrawer chapter={selectedChapter} consistency={consistency} />
      <ScriptAiPanels
        chapter={selectedChapter}
        comments={comments}
        reload={reload}
        copilot={copilot}
      />
      <ScriptEditorModals chapter={selectedChapter} draft={draft} workingCopy={workingCopy} />
    </div>
  );
};

export default ScriptEditorView;
