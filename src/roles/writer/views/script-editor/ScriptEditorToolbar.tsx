import {
  BookOpen,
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
import { Button } from '@/shared/ui';
import { ChapterStoryboardBoard } from '@/shared/features/story/ChapterStoryboardBoard';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptComments } from './useScriptComments';

interface ScriptEditorToolbarProps {
  chapter: SelectedChapterScriptInfo;
  comments: ScriptComments;
}

export function ScriptEditorToolbar({ chapter, comments }: ScriptEditorToolbarProps) {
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

  return (
    <>
      {/* Toolbar row full-width: Xoá chương (Producer) + Series Bible / Góp ý / Version + Ctrl+S + Lưu */}
      <div className='w-full bg-studio-paper border-b border-studio-line-soft px-4 py-2 flex items-center justify-between text-[13px] select-none shrink-0 z-30 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'>
        {/* Left: Xoá chương */}
        <div className='flex items-center gap-2 shrink-0'>
          {currentChapter &&
            !isChapterLocked &&
            // X1: Writer chỉ xoá chương do mình tạo; BE còn chặn chương đã có dữ liệu
            (isProducer ||
              (effectiveRole === 'WRITER' && currentChapter.createdBy === selfUserId)) && (
              <Button
                size='sm'
                variant='ghost'
                data-testid='delete-current-chapter-btn'
                onClick={() => setChapterToDelete(currentChapter)}
                className='text-rose-700 hover:bg-rose-50'
              >
                <Trash2 className='w-3.5 h-3.5' aria-hidden='true' />
                {t('scriptStudio.deleteChapter')}
              </Button>
            )}
        </div>

        {/* Center space */}
        <div className='flex-1 flex items-center justify-center' />

        {/* Right: Drawer tabs (Series Bible, Góp ý, Version, Thay đổi, AI Review) + Producer Start Production */}
        <div className='flex items-center gap-2 shrink-0 text-studio-ink-muted text-xs'>
          {isProducer && isScriptInReview && currentChapter.status !== 'InProduction' && (
            <div className='flex items-center gap-2 mr-1'>
              {openScriptComments.length > 0 && (
                <span
                  data-testid='open-comments-warning'
                  className='inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800'
                >
                  <AlertTriangle className='h-3.5 w-3.5 text-amber-600' aria-hidden='true' />
                  {tReview('scriptReview.lifecycle.openCommentsWarning', {
                    count: openScriptComments.length,
                  })}
                </span>
              )}
              <button
                type='button'
                data-testid='producer-start-production-btn'
                onClick={handleStartProduction}
                className='inline-flex items-center gap-1.5 rounded-lg bg-studio-accent-hover px-3.5 py-1.5 text-xs font-semibold text-studio-accent-ink hover:bg-studio-accent-dark shadow-xs cursor-pointer'
              >
                <Play className='h-3.5 w-3.5' aria-hidden='true' />
                {tReview('scriptReview.lifecycle.startProduction')}
              </button>
            </div>
          )}

          {isReviewRole && currentChapter && (
            <button
              type='button'
              data-testid='editor-ai-review-open'
              onClick={() => setAiReviewOpen(true)}
              className='inline-flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer'
            >
              <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
              {tf('aiAgents.editorReview.button')}
            </button>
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
            className='flex items-center gap-1 bg-studio-paper-warm p-0.5 rounded-lg border border-studio-line-soft/80 shadow-2xs mr-1 select-none'
            id='toolbar-drawer-tabs'
          >
            <button
              type='button'
              id='right-tab-btn-bible'
              data-testid='rail-characters-btn'
              onClick={() => toggleRightDrawer('bible')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                activeRightDrawer === 'bible'
                  ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                  : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              }`}
            >
              <BookOpen className='w-3.5 h-3.5' />
              <span>Series Bible</span>
            </button>

            <button
              type='button'
              id='right-tab-btn-feedback'
              data-testid='rail-comments-btn'
              onClick={() => toggleRightDrawer('comments')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer ${
                activeRightDrawer === 'comments'
                  ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                  : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              }`}
            >
              <MessageSquare className='w-3.5 h-3.5' />
              <span>
                {tReview('scriptReview.comments.tab', { count: openScriptComments.length })}
              </span>
            </button>

            {isReviewRole && (
              <button
                type='button'
                id='right-tab-btn-changes'
                data-testid='right-tab-btn-changes'
                onClick={() => toggleRightDrawer('changes')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer ${
                  activeRightDrawer === 'changes'
                    ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                    : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
                }`}
              >
                <GitCompareArrows className='w-3.5 h-3.5' />
                <span>{tReview('scriptReview.tabs.versions')}</span>
              </button>
            )}

            <button
              type='button'
              id='right-tab-btn-history'
              data-testid='open-script-history-btn'
              onClick={() => toggleRightDrawer('versions')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer ${
                activeRightDrawer === 'versions'
                  ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                  : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              }`}
            >
              <History className='w-3.5 h-3.5' />
              <span>{t('scriptStudio.versions.title')}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
