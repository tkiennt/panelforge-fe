import {
  BookOpen,
  Compass,
  MessageSquare,
  History,
  AlertTriangle,
  Sparkles,
  Play,
  Trash2,
  GitCompareArrows,
  Network,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button } from '@/shared/ui';
import { ChapterStoryboardBoard } from '@/shared/features/story/ChapterStoryboardBoard';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptComments } from './useScriptComments';

interface ScriptEditorToolbarProps {
  chapter: SelectedChapterScriptInfo;
  comments: ScriptComments;
  /** D3: chương đã có dòng kịch bản đã lưu thì không còn trống, ẩn nút xoá. */
  hasScriptLines: boolean;
}

export function ScriptEditorToolbar({
  chapter,
  comments,
  hasScriptLines,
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
  const { openScriptComments, setAiReviewOpen } = comments;

  const drawerTab = (active: boolean) =>
    active
      ? 'bg-studio-accent-hover text-studio-accent-ink hover:bg-studio-accent-hover'
      : 'text-studio-ink-muted';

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
    <div className='w-full bg-studio-paper border-b border-studio-line-soft px-4 py-2 flex min-w-0 items-center gap-2 overflow-x-auto whitespace-nowrap md:justify-end select-none shrink-0 z-30 [&>*]:shrink-0'>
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

      <div
        className='flex items-center gap-0.5 bg-studio-paper-warm p-0.5 rounded-lg border border-studio-line-soft'
        id='toolbar-drawer-tabs'
      >
        <Button
          size='sm'
          variant='ghost'
          radius='xl'
          id='right-tab-btn-context'
          data-testid='rail-context-btn'
          aria-pressed={activeRightDrawer === 'context'}
          className={drawerTab(activeRightDrawer === 'context')}
          leadingIcon={<Compass aria-hidden='true' />}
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
          className={drawerTab(activeRightDrawer === 'bible')}
          leadingIcon={<BookOpen aria-hidden='true' />}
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
          className={drawerTab(activeRightDrawer === 'comments')}
          leadingIcon={<MessageSquare aria-hidden='true' />}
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
            className={drawerTab(activeRightDrawer === 'changes')}
            leadingIcon={<GitCompareArrows aria-hidden='true' />}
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
          className={drawerTab(activeRightDrawer === 'versions')}
          leadingIcon={<History aria-hidden='true' />}
          onClick={() => toggleRightDrawer('versions')}
        >
          {t('scriptStudio.versions.title')}
        </Button>
      </div>

      {canDeleteChapter && (
        <>
          <span aria-hidden='true' className='mx-1 h-5 w-px bg-studio-line' />
          <Button
            size='sm'
            variant='ghost'
            data-testid='delete-current-chapter-btn'
            className='text-studio-danger hover:bg-studio-danger-soft'
            leadingIcon={<Trash2 aria-hidden='true' />}
            onClick={() => setChapterToDelete(currentChapter)}
          >
            {t('scriptStudio.deleteChapter')}
          </Button>
        </>
      )}
    </div>
  );
}
