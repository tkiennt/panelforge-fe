import React, { useState, useMemo } from 'react';
import { useTranslation } from '@/lib/i18n';
import { X } from 'lucide-react';
import type {
  ChapterDto,
  ScriptCommentDto,
  ScriptCommentResolution,
  ScriptVersionDetailDto,
  ScriptVersionRow,
} from '@/services/chapter.service';
import { ScriptCommentItemCard } from './ScriptCommentCard';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import { EMPTY_BASE, rowLineId } from '@/shared/features/script-versions/versionDiff';
import { Badge, Button } from '@/shared/ui';

export interface ScriptReviewSidePanelProps {
  chapter: ChapterDto | null;
  comments: ScriptCommentDto[];
  pushedVersion?: ScriptVersionDetailDto | null;
  liveRows?: ScriptVersionRow[];
  activeLineId?: string | null;
  currentUserId?: string;
  isWriter?: boolean;
  canResolve?: boolean;
  onResolveComment?: (commentId: string) => Promise<void> | void;
  onCloseComment?: (
    commentId: string,
    resolution: ScriptCommentResolution,
    reply?: string,
  ) => Promise<void> | void;
  onWithdrawComment?: (commentId: string) => Promise<void> | void;
  onSelectComment?: (comment: ScriptCommentDto) => void;
  onClose?: () => void;
  className?: string;
  initialTab?: 'comments' | 'changes';
  /** VER-2: danh sách đang lọc theo một phiên bản; hiện nhãn lọc và nút bỏ lọc. */
  filterLabel?: string;
  onClearFilter?: () => void;
  /** Nằm trong cột có sẵn tab: bỏ thanh tab, viền và bề rộng riêng, chỉ còn danh sách góp ý. */
  embedded?: boolean;
}

export const ScriptReviewSidePanel: React.FC<ScriptReviewSidePanelProps> = ({
  chapter,
  comments,
  pushedVersion,
  liveRows = [],
  activeLineId,
  currentUserId,
  isWriter = false,
  canResolve = false,
  onResolveComment,
  onCloseComment,
  onWithdrawComment,
  onSelectComment,
  onClose,
  className = '',
  initialTab = 'comments',
  filterLabel,
  onClearFilter,
  embedded = false,
}) => {
  const { t } = useTranslation('features');
  const [tab, setTab] = useState<'comments' | 'changes'>(initialTab);

  const openCommentsCount = useMemo(
    () => comments.filter((c) => c.status === 'Open' || c.status === 'Reopened').length,
    [comments],
  );

  // Tra cứu hàng theo scriptLineId
  const lineIndex = useMemo(() => {
    const map = new Map<string, ScriptVersionRow>();
    const rows = pushedVersion?.rows ?? liveRows;
    rows.forEach((r) => {
      const id = rowLineId(r);
      if (id) map.set(id, r);
    });
    return map;
  }, [pushedVersion?.rows, liveRows]);

  const getLocationLabel = (c: ScriptCommentDto): string => {
    if (!c.scriptLineId) return t('scriptReview.generalComment');
    const row = lineIndex.get(c.scriptLineId);
    if (!row) return t('scriptReview.generalComment');
    return row.panel > 0
      ? t('scriptReview.pagePanel', { page: row.page, panel: row.panel })
      : t('scriptReview.pageOnly', { page: row.page });
  };

  const getStaleness = (c: ScriptCommentDto): 'removed' | 'changed' | null => {
    if (!c.scriptLineId) return null;
    const row = lineIndex.get(c.scriptLineId);
    if (!row && pushedVersion) return 'removed';
    // quotedText lưu dòng đã hiển thị kèm nhãn ("LAM VŨ: …", "Lời dẫn …") hoặc một đoạn bôi chọn,
    // còn row.text chỉ là phần chữ; so hai chiều để nhãn không bị tính là nội dung đã đổi.
    const quote = c.quotedText?.trim();
    const text = row?.text?.trim();
    if (quote && text && !text.includes(quote) && !quote.includes(text)) return 'changed';
    return null;
  };

  return (
    <aside
      data-testid='script-review-side-panel'
      className={`flex min-h-0 flex-col select-none ${
        embedded
          ? 'flex-1'
          : 'h-full w-full shrink-0 border-l border-studio-line-card bg-studio-raised lg:w-[28rem]'
      } ${className}`}
    >
      {!embedded && (
        <div className='flex items-center justify-between border-b border-studio-line-soft px-2 shrink-0 bg-studio-paper-pure'>
          <div role='tablist' className='flex gap-1'>
            <button
              type='button'
              role='tab'
              aria-selected={tab === 'comments'}
              onClick={() => setTab('comments')}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                tab === 'comments'
                  ? 'border-studio-accent text-studio-accent-text'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink'
              }`}
            >
              {t('scriptReview.tabs.comments', { count: openCommentsCount })}
            </button>
            <button
              type='button'
              role='tab'
              aria-selected={tab === 'changes'}
              onClick={() => setTab('changes')}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                tab === 'changes'
                  ? 'border-studio-accent text-studio-accent-text'
                  : 'border-transparent text-studio-ink-muted hover:text-studio-ink'
              }`}
            >
              {t('scriptReview.tabs.changes')}
            </button>
          </div>

          {onClose && (
            <button
              type='button'
              onClick={onClose}
              title={t('scriptReview.closePanelTitle')}
              className='p-1.5 text-studio-ink-subtle hover:text-studio-ink-muted hover:bg-studio-hover rounded-lg cursor-pointer transition-colors mr-1'
            >
              <X className='w-4 h-4' />
            </button>
          )}
        </div>
      )}

      {/* Tab Content */}
      <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
        {tab === 'comments' && filterLabel && (
          <div
            data-testid='script-comments-filter'
            className='flex items-center justify-between gap-2 border-b border-studio-line-soft px-3 py-2 text-xs text-studio-ink-muted'
          >
            <span className='font-semibold'>{filterLabel}</span>
            {onClearFilter && (
              <Button size='sm' variant='ghost' onClick={onClearFilter}>
                {t('scriptReview.clearVersionFilter')}
              </Button>
            )}
          </div>
        )}
        {tab === 'comments' ? (
          comments.length === 0 ? (
            <div className='p-8 text-center text-xs text-studio-ink-subtle'>
              {t('scriptReview.noComments')}
            </div>
          ) : (
            <div className='p-3 space-y-3.5 overflow-y-auto flex-1 min-h-0 custom-scrollbar'>
              {comments.map((c) => {
                const location = getLocationLabel(c);
                const stale = getStaleness(c);
                const isSelected = activeLineId === c.scriptLineId;
                return (
                  <div key={c.id} className='space-y-1.5'>
                    <div className='flex items-center justify-between px-1 text-xs text-studio-ink-subtle'>
                      <span className='font-semibold text-studio-ink-muted'>{location}</span>
                      {stale && (
                        <Badge tone='info' size='sm'>
                          {stale === 'removed'
                            ? t('scriptReview.lineRemoved')
                            : t('scriptReview.contentChanged')}
                        </Badge>
                      )}
                    </div>
                    <ScriptCommentItemCard
                      comment={c}
                      frozen={chapter?.scriptStatus === 'Frozen' || chapter?.isScriptFrozen}
                      currentUserId={currentUserId}
                      isWriter={isWriter}
                      canResolve={canResolve}
                      onResolve={onResolveComment}
                      onCloseComment={onCloseComment}
                      onWithdrawComment={onWithdrawComment}
                      isSelected={isSelected}
                      onSelect={() => onSelectComment?.(c)}
                    />
                  </div>
                );
              })}
            </div>
          )
        ) : chapter?.id && pushedVersion ? (
          <>
            <p className='border-b border-studio-line-soft px-3 py-2 text-xs text-studio-ink-subtle'>
              {chapter.previousSubmittedVersionId
                ? t('scriptReview.compareWithPrevious')
                : t('scriptReview.firstSubmittedVersion')}
            </p>
            <ScriptVersionDiff
              key={`${chapter.previousSubmittedVersionId ?? EMPTY_BASE}>${pushedVersion.version.id}`}
              chapterId={chapter.id}
              defaultFromId={chapter.previousSubmittedVersionId ?? EMPTY_BASE}
              defaultToId={pushedVersion.version.id}
            />
          </>
        ) : (
          <div className='p-8 text-center text-xs text-studio-ink-subtle'>
            {t('features.scriptReview.noSubmittedVersion')}
          </div>
        )}
      </div>
    </aside>
  );
};
