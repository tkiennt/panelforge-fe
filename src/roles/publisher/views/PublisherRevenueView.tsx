import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard, AlertTriangle, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { monetizationService, type PublisherRevenueDto } from '@/services/payment.service';
import { publisherService } from '@/services/publisher.service';
import { Badge, Card, CardBody, CardHeader, SearchInput, Spinner } from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { hasAnyValue, rankWithOther } from '@/shared/ui/charts/chartData';
import type { ReaderTimeseriesDto } from '@/services/workspace.service';
import { TimeseriesPresetTabs, TrendCard } from '@/shared/ui/charts/TrendCard';
import { rangeForPreset, type TimeseriesPreset } from '@/shared/ui/charts/timeseriesRange';

const TOP_SERIES = 8;

interface WorkspaceOption {
  id: string;
  name: string;
}

/**
 * Publisher quản lý doanh thu theo bộ truyện (mở khóa chương + trang trả phí) kèm lượt đọc.
 * Bấm một bộ truyện → màn giao dịch của Studio (duyệt VietQR, cấu hình ngân hàng), lọc sẵn bộ truyện.
 */
export const PublisherRevenueView: React.FC = () => {
  const { t, lang } = useTranslation('payments');
  const navigate = useNavigate();
  const [data, setData] = useState<PublisherRevenueDto | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fmt = (n: number) => n.toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN');
  const vnd = (n: number) => t('publisher.currency.vnd', { amount: fmt(n) });

  useEffect(() => {
    publisherService
      .getWorkspaces()
      .then((ws) => setWorkspaces((ws ?? []).map((w) => ({ id: w.id, name: w.name }))))
      .catch(() => setWorkspaces([]));
  }, []);

  useEffect(() => {
    const h = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(h);
  }, [searchInput]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    monetizationService
      .getPublisherRevenue({ workspaceId: workspaceId || undefined, search: search || undefined })
      .then((res) => mounted && setData(res))
      .catch((err) => mounted && setError(getApiErrorMessage(err) || t('revenue.loadError')))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, [workspaceId, search, t]);

  const [preset, setPreset] = useState<TimeseriesPreset>('30d');
  const [trend, setTrend] = useState<ReaderTimeseriesDto | null>(null);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendLoading, setTrendLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setTrendLoading(true);
    setTrendError(null);
    monetizationService
      .getRevenueTimeseries({ ...rangeForPreset(preset), workspaceId: workspaceId || undefined })
      .then((res) => mounted && setTrend(res))
      .catch(
        (err) => mounted && setTrendError(getApiErrorMessage(err) || t('charts.trendLoadError')),
      )
      .finally(() => mounted && setTrendLoading(false));
    return () => {
      mounted = false;
    };
  }, [workspaceId, preset, t]);

  const trendPoints = trend?.points ?? [];
  const trendGranularity = trend?.granularity ?? rangeForPreset(preset).granularity;

  const s = data?.summary;
  const revenueBySeries = rankWithOther(
    (data?.series ?? []).map((r) => ({
      key: r.seriesId,
      label: r.seriesTitle,
      value: r.totalRevenueVnd,
    })),
    TOP_SERIES,
    t('charts.other'),
  );

  return (
    <div className='p-6 max-w-7xl mx-auto space-y-6'>
      <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-studio-line-soft'>
        <div className='flex items-center gap-2.5'>
          <div className='p-2 rounded-xl bg-studio-accent/10 text-studio-accent'>
            <CreditCard className='w-6 h-6' />
          </div>
          <div>
            <h1 className='text-xl font-bold text-studio-ink tracking-tight'>
              {t('revenue.title')}
            </h1>
            <p className='text-xs text-studio-ink-subtle mt-0.5'>{t('revenue.subtitle')}</p>
          </div>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='px-2.5 py-1 rounded-lg bg-studio-paper-warm border border-studio-line-soft text-xs font-mono text-studio-ink-muted'>
            {lang === 'en' ? 'Currency: VND' : 'Đơn vị tiền tệ: VND'}
          </span>
        </div>
      </div>

      <p className='text-xs text-studio-ink-subtle -mt-2'>
        {lang === 'en'
          ? 'Select a series below to inspect revenue, purchases, and reads broken down by language edition (VI / EN).'
          : 'Chọn một bộ truyện bên dưới để xem chi tiết doanh thu, lượt mua và lượt đọc tách riêng theo từng ấn bản ngôn ngữ (VI / EN).'}
      </p>

      {s && (
        <div className='grid grid-cols-2 lg:grid-cols-5 gap-4'>
          <Kpi
            label={t('revenue.total')}
            value={vnd(s.totalRevenueVnd)}
            sub={
              (s.topupRevenueVnd ?? 0) > 0
                ? t('publisher.revenue.topupBreakdown', { topup: vnd(s.topupRevenueVnd ?? 0) })
                : undefined
            }
            highlight
          />
          <Kpi label={t('revenue.chapterRevenue')} value={vnd(s.chapterRevenueVnd)} />
          <Kpi
            label={t('publisher.revenue.studioSales')}
            value={vnd((s.studioPackageRevenueVnd ?? 0) + (s.studioResourcesRevenueVnd ?? 0))}
            sub={t('publisher.revenue.studioSalesBreakdown', {
              package: vnd(s.studioPackageRevenueVnd ?? 0),
              resources: vnd(s.studioResourcesRevenueVnd ?? 0),
            })}
          />
          <Kpi
            label={t('revenue.pending')}
            value={fmt(s.pendingCount)}
            highlight={s.pendingCount > 0}
          />
          <Kpi label={t('revenue.views')} value={fmt(s.totalViews)} />
        </div>
      )}

      <div className='flex flex-wrap gap-2.5'>
        <SearchInput
          type='text'
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={t('revenue.searchPlaceholder')}
          aria-label={t('revenue.searchPlaceholder')}
          clearLabel={t('common.clear')}
          className='flex-1 min-w-[200px]'
        />
        <select
          value={workspaceId}
          onChange={(e) => setWorkspaceId(e.target.value)}
          aria-label={t('revenue.studio')}
          className='px-3 py-2 rounded-xl border border-studio-line-soft text-sm bg-studio-paper-pure'
        >
          <option value=''>{t('revenue.allStudios')}</option>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        {workspaceId && (
          <button
            type='button'
            onClick={() => navigate(`/publisher/revenue/workspaces/${workspaceId}/dashboard`)}
            className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-studio-line bg-studio-paper-pure hover:bg-studio-paper-warm text-studio-ink text-xs font-semibold cursor-pointer'
          >
            <span>{t('insights.readerDashboard')}</span>
            <ChevronRight className='w-3.5 h-3.5' />
          </button>
        )}
        <button
          type='button'
          onClick={() =>
            navigate(
              workspaceId
                ? `/publisher/revenue/workspaces/${workspaceId}`
                : '/publisher/revenue/payments',
            )
          }
          className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-accent-ink text-xs font-semibold cursor-pointer'
        >
          <span>{workspaceId ? t('insights.transactions') : t('bank.platformPayments')}</span>
          <ChevronRight className='w-3.5 h-3.5' />
        </button>
      </div>

      {error && (
        <div className='flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm'>
          <AlertTriangle className='w-4 h-4' />
          {error}
        </div>
      )}

      <div className='space-y-3'>
        <TimeseriesPresetTabs value={preset} onChange={setPreset} />
        <div className='grid grid-cols-1 lg:grid-cols-2 gap-4'>
          <TrendCard
            title={t('charts.viewsOverTime')}
            points={trendPoints.map((p) => ({ periodStart: p.periodStart, value: p.views }))}
            granularity={trendGranularity}
            valueLabel={t('revenue.views')}
            formatValue={fmt}
            loading={trendLoading}
            error={trendError}
          />
          <TrendCard
            title={t('charts.revenueOverTime')}
            points={trendPoints.map((p) => ({ periodStart: p.periodStart, value: p.revenueVnd }))}
            granularity={trendGranularity}
            valueLabel={t('revenue.chapterRevenue')}
            formatValue={fmt}
            loading={trendLoading}
            error={trendError}
          />
        </div>
      </div>

      {!loading && hasAnyValue(revenueBySeries) && (
        <Card>
          <CardHeader
            title={t('charts.revenueBySeries')}
            subtitle={
              (data?.series.length ?? 0) > TOP_SERIES
                ? t('charts.topNote', { count: TOP_SERIES })
                : undefined
            }
          />
          <CardBody>
            <StatBarChart
              data={revenueBySeries}
              variant='ranked'
              valueLabel={t('revenue.total')}
              formatValue={fmt}
              ariaLabel={t('charts.ariaLabel', { title: t('charts.revenueBySeries') })}
            />
          </CardBody>
        </Card>
      )}

      {loading ? (
        <div className='flex justify-center py-16 text-studio-ink-subtle'>
          <Spinner size='md' tone='muted' label={t('common.loading')} />
        </div>
      ) : data && data.series.length === 0 ? (
        <p className='text-center text-sm text-studio-ink-subtle py-10'>{t('revenue.empty')}</p>
      ) : (
        data && (
          <div className='rounded-2xl border border-studio-line-soft bg-studio-paper-pure overflow-x-auto'>
            <table className='w-full text-sm min-w-[760px]'>
              <thead className='bg-studio-paper-warm text-xs text-studio-ink-subtle'>
                <tr>
                  <th className='text-left font-medium px-4 py-2.5'>{t('revenue.series')}</th>
                  <th className='text-left font-medium px-4 py-2.5'>{t('revenue.studio')}</th>
                  <th className='text-right font-medium px-4 py-2.5'>{t('revenue.total')}</th>
                  <th className='text-right font-medium px-4 py-2.5'>{t('revenue.unlocks')}</th>
                  <th className='text-right font-medium px-4 py-2.5'>{t('revenue.pending')}</th>
                  <th className='text-right font-medium px-4 py-2.5'>{t('revenue.views')}</th>
                  <th className='text-right font-medium px-4 py-2.5'>{t('revenue.readers')}</th>
                  <th className='px-4 py-2.5' />
                </tr>
              </thead>
              <tbody>
                {data.series.map((r) => (
                  <tr
                    key={r.seriesId}
                    className='border-t border-[#F0F0F0] hover:bg-studio-paper-warm'
                  >
                    <td className='px-4 py-2.5 font-semibold text-studio-ink'>
                      <button
                        type='button'
                        onClick={() => navigate(`/publisher/revenue/series/${r.seriesId}`)}
                        className='text-left hover:text-studio-accent hover:underline cursor-pointer'
                      >
                        {r.seriesTitle}
                      </button>
                    </td>
                    <td className='px-4 py-2.5 text-studio-ink-muted'>{r.workspaceName}</td>
                    <td className='px-4 py-2.5 text-right tabular-nums font-semibold'>
                      {vnd(r.totalRevenueVnd)}
                    </td>
                    <td className='px-4 py-2.5 text-right text-xs text-studio-ink-muted'>
                      {t('revenue.chapterUnlocksCount', { count: r.chapterUnlocks })}
                    </td>
                    <td className='px-4 py-2.5 text-right tabular-nums'>
                      {r.pendingCount > 0 ? (
                        <Badge
                          tone='warning'
                          appearance='solid'
                          size='sm'
                          className='font-semibold'
                        >
                          {r.pendingCount}
                        </Badge>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td className='px-4 py-2.5 text-right tabular-nums'>{fmt(r.totalViews)}</td>
                    <td className='px-4 py-2.5 text-right tabular-nums'>{fmt(r.uniqueReaders)}</td>
                    <td className='px-4 py-2.5 text-right'>
                      <button
                        type='button'
                        onClick={() => navigate(`/publisher/revenue/workspaces/${r.workspaceId}`)}
                        className='inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-studio-line-soft text-xs font-medium hover:bg-studio-paper-pure cursor-pointer'
                      >
                        {t('revenue.manage')}
                        <ChevronRight className='w-3.5 h-3.5' />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
};

const Kpi: React.FC<{ label: string; value: string; sub?: string; highlight?: boolean }> = ({
  label,
  value,
  sub,
  highlight,
}) => (
  <div
    className={`rounded-2xl border p-4 ${highlight ? 'border-studio-accent/40 bg-studio-accent/5' : 'border-studio-line-soft bg-studio-paper-pure'}`}
  >
    <div className='text-xs text-studio-ink-subtle'>{label}</div>
    <div className='text-xl font-bold text-studio-ink mt-1 tabular-nums'>{value}</div>
    {sub && <div className='text-xs text-studio-ink-subtle mt-1'>{sub}</div>}
  </div>
);

export default PublisherRevenueView;
