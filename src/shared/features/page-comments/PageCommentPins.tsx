import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { PageCommentDto, PageCommentStatus } from '@/services/pageComment.service';

const PIN_COLOR_CLASS: Record<PageCommentStatus, string> = {
  Open: 'bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover border-white',
  Resolved: 'bg-stone-500 text-white border-white',
  ConvertedToRework: 'bg-studio-danger text-studio-paper-pure border-white',
};

export interface PageCommentPinsProps {
  /** Góp ý của một trang; góp ý không có toạ độ bị bỏ qua. */
  comments: PageCommentDto[];
  /** Ghim nháp (toạ độ 0..1) đang chờ gửi. */
  draft?: { pinX: number; pinY: number } | null;
  className?: string;
}

/**
 * Ghim góp ý (Q31) vẽ theo toạ độ tỉ lệ 0..1 trên ảnh trang, cùng hệ toạ độ với SeriesReaderView.
 * Đặt trong khung `relative` có cùng kích thước với ảnh trang.
 */
export const PageCommentPins: React.FC<PageCommentPinsProps> = ({ comments, draft, className }) => {
  const { t } = useTranslation('production');
  const pinned = comments.filter((c) => c.pinX != null && c.pinY != null);
  if (pinned.length === 0 && !draft) return null;
  return (
    <div
      className={cn('absolute inset-0 pointer-events-none z-10', className)}
      data-testid='page-comment-pins'
    >
      {pinned.map((pin, idx) => {
        const label = t('production.readTab.pin.pinAria', {
          index: idx + 1,
          author: pin.authorName,
          message: pin.message,
        });
        return (
          <span
            key={pin.id}
            role='img'
            aria-label={label}
            title={label}
            data-testid={`page-comment-pin-${pin.id}`}
            style={{ left: `${(pin.pinX ?? 0) * 100}%`, top: `${(pin.pinY ?? 0) * 100}%` }}
            className={cn(
              'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex size-6 items-center justify-center rounded-full border-2 text-xs font-bold shadow-md',
              PIN_COLOR_CLASS[pin.status],
            )}
          >
            {idx + 1}
          </span>
        );
      })}
      {draft && (
        <span
          aria-hidden='true'
          data-testid='page-comment-pin-draft'
          style={{ left: `${draft.pinX * 100}%`, top: `${draft.pinY * 100}%` }}
          className='absolute -translate-x-1/2 -translate-y-1/2 size-6 rounded-full border-2 border-white bg-studio-accent ring-4 ring-studio-accent-border shadow-md animate-pulse'
        />
      )}
    </div>
  );
};
