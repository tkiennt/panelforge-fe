import React from 'react';
import { Button } from '@/shared/ui';
import { StatusText } from '@/shared/ui/dashboard/StatusText';

/**
 * Hai quyết định của cổng duyệt (CF3 bước 6–7): trả bài kèm nhận xét chung bắt buộc (BR-06) hoặc duyệt.
 * Lý do bị chặn luôn hiện bằng chữ, không chỉ bằng nút mờ.
 */
export const DecisionBar: React.FC<{
  summary: string;
  onSummaryChange: (v: string) => void;
  labels: {
    summary: string;
    summaryPlaceholder: string;
    summaryRequired: string;
    returnAction: string;
    approve: string;
    approveAndNext?: string;
  };
  warning?: string | null;
  returnBlocker?: string | null;
  approveBlocker: string | null;
  busy: 'return' | 'approve' | null;
  onReturn: () => void;
  onApprove: () => void;
  onApproveAndNext?: () => void;
  /** Ô thêm dưới nhận xét (vd hạn sửa khi trả bài); mặc định không có. */
  extra?: React.ReactNode;
}> = ({
  summary,
  onSummaryChange,
  labels,
  warning,
  returnBlocker,
  approveBlocker,
  busy,
  onReturn,
  onApprove,
  onApproveAndNext,
  extra,
}) => (
  <div className='shrink-0 space-y-3 border-t border-studio-ink bg-studio-paper-pure p-4'>
    <label className='block text-sm font-semibold text-studio-ink'>
      {labels.summary}
      <textarea
        value={summary}
        onChange={(e) => onSummaryChange(e.target.value)}
        rows={2}
        placeholder={labels.summaryPlaceholder}
        className='mt-1 w-full resize-y border border-studio-line-control bg-studio-paper-pure px-3 py-2 text-sm font-normal text-studio-ink focus:border-studio-accent focus:outline-none'
      />
    </label>
    {extra}
    {warning && (
      <StatusText tone='todo' className='flex'>
        {warning}
      </StatusText>
    )}
    {returnBlocker && <p className='text-xs text-studio-ink-muted'>{returnBlocker}</p>}
    {approveBlocker && <p className='text-xs text-studio-ink-muted'>{approveBlocker}</p>}
    <div className='flex flex-wrap gap-2'>
      <Button
        size='sm'
        className='min-h-10 min-w-36 flex-1'
        onClick={onReturn}
        disabled={!summary.trim() || !!returnBlocker || busy === 'return'}
        title={!summary.trim() ? labels.summaryRequired : undefined}
      >
        {labels.returnAction}
      </Button>
      <Button
        variant='primary'
        size='sm'
        className='min-h-10 min-w-36 flex-1'
        onClick={onApprove}
        disabled={!!approveBlocker || busy === 'approve'}
      >
        {labels.approve}
      </Button>
      {onApproveAndNext && labels.approveAndNext && (
        <Button
          size='sm'
          className='min-h-10 w-full'
          data-testid='decision-approve-next-btn'
          onClick={onApproveAndNext}
          disabled={!!approveBlocker || busy === 'approve'}
        >
          {labels.approveAndNext}
        </Button>
      )}
    </div>
  </div>
);
