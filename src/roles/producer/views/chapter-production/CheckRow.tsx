import React from 'react';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import type { DashboardTone } from '@/shared/ui/dashboard/statusTokens';

export interface CheckRowProps {
  passed: boolean;
  /** Optional checks that fail are shown muted instead of warn. */
  mandatory?: boolean;
  title: React.ReactNode;
  chip?: { text: React.ReactNode; tone: DashboardTone };
  description?: React.ReactNode;
  action?: React.ReactNode;
}

export const CheckRow: React.FC<CheckRowProps> = ({
  passed,
  mandatory = true,
  title,
  chip,
  description,
  action,
}) => (
  <div className='flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0'>
    <div className='min-w-0'>
      <div className='flex items-center gap-2 flex-wrap'>
        <StatusText
          tone={passed ? 'done' : mandatory ? 'todo' : 'waiting'}
          className='text-[13px] font-bold text-studio-ink'
        >
          {title}
        </StatusText>
        {chip && <span className='text-xs text-studio-ink-muted'>{chip.text}</span>}
      </div>
      {description && <p className='mt-0.5 text-xs text-studio-ink-subtle'>{description}</p>}
    </div>
    {action}
  </div>
);
