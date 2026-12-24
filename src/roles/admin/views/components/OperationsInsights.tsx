import { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { adminService } from '@/services/admin.service';
import type { OperationsWeek, SystemStatsResponse } from '@/services/admin.service';
import { formatBytes, type AdminResourceOverviewDto } from '@/services/quota.service';
import { BarChart, HBarList } from '@/shared/ui/dashboard';
import { Card, Button } from '@/shared/ui';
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
  const { t, lang } = useTranslation();
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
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
    users: t('admin.operationsInsights.metrics.users'),
    studios: t('admin.operationsInsights.metrics.studios'),
    retainedBytes: t('admin.operationsInsights.metrics.retainedBytes'),
    aiCalls: t('admin.operationsInsights.metrics.aiCalls'),
    aiUnsuccessful: t('admin.operationsInsights.metrics.aiUnsuccessful'),
    tokens: t('admin.operationsInsights.metrics.tokens'),
    emailsSent: t('admin.operationsInsights.metrics.emailsSent'),
    emailsFailed: t('admin.operationsInsights.metrics.emailsFailed'),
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
  const aiTokenItems = (resources?.studios ?? [])
    .flatMap((studio) => {
      const meter = studio.aiTokens;
      if (!meter || meter.isUnlimited || !meter.quota) return [];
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
  return (
    <div className='grid gap-4 lg:grid-cols-2'>
      <Card
        radius='2xl'
        title={
          range
            ? t('admin.operationsInsights.titleRange')
            : t('admin.operationsInsights.titleDefault')
        }
        description={
          range
            ? custom
              ? t('admin.operationsInsights.periodTotal', {
                  value: format(weeks.reduce((sum, w) => sum + w[metric], 0)),
                })
              : ''
            : t('admin.operationsInsights.lastWeek', { value: format(last) }) +
              (change ? ' · ' + t('admin.operationsInsights.wowSuffix', { change }) : '')
        }
        actions={
          <select
            className={adminFieldClass}
            value={metric}
            aria-label={t('admin.operationsInsights.metricAria')}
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
            <Button
              radius='xl'
              density='comfortable'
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
              {n
                ? t('admin.operationsInsights.daysButton', { count: n })
                : t('admin.operationsInsights.weeks8Button')}
            </Button>
          ))}
          {range &&
            (['start', 'end'] as const).map((k) => (
              <input
                key={k}
                type='date'
                aria-label={
                  k === 'start'
                    ? t('admin.operationsInsights.fromDate')
                    : t('admin.operationsInsights.toDate')
                }
                className={adminFieldClass}
                value={range[k]}
                onChange={(e) => setRange({ ...range, [k]: e.target.value })}
              />
            ))}
        </div>
        {!valid ? (
          <p role='alert'>{t('admin.operationsInsights.invalidRange')}</p>
        ) : failed ? (
          <p role='alert'>{t('admin.operationsInsights.periodUnavailable')}</p>
        ) : range && !custom ? (
          <p role='status'>{t('admin.operationsInsights.loading')}</p>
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
      </Card>
      <Card
        radius='2xl'
        title={t('admin.operationsInsights.storageForecastTitle')}
        description={t('admin.operationsInsights.storageForecastDesc')}
      >
        {forecasts.length ? (
          <HBarList
            items={forecasts.map((s) => ({
              label: s.name,
              onClick: onStudio ? () => onStudio(s.workspaceId) : undefined,
              value: s.daysLeft,
              countText: t('admin.operationsInsights.daysCount', { count: s.daysLeft }),
            }))}
          />
        ) : (
          <p className='text-sm text-studio-ink-subtle'>
            {t('admin.operationsInsights.noForecasts')}
          </p>
        )}
      </Card>
      {planSales.length > 0 && (
        <Card
          radius='2xl'
          title={
            range
              ? t('admin.operationsInsights.planSalesRange')
              : t('admin.operationsInsights.planSalesDefault')
          }
        >
          <HBarList items={planSales.map((p) => ({ label: p.name, value: p.purchases }))} />
        </Card>
      )}
      {aiTokenItems.length > 0 && (
        <Card
          radius='2xl'
          title={t('admin.operationsInsights.aiTokenQuotaTitle')}
          description={t('admin.operationsInsights.currentPeriodTop5')}
        >
          <HBarList items={aiTokenItems} />
        </Card>
      )}
    </div>
  );
}
