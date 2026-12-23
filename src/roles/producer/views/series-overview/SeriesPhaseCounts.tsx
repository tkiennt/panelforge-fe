import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Panel } from '@/shared/ui/dashboard/Panel';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

const PHASES = ['preProduction', 'production', 'postProduction', 'published'] as const;

/** Thẻ Tiến độ sản xuất (mock 01): số chương ở từng giai đoạn. */
export const SeriesPhaseCounts: React.FC<{ chapters: ProducerChapterInfo[] }> = ({ chapters }) => {
  const { t } = useTranslation('production');
  return (
    <Panel title={t('producerOverview.chapters.progressTitle')} data-testid='panel-phase-counts'>
      <dl className='divide-y divide-studio-line-soft'>
        {PHASES.map((phase) => (
          <div key={phase} className='flex items-center justify-between py-2.5 text-sm'>
            <dt className='text-studio-ink-muted'>
              {t(`producerOverview.chapters.phase.${phase}`)}
            </dt>
            <dd className='font-medium tabular-nums text-studio-ink'>
              {t('producerOverview.chapters.chapterCount', {
                count: chapters.filter((c) => c.phase === phase).length,
              })}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
};
