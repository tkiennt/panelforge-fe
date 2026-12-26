import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { adminService } from '@/services/admin.service';
import { DashboardErrorState } from '@/shared/ui/dashboard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SkeletonBone } from '@/shared/ui/dashboard/Skeleton';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';

const DAY_MS = 86_400_000;

/** 84 ngày tính cả hôm nay: API chia tối đa 12 cột nên mỗi cột đúng 7 ngày. */
function last12Weeks() {
  const day = (offset: number) => new Date(Date.now() - offset * DAY_MS).toISOString().slice(0, 10);
  return { start: day(83), end: day(0) };
}

/** Lượt gọi AI toàn nền tảng, đọc từ nhật ký sử dụng AI; tự tải lại mỗi phút. */
export function AiCallsCard() {
  const { t, lang } = useTranslation();
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ['adminSystemStats', 'last12Weeks'],
    queryFn: () => adminService.fetchSystemStats(last12Weeks()),
    refetchInterval: 60_000,
  });
  const weeks = data?.weeks ?? [];
  const calls = weeks.reduce((sum, week) => sum + week.aiCalls, 0);
  const failed = weeks.reduce((sum, week) => sum + week.aiUnsuccessful, 0);
  const num = (n: number) => n.toLocaleString(lang);
  const title = t('admin.home.aiChart.title');

  return (
    <Panel emphasis='frame' title={title} className='h-full min-w-0'>
      {isPending ? (
        <SkeletonBone className='h-60 w-full rounded-none' />
      ) : isError && !data ? (
        <DashboardErrorState
          description={t('admin.home.aiChart.error')}
          onRetry={() => void refetch()}
        />
      ) : calls === 0 ? (
        <p className='text-sm text-studio-ink-subtle'>{t('admin.home.aiChart.empty')}</p>
      ) : (
        <div data-testid='admin-ai-calls-chart'>
          <p className='text-sm font-semibold tabular-nums text-studio-ink'>
            {t('admin.home.aiChart.summary', { calls: num(calls), failed: num(failed) })}
          </p>
          <p className='mb-3 text-xs text-studio-ink-subtle'>{t('admin.home.aiChart.period')}</p>
          <StatBarChart
            ariaLabel={title}
            valueLabel={title}
            height={200}
            formatValue={num}
            data={weeks.map((week) => ({
              key: week.start,
              label: new Date(`${week.start}T00:00:00Z`).toLocaleDateString(lang, {
                day: 'numeric',
                month: 'numeric',
                timeZone: 'UTC',
              }),
              value: week.aiCalls,
            }))}
          />
        </div>
      )}
    </Panel>
  );
}
