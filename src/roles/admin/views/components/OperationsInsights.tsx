import { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { OperationsWeek, SystemStatsResponse } from '@/services/admin.service';
import { formatBytes, type AdminResourceOverviewDto } from '@/services/quota.service';
import { BarChart, HBarList } from '@/shared/ui/dashboard';
import { AdminCard } from './AdminUi';
import { adminFieldClass } from './adminUiStyles';

type Metric = Exclude<keyof OperationsWeek, 'start'>;

export function OperationsInsights({
  stats,
  resources,
}: {
  stats: SystemStatsResponse;
  resources: AdminResourceOverviewDto | null;
}) {
  const { lang } = useTranslation();
  const vi = lang === 'vi';
  const locale = vi ? 'vi-VN' : 'en-US';
  const [metric, setMetric] = useState<Metric>('users');
  const { weeks = [], forecasts = [], planSales = [] } = stats;
  if (!weeks.length) return null;
  const labels: Record<Metric, string> = {
    users: vi ? 'Tài khoản mới' : 'New accounts',
    studios: vi ? 'Studio mới' : 'New studios',
    retainedBytes: vi ? 'Tệp mới còn lưu' : 'Retained new uploads',
    aiCalls: vi ? 'Lượt gọi AI' : 'AI requests',
    aiUnsuccessful: vi ? 'AI lỗi hoặc bị chặn' : 'Failed or blocked AI requests',
    translationFailures: vi ? 'Lần dịch lỗi' : 'Failed translation attempts',
    characters: vi ? 'Ký tự dịch tính phí' : 'Charged translation characters',
    tokens: vi ? 'Token dịch tính phí' : 'Charged translation tokens',
    emailsSent: vi ? 'Email gửi thành công' : 'Emails sent',
    emailsFailed: vi ? 'Email gửi lỗi' : 'Email failures',
  };
  const format = (n: number) =>
    metric === 'retainedBytes' ? formatBytes(n, locale) : n.toLocaleString(locale);
  const last = weeks[weeks.length - 1][metric];
  const previous = weeks[weeks.length - 2]?.[metric];
  const change =
    previous > 0
      ? new Intl.NumberFormat(locale, {
          style: 'percent',
          maximumFractionDigits: 1,
          signDisplay: 'exceptZero',
        }).format((last - previous) / previous)
      : null;
  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      <AdminCard
        title={vi ? '8 tuần đã kết thúc · UTC' : '8 completed weeks · UTC'}
        description={
          (vi ? 'Tuần gần nhất ' : 'Last week ') +
          format(last) +
          (change ? ' · ' + change + (vi ? ' so với tuần trước' : ' week over week') : '')
        }
        actions={
          <select
            className={adminFieldClass}
            value={metric}
            aria-label={vi ? 'Chỉ số vận hành' : 'Operations metric'}
            onChange={(e) => setMetric(e.target.value as Metric)}
          >
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        }
      >
        <BarChart
          formatValue={format}
          data={weeks.map((row) => ({
            label: new Date(row.start + 'T00:00:00Z').toLocaleDateString(locale, {
              day: 'numeric',
              month: 'numeric',
              timeZone: 'UTC',
            }),
            value: row[metric],
            tooltip: row.start + ' · ' + format(row[metric]),
          }))}
        />
      </AdminCard>
      <AdminCard
        title={vi ? 'Ước tính thời gian đầy kho' : 'Estimated time to storage limit'}
        description={
          vi
            ? 'Dựa trên tệp mới còn lưu trong 28 ngày, có ít nhất 2 ngày tải lên. Hiển thị 5 Studio gần đầy nhất trong 365 ngày.'
            : 'Based on 28 days of retained uploads across at least two days. Up to five studios within 365 days.'
        }
      >
        {forecasts.length ? (
          <HBarList
            items={forecasts.map((s) => ({
              label: s.name,
              value: s.daysLeft,
              countText: s.daysLeft + (vi ? ' ngày' : ' days'),
            }))}
          />
        ) : (
          <p className='text-sm text-admin-muted'>
            {vi
              ? 'Chưa có Studio đủ điều kiện dự báo trong kỳ.'
              : 'No qualifying forecasts in this period.'}
          </p>
        )}
      </AdminCard>
      {planSales.length > 0 && (
        <AdminCard
          title={vi ? 'Lượt mua gói đã duyệt · 8 tuần' : 'Approved plan purchases · 8 weeks'}
        >
          <HBarList items={planSales.map((p) => ({ label: p.name, value: p.purchases }))} />
        </AdminCard>
      )}
      {(['translationCharacters', 'translationTokens'] as const).map((key) => {
        const items = (resources?.studios ?? [])
          .flatMap((studio) => {
            const meter = studio[key];
            if (!meter || !meter.quota) return [];
            const percent = (meter.used * 100) / meter.quota;
            return [
              { label: studio.name, value: percent, max: 100, countText: percent.toFixed(1) + '%' },
            ];
          })
          .sort((a, b) => b.value - a.value)
          .slice(0, 5);
        const characters = key === 'translationCharacters';
        const title = characters
          ? vi
            ? 'Hạn mức ký tự dịch'
            : 'Translation character quota'
          : vi
            ? 'Hạn mức token dịch'
            : 'Translation token quota';
        return items.length ? (
          <AdminCard
            key={key}
            title={title}
            description={vi ? 'Đã dùng trong kỳ hiện tại · Top 5' : 'Current period usage · Top 5'}
          >
            <HBarList items={items} />
          </AdminCard>
        ) : null;
      })}
    </div>
  );
}
