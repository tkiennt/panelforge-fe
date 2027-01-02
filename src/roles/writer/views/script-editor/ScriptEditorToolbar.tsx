import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  History,
  MoreHorizontal,
  Network,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { buildBibleUrl } from '@/app/routePaths';
import type { ScriptStatus } from '@/services/chapter.service';
import {
  DEFAULT_TARGET_PAGE_COUNT,
  MAX_CHAPTER_PAGES,
} from '@/shared/features/script-list/scriptListModel';
import { Button, LockedButton, Menu, type MenuEntry } from '@/shared/ui';
import { ChapterStoryboardBoard } from '@/shared/features/story/ChapterStoryboardBoard';
import { WriterStatusText } from '../../components/WriterStatusText';
import { formatChapterOption } from '../../utils/chapterFormat';
import { useScriptReportActions } from './ScriptReportActions';
import type { SelectedChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptComments } from './useScriptComments';
import type { ScriptHeaderActions } from './useScriptHeader';
import type { ScriptVersions } from './useScriptVersions';

/** Chấm tròn 6px trước trạng thái theo chuẩn màu ngữ nghĩa. */
const statusDot: Record<ScriptStatus, string> = {
  Draft: 'bg-studio-line-control',
  InReview: 'bg-studio-amber',
  Frozen: 'bg-studio-mint',
};

interface ScriptEditorToolbarProps {
  chapter: SelectedChapterScriptInfo;
  comments: ScriptComments;
  versions: ScriptVersions;
  actions: ScriptHeaderActions;
  /** Số trang đang viết; null khi chưa đọc được (đang tải, hoặc bản đã gửi cho Editor). */
  pageCount: number | null;
  /** D3: chương đã có dòng kịch bản đã lưu thì không còn trống, ẩn nút xoá. */
  hasScriptLines: boolean;
  panels: { isOn: boolean; switchTo: (mode: 'text' | 'panels') => void };
  onGoToPage: (pageNumber: number) => void;
}

export function ScriptEditorToolbar({
  chapter,
  comments,
  versions,
  actions,
  pageCount,
  hasScriptLines,
  panels,
  onGoToPage,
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
    isScriptFrozen,
    scriptStatus,
    chapterCast,
    isStartBlocked,
    isArtistReference,
    workspaceId,
    isChapterLocked,
    setChapterToDelete,
    activeRightDrawer,
    toggleRightDrawer,
    handleStartProduction,
    seriesId,
  } = chapter;
  const [storyboardOpen, setStoryboardOpen] = useState(false);
  const { openScriptComments, setAiReviewOpen, pushedVersion } = comments;
  const { hasUnpushedChanges, hasFlowDirty, latestVersionNumber } = versions;
  const title = formatChapterOption(currentChapter.chapterNumber, currentChapter.title);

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

  const pushedNumber = pushedVersion?.version.versionNumber;
  // Đang viết thì ghi bản mới nhất vừa lưu; chờ duyệt hoặc đã khoá thì ghi bản đã gửi.
  const shownNumber =
    scriptStatus === 'Draft' ? (latestVersionNumber ?? pushedNumber) : pushedNumber;
  const statusLabel = [
    shownNumber != null && `v${shownNumber}`,
    // Dải thông báo bên dưới đã ghi "Kịch bản đã khoá".
    (!isScriptFrozen || isArtistReference) && t(`writer.scriptEditor.status.${scriptStatus}`),
  ]
    .filter(Boolean)
    .join(' · ');
  const differsFromPushed = pushedNumber != null && (hasUnpushedChanges || hasFlowDirty);
  const blockerCount = isStartBlocked ? (chapterCast?.gate?.blockers?.length ?? 0) : 0;
  const report = useScriptReportActions({
    chapterNumber: currentChapter.chapterNumber,
    title,
    getBody: () => versions.editorGetPayloadRef.current?.() ?? null,
    onGoToPage,
  });

  const moreItems: MenuEntry[] = [
    ...(pageCount !== null ? report.items : []),
    ...(seriesId
      ? [
          {
            id: 'storyboard',
            icon: <Network aria-hidden='true' />,
            label: (
              <span data-testid='open-chapter-storyboard-btn'>{tf('story.storyboard.open')}</span>
            ),
            onSelect: () => setStoryboardOpen(true),
          },
        ]
      : []),
    ...(canDeleteChapter
      ? [
          ...(pageCount !== null || seriesId ? [{ id: 'sep-danger', separator: true as const }] : []),
          {
            id: 'delete-chapter',
            icon: <Trash2 aria-hidden='true' />,
            danger: true,
            label: (
              <span data-testid='delete-current-chapter-btn'>
                {t('scriptStudio.deleteChapter')}
              </span>
            ),
            onSelect: () => setChapterToDelete(currentChapter),
          },
        ]
      : []),
  ];

  return (
    <div className='z-30 flex w-full min-w-0 shrink-0 select-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-studio-line-soft bg-studio-raised px-6 py-2.5'>
      {/* Tên chương đã có ở ô chọn chương trên thanh đầu trang. */}
      <h2 className='sr-only'>{title}</h2>
      <div
        role='group'
        aria-label={t('writer.panelMode.modeLabel')}
        className='flex items-stretch border border-studio-ink'
      >
        {(['text', 'panels'] as const).map((mode) => (
          <button
            key={mode}
            type='button'
            data-testid={`script-mode-${mode}`}
            aria-pressed={panels.isOn === (mode === 'panels')}
            onClick={() => panels.switchTo(mode)}
            className='focus-ring min-h-9 cursor-pointer whitespace-nowrap px-4 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover aria-pressed:bg-studio-accent-soft aria-pressed:text-studio-accent-text'
          >
            {t(mode === 'text' ? 'writer.panelMode.modeText' : 'writer.panelMode.modePanels')}
          </button>
        ))}
      </div>
      {statusLabel && (
        <span
          data-testid='script-status-badge'
          className='inline-flex items-center gap-2 text-xs font-semibold text-studio-ink'
        >
          {!isScriptFrozen && (
            <span className={cn('size-2', statusDot[scriptStatus])} aria-hidden='true' />
          )}
          {statusLabel}
        </span>
      )}
      {!isScriptFrozen && differsFromPushed && (
        <span
          data-testid='script-draft-differs-badge'
          className='text-xs font-semibold text-studio-accent-text'
        >
          {t('scriptStudio.toolbar.draftDiffers', { number: pushedNumber })}
        </span>
      )}
      {pageCount !== null && (
        <span
          data-testid='script-page-count'
          data-at-limit={pageCount >= MAX_CHAPTER_PAGES || undefined}
          title={
            pageCount >= MAX_CHAPTER_PAGES
              ? t('scriptStudio.gn.pageLimitReached')
              : t('scriptStudio.gn.pageCountTitle')
          }
          className='text-xs tabular-nums text-studio-ink-muted data-at-limit:font-semibold data-at-limit:text-studio-accent-text'
        >
          {t('scriptStudio.gn.pageCount', {
            count: pageCount,
            target: currentChapter.targetPageCount ?? DEFAULT_TARGET_PAGE_COUNT,
          })}
        </span>
      )}

      <div className='ml-auto flex min-w-0 flex-col items-end gap-1.5'>
        {blockerCount > 0 && (
          <p
            role='status'
            data-testid='start-blocked-banner'
            className='flex items-center gap-1.5 text-xs font-medium text-studio-warning'
          >
            <AlertTriangle className='size-3.5 shrink-0' aria-hidden='true' />
            {t('writer.statusDrawer.startBlockedCount', { count: blockerCount })}
            {workspaceId && seriesId && (
              <Link
                to={buildBibleUrl(workspaceId, seriesId)}
                className='focus-ring rounded font-semibold underline'
              >
                {t('writer.statusDrawer.openBibleForCanon')}
              </Link>
            )}
          </p>
        )}
        <div className='flex flex-wrap items-center justify-end gap-2'>
          {isReviewRole && (
            <Button
              variant='ai'
              data-testid='editor-ai-review-open'
              leadingIcon={<Sparkles aria-hidden='true' />}
              onClick={() => setAiReviewOpen(true)}
            >
              {tf('aiAgents.editorReview.button')}
            </Button>
          )}
          <Button
            data-testid='open-script-history-btn'
            aria-pressed={activeRightDrawer === 'versions'}
            leadingIcon={<History aria-hidden='true' />}
            onClick={() => toggleRightDrawer('versions')}
          >
            {t('scriptStudio.versions.title')}
          </Button>
          {moreItems.length > 0 && (
            <Menu
              placement='bottom-end'
              aria-label={t('scriptStudio.toolbar.more')}
              trigger={(props) => (
                <Button
                  {...props}
                  data-testid='script-toolbar-more-btn'
                  leadingIcon={<MoreHorizontal aria-hidden='true' />}
                >
                  {t('scriptStudio.toolbar.more')}
                </Button>
              )}
              items={moreItems}
            />
          )}
          {pageCount !== null && report.modal}
          {seriesId && storyboardOpen && (
            <ChapterStoryboardBoard
              seriesId={seriesId}
              chapterId={currentChapter.id}
              isOpen
              onClose={() => setStoryboardOpen(false)}
            />
          )}
          {actions.withdraw && (
            <Button
              data-testid='script-withdraw-btn'
              loading={actions.withdraw.loading}
              onClick={actions.withdraw.onClick}
            >
              {t('scriptStudio.recall.button')}
            </Button>
          )}
          {actions.submit && (
            <LockedButton
              variant='primary'
              reasonPlacement='before'
              data-testid='script-submit-btn'
              loading={actions.submit.loading}
              lockedReason={actions.submit.lockedReason}
              onClick={actions.submit.onClick}
            >
              {t('scriptStudio.submit.writer')}
            </LockedButton>
          )}
          {isProducer && isScriptInReview && currentChapter.status !== 'InProduction' && (
            <>
              {openScriptComments.length > 0 && (
                <WriterStatusText
                  tone='warning'
                  data-testid='open-comments-warning'
                  label={
                    <span className='inline-flex items-center gap-1'>
                      <AlertTriangle className='h-3.5 w-3.5' aria-hidden='true' />
                      {tReview('scriptReview.lifecycle.openCommentsWarning', {
                        count: openScriptComments.length,
                      })}
                    </span>
                  }
                />
              )}
              <Button
                variant='primary'
                data-testid='producer-start-production-btn'
                leadingIcon={<Play aria-hidden='true' />}
                onClick={handleStartProduction}
              >
                {tReview('scriptReview.lifecycle.startProduction')}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
