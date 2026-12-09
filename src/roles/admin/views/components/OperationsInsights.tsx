import { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { adminService } from '@/services/admin.service';
import type { OperationsWeek, SystemStatsResponse } from '@/services/admin.service';
import { formatBytes, type AdminResourceOverviewDto } from '@/services/quota.service';
import { BarChart, HBarList } from '@/shared/ui/dashboard';
import { AdminCard, AdminButton } from './AdminUi';
import { adminFieldClass } from './adminUiStyles';

type Metric = Exclude<keyof OperationsWeek, 'start'>;

export function OperationsInsights({
  stats,
  resources,
  onStudio,
}: {
  onStudio?: (id: string) => void;
  stats: SystemStatsResponse;
  resources: AdminResourceOverviewDto | null;
}) {
  const { lang } = useTranslation();
  const vi = lang === 'vi';
  const locale = vi ? 'vi-VN' : 'en-US';
  const [metric, setMetric] = useState<Metric>('users');
  const [range, setRange] = useState<{ start: string; end: string }>();
  const [custom, setCustom] = useState<SystemStatsResponse>();
  const [failed, setFailed] = useState(false);
  const valid =
    !range ||
    Boolean(
      range.start &&
      range.end &&
      range.start <= range.end &&
      (Date.parse(range.end) - Date.parse(range.start)) / 86400000 < 366,
    );
  useEffect(() => {
    let active = true;
    setCustom(undefined);
    setFailed(false);
    if (range && valid)
      adminService
        .fetchSystemStats(range)
        .then((data) => {
          if (active) setCustom(data);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    return () => {
      active = false;
    };
  }, [range, valid, stats]);
  const { forecasts = [] } = stats;
  const selected = range ? custom : stats;
  const weeks = selected?.weeks ?? [],
    planSales = selected?.planSales ?? [];
  if (!stats.weeks?.length) return null;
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
  const last = weeks[weeks.length - 1]?.[metric] ?? 0;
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
        title={
          range
            ? vi
              ? 'Vận hành · UTC'
              : 'Operations · UTC'
            : vi
              ? '8 tuần đã kết thúc · UTC'
              : '8 completed weeks · UTC'
        }
        description={
          range
            ? custom
              ? (vi ? 'Tổng trong kỳ ' : 'Period total ') +
                format(weeks.reduce((sum, w) => sum + w[metric], 0))
              : ''
            : (vi ? 'Tuần gần nhất ' : 'Last week ') +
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
        <div className='mb-3 flex flex-wrap items-center gap-2'>
          {[0, 7, 30, 90].map((n) => (
            <AdminButton
              key={n}
              size='sm'
              variant={!n && !range ? 'primary' : 'ghost'}
              onClick={() =>
                setRange(
                  n
                    ? {
                        start: new Date(Date.now() - (n - 1) * 86400000).toISOString().slice(0, 10),
                        end: new Date().toISOString().slice(0, 10),
                      }
                    : undefined,
                )
              }
            >
              {n ? n + (vi ? ' ngày' : ' days') : vi ? '8 tuần' : '8 weeks'}
            </AdminButton>
          ))}
          {range &&
            (['start', 'end'] as const).map((k) => (
              <input
                key={k}
                type='date'
                aria-label={k === 'start' ? (vi ? 'Từ ngày' : 'From') : vi ? 'Đến ngày' : 'To'}
                className={adminFieldClass}
                value={range[k]}
                onChange={(e) => setRange({ ...range, [k]: e.target.value })}
              />
            ))}
        </div>
        {!valid ? (
          <p role='alert'>{vi ? 'Chọn từ 1 đến 366 ngày.' : 'Select 1 to 366 days.'}</p>
        ) : failed ? (
          <p role='alert'>{vi ? 'Không tải được kỳ này.' : 'Period unavailable.'}</p>
        ) : range && !custom ? (
          <p role='status'>{vi ? 'Đang tải…' : 'Loading…'}</p>
        ) : (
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
        )}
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
              onClick: onStudio ? () => onStudio(s.workspaceId) : undefined,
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
          title={
            range
              ? vi
                ? 'Lượt mua gói trong kỳ'
                : 'Plan purchases in period'
              : vi
                ? 'Lượt mua gói đã duyệt · 8 tuần'
                : 'Approved plan purchases · 8 weeks'
          }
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
              {
                label: studio.name,
                onClick: onStudio ? () => onStudio(studio.workspaceId) : undefined,
                value: percent,
                max: 100,
                countText: percent.toFixed(1) + '%',
              },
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
