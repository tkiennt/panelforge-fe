import React from 'react';
import { Check } from 'lucide-react';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';

export interface CheckRowProps {
  passed: boolean;
  /** Optional checks that fail are shown muted instead of warn. */
  mandatory?: boolean;
  title: React.ReactNode;
  chip?: { text: React.ReactNode; tone: DashboardTone };
  description?: React.ReactNode;
  action?: React.ReactNode;
}

const markClass = (passed: boolean, mandatory: boolean) =>
  passed
    ? 'bg-studio-mint-soft text-studio-success'
    : mandatory
      ? 'bg-studio-warning-soft text-studio-warning'
      : 'bg-studio-hover text-studio-ink-subtle';

export const CheckRow: React.FC<CheckRowProps> = ({
  passed,
  mandatory = true,
  title,
  chip,
  description,
  action,
}) => (
  <div className='grid grid-cols-[28px_1fr_auto] items-center gap-3 py-3 first:pt-0 last:pb-0'>
    <div className='flex items-center justify-center'>
      <span
        className={`size-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${markClass(passed, mandatory)}`}
        aria-hidden='true'
      >
        {passed ? <Check className='w-3.5 h-3.5' /> : '!'}
      </span>
    </div>
    <div className='min-w-0'>
      <div className='flex items-center gap-2 flex-wrap'>
        <span className='text-[13px] font-bold text-studio-ink'>{title}</span>
        {chip && (
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-medium ${toneTokens[chip.tone].chip}`}
          >
            {chip.text}
          </span>
        )}
      </div>
      {description && <p className='mt-0.5 text-xs text-studio-ink-subtle'>{description}</p>}
    </div>
    {action ? <div>{action}</div> : <span />}
  </div>
);
