import React from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';

export interface ProductionStageStepperProps {
  phase: ChapterProductionPhase;
  productionStagesText: string;
}

export const ProductionStageStepper: React.FC<ProductionStageStepperProps> = ({
  phase,
  productionStagesText,
}) => {
  const { t } = useTranslation('production');
  const isPublished = phase === 'published';
  const phaseStepIndex = phase === 'preProduction' ? 0 : phase === 'production' ? 1 : 2;

  const steps = [
    {
      title: t('production.productionStepper.pre', 'Tiền sản xuất'),
      sub: t('production.productionStepper.preSub', 'Kịch bản · Bible · phân công'),
    },
    {
      title: t('production.productionStepper.in', 'Sản xuất'),
      sub: productionStagesText,
    },
    {
      title: t('production.productionStepper.post', 'Hậu kỳ'),
      sub: t('production.productionStepper.postSub', 'Chốt · bàn giao · bản dịch'),
    },
  ];

  return (
    <div className='grid grid-cols-3 border border-studio-line-soft dark:border-stone-800 rounded-[10px] overflow-hidden mb-3.5 bg-studio-paper-warm/50 dark:bg-studio-paper-pure/50 divide-x divide-studio-line-soft dark:divide-stone-800'>
      {steps.map((step, index) => {
        const isCurrent = !isPublished && phaseStepIndex === index;
        const isPassed = isPublished || phaseStepIndex > index;

        return (
          <div
            key={index}
            className={`p-2.5 sm:p-3 flex items-center gap-2.5 transition-colors ${
              isCurrent
                ? 'bg-studio-accent-soft/80 dark:bg-orange-950/30 border-y sm:border border-[var(--studio-accent)] text-[var(--studio-accent)]'
                : isPassed
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-studio-ink-faint dark:text-stone-500'
            }`}
          >
            <span
              className={`size-5.5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                isCurrent
                  ? 'bg-[var(--studio-accent)] text-studio-accent-ink'
                  : isPassed
                    ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'bg-studio-hover dark:bg-stone-800 text-studio-ink-subtle dark:text-stone-400'
              }`}
            >
              {isPassed ? <Check className='w-3.5 h-3.5' /> : index + 1}
            </span>
            <div className='min-w-0'>
              <p className='font-semibold text-xs truncate leading-tight'>{step.title}</p>
              <p className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate max-[900px]:hidden mt-0.5'>
                {step.sub}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
