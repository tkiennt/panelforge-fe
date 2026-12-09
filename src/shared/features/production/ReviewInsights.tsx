import { useTranslation } from '@/lib/i18n';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { HBarList, Panel } from '@/shared/ui/dashboard';

export function ReviewInsights({ stats }: { stats: SeriesReviewStatsDto }) {
  const { lang } = useTranslation();
  const vi = lang === 'vi';
  const { quality, schedule, eras = [] } = stats;
  const aging =
    quality &&
    [
      { label: vi ? 'Dưới 24 giờ' : 'Under 24 h', value: quality.underDay },
      { label: vi ? '1 đến dưới 3 ngày' : '1 to <3 days', value: quality.oneToThree },
      { label: vi ? '3 đến dưới 7 ngày' : '3 to <7 days', value: quality.threeToSeven },
      { label: vi ? 'Từ 7 ngày' : '7+ days', value: quality.sevenPlus },
      { label: vi ? 'Thiếu ngày nộp' : 'Submission date unavailable', value: quality.unknownAge },
    ].filter((item) => item.value > 0);
  const releases =
    schedule &&
    [
      { label: vi ? 'Đúng hạn' : 'On time', value: schedule.onTime },
      { label: vi ? 'Phát hành trễ' : 'Released late', value: schedule.late },
      { label: vi ? 'Quá hạn' : 'Overdue', value: schedule.overdue },
      { label: vi ? 'Sắp tới' : 'Upcoming', value: schedule.upcoming },
    ].filter((item) => item.value > 0);
  if (!quality?.firstDecisions && !aging?.length && !releases?.length && !eras.length) return null;
  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      {!!quality?.firstDecisions && (
        <Panel
          title={vi ? 'Duyệt ngay lần nộp đầu' : 'First submission approval'}
          note={vi ? '30 ngày · chỉ tính lượt đã có quyết định' : '30 days · decided submissions'}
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
        <Panel title={vi ? 'Thời gian chờ duyệt' : 'Review queue age'}>
          <HBarList items={aging} />
        </Panel>
      )}
      {!!releases?.length && (
        <Panel
          title={vi ? 'Lịch phát hành' : 'Release schedule'}
          note={vi ? 'Chương có ngày mục tiêu · UTC' : 'Chapters with a target date · UTC'}
        >
          <HBarList items={releases} />
        </Panel>
      )}
      {eras.length > 0 && (
        <Panel title={vi ? 'Canon theo Era' : 'Canon by era'}>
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
