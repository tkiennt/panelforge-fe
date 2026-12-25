import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { StackedBarChart } from '@/shared/ui/dashboard/StackedBarChart';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';

const SERIES = [
  { key: 'active', labelKey: 'open', tone: 'doing' },
  { key: 'waiting', labelKey: 'review', tone: 'warn' },
  { key: 'rework', labelKey: 'rework', tone: 'bad' },
] as const;

/** Việc còn mở của Series theo công đoạn: đang xử lý / chờ duyệt / cần sửa, kèm số quá hạn. */
export const StageLoadChart: React.FC<{
  stageLoads: NonNullable<SeriesReviewStatsDto['stageLoads']>;
}> = ({ stageLoads }) => {
  const { t } = useTranslation('production');
  const k = (key: string) => t(`producerOverview.stageLoads.${key}`);
  const overdue = stageLoads.filter((s) => s.overdue > 0);
  return (
    <div
      data-testid='stage-loads'
      className='min-w-0 max-w-xl pt-3 [overflow-wrap:anywhere] motion-reduce:[&_rect]:transition-none'
    >
      <div className='mb-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-studio-ink-subtle'>
        {SERIES.map((s) => (
          <span key={s.key} className='inline-flex items-center gap-1.5'>
            <span
              className={cn('size-2.5 rounded-none', toneTokens[s.tone].dot)}
              aria-hidden='true'
            />
            {k(s.labelKey)}
          </span>
        ))}
      </div>
      <StackedBarChart
        data={stageLoads.map((s) => ({
          label: s.stage,
          values: { active: s.active - s.waiting - s.rework, waiting: s.waiting, rework: s.rework },
        }))}
        series={SERIES.map((s) => ({ key: s.key, label: k(s.labelKey), tone: s.tone }))}
      />
      {overdue.length > 0 && (
        <p className='mt-2 text-xs text-studio-danger'>
          {k('overdue')} · {overdue.map((s) => `${s.stage} ${s.overdue}`).join(' · ')}
        </p>
      )}
    </div>
  );
};
