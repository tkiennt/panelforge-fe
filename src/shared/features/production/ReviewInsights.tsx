import { useTranslation } from '@/lib/i18n';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { HBarList, Panel } from '@/shared/ui/dashboard';

export function ReviewInsights({ stats }: { stats: SeriesReviewStatsDto }) {
  const { t } = useTranslation();
  const { quality, schedule, eras = [] } = stats;
  const aging =
    quality &&
    [
      { label: t('production.reviewInsights.ageUnderDay'), value: quality.underDay },
      { label: t('production.reviewInsights.ageOneToThree'), value: quality.oneToThree },
      { label: t('production.reviewInsights.ageThreeToSeven'), value: quality.threeToSeven },
      { label: t('production.reviewInsights.ageSevenPlus'), value: quality.sevenPlus },
      { label: t('production.reviewInsights.ageUnknown'), value: quality.unknownAge },
    ].filter((item) => item.value > 0);
  const releases =
    schedule &&
    [
      { label: t('production.reviewInsights.onTime'), value: schedule.onTime },
      { label: t('production.reviewInsights.late'), value: schedule.late },
      { label: t('production.reviewInsights.overdue'), value: schedule.overdue },
      { label: t('production.reviewInsights.upcoming'), value: schedule.upcoming },
    ].filter((item) => item.value > 0);
  if (!quality?.firstDecisions && !aging?.length && !releases?.length && !eras.length) return null;
  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      {!!quality?.firstDecisions && (
        <Panel
          title={t('production.reviewInsights.firstPassTitle')}
          note={t('production.reviewInsights.firstPassNote')}
        >
          <HBarList
            items={[
              {
                label: quality.firstPass + ' / ' + quality.firstDecisions,
                value: quality.firstPass,
                max: quality.firstDecisions,
                tone: 'ok',
                countText: Math.round((quality.firstPass * 100) / quality.firstDecisions) + '%',
              },
            ]}
          />
        </Panel>
      )}
      {!!aging?.length && (
        <Panel title={t('production.reviewInsights.queueAgeTitle')}>
          <HBarList items={aging} />
        </Panel>
      )}
      {!!releases?.length && (
        <Panel
          title={t('production.reviewInsights.scheduleTitle')}
          note={t('production.reviewInsights.scheduleNote')}
        >
          <HBarList items={releases} />
        </Panel>
      )}
      {eras.length > 0 && (
        <Panel title={t('production.reviewInsights.canonByEraTitle')}>
          <div className='max-h-56 overflow-auto'>
            <HBarList
              items={eras.map((row) => ({
                label: row.era,
                value: row.locked,
                max: row.total,
                countText: row.locked + '/' + row.total,
                tone: 'ok',
              }))}
            />
          </div>
        </Panel>
      )}
    </div>
  );
}
