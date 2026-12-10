// Lucian UX/UI Prompt #444 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#444
import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import '@/styles/modules/lucian/lucian-444-ai-steps.css';
import type {
  AiChapterSubmissionState,
  AiPageReviewStateDto,
} from '@/services/aiImageDrafts.service';

export type AiStepStatus = 'done' | 'current' | 'todo' | 'attention';

export const AI_CHAPTER_STEPS = [
  'script',
  'images',
  'text',
  'translate',
  'submit',
  'review',
] as const;
export type AiChapterStep = (typeof AI_CHAPTER_STEPS)[number];

/**
 * Plan 19 §6.4: một chương ảnh AI đi qua các bước kịch bản → chốt ảnh → lớp chữ → (dịch) → nộp → Producer duyệt. Lớp chữ và bản dịch do server
 * kiểm khi nộp, nên khi đủ ảnh thì các bước Lớp chữ, Dịch và Nộp cùng mở. Bước Dịch chỉ hiện khi Producer đã mở bản dịch (§6.7).
 */
export const aiChapterStepStatuses = (
  state: AiChapterSubmissionState | undefined,
  pages: AiPageReviewStateDto[],
  chapterStarted = true,
): Record<AiChapterStep, AiStepStatus> => {
  if (!chapterStarted) {
    return {
      script: 'current',
      images: 'todo',
      text: 'todo',
      translate: 'todo',
      submit: 'todo',
      review: 'todo',
    };
  }
  if (state === 'Submitted' || state === 'Returned') {
    const allApproved = pages.length > 0 && pages.every((p) => p.state === 'Approved');
    return {
      script: 'done',
      images: 'done',
      text: 'done',
      translate: 'done',
      submit: 'done',
      review: state === 'Returned' ? 'attention' : allApproved ? 'done' : 'current',
    };
  }
  const imagesDone =
    pages.length > 0 && pages.every((p) => p.state === 'AwaitingReview' || p.state === 'Approved');
  const anyReturned = pages.some((p) => p.state === 'ChangesRequested');
  if (!imagesDone)
    return {
      script: 'done',
      images: anyReturned ? 'attention' : 'current',
      text: 'todo',
      translate: 'todo',
      submit: 'todo',
      review: 'todo',
    };
  return {
    script: 'done',
    images: 'done',
    text: 'current',
    translate: 'current',
    submit: 'current',
    review: 'todo',
  };
};

const STEP_CLASS: Record<AiStepStatus, string> = {
  done: 'is-done',
  current: 'is-cur',
  attention: 'is-attn',
  todo: '',
};

export interface AiChapterStepsProps {
  statuses: Record<AiChapterStep, AiStepStatus>;
  /** Producer đã mở bản dịch cho chương: hiện bước Dịch. */
  showTranslate?: boolean;
  /** Dòng ngắn dưới dải bước: việc cần làm tiếp theo. */
  hint?: React.ReactNode;
  /** Nút hành động của bước hiện tại (bên phải). */
  actions?: React.ReactNode;
  'data-testid'?: string;
}

/** Dải bước dùng chung cho Editor (màn AI sinh ảnh) và Producer (màn duyệt). */
export const AiChapterSteps: React.FC<AiChapterStepsProps> = ({
  statuses,
  showTranslate = false,
  hint,
  actions,
  'data-testid': testId,
}) => {
  const { t } = useTranslation();
  const steps = AI_CHAPTER_STEPS.filter((step) => showTranslate || step !== 'translate');
  return (
    <section
      className='flex flex-col gap-2 rounded-xl border border-studio-line-soft bg-studio-paper-pure px-5 py-4'
      aria-label={t('features.aiStudio.steps.label')}
      data-testid={testId}
    >
      <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-3'>
        {/* Lucian UX/UI Prompt #444 Checkout steps (lucian-444-ai-steps.css) */}
        <ol className='u444a-st'>
          {steps.map((step, i) => {
            const status = statuses[step];
            const prevDone = i > 0 && statuses[steps[i - 1]] === 'done';
            return (
              <li
                key={step}
                className={cn('u444a-s', STEP_CLASS[status])}
                data-step={step}
                data-status={status}
                aria-current={status === 'current' || status === 'attention' ? 'step' : undefined}
              >
                {i > 0 && (
                  <span className={cn('u444a-ln', prevDone && 'is-on')} aria-hidden='true'>
                    <i />
                  </span>
                )}
                <span className='u444a-dot' aria-hidden='true'>
                  <b>{i + 1}</b>
                  <svg viewBox='0 0 24 24'>
                    <path d='m5.5 12.5 4 4 9-9.5' />
                  </svg>
                </span>
                <span>
                  {t(`features.aiStudio.steps.${step}`)}
                  <span className='sr-only'>
                    {' '}
                    · {t(`features.aiStudio.steps.status.${status}`)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        {actions && <div className='flex flex-wrap items-center gap-2'>{actions}</div>}
      </div>
      {hint && <p className='text-xs text-studio-ink-muted'>{hint}</p>}
    </section>
  );
};
