import React from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { StageTaskDto } from '@/types';
import type { StageBreakdownDto } from '@/services/series.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { workStageLabel } from '@/shared/lib/workDisplay';

type TranslateFn = (
  key: string,
  paramsOrFallback?: Record<string, string | number> | string,
  fallback?: string,
) => string;

export interface StepperStage {
  id: string;
  name: string;
  /** Công đoạn chạy song song (Chữ) — viền xanh khi đang làm, ghi "(song song)". */
  isParallel?: boolean;
  /** Công đoạn duyệt cấp chương của Editor — thay cho bước "Duyệt trang cuối". */
  isChapterReview?: boolean;
}

export type StageStepState = 'done' | 'current' | 'parallel' | 'todo';

export interface StageStep {
  key: string;
  label: string;
  state: StageStepState;
  progress?: string;
  note?: string;
}

export interface BuildStageStepsInput {
  phase: ChapterProductionPhase;
  isScriptFrozen: boolean;
  stages: StepperStage[];
  /** Công đoạn có cổng "Editor duyệt bố cục" ngay sau. */
  gateStageId: string | null;
  tasks: StageTaskDto[];
}

interface StageCounts {
  total: number;
  approved: number;
  review: number;
  active: number;
}

const countStage = (stageId: string, tasks: StageTaskDto[]): StageCounts => {
  const counts: StageCounts = { total: 0, approved: 0, review: 0, active: 0 };
  for (const task of tasks) {
    if (task.pipelineStageId !== stageId || task.status === 'Cancelled') continue;
    counts.total += 1;
    if (task.status === 'Approved') counts.approved += 1;
    if (task.status === 'Submitted' || task.status === 'UnderReview') counts.review += 1;
    if (task.status !== 'Unassigned' && task.status !== 'Assigned') counts.active += 1;
  }
  return counts;
};

export function buildChapterStageSteps(
  { phase, isScriptFrozen, stages, gateStageId, tasks }: BuildStageStepsInput,
  t: TranslateFn,
  lang?: 'vi' | 'en',
): StageStep[] {
  const isPre = phase === 'preProduction';
  const isPublished = phase === 'published';
  const isAfterProduction = phase === 'postProduction' || isPublished;
  const steps: StageStep[] = [];

  steps.push({
    key: 'script',
    label: t('production.stageStepper.script', 'Kịch bản'),
    state: !isPre || isScriptFrozen ? 'done' : 'current',
  });
  steps.push({
    key: 'start',
    label: t('production.stageStepper.start', 'Bắt đầu sản xuất'),
    state: !isPre ? 'done' : isScriptFrozen ? 'current' : 'todo',
  });

  let hasCurrent = isPre;
  let allStagesDone = true;
  for (const stage of stages) {
    const name = workStageLabel(stage.name, lang);
    const counts = countStage(stage.id, tasks);
    const isDone = isAfterProduction || (counts.total > 0 && counts.approved === counts.total);
    if (!isDone) allStagesDone = false;
    let state: StageStepState = 'todo';
    if (isDone) state = 'done';
    else if (!isPre && stage.isParallel && counts.active > 0) state = 'parallel';
    else if (!isPre && !stage.isParallel && !hasCurrent) {
      state = 'current';
      hasCurrent = true;
    }
    const hasPageTasks = tasks.some(
      (item) => item.pipelineStageId === stage.id && Boolean(item.pageId),
    );
    steps.push({
      key: stage.id,
      label: stage.isParallel
        ? t('production.stageStepper.parallel', { name }, `${name} (song song)`)
        : name,
      state,
      progress:
        counts.total > 0 && hasPageTasks
          ? t(
              'production.stageStepper.pageProgress',
              { done: counts.approved, total: counts.total },
              `${counts.approved}/${counts.total} trang`,
            )
          : undefined,
      note:
        counts.review > 0
          ? t(
              'production.stageStepper.waitingEditor',
              { count: counts.review },
              `${counts.review} trang chờ Editor`,
            )
          : undefined,
    });
    if (stage.id === gateStageId) {
      steps.push({
        key: `${stage.id}-gate`,
        label: t('production.stageStepper.layoutGate', 'Duyệt bố cục'),
        state: isDone ? 'done' : 'todo',
      });
    }
  }

  const hasChapterReviewStage = stages.some((s) => s.isChapterReview);
  const finalReviewCurrent = !isPre && !isAfterProduction && allStagesDone && !hasCurrent;
  if (!hasChapterReviewStage) {
    steps.push({
      key: 'final-review',
      label: t('production.stageStepper.finalReview', 'Duyệt trang cuối'),
      state: isAfterProduction ? 'done' : finalReviewCurrent ? 'current' : 'todo',
    });
  }
  steps.push({
    key: 'post',
    label: t('production.stageStepper.post', 'Hậu kỳ'),
    state: isPublished ? 'done' : phase === 'postProduction' ? 'current' : 'todo',
    note:
      phase === 'postProduction'
        ? t('production.stageStepper.waitProducer', 'Chờ Producer quyết định')
        : undefined,
  });
  steps.push({
    key: 'publish',
    label: t('production.stageStepper.publish', 'Phát hành'),
    state: isPublished ? 'done' : 'todo',
  });
  return steps;
}

/** Nhãn công đoạn hiện tại của một chương (thẻ chương, thẻ series). */
export function stageLabel(
  phase: ChapterProductionPhase,
  stages: StageBreakdownDto[] | null | undefined,
  t: TranslateFn,
  preferLatestWorked = false,
  lang?: 'vi' | 'en',
): string {
  if (phase === 'preProduction') return t('production.stageStepper.script', 'Kịch bản');
  if (phase === 'postProduction') return t('production.stageStepper.post', 'Hậu kỳ');
  if (phase === 'published') return t('production.stageStepper.publish', 'Phát hành');
  const ordered = [...(stages ?? [])].sort((a, b) => a.stageOrder - b.stageOrder);
  if (preferLatestWorked) {
    const latest = [...ordered]
      .reverse()
      .find((s) => s.inProgress + s.submitted + s.inReview + s.changesRequested + s.approved > 0);
    if (latest) return workStageLabel(latest.name, lang);
  }
  const current = ordered.find((s) => {
    const total =
      s.notStarted + s.inProgress + s.submitted + s.inReview + s.changesRequested + s.approved;
    return total === 0 || s.approved < total;
  });
  return current
    ? workStageLabel(current.name, lang)
    : t('production.stageStepper.finalReview', 'Duyệt trang cuối');
}

export interface ChapterStageStepperProps extends BuildStageStepsInput {
  className?: string;
  compact?: boolean;
}

export const ChapterStageStepper: React.FC<ChapterStageStepperProps> = ({
  className,
  compact = false,
  ...input
}) => {
  const { t, lang } = useTranslation();
  const steps = buildChapterStageSteps(input, t, lang);

  if (compact) {
    const step = steps.find((item) => item.state === 'current');
    if (!step) return null;
    return (
      <p className='text-sm text-studio-ink-muted'>
        {t('production.contributorFrame.currentStage')} ·{' '}
        <strong className='font-semibold text-studio-ink'>{step.label}</strong>
        {step.note && <> · {step.note}</>}
      </p>
    );
  }

  return (
    <ol
      aria-label={t('production.stageStepper.aria', 'Công đoạn của chương')}
      className={cn('flex items-stretch gap-1.5 overflow-x-auto pb-1', className)}
    >
      {steps.map((step) => (
        <li
          key={step.key}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className={cn(
            'min-w-[5.5rem] flex-1 shrink-0 rounded-lg border px-2 py-1.5',
            step.state === 'current' && 'border-studio-accent-text bg-studio-accent-soft/70',
            step.state === 'parallel' && 'border-blue-400 bg-studio-paper-pure',
            step.state === 'done' && 'border-studio-line-soft/80 bg-studio-paper-pure',
            step.state === 'todo' && 'border-studio-line-soft/80 bg-studio-paper-warm/60',
          )}
        >
          <div className='flex items-start gap-1.5'>
            {step.state === 'done' ? (
              <span
                className={cn(
                  'mt-px grid size-4 shrink-0 place-items-center rounded-full text-white',
                  toneTokens.ok.dot,
                )}
              >
                <Check className='size-3' aria-hidden='true' />
              </span>
            ) : (
              <span
                className={cn(
                  'mt-1 size-2 shrink-0 rounded-full',
                  step.state === 'current'
                    ? toneTokens.brand.dot
                    : step.state === 'parallel'
                      ? toneTokens.doing.dot
                      : toneTokens.todo.dot,
                )}
                aria-hidden='true'
              />
            )}
            <span
              className={cn(
                'line-clamp-2 min-w-0 break-words text-xs font-semibold leading-tight',
                step.state === 'todo' ? 'text-studio-ink-subtle' : 'text-studio-ink',
              )}
            >
              {step.label}
            </span>
          </div>
          {(step.progress || step.note) && (
            <div className='mt-1 space-y-0.5 text-xs text-studio-ink-subtle'>
              {step.progress && <div>{step.progress}</div>}
              {step.note && <div className={toneTokens.warn.text}>{step.note}</div>}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
};
