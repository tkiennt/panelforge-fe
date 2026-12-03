// src/shared/features/script-review/ScriptCommentCard.tsx
import React, { useEffect, useRef, useState } from 'react';
import { translate, useTranslation } from '@/lib/i18n';
import { Check, CheckCircle2, MessageSquare, X } from 'lucide-react';
import type { ScriptCommentDto, ScriptCommentResolution } from '@/services/chapter.service';

/** Lấy chữ cái đầu làm avatar */
function getAuthorInitial(name?: string | null): string {
  if (!name || !name.trim()) return 'U';
  const parts = name.trim().split(/\s+/);
  const lastPart = parts[parts.length - 1];
  return (lastPart[0] || parts[0][0] || 'U').toUpperCase();
}

/** Lấy id của người dùng hiện tại */
function getCurrentUserId(): string | null {
  try {
    const raw = localStorage.getItem('user');
    if (raw) {
      const u = JSON.parse(raw);
      return u.id || u.userId || null;
    }
  } catch {
    // fallback
  }
  return null;
}

/** Lấy tên hiển thị của người dùng hiện tại */
function getCurrentUserName(): string {
  try {
    const raw = localStorage.getItem('user');
    if (raw) {
      const u = JSON.parse(raw);
      const n = u.fullName || u.name || u.displayName || u.email?.split('@')[0];
      if (n && typeof n === 'string') return n.trim();
    }
  } catch {
    // fallback
  }
  return translate('features.scriptReview.comment.editorFallback');
}

export interface ScriptCommentComposerProps {
  initialText?: string;
  quotedText?: string | null;
  authorName?: string;
  onSave: (text: string) => void;
  onCancel: () => void;
  className?: string;
}

/**
 * Thẻ soạn nhận xét nổi (Comment Composer) theo đúng mẫu thiết kế:
 * - Avatar tròn màu cam với chữ cái đầu
 * - Tên tác giả (vd "Trung Kiên")
 * - Ô nhập bo tròn (capsule) viền xanh dương
 * - Nút "Hủy" và nút "Nhận xét" bo tròn màu xanh dương
 */
export const ScriptCommentComposer: React.FC<ScriptCommentComposerProps> = ({
  initialText = '',
  quotedText,
  authorName = getCurrentUserName(),
  onSave,
  onCancel,
  className = '',
}) => {
  const { t } = useTranslation('features');
  const [text, setText] = useState(initialText);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSave = () => {
    if (text.trim()) {
      onSave(text.trim());
    }
  };

  const initial = getAuthorInitial(authorName);

  return (
    <div
      data-testid='script-comment-composer'
      className={`bg-studio-paper-pure rounded-2xl border border-studio-line-soft/90 shadow-xl p-4 w-full max-w-sm transition-all select-none ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Tác giả */}
      <div className='flex items-center gap-2.5 mb-3'>
        <div className='w-8 h-8 rounded-full bg-studio-accent-hover text-studio-accent-ink flex items-center justify-center font-bold text-sm shrink-0 shadow-xs'>
          {initial}
        </div>
        <span className='font-semibold text-studio-ink text-sm'>{authorName}</span>
      </div>

      {quotedText && (
        <div className='mb-2 text-xs text-stone-600 bg-amber-50/90 border-l-2 border-amber-400 px-2 py-1 rounded-r'>
          <span className='italic bg-[#FDE047] text-stone-900 px-1 py-0.5 rounded text-xs font-medium'>
            {quotedText}
          </span>
        </div>
      )}

      {/* Ô nhập bo góc capsule viền xanh */}
      <div className='mb-3'>
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('scriptReview.comment.inputPlaceholder')}
          rows={3}
          className='w-full rounded-2xl border-2 border-[#1976D2] bg-studio-paper-pure px-3.5 py-2 text-sm text-studio-ink outline-none focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-studio-ink-faint select-text resize-none'
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) return;
              e.preventDefault();
              handleSave();
            }
            if (e.key === 'Escape') onCancel();
          }}
        />
      </div>

      {/* Nút hành động */}
      <div className='flex items-center justify-end gap-3 pt-0.5'>
        <button
          type='button'
          onClick={onCancel}
          className='text-sm font-medium text-blue-600 hover:text-blue-800 px-2 py-1 cursor-pointer transition-colors'
        >
          {t('scriptReview.comment.cancel')}
        </button>
        <button
          type='button'
          data-testid='comment-submit-btn'
          onClick={handleSave}
          disabled={!text.trim()}
          className='rounded-full bg-[#0066FF] hover:bg-blue-700 text-white font-medium text-xs px-5 py-2 shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all'
        >
          {t('scriptReview.comment.submit')}
        </button>
      </div>
    </div>
  );
};

export interface ScriptCommentItemCardProps {
  comment: ScriptCommentDto;
  currentUserId?: string;
  isWriter?: boolean;
  canResolve?: boolean;
  onResolve?: (commentId: string) => void;
  onCloseComment?: (
    commentId: string,
    resolution: ScriptCommentResolution,
    reply?: string,
  ) => Promise<void> | void;
  onWithdrawComment?: (commentId: string) => Promise<void> | void;
  onSelect?: (comment: ScriptCommentDto) => void;
  isSelected?: boolean;
  className?: string;
}

/**
 * Thẻ hiển thị nhận xét đã gửi theo mẫu thiết kế
 */
export const ScriptCommentItemCard: React.FC<ScriptCommentItemCardProps> = ({
  comment,
  currentUserId,
  isWriter = false,
  canResolve = false,
  onResolve,
  onCloseComment,
  onWithdrawComment,
  onSelect,
  isSelected = false,
  className = '',
}) => {
  const { t, lang } = useTranslation('features');
  const [pendingResolution, setPendingResolution] = useState<ScriptCommentResolution | null>(null);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);

  const authorName = comment.authorName || t('scriptReview.comment.editorFallback');
  const initial = getAuthorInitial(authorName);
  const isWithdrawn = Boolean(comment.withdrawnAt);
  const isResolved = Boolean(comment.resolvedAt || comment.resolution);
  const effectiveUserId = currentUserId || getCurrentUserId();
  const isAuthor = Boolean(effectiveUserId && comment.authorUserId === effectiveUserId);
  const canClose = Boolean((isWriter || canResolve) && !isResolved && !isWithdrawn);
  const canWithdraw = Boolean(isAuthor && !isResolved && !isWithdrawn);

  return (
    <div
      data-testid='script-comment-card'
      onClick={() => onSelect?.(comment)}
      className={`bg-studio-paper-pure rounded-2xl border transition-all p-3.5 w-full ${
        isSelected
          ? 'border-blue-500 ring-2 ring-blue-100 shadow-md'
          : 'border-studio-line-soft/90 shadow-sm hover:shadow-md'
      } ${className}`}
    >
      <div className='flex items-start justify-between gap-2 mb-2'>
        <div className='flex items-center gap-2.5'>
          <div className='w-8 h-8 rounded-full bg-studio-accent-hover text-studio-accent-ink flex items-center justify-center font-bold text-sm shrink-0 shadow-xs'>
            {initial}
          </div>
          <div>
            <p className='font-semibold text-studio-ink text-sm leading-tight'>{authorName}</p>
            <p className='text-xs text-studio-ink-faint mt-0.5'>
              {new Date(comment.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · {new Date(comment.createdAt).toLocaleDateString(lang, { dateStyle: 'medium' })}
            </p>
          </div>
        </div>
        <div className='flex items-center gap-1.5 flex-wrap justify-end'>
          {comment.isLineDeleted && (
            <span
              data-testid='comment-line-deleted-badge'
              className='inline-flex items-center gap-1 text-xs font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 shrink-0'
            >
              {t('scriptReview.comment.lineDeleted', 'Dòng đã xóa')}
            </span>
          )}
          {isWithdrawn && (
            <span
              data-testid='comment-withdrawn-badge'
              className='inline-flex items-center gap-1 text-xs font-medium text-studio-ink-muted bg-studio-hover px-2 py-0.5 rounded-full border border-studio-line-soft shrink-0'
            >
              {t('scriptReview.comment.withdrawn', 'Đã rút')}
            </span>
          )}
          {!isWithdrawn && isResolved && (
            <span
              data-testid='comment-resolved-badge'
              className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border shrink-0 ${
                comment.resolution === 'Kept'
                  ? 'text-blue-700 bg-blue-50 border-blue-200'
                  : 'text-emerald-700 bg-emerald-50 border-emerald-200'
              }`}
            >
              <CheckCircle2 className='w-3 h-3' />
              {comment.resolution === 'Kept'
                ? t('scriptReview.comment.kept', 'Giữ nguyên')
                : t('scriptReview.comment.fixed', 'Đã sửa')}
            </span>
          )}
        </div>
      </div>

      {comment.quotedText && (
        <div className='mb-2 text-xs text-stone-600 bg-amber-50/80 border-l-2 border-amber-400 px-2.5 py-1.5 rounded-r'>
          <span className='italic bg-[#FDE047] text-stone-900 px-1 py-0.5 rounded text-xs font-medium'>
            {comment.quotedText}
          </span>
        </div>
      )}

      <p className='text-sm text-studio-ink whitespace-pre-wrap leading-relaxed py-0.5 select-text'>
        {comment.body}
      </p>

      {comment.resolutionReply && (
        <div
          data-testid='comment-resolution-reply'
          className='mt-2 text-xs text-studio-ink-muted bg-studio-paper-warm border-l-2 border-studio-line px-2.5 py-1.5 rounded-r select-text'
        >
          <span className='font-semibold text-studio-ink-muted'>
            {t('scriptReview.comment.replyPrefix', 'Phản hồi')}:
          </span>{' '}
          {comment.resolutionReply}
        </div>
      )}

      {/* Actions (Chỉ khi chưa rút và chưa đóng) */}
      {!isWithdrawn && !isResolved && (canClose || canWithdraw) && (
        <div className='mt-3 pt-2 border-t border-studio-line-soft flex flex-col gap-2'>
          {pendingResolution ? (
            <div className='flex flex-col gap-2'>
              <input
                type='text'
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={t(
                  'scriptReview.comment.replyPlaceholder',
                  'Phản hồi ngắn (tùy chọn)...',
                )}
                className='w-full rounded-lg border border-studio-line px-2.5 py-1.5 text-xs text-studio-ink outline-none focus:border-blue-500'
                autoFocus
              />
              <div className='flex items-center justify-end gap-2'>
                <button
                  type='button'
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingResolution(null);
                    setReplyText('');
                  }}
                  className='text-xs text-studio-ink-subtle hover:text-studio-ink-muted px-2 py-1 cursor-pointer'
                >
                  {t('scriptReview.comment.cancel', 'Hủy')}
                </button>
                <button
                  type='button'
                  data-testid='comment-confirm-close-btn'
                  disabled={busy}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setBusy(true);
                    try {
                      if (onCloseComment) {
                        await onCloseComment(comment.id, pendingResolution, replyText);
                      } else if (onResolve) {
                        onResolve(comment.id);
                      }
                      setPendingResolution(null);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-full text-white text-xs font-medium px-3 py-1 cursor-pointer disabled:opacity-50 ${
                    pendingResolution === 'Kept'
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <Check className='w-3 h-3' />
                  {pendingResolution === 'Kept'
                    ? t('scriptReview.comment.kept', 'Giữ nguyên')
                    : t('scriptReview.comment.fixed', 'Đã sửa')}
                </button>
              </div>
            </div>
          ) : (
            <div className='flex items-center justify-between gap-2'>
              {canWithdraw && (
                <button
                  type='button'
                  data-testid='comment-withdraw-btn'
                  disabled={busy}
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (onWithdrawComment) {
                      setBusy(true);
                      try {
                        await onWithdrawComment(comment.id);
                      } finally {
                        setBusy(false);
                      }
                    }
                  }}
                  className='text-xs font-medium text-rose-600 hover:text-rose-800 px-1 py-0.5 cursor-pointer disabled:opacity-50'
                >
                  {t('scriptReview.comment.withdraw', 'Rút góp ý')}
                </button>
              )}
              <div className='ml-auto flex items-center gap-2'>
                {canClose && (
                  <>
                    <button
                      type='button'
                      data-testid='comment-close-kept-btn'
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingResolution('Kept');
                      }}
                      className='inline-flex items-center gap-1 rounded-full border border-studio-line bg-studio-paper-pure hover:bg-studio-paper-warm text-studio-ink-muted font-medium text-xs px-2.5 py-1 cursor-pointer transition-colors disabled:opacity-50'
                    >
                      {t('scriptReview.comment.kept', 'Giữ nguyên')}
                    </button>
                    <button
                      type='button'
                      data-testid='comment-close-fixed-btn'
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingResolution('Fixed');
                      }}
                      className='inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs px-2.5 py-1 shadow-xs cursor-pointer transition-colors disabled:opacity-50'
                    >
                      <Check className='w-3 h-3' />
                      {t('scriptReview.comment.fixed', 'Đã sửa')}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
