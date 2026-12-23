import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { suggestReworkDue } from '@/shared/lib/handover';

interface ReworkDueFieldProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  testId?: string;
}

/** C2 (ASG-12): người trả sửa chọn hạn sửa; giá trị là ngày địa phương `yyyy-mm-dd`, gửi BE qua `dueInputToIso`. */
export const ReworkDueField: React.FC<ReworkDueFieldProps> = ({
  value,
  onChange,
  disabled,
  testId = 'rework-due',
}) => {
  const { t } = useTranslation('pipeline');
  return (
    <label className='flex items-center gap-2 text-xs font-semibold text-studio-ink-muted'>
      <span className='shrink-0'>{t('taskGridV3.reworkDueLabel')}</span>
      <input
        type='date'
        value={value}
        disabled={disabled}
        min={suggestReworkDue(new Date(), 0)}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testId}
        className='min-w-0 flex-1 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs font-normal text-studio-ink focus:outline-none focus:border-studio-accent disabled:opacity-60'
      />
    </label>
  );
};
