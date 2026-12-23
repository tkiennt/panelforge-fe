// src/shared/features/script-review/ScriptCommentCard.tsx
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Check, X } from 'lucide-react';
import type {
  ScriptCommentDto,
  ScriptCommentResolution,
  ScriptVersionRow,
} from '@/services/chapter.service';
import { cn } from '@/lib/utils';
import { Alert, Badge, Button, IconButton, Input, Textarea } from '@/shared/ui';
import { chapterService } from '@/services/chapter.service';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';
import { useQuery } from '@tanstack/react-query';

const LINK_CLASS =
  'focus-ring cursor-pointer rounded text-xs font-semibold hover:underline disabled:cursor-not-allowed disabled:opacity-50';
/** Dài hơn mức này thì trích dẫn chiếm quá hai dòng của thẻ, cần nút "Xem thêm". */
const LONG_QUOTE = 90;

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

export interface ScriptCommentComposerProps {
  initialText?: string;
  /** Dòng đang góp ý; không có thì là góp ý chung cho cả chương. */
  quotedText?: string | null;
  hint?: string;
  busy?: boolean;
  autoFocus?: boolean;
  onSave: (text: string) => void;
  /** Không truyền thì ô góp ý luôn mở, không có nút bỏ. */
  onCancel?: () => void;
  className?: string;
}

/** Ô viết góp ý. Đổi dòng đang chọn vẫn giữ chữ đã gõ. */
export const ScriptCommentComposer: React.FC<ScriptCommentComposerProps> = ({
  initialText = '',
  quotedText,
  hint,
  busy = false,
  autoFocus = true,
  onSave,
  onCancel,
  className,
}) => {
  const { t } = useTranslation('features');
  const [text, setText] = useState(initialText);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (initialText) setText(initialText);
  }, [initialText]);
  useEffect(() => {
    if (autoFocus || quotedText) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus, quotedText]);

  const handleSave = () => {
    if (text.trim() && !busy) onSave(text.trim());
  };

  return (
    <div
      data-testid='script-comment-composer'
      className={cn('w-full space-y-2', className)}
      onClick={(e) => e.stopPropagation()}
    >
      {quotedText ? (
        <div className='flex items-center gap-1 rounded-md border border-studio-line bg-studio-hover px-2 py-1 text-xs text-studio-ink-muted'>
          <span className='min-w-0 flex-1 truncate' title={quotedText}>
            <span className='font-semibold'>{t('scriptReview.comment.targetLine')}</span> “
            {quotedText}”
          </span>
          {onCancel && (
            <IconButton
              size='sm'
              variant='ghost'
              icon={<X aria-hidden='true' />}
              aria-label={t('scriptReview.comment.clearLine')}
              onClick={onCancel}
            />
          )}
        </div>
      ) : (
        hint && <p className='text-xs text-studio-ink-muted'>{hint}</p>
      )}
      <Textarea
        ref={inputRef}
        value={text}
        rows={3}
        aria-label={t('scriptReview.comment.inputPlaceholder')}
        placeholder={t('scriptReview.comment.inputPlaceholder')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            handleSave();
          }
          if (e.key === 'Escape') onCancel?.();
        }}
      />
      <Button
        variant='primary'
        className='w-full'
        data-testid='comment-submit-btn'
        loading={busy}
        disabled={!text.trim()}
        onClick={handleSave}
      >
        {t('scriptReview.comment.submit')}
      </Button>
    </div>
  );
};

export interface ScriptCommentItemCardProps {
  comment: ScriptCommentDto;
  currentUserId?: string;
  isWriter?: boolean;
  frozen?: boolean;
  onReopenComment?: (commentId: string, reason: string) => Promise<void>;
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

/** Một góp ý đã gửi: trích dòng, nội dung, cách đóng và phần mở lại. */
export const ScriptCommentItemCard: React.FC<ScriptCommentItemCardProps> = ({
  comment,
  currentUserId,
  isWriter = false,
  frozen = false,
  onReopenComment,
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

  const [reason, setReason] = useState<string | null>(null);
  const [reopenError, setReopenError] = useState('');
  const [compare, setCompare] = useState(false);
  const [fullQuote, setFullQuote] = useState(false);
  const authorName = comment.authorName || t('scriptReview.comment.editorFallback');
  const isWithdrawn = comment.status === 'Withdrawn';
  const isResolved = comment.status === 'Resolved';
  const effectiveUserId = currentUserId || getCurrentUserId();
  const isAuthor = Boolean(effectiveUserId && comment.authorUserId === effectiveUserId);
  const actionable = !frozen && (comment.status === 'Open' || comment.status === 'Reopened');
  const canReopen =
    !frozen && isAuthor && isResolved && comment.reopenCount === 0 && onReopenComment;
  const canClose = Boolean((isWriter || canResolve) && actionable);
  const canWithdraw = Boolean(isAuthor && actionable && onWithdrawComment);

  const createdAt = new Date(comment.createdAt);

  return (
    <article
      data-testid='script-comment-card'
      onClick={() => onSelect?.(comment)}
      className={cn(
        'w-full rounded-xl border bg-studio-raised p-3 transition-colors',
        isSelected ? 'border-studio-accent ring-1 ring-studio-accent' : 'border-studio-line',
        className,
      )}
    >
      <div className='flex items-start justify-between gap-2'>
        <p className='min-w-0 text-xs text-studio-ink-muted'>
          <span className='font-semibold text-studio-ink'>{authorName}</span> ·{' '}
          <time dateTime={comment.createdAt} className='font-mono'>
            {createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{' '}
            {createdAt.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' })}
          </time>
          <span className='block'>
            {t('scriptReview.comment.onVersion', { n: comment.scriptVersionNumber })}
          </span>
        </p>
        <div className='flex shrink-0 flex-wrap items-center justify-end gap-1.5'>
          {comment.status === 'UnresolvedAtFreeze' && (
            <Badge tone='neutral' size='sm'>
              {t('scriptReview.comment.frozenOpen')}
            </Badge>
          )}
          {comment.isLineDeleted && (
            <Badge tone='warning' size='sm' data-testid='comment-line-deleted-badge'>
              {t('scriptReview.comment.lineDeleted')}
            </Badge>
          )}
          {isWithdrawn && (
            <Badge tone='neutral' size='sm' data-testid='comment-withdrawn-badge'>
              {t('scriptReview.comment.withdrawn')}
            </Badge>
          )}
          {isResolved && (
            <Badge
              tone={comment.resolution === 'Kept' ? 'info' : 'success'}
              size='sm'
              data-testid='comment-resolved-badge'
            >
              {comment.resolution === 'Kept'
                ? t('scriptReview.comment.kept')
                : t('scriptReview.comment.fixed')}
            </Badge>
          )}
          {canReopen && reason === null && (
            <Button
              size='sm'
              variant='secondary'
              onClick={(e) => {
                e.stopPropagation();
                setReason('');
                setReopenError('');
              }}
            >
              {t('scriptReview.comment.reopen')}
            </Button>
          )}
        </div>
      </div>

      {comment.quotedText && (
        <div className='mt-2'>
          <blockquote
            className={cn(
              'border-l-2 pl-2 text-xs italic text-studio-ink-muted',
              actionable
                ? 'border-[var(--studio-status-warning-line)]'
                : 'border-studio-line-control',
              !fullQuote && 'line-clamp-2',
            )}
          >
            “{comment.quotedText}”
          </blockquote>
          {comment.quotedText.length > LONG_QUOTE && (
            <button
              type='button'
              aria-expanded={fullQuote}
              className={cn(LINK_CLASS, 'mt-1 text-studio-accent-text')}
              onClick={(e) => {
                e.stopPropagation();
                setFullQuote(!fullQuote);
              }}
            >
              {fullQuote ? t('scriptReview.comment.less') : t('scriptReview.comment.more')}
            </button>
          )}
        </div>
      )}

      <p className='mt-2 select-text whitespace-pre-wrap break-words text-sm text-studio-ink'>
        {comment.body}
      </p>

      {/* GY-4: sau khi mở lại, giữ cả luồng theo thứ tự: phản hồi lần 1, lý do mở lại, phản hồi lần 2. */}
      {comment.previousResolution && (
        <p
          data-testid='comment-previous-reply'
          className='mt-2 select-text rounded-md bg-studio-zone px-2 py-1.5 text-xs text-studio-ink-muted'
        >
          <span className='font-semibold'>
            {t('scriptReview.comment.previousReplyPrefix')} ·{' '}
            {comment.previousResolution === 'Kept'
              ? t('scriptReview.comment.kept')
              : t('scriptReview.comment.fixed')}
            {comment.previousResolutionReply ? ':' : ''}
          </span>{' '}
          {comment.previousResolutionReply}
        </p>
      )}
      {comment.reopenReason && (
        <p className='mt-2 text-xs text-studio-ink-muted' data-testid='comment-reopen-reason'>
          {t('scriptReview.comment.reason')} · {comment.reopenReason}
        </p>
      )}
      {comment.resolutionReply && (
        <p
          data-testid='comment-resolution-reply'
          className='mt-2 select-text rounded-md bg-studio-zone px-2 py-1.5 text-xs text-studio-ink-muted'
        >
          <span className='font-semibold'>{t('scriptReview.comment.replyPrefix')}:</span>{' '}
          {comment.resolutionReply}
        </p>
      )}

      {comment.scriptLineId &&
        comment.resolvedInVersionId &&
        comment.resolvedInVersionNumber != null &&
        comment.resolvedInVersionNumber !== comment.scriptVersionNumber && (
          <div className='mt-2'>
            <button
              type='button'
              aria-expanded={compare}
              className={cn(LINK_CLASS, 'text-studio-accent-text')}
              onClick={(e) => {
                e.stopPropagation();
                setCompare(!compare);
              }}
            >
              {t('scriptReview.comment.compare', {
                from: comment.scriptVersionNumber,
                to: comment.resolvedInVersionNumber,
              })}
            </button>
            {compare && (
              <CommentLineComparison comment={comment} resolvedId={comment.resolvedInVersionId} />
            )}
          </div>
        )}

      {canReopen && reason !== null && (
        <div
          className='mt-3 space-y-2 border-t border-studio-line pt-2'
          onClick={(e) => e.stopPropagation()}
        >
          <label className='block space-y-1 text-xs font-semibold text-studio-ink'>
            <span>{t('scriptReview.comment.reason')}</span>
            <Textarea
              autoFocus
              rows={2}
              value={reason}
              maxLength={500}
              required
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {reopenError && <Alert tone='danger' title={reopenError} />}
          <div className='flex justify-end gap-2'>
            <Button size='sm' variant='ghost' disabled={busy} onClick={() => setReason(null)}>
              {t('scriptReview.comment.cancel')}
            </Button>
            <Button
              size='sm'
              variant='primary'
              loading={busy}
              disabled={!reason.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  await onReopenComment(comment.id, reason.trim());
                  setReason(null);
                } catch {
                  setReopenError(t('scriptReview.comment.reopenFailed'));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('scriptReview.comment.reopen')}
            </Button>
          </div>
        </div>
      )}

      {(canClose || canWithdraw) &&
        (pendingResolution ? (
          <div
            className='mt-3 space-y-2 border-t border-studio-line pt-2'
            onClick={(e) => e.stopPropagation()}
          >
            <Input
              autoFocus
              maxLength={500}
              value={replyText}
              aria-label={t('scriptReview.comment.replyPlaceholder')}
              placeholder={t('scriptReview.comment.replyPlaceholder')}
              onChange={(e) => setReplyText(e.target.value)}
            />
            <div className='flex justify-end gap-2'>
              <Button
                size='sm'
                variant='ghost'
                disabled={busy}
                onClick={() => {
                  setPendingResolution(null);
                  setReplyText('');
                }}
              >
                {t('scriptReview.comment.cancel')}
              </Button>
              <Button
                size='sm'
                variant='primary'
                data-testid='comment-confirm-close-btn'
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (onCloseComment)
                      await onCloseComment(comment.id, pendingResolution, replyText);
                    else onResolve?.(comment.id);
                    setPendingResolution(null);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Check className='size-3.5' aria-hidden='true' />
                {pendingResolution === 'Kept'
                  ? t('scriptReview.comment.kept')
                  : t('scriptReview.comment.fixed')}
              </Button>
            </div>
          </div>
        ) : (
          <div
            className='mt-2 flex flex-wrap items-center gap-2'
            onClick={(e) => e.stopPropagation()}
          >
            {canWithdraw && (
              <button
                type='button'
                data-testid='comment-withdraw-btn'
                disabled={busy}
                className={cn(LINK_CLASS, 'text-studio-ink-muted')}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onWithdrawComment?.(comment.id);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t('scriptReview.comment.withdraw')}
              </button>
            )}
            {canClose && (
              <div className='ml-auto flex items-center gap-2'>
                <Button
                  size='sm'
                  variant='ghost'
                  data-testid='comment-close-kept-btn'
                  disabled={busy}
                  onClick={() => setPendingResolution('Kept')}
                >
                  {t('scriptReview.comment.kept')}
                </Button>
                <Button
                  size='sm'
                  variant='secondary'
                  data-testid='comment-close-fixed-btn'
                  disabled={busy}
                  onClick={() => setPendingResolution('Fixed')}
                >
                  <Check className='size-3.5' aria-hidden='true' />
                  {t('scriptReview.comment.fixed')}
                </Button>
              </div>
            )}
          </div>
        ))}
    </article>
  );
};

function CommentLineComparison({
  comment,
  resolvedId,
}: {
  comment: ScriptCommentDto;
  resolvedId: string;
}) {
  const { t } = useTranslation('features');
  const original = useCommentVersion(comment.chapterId, comment.scriptVersionId);
  const resolved = useCommentVersion(comment.chapterId, resolvedId);
  if (original.isError || resolved.isError)
    return <Alert tone='danger' title={t('scriptReview.comment.compareFailed')} />;
  if (!original.data || !resolved.data) return <span role='status'>{t('common.loading')}</span>;
  const matches = (row: ScriptVersionRow) => rowLineId(row) === comment.scriptLineId;
  return (
    <p className='mt-1 rounded-md bg-studio-zone p-2 text-xs text-studio-ink'>
      <del className='text-studio-ink-muted'>
        {original.data.rows.find(matches)?.text ?? t('scriptReview.comment.lineDeleted')}
      </del>{' '}
      <ins className='text-studio-success no-underline'>
        {resolved.data.rows.find(matches)?.text ?? t('scriptReview.comment.lineDeleted')}
      </ins>
    </p>
  );
}

function useCommentVersion(chapterId: string, versionId: string) {
  return useQuery({
    queryKey: ['script-version', chapterId, versionId],
    queryFn: () => chapterService.getScriptVersion(chapterId, versionId),
    staleTime: 60000,
  });
}
