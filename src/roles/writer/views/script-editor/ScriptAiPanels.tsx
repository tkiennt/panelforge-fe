import { AiAssistPanel } from '@/shared/features/ai-agents/AiAssistPanel';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptComments } from './useScriptComments';
import type { ScriptReload } from './useScriptReload';
import type { ScriptCopilot } from './useScriptCopilot';

interface ScriptAiPanelsProps {
  chapter: SelectedChapterScriptInfo;
  comments: ScriptComments;
  reload: ScriptReload;
  copilot: ScriptCopilot;
}

export function ScriptAiPanels({ chapter, comments, reload, copilot }: ScriptAiPanelsProps) {
  const { t, tf, seriesId, isReviewRole, currentChapter, setActiveRightDrawer, activeRightDrawer } =
    chapter;
  const { aiReviewOpen, setAiReviewOpen } = comments;
  const { handleAiReload } = reload;
  const { setAiScriptPreview, scriptHasPanels, aiReadingDirection, aiNameById, scriptAiContext } =
    copilot;

  return (
    <>
      {activeRightDrawer === 'ai-draft' &&
        (seriesId || currentChapter?.seriesId) &&
        currentChapter?.id && (
          <AiAssistPanel
            key={`script-${currentChapter.id}`}
            seriesId={(seriesId || currentChapter.seriesId)!}
            chapterId={currentChapter.id}
            workflowType='Script'
            suggestionKind='Script'
            title={t('writer.scriptEditor.aiDraftTitle')}
            briefLabel={t('writer.scriptEditor.aiDraftBriefLabel')}
            briefPlaceholder={t('writer.scriptEditor.aiDraftBriefPlaceholder')}
            runLabel={t('writer.scriptEditor.aiDraftRunLabel')}
            readingDirection={aiReadingDirection}
            chapterVersion={currentChapter.versionVector}
            nameById={aiNameById}
            scriptContext={scriptAiContext}
            onClose={() => setActiveRightDrawer(null)}
            onReload={handleAiReload}
            onScriptPreview={setAiScriptPreview}
          />
        )}

      {activeRightDrawer === 'ai-storyboard' &&
        (seriesId || currentChapter?.seriesId) &&
        currentChapter?.id && (
          <AiAssistPanel
            key={`storyboard-${currentChapter.id}`}
            seriesId={(seriesId || currentChapter.seriesId)!}
            chapterId={currentChapter.id}
            workflowType='Storyboard'
            suggestionKind='Layout'
            title={t('writer.scriptEditor.aiStoryboardTitle')}
            briefLabel={t('writer.scriptEditor.aiStoryboardBriefLabel')}
            briefPlaceholder={t('writer.scriptEditor.aiStoryboardBriefPlaceholder')}
            runLabel={t('writer.scriptEditor.aiStoryboardRunLabel')}
            readingDirection={aiReadingDirection}
            chapterVersion={currentChapter.versionVector}
            nameById={aiNameById}
            hasPanels={scriptHasPanels}
            onClose={() => setActiveRightDrawer(null)}
            onReload={handleAiReload}
          />
        )}

      {aiReviewOpen &&
        isReviewRole &&
        currentChapter?.id &&
        (seriesId || currentChapter?.seriesId) && (
          <AiAssistPanel
            key={`editor-${currentChapter.id}`}
            seriesId={(seriesId || currentChapter.seriesId)!}
            chapterId={currentChapter.id}
            workflowType='Editor'
            title={tf('aiAgents.editorReview.title')}
            briefLabel={tf('aiAgents.editorReview.briefLabel')}
            briefPlaceholder={tf('aiAgents.editorReview.briefPlaceholder')}
            runLabel={tf('aiAgents.editorReview.runLabel')}
            readingDirection={aiReadingDirection}
            chapterVersion={currentChapter.versionVector}
            nameById={aiNameById}
            onClose={() => setAiReviewOpen(false)}
            onReload={handleAiReload}
          />
        )}
    </>
  );
}
