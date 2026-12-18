import React, { useId } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface AiImageSeriesSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** false = Studio chưa bật AI: khoá công tắc và nói lý do. null/undefined = chưa biết, không khoá. */
  studioAiEnabled?: boolean | null;
  /** true = Administrator đã tắt sinh ảnh AI cho mọi Studio (plan 24): khoá công tắc và nói lý do. */
  adminDisabled?: boolean;
  disabled?: boolean;
  testId?: string;
  className?: string;
}

/**
 * Q45 (Plan 19): công tắc "Cho phép dùng AI sinh ảnh" ở cấp Series, dùng chung cho modal tạo Series và Cài đặt Series.
 * Bật = Artist được giao ô dùng AI vẽ trang ở bước Pencil, Ink, Color; Artist kiểm và chọn, Editor duyệt; tắt = không gửi kịch bản/Bible ra ngoài.
 */
export const AiImageSeriesSwitch: React.FC<AiImageSeriesSwitchProps> = ({
  checked,
  onChange,
  studioAiEnabled,
  adminDisabled = false,
  disabled,
  testId = 'series-ai-image-switch',
  className,
}) => {
  const { t } = useTranslation();
  const hintId = useId();
  const locked = adminDisabled || studioAiEnabled === false;
  const isDisabled = Boolean(disabled) || (locked && !checked);

  return (
    <label
      className={cn(
        'flex items-start justify-between gap-4 rounded-xl border p-3.5 transition-colors',
        checked
          ? 'border-violet-300 bg-violet-50/70 dark:border-violet-800 dark:bg-violet-950/30'
          : 'border-studio-line-soft bg-studio-paper-pure',
        isDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
        className,
      )}
    >
      <span className='flex min-w-0 items-start gap-2.5'>
        <Sparkles aria-hidden='true' className='mt-0.5 h-4 w-4 shrink-0 text-violet-600' />
        <span className='flex min-w-0 flex-col gap-1'>
          <span className='text-sm font-semibold text-studio-ink'>
            {t('features.aiStudio.switch.label')}
          </span>
          <span id={hintId} className='text-xs leading-relaxed text-studio-ink-muted'>
            {adminDisabled
              ? t('features.aiStudio.switch.adminOff')
              : locked
                ? t('features.aiStudio.switch.studioOff')
                : t('features.aiStudio.switch.hint')}
          </span>
        </span>
      </span>
      <span className='relative mt-0.5 inline-flex shrink-0 items-center'>
        <input
          type='checkbox'
          role='switch'
          data-testid={testId}
          aria-describedby={hintId}
          checked={checked}
          disabled={isDisabled}
          onChange={(e) => onChange(e.target.checked)}
          className='peer sr-only'
        />
        <span
          aria-hidden='true'
          className={cn(
            'h-6 w-11 rounded-full transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-violet-500/40',
            checked ? 'bg-violet-600' : 'bg-stone-300 dark:bg-stone-600',
            isDisabled && 'opacity-50',
          )}
        />
        <span
          aria-hidden='true'
          className={cn(
            'pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-studio-paper-pure shadow-xs transition-transform duration-150',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </span>
    </label>
  );
};
