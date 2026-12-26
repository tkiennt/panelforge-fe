import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { StatusText, type StatusTextTone } from '@/shared/ui/dashboard/StatusText';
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
  /** Trạng thái ghi chú thay cho nhãn "Ghi chú" chung. */
  showStatus?: boolean;
  renderCommentActions?: (comment: PageCommentDto) => React.ReactNode;
  className?: string;
}

const COMMENT_STATUS: Record<
  PageCommentStatus,
  { key: string; fallback: string; tone: StatusTextTone }
> = {
  Open: {
    key: 'production.readTab.commentStatusOpen',
    fallback: 'Đang mở',
    tone: 'todo',
  },
  Resolved: {
    key: 'production.readTab.commentStatusResolved',
    fallback: 'Đã đóng',
    tone: 'done',
  },
  ConvertedToRework: {
    key: 'production.readTab.commentStatusConverted',
    fallback: 'Đã thành yêu cầu sửa',
    tone: 'rework',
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
      <p className='text-xs text-studio-ink-subtle italic m-0 py-2'>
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

        let statusText = t('production.readTab.commentLabel', 'Ghi chú');
        let tone: StatusTextTone = 'waiting';

        if (cr.status === 'Open' && cr.objectionReason) {
          statusText = t('production.readTab.disputeSimple', 'Phản đối');
          tone = 'rework';
        } else if (cr.status === 'Open') {
          statusText = t('production.readTab.reworkDoing', 'Đang sửa');
          tone = 'waiting';
        } else if (cr.status === 'Resolved') {
          statusText = t('production.readTab.reworkResolved', 'Đã nộp lại');
          tone = 'todo';
        } else if (cr.status === 'Verified') {
          statusText = t('production.readTab.reworkVerified', 'Đã xác nhận');
          tone = 'done';
        } else if (cr.status === 'Rejected') {
          statusText = t('production.readTab.reworkRejected', 'Đã bác');
          tone = 'done';
        }

        return (
          <div key={cr.id} className='border-l border-studio-line py-1 pl-3 text-xs'>
            <div className='flex items-center justify-between gap-2 mb-1'>
              <span className='font-bold text-studio-ink'>{headerText}</span>
              <StatusText tone={tone}>{statusText}</StatusText>
            </div>
            <div className='text-xs text-studio-ink my-1 leading-relaxed'>{cr.description}</div>
            {cr.objectionReason && (
              <div className='text-xs text-studio-ink-muted mt-1.5 pl-2 border-l-2 border-studio-danger bg-studio-danger-soft py-0.5'>
                {cr.objectionReason}
              </div>
            )}
          </div>
        );
      })}

      {comments.map((comment) => {
        const status = showStatus ? COMMENT_STATUS[comment.status] : null;
        return (
          <div
            key={comment.id}
            className='border-l border-studio-line py-1 pl-3 text-xs'
            data-testid={`page-comment-${comment.id}`}
          >
            <div className='flex items-center justify-between gap-2 mb-1'>
              <span className='font-bold text-studio-ink'>
                {comment.panelNumber
                  ? `K${comment.panelNumber} · ${t('production.readTab.commentLabel', 'Ghi chú')}`
                  : t('production.readTab.pageCommentHeader', 'Ghi chú trang')}
              </span>
              <StatusText tone={status?.tone ?? 'waiting'}>
                {status
                  ? t(status.key, status.fallback)
                  : t('production.readTab.commentLabel', 'Ghi chú')}
              </StatusText>
            </div>
            <div className='text-xs text-studio-ink my-1 leading-relaxed'>{comment.message}</div>
            {comment.authorName && (
              <div className='text-xs text-studio-ink-subtle'>{comment.authorName}</div>
            )}
            {showStatus && comment.resolutionNote && (
              <div className='text-xs text-studio-ink-subtle mt-1 italic'>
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
