import React, { useId } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { ReworkCandidatesDto } from '@/types/pipeline';
import type { ReworkReceiverChoice } from '@/roles/editor/hooks/useStageTaskPageReview';
import { Alert, MemberSelect } from '@/shared/ui';
import { ChoiceInput } from '@/shared/ui/Pressable';

/**
 * UHC-08 (spec V3 §12.2): người nộp ô đã rời Studio. Editor chọn người được gợi ý, người khác
 * đúng vai, hoặc để Producer giao. Nhãn nút Yêu cầu sửa giữ nguyên.
 */
export const DepartedHolderChoice: React.FC<{
  candidates: ReworkCandidatesDto;
  value: ReworkReceiverChoice;
  onChange: (next: ReworkReceiverChoice) => void;
  disabled?: boolean;
}> = ({ candidates, value, onChange, disabled }) => {
  const { t } = useTranslation();
  const name = useId();
  const otherId = useId();
  const suggestedIds = new Set(candidates.suggestions.map((s) => s.userId));
  const others = candidates.receivers
    .filter((r) => !suggestedIds.has(r.userId))
    .map((r) => ({
      userId: r.userId,
      fullName: r.fullName,
      role: t(`workspace.producerStudioOverview.dashboard.roles.${r.role.toUpperCase()}`, r.role),
    }));

  const radio = (
    key: string,
    checked: boolean,
    next: ReworkReceiverChoice,
    label: React.ReactNode,
    hint?: string,
  ) => (
    <label key={key} className='flex cursor-pointer items-start gap-2 text-sm text-studio-ink'>
      <ChoiceInput
        type='radio'
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(next)}
        className='mt-1'
        data-testid={`departed-choice-${key}`}
      />
      <span className='min-w-0'>
        <span className='block font-semibold'>{label}</span>
        {hint && <span className='block text-xs text-studio-ink-subtle'>{hint}</span>}
      </span>
    </label>
  );

  return (
    <Alert
      tone='warning'
      title={t('production.review.departed.title')}
      data-testid='departed-holder-choice'
    >
      <p className='text-xs'>
        {t('production.review.departed.body', { name: candidates.holderName ?? '' })}
      </p>
      <fieldset className='mt-2 space-y-2'>
        <legend className='sr-only'>{t('production.review.departed.legend')}</legend>
        {candidates.suggestions.map((s) =>
          radio(
            s.userId,
            value.kind === 'suggested' && value.userId === s.userId,
            { kind: 'suggested', userId: s.userId },
            s.fullName,
            t(`production.review.departed.reason.${s.reason}`),
          ),
        )}
        {others.length > 0 && (
          <div className='space-y-1'>
            {radio(
              'other',
              value.kind === 'other',
              { kind: 'other', userId: value.kind === 'other' ? value.userId : '' },
              t('production.review.departed.other'),
            )}
            {value.kind === 'other' && (
              <MemberSelect
                id={otherId}
                size='sm'
                className='ml-6'
                members={others}
                value={value.userId}
                onChange={(userId) => onChange({ kind: 'other', userId })}
                placeholder={t('production.review.departed.pickPerson')}
                aria-label={t('production.review.departed.other')}
                disabled={disabled}
                data-testid='departed-choice-other-select'
              />
            )}
          </div>
        )}
        {radio(
          'producer',
          value.kind === 'producer',
          { kind: 'producer', userId: '' },
          t('production.review.departed.producer'),
        )}
      </fieldset>
    </Alert>
  );
};
