import React from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type {
  AiChapterSubmissionState,
  AiPageReviewStateDto,
} from '@/services/aiImageDrafts.service';

export type AiStepStatus = 'done' | 'current' | 'todo' | 'attention';

export const AI_CHAPTER_STEPS = ['images', 'text', 'submit', 'review'] as const;
export type AiChapterStep = (typeof AI_CHAPTER_STEPS)[number];

/**
 * Plan 19 §6.4: một chương ảnh AI đi qua 4 bước (chốt ảnh → lớp chữ → nộp → Producer duyệt). Lớp chữ do server kiểm khi nộp,
 * nên khi đủ ảnh thì bước Lớp chữ và Nộp cùng mở.
 */
export const aiChapterStepStatuses = (
  state: AiChapterSubmissionState | undefined,
  pages: AiPageReviewStateDto[],
): Record<AiChapterStep, AiStepStatus> => {
  if (state === 'Submitted' || state === 'Returned') {
    const allApproved = pages.length > 0 && pages.every((p) => p.state === 'Approved');
    return {
      images: 'done',
      text: 'done',
      submit: 'done',
      review: state === 'Returned' ? 'attention' : allApproved ? 'done' : 'current',
    };
  }
  const imagesDone =
    pages.length > 0 && pages.every((p) => p.state === 'AwaitingReview' || p.state === 'Approved');
  const anyReturned = pages.some((p) => p.state === 'ChangesRequested');
  if (!imagesDone)
    return {
      images: anyReturned ? 'attention' : 'current',
      text: 'todo',
      submit: 'todo',
      review: 'todo',
    };
  return { images: 'done', text: 'current', submit: 'current', review: 'todo' };
};

const DOT: Record<AiStepStatus, string> = {
  done: 'border-emerald-600 bg-emerald-600 text-white',
  current:
    'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300',
  attention: 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  todo: 'border-studio-line bg-studio-paper-pure text-studio-ink-muted',
};

export interface AiChapterStepsProps {
  statuses: Record<AiChapterStep, AiStepStatus>;
  /** Dòng ngắn dưới dải bước: việc cần làm tiếp theo. */
  hint?: React.ReactNode;
  /** Nút hành động của bước hiện tại (bên phải). */
  actions?: React.ReactNode;
  'data-testid'?: string;
}

/** Dải 4 bước dùng chung cho Editor (màn AI sinh ảnh) và Producer (màn duyệt). */
export const AiChapterSteps: React.FC<AiChapterStepsProps> = ({
  statuses,
  hint,
  actions,
  'data-testid': testId,
}) => {
  const { t } = useTranslation();
  return (
    <section
      className='flex flex-col gap-2 rounded-xl border border-studio-line-soft bg-studio-paper-pure px-4 py-3'
      aria-label={t('features.aiStudio.steps.label')}
      data-testid={testId}
    >
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <ol className='flex flex-wrap items-center gap-x-2 gap-y-1'>
          {AI_CHAPTER_STEPS.map((step, i) => {
            const status = statuses[step];
            return (
              <li
                key={step}
                className='flex items-center gap-2'
                data-step={step}
                data-status={status}
                aria-current={status === 'current' ? 'step' : undefined}
              >
                {i > 0 && <span className='h-px w-5 bg-studio-line' aria-hidden='true' />}
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                    DOT[status],
                  )}
                  aria-hidden='true'
                >
                  {status === 'done' ? <Check className='h-3.5 w-3.5' /> : i + 1}
                </span>
                <span
                  className={cn(
                    'text-xs',
                    status === 'todo' ? 'text-studio-ink-muted' : 'font-semibold text-studio-ink',
                  )}
                >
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
