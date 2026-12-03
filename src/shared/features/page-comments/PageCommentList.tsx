import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { cn } from '@/lib/utils';
import type { ChangeRequestDto } from '@/types/pipeline';
import type { PageCommentDto, PageCommentStatus } from '@/services/pageComment.service';

export interface PageCommentListProps {
  comments: PageCommentDto[];
  /** Phiếu sửa của trang, hiện trước ghi chú (màn Đọc của Producer). */
  changeRequests?: ChangeRequestDto[];
  panels?: Array<{ id: string; panelNumber: number }>;
  /** Hiện dòng "chưa có nhận xét" khi danh sách rỗng. */
  showEmpty?: boolean;
  emptyText?: string;
  /** Chip theo trạng thái ghi chú thay cho chip "Ghi chú" chung. */
  showStatus?: boolean;
  renderCommentActions?: (comment: PageCommentDto) => React.ReactNode;
  className?: string;
}

const COMMENT_STATUS_CHIP: Record<
  PageCommentStatus,
  { key: string; fallback: string; chip: string }
> = {
  Open: {
    key: 'production.readTab.commentStatusOpen',
    fallback: 'Đang mở',
    chip: toneTokens.warn.chip,
  },
  Resolved: {
    key: 'production.readTab.commentStatusResolved',
    fallback: 'Đã đóng',
    chip: toneTokens.ok.chip,
  },
  ConvertedToRework: {
    key: 'production.readTab.commentStatusConverted',
    fallback: 'Đã thành yêu cầu sửa',
    chip: toneTokens.bad.chip,
  },
};

export const PageCommentList: React.FC<PageCommentListProps> = ({
  comments,
  changeRequests = [],
  panels = [],
  showEmpty = true,
  emptyText,
  showStatus = false,
  renderCommentActions,
  className,
}) => {
  const { t } = useTranslation();

  if (changeRequests.length + comments.length === 0) {
    return showEmpty ? (
      <p className='text-xs text-studio-ink-subtle dark:text-stone-400 italic m-0 py-2'>
        {emptyText ?? t('production.readTab.noComments', 'Chưa có nhận xét cho trang này.')}
      </p>
    ) : null;
  }

  return (
    <div className={cn('space-y-2 max-h-[380px] overflow-y-auto pr-1', className)}>
      {changeRequests.map((cr) => {
        const panelObj = panels.find((p) => p.id === cr.panelId);
        const panelCode = cr.panelId
          ? panelObj
            ? `K${panelObj.panelNumber}`
            : t('production.readTab.panelUnknown', 'Khung')
          : t('production.readTab.pageCommentHeader', 'Trang');

        let layerLabel: string | null = null;
        if (cr.layer === 'Lettering') {
          layerLabel = t('production.readTab.letteringLayer', 'Chữ');
        } else if (cr.layer === 'Artwork') {
          layerLabel = t('production.readTab.artworkLayer', 'Tranh');
        }

        const headerText = layerLabel ? `${panelCode} · ${layerLabel}` : panelCode;

        let chipText = t('production.readTab.commentLabel', 'Ghi chú');
        let chipClass = toneTokens.todo.chip;

        if (cr.status === 'Open' && cr.objectionReason) {
          chipText = t('production.readTab.disputeSimple', 'Phản đối');
          chipClass = toneTokens.bad.chip;
        } else if (cr.status === 'Open') {
          chipText = t('production.readTab.reworkDoing', 'Đang sửa');
          chipClass = toneTokens.doing.chip;
        } else if (cr.status === 'Resolved') {
          chipText = t('production.readTab.reworkResolved', 'Đã nộp lại');
          chipClass = toneTokens.warn.chip;
        } else if (cr.status === 'Verified') {
          chipText = t('production.readTab.reworkVerified', 'Đã xác nhận');
          chipClass = toneTokens.ok.chip;
        } else if (cr.status === 'Rejected') {
          chipText = t('production.readTab.reworkRejected', 'Đã bác');
          chipClass = toneTokens.todo.chip;
        }

        return (
          <div
            key={cr.id}
            className='p-2.5 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 shadow-2xs text-xs'
          >
            <div className='flex items-center justify-between gap-2 mb-1'>
              <span className='font-bold text-studio-ink dark:text-stone-100'>{headerText}</span>
              <span
                className={cn(
                  'font-medium text-xs rounded-full px-2 py-0.5 border whitespace-nowrap',
                  chipClass,
                )}
              >
                {chipText}
              </span>
            </div>
            <div className='text-xs text-studio-ink dark:text-stone-200 my-1 leading-relaxed'>
              {cr.description}
            </div>
            {cr.objectionReason && (
              <div className='text-xs text-stone-600 dark:text-stone-300 mt-1.5 pl-2 border-l-2 border-rose-500 bg-rose-50/40 dark:bg-rose-950/20 py-0.5 rounded-r'>
                {cr.objectionReason}
              </div>
            )}
          </div>
        );
      })}

      {comments.map((comment) => {
        const statusChip = showStatus ? COMMENT_STATUS_CHIP[comment.status] : null;
        return (
          <div
            key={comment.id}
            className='p-2.5 rounded-lg border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 shadow-2xs text-xs'
            data-testid={`page-comment-${comment.id}`}
          >
            <div className='flex items-center justify-between gap-2 mb-1'>
              <span className='font-bold text-studio-ink dark:text-stone-100'>
                {comment.panelNumber
                  ? `K${comment.panelNumber} · ${t('production.readTab.commentLabel', 'Ghi chú')}`
                  : t('production.readTab.pageCommentHeader', 'Ghi chú trang')}
              </span>
              <span
                className={cn(
                  'font-medium text-xs rounded-full px-2 py-0.5 border whitespace-nowrap',
                  statusChip ? statusChip.chip : toneTokens.todo.chip,
                )}
              >
                {statusChip
                  ? t(statusChip.key, statusChip.fallback)
                  : t('production.readTab.commentLabel', 'Ghi chú')}
              </span>
            </div>
            <div className='text-xs text-studio-ink dark:text-stone-200 my-1 leading-relaxed'>
              {comment.message}
            </div>
            {comment.authorName && (
              <div className='text-xs text-studio-ink-faint dark:text-stone-500'>
                {comment.authorName}
              </div>
            )}
            {showStatus && comment.resolutionNote && (
              <div className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-1 italic'>
                {comment.resolutionNote}
              </div>
            )}
            {renderCommentActions?.(comment)}
          </div>
        );
      })}
    </div>
  );
};
