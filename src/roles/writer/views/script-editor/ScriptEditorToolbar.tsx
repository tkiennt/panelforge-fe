import {
  BookOpen,
  Compass,
  FileText,
  LayoutGrid,
  MessageSquare,
  History,
  AlertTriangle,
  Sparkles,
  Play,
  Trash2,
  GitBranch,
  GitCompareArrows,
  Network,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button } from '@/shared/ui';
import { ChapterStoryboardBoard } from '@/shared/features/story/ChapterStoryboardBoard';
import { SCRIPT_TOOL_TONE } from '../../components/script/scriptToolTone';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { canViewProvenanceReport } from '@/shared/features/provenance/provenanceRules';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptComments } from './useScriptComments';

interface ScriptEditorToolbarProps {
  chapter: SelectedChapterScriptInfo;
  comments: ScriptComments;
  /** D3: chương đã có dòng kịch bản đã lưu thì không còn trống, ẩn nút xoá. */
  hasScriptLines: boolean;
  panels: { isOn: boolean; switchTo: (mode: 'text' | 'panels') => void };
}

export function ScriptEditorToolbar({
  chapter,
  comments,
  hasScriptLines,
  panels,
}: ScriptEditorToolbarProps) {
  const {
    t,
    tReview,
    tf,
    effectiveRole,
    isProducer,
    isReviewRole,
    selfUserId,
    currentChapter,
    isScriptInReview,
    isChapterLocked,
    setChapterToDelete,
    activeRightDrawer,
    toggleRightDrawer,
    handleStartProduction,
    seriesId,
  } = chapter;
  const [storyboardOpen, setStoryboardOpen] = useState(false);
  // F-19: Writer mở báo cáo nguồn gốc của chương, chỉ đọc
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const { openScriptComments, setAiReviewOpen } = comments;

  const toggleTone = (active: boolean) =>
    active
      ? 'bg-studio-accent-soft text-studio-accent-text hover:bg-studio-accent-soft'
      : 'text-studio-ink-muted';

  const toolTone = (tool: keyof typeof SCRIPT_TOOL_TONE) =>
    activeRightDrawer === tool ? SCRIPT_TOOL_TONE[tool].active : 'text-studio-ink-muted';

  // D3 (spec V3 §5.1): chỉ xoá chương trống còn PreProduction (chưa dòng, chưa trang, chưa gửi duyệt),
  // khỏi bấm rồi nhận 409. X1: Writer chỉ xoá chương do mình tạo khi DTO cho biết người tạo.
  const isEmptyChapter =
    currentChapter.status === 'PreProduction' &&
    !hasScriptLines &&
    !currentChapter.pagesCount &&
    !currentChapter.lastSubmittedVersionId &&
    (currentChapter.scriptStatus ?? 'Draft') === 'Draft';
  const canDeleteChapter =
    !isChapterLocked &&
    isEmptyChapter &&
    (isProducer ||
      (effectiveRole === 'WRITER' &&
        (!currentChapter.createdBy || currentChapter.createdBy === selfUserId)));

  return (
    <div className='w-full bg-studio-paper-pure border-b border-studio-line-soft px-4 py-2 flex min-w-0 flex-wrap items-center gap-2 whitespace-nowrap select-none shrink-0 z-30 [&>*]:max-w-full [&>*]:shrink-0'>
      <div
        role='group'
        aria-label={t('writer.panelMode.modeLabel')}
        className='mr-auto flex items-center gap-0.5 '
      >
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          data-testid='script-mode-text'
          aria-pressed={!panels.isOn}
          className={toggleTone(!panels.isOn)}
          leadingIcon={<FileText aria-hidden='true' />}
          onClick={() => panels.switchTo('text')}
        >
          {t('writer.panelMode.modeText')}
        </Button>
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          data-testid='script-mode-panels'
          aria-pressed={panels.isOn}
          className={toggleTone(panels.isOn)}
          leadingIcon={<LayoutGrid aria-hidden='true' />}
          onClick={() => panels.switchTo('panels')}
        >
          {t('writer.panelMode.modePanels')}
        </Button>
      </div>

      {isProducer && isScriptInReview && currentChapter.status !== 'InProduction' && (
        <div className='flex items-center gap-2 mr-1'>
          {openScriptComments.length > 0 && (
            <Badge
              tone='warning'
              data-testid='open-comments-warning'
              icon={<AlertTriangle aria-hidden='true' />}
            >
              {tReview('scriptReview.lifecycle.openCommentsWarning', {
                count: openScriptComments.length,
              })}
            </Badge>
          )}
          <Button
            variant='primary'
            size='sm'
            data-testid='producer-start-production-btn'
            leadingIcon={<Play aria-hidden='true' />}
            onClick={handleStartProduction}
          >
            {tReview('scriptReview.lifecycle.startProduction')}
          </Button>
        </div>
      )}

      {isReviewRole && currentChapter && (
        <Button
          variant='ai'
          size='sm'
          data-testid='editor-ai-review-open'
          leadingIcon={<Sparkles aria-hidden='true' />}
          onClick={() => setAiReviewOpen(true)}
        >
          {tf('aiAgents.editorReview.button')}
        </Button>
      )}

      {canViewProvenanceReport(effectiveRole) && seriesId && currentChapter?.id && (
        <>
          <Button
            size='sm'
            variant='ghost'
            data-testid='open-script-provenance-btn'
            onClick={() => setProvenanceOpen(true)}
            leadingIcon={<GitBranch aria-hidden='true' />}
          >
            {tf('productionWorkspace.taskEditor.historyProvenance')}
          </Button>
          {provenanceOpen && (
            <ChapterProvenanceModal
              seriesId={seriesId}
              chapterId={currentChapter.id}
              chapterNumber={currentChapter.chapterNumber}
              chapterTitle={currentChapter.title}
              viewerRole='Writer'
              onClose={() => setProvenanceOpen(false)}
            />
          )}
        </>
      )}

      {seriesId && currentChapter && (
        <>
          <Button
            size='sm'
            variant='ghost'
            data-testid='open-chapter-storyboard-btn'
            onClick={() => setStoryboardOpen(true)}
            leadingIcon={<Network aria-hidden='true' />}
          >
            {tf('story.storyboard.open')}
          </Button>
          {storyboardOpen && (
            <ChapterStoryboardBoard
              seriesId={seriesId}
              chapterId={currentChapter.id}
              isOpen
              onClose={() => setStoryboardOpen(false)}
            />
          )}
        </>
      )}

      <div className='flex items-center gap-0.5 overflow-x-auto' id='toolbar-drawer-tabs'>
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          id='right-tab-btn-context'
          data-testid='rail-context-btn'
          aria-pressed={activeRightDrawer === 'context'}
          className={toolTone('context')}
          leadingIcon={<Compass className={SCRIPT_TOOL_TONE.context.icon} aria-hidden='true' />}
          onClick={() => toggleRightDrawer('context')}
        >
          {t('writer.scriptEditor.context.tab')}
        </Button>
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          id='right-tab-btn-bible'
          data-testid='rail-characters-btn'
          aria-pressed={activeRightDrawer === 'bible'}
          className={toolTone('bible')}
          leadingIcon={<BookOpen className={SCRIPT_TOOL_TONE.bible.icon} aria-hidden='true' />}
          onClick={() => toggleRightDrawer('bible')}
        >
          {t('bible.title')}
        </Button>
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          id='right-tab-btn-feedback'
          data-testid='rail-comments-btn'
          aria-pressed={activeRightDrawer === 'comments'}
          className={toolTone('comments')}
          leadingIcon={
            <MessageSquare className={SCRIPT_TOOL_TONE.comments.icon} aria-hidden='true' />
          }
          onClick={() => toggleRightDrawer('comments')}
        >
          {tReview('scriptReview.comments.tab', { count: openScriptComments.length })}
        </Button>
        {isReviewRole && (
          <Button
            size='sm'
            variant='ghost'
            radius='xl'
            id='right-tab-btn-changes'
            data-testid='right-tab-btn-changes'
            aria-pressed={activeRightDrawer === 'changes'}
            className={toolTone('changes')}
            leadingIcon={
              <GitCompareArrows className={SCRIPT_TOOL_TONE.changes.icon} aria-hidden='true' />
            }
            onClick={() => toggleRightDrawer('changes')}
          >
            {tReview('scriptReview.tabs.versions')}
          </Button>
        )}
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          id='right-tab-btn-history'
          data-testid='open-script-history-btn'
          aria-pressed={activeRightDrawer === 'versions'}
          className={toolTone('versions')}
          leadingIcon={<History className={SCRIPT_TOOL_TONE.versions.icon} aria-hidden='true' />}
          onClick={() => toggleRightDrawer('versions')}
        >
          {t('scriptStudio.versions.title')}
        </Button>
      </div>

      {canDeleteChapter && (
        <div className='flex items-center gap-2'>
          <span aria-hidden='true' className='mx-1 h-5 w-px bg-studio-line' />
          <Button
            size='sm'
            variant='ghost'
            data-testid='delete-current-chapter-btn'
            className='text-rose-700 hover:bg-rose-50'
            leadingIcon={<Trash2 aria-hidden='true' />}
            onClick={() => setChapterToDelete(currentChapter)}
          >
            {t('scriptStudio.deleteChapter')}
          </Button>
        </div>
      )}
    </div>
  );
}
