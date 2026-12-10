import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { editorQueueKindTokens } from '@/shared/ui/dashboard';
import type { EditorDashboardCountsByKind, EditorQueueKind } from '@/types/editorDashboard';

/** Khoá đếm của BE (chữ thường) → loại việc trong hàng đợi (dùng màu chung của loại). */
const KIND_OF_COUNT: Record<string, EditorQueueKind> = {
  bible: 'Bible',
  script: 'Script',
  pencil: 'Pencil',
  page: 'Page',
  resubmitted: 'Resubmitted',
  dispute: 'Dispute',
  translation: 'Translation',
};

const SIZE = 44;
const STROKE = 6;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/** Vòng tròn chia theo loại việc đang chờ Editor (Bible, Kịch bản, Bố cục, Trang…). */
export const QueueKindRing: React.FC<{ counts: EditorDashboardCountsByKind }> = ({ counts }) => {
  const { t } = useTranslation('workspace');
  const parts = Object.entries(KIND_OF_COUNT)
    .map(([key, kind]) => ({ key, kind, value: counts[key] ?? 0 }))
    .filter((p) => p.value > 0);
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  if (total === 0) return null;

  const label = parts
    .map((p) => t(`editorOverview.kindCount.${p.key}`, { count: p.value }))
    .join(' · ');
  let offset = 0;

  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role='img'
      aria-label={label}
      className='shrink-0 -rotate-90'
      data-testid='queue-kind-ring'
    >
      <title>{label}</title>
      <circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={R}
        fill='none'
        strokeWidth={STROKE}
        className='stroke-stone-100 dark:stroke-stone-800'
      />
      {parts.map((p) => {
        const length = (p.value / total) * C;
        const segment = (
          <circle
            key={p.key}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill='none'
            strokeWidth={STROKE}
            strokeDasharray={`${length} ${C - length}`}
            strokeDashoffset={-offset}
            className={editorQueueKindTokens[p.kind].stroke}
          />
        );
        offset += length;
        return segment;
      })}
    </svg>
  );
};
