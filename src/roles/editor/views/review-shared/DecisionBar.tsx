import React from 'react';
import { AlertTriangle, ArrowDown, CheckCircle2, CornerUpLeft } from 'lucide-react';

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
  <div className='shrink-0 space-y-3 border-t border-studio-line-soft bg-studio-hover p-4'>
    <label className='block text-sm font-semibold text-studio-ink'>
      {labels.summary}
      <textarea
        value={summary}
        onChange={(e) => onSummaryChange(e.target.value)}
        rows={2}
        placeholder={labels.summaryPlaceholder}
        className='mt-1 w-full resize-y rounded-md border border-studio-line-soft bg-studio-paper-pure px-3 py-2 text-sm font-normal text-studio-ink focus:border-studio-accent focus:outline-none'
      />
    </label>
    {extra}
    {warning && (
      <p className='flex items-start gap-1.5 text-xs text-studio-warning'>
        <AlertTriangle className='mt-0.5 h-3.5 w-3.5 shrink-0' aria-hidden='true' />
        {warning}
      </p>
    )}
    {returnBlocker && <p className='text-xs text-studio-ink-muted'>{returnBlocker}</p>}
    {approveBlocker && <p className='text-xs text-studio-ink-muted'>{approveBlocker}</p>}
    <div className='flex flex-wrap gap-2'>
      <button
        type='button'
        onClick={onReturn}
        disabled={!summary.trim() || !!returnBlocker || busy === 'return'}
        title={!summary.trim() ? labels.summaryRequired : undefined}
        className='inline-flex min-w-40 flex-1 items-center justify-center gap-1.5 rounded-full border border-studio-danger/30 bg-studio-paper-pure px-3 py-2 text-xs font-semibold text-studio-danger hover:bg-studio-danger-soft disabled:cursor-not-allowed disabled:opacity-50'
      >
        <CornerUpLeft className='h-4 w-4' aria-hidden='true' />
        {labels.returnAction}
      </button>
      <button
        type='button'
        onClick={onApprove}
        disabled={!!approveBlocker || busy === 'approve'}
        className='inline-flex min-w-40 flex-1 items-center justify-center gap-1.5 rounded-full bg-studio-success px-3 py-2 text-xs font-semibold text-studio-paper-pure hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
      >
        <CheckCircle2 className='h-4 w-4' aria-hidden='true' />
        {labels.approve}
      </button>
      {onApproveAndNext && labels.approveAndNext && (
        <button
          type='button'
          data-testid='decision-approve-next-btn'
          onClick={onApproveAndNext}
          disabled={!!approveBlocker || busy === 'approve'}
          className='inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-studio-success/40 bg-studio-mint-soft px-3 py-2 text-xs font-semibold text-studio-success hover:bg-studio-mint-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
        >
          <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
          <span>{labels.approveAndNext}</span>
          <ArrowDown className='h-3.5 w-3.5' aria-hidden='true' />
        </button>
      )}
    </div>
  </div>
);
