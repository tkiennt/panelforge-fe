import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';

/** Ô nhập lý do bắt buộc, thay cho window.prompt (mở lại / bỏ yêu cầu sửa, bỏ qua phát hiện, mở lại kịch bản). */
export const ReasonForm: React.FC<{
  label: string;
  confirmLabel: string;
  busy?: boolean;
  tone?: 'danger' | 'neutral';
  initialValue?: string;
  onConfirm: (text: string) => void;
  onCancel: () => void;
}> = ({
  label,
  confirmLabel,
  busy = false,
  tone = 'danger',
  initialValue = '',
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation('review');
  const [text, setText] = useState(initialValue);
  return (
    <div className='mt-2 space-y-2'>
      <label className='block text-xs font-semibold text-studio-ink-muted'>
        {label}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          autoFocus
          className='mt-1 w-full resize-y border border-studio-line-control bg-studio-paper-pure px-2 py-1.5 text-sm font-normal text-studio-ink focus:border-studio-accent focus:outline-none'
        />
      </label>
      <div className='flex justify-end gap-2'>
        <button
          type='button'
          onClick={onCancel}
          className='min-h-8 cursor-pointer border border-studio-line-control bg-studio-paper-pure px-3 py-1 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
        >
          {t('scriptReview.common.cancel')}
        </button>
        <button
          type='button'
          disabled={!text.trim() || busy}
          onClick={() => onConfirm(text.trim())}
          className={`min-h-8 cursor-pointer px-3 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
            tone === 'danger'
              ? 'border border-studio-danger/30 bg-studio-paper-pure text-studio-danger hover:bg-studio-danger-soft'
              : 'bg-studio-ink text-studio-paper-pure hover:opacity-90'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
};
