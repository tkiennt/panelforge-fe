import { calculateRpm } from '../lib/rpm';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import { CreditCard, AlertTriangle, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { monetizationService, type PublisherRevenueDto } from '@/services/payment.service';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  HBarList,
  KpiCard,
  KpiRow,
  PageHeader,
  Pagination,
  SearchInput,
  Spinner,
  useClientPagination,
} from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { hasAnyValue, rankWithOther } from '@/shared/ui/charts/chartData';
import type { ReaderTimeseriesDto } from '@/services/workspace.service';
import { TimeseriesPresetTabs, TrendCard } from '@/shared/ui/charts/TrendCard';
import { rangeForPreset, type TimeseriesPreset } from '@/shared/ui/charts/timeseriesRange';

const TOP_SERIES = 8;
const SERIES_PAGE_SIZE = 20;

/**
 * Publisher quản lý doanh thu theo bộ truyện (mở khóa chương + trang trả phí) kèm lượt đọc.
 * Bấm một bộ truyện → màn giao dịch của Studio (duyệt VietQR, cấu hình ngân hàng), lọc sẵn bộ truyện.
 */
export const PublisherRevenueView: React.FC = () => {
  const { t, lang } = useTranslation('payments');
  const navigate = useNavigate();
  const [data, setData] = useState<PublisherRevenueDto | null>(null);
  // Spec Q44: doanh thu của Studio đang mở (Publisher là vai cấp Studio).
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fmt = (n: number) => new Intl.NumberFormat(lang).format(n);
  const vnd = (n: number) => t('publisher.currency.vnd', { amount: fmt(n) });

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
  const periodRevenue = trendPoints.reduce((sum, p) => sum + p.revenueVnd, 0);
  const periodViews = trendPoints.reduce((sum, p) => sum + p.views, 0);
  const periodNote = t('revenue.inPeriod', { period: t(`charts.preset.${preset}`) });

  const s = data?.summary;
  const seriesPage = useClientPagination(data?.series ?? [], SERIES_PAGE_SIZE, search);
  const rpmRows = (data?.series ?? [])
    .filter((row) => row.totalViews > 0)
    .map((row) => ({
      label: row.seriesTitle,
      value: calculateRpm(row.chapterRevenueVnd, row.totalViews),
      tooltip: fmt(row.totalViews) + ' ' + t('revenue.views'),
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_SERIES);
  const revenueBySeries = rankWithOther(
    (data?.series ?? []).map((r) => ({
      key: r.seriesId,
      label: r.seriesTitle,
      value: r.chapterRevenueVnd,
    })),
    TOP_SERIES,
    t('charts.other'),
  );

  return (
    <div className='p-6 max-w-7xl mx-auto space-y-6'>
      <PageHeader
        icon={<CreditCard className='w-6 h-6' />}
        title={t('revenue.title')}
        description={t('revenue.subtitle')}
      />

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
        <Button
          onClick={() => navigate(publisherPaths.readerStats(workspaceId))}
          trailingIcon={<ChevronRight />}
        >
          {t('insights.readerDashboard')}
        </Button>
        <Button
          variant='primary'
          onClick={() => navigate(publisherPaths.payments(workspaceId))}
          trailingIcon={<ChevronRight />}
        >
          {workspaceId ? t('insights.transactions') : t('bank.platformPayments')}
        </Button>
      </div>

      {error && (
        <div className='flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm'>
          <AlertTriangle className='w-4 h-4' />
          {error}
        </div>
      )}

      <div className='space-y-3'>
        <TimeseriesPresetTabs value={preset} onChange={setPreset} />
        {/* Thẻ số theo đúng khoảng của biểu đồ để tổng thẻ khớp tổng biểu đồ. */}
        <KpiRow>
          <KpiCard
            label={t('revenue.chapterRevenue')}
            value={trendError ? '—' : vnd(periodRevenue)}
            subLine={periodNote}
            loading={trendLoading}
            data-testid='publisher-revenue-kpi-revenue'
          />
          <KpiCard
            label={t('revenue.views')}
            value={trendError ? '—' : fmt(periodViews)}
            subLine={periodNote}
            loading={trendLoading}
            data-testid='publisher-revenue-kpi-views'
          />
          {s && (
            <KpiCard
              label={t('revenue.pending')}
              value={fmt(s.pendingCount)}
              subLine={t('revenue.pendingNow')}
              subLineTone={s.pendingCount > 0 ? 'warn' : undefined}
              data-testid='publisher-revenue-kpi-pending'
            />
          )}
        </KpiRow>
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

      {!loading && rpmRows.length > 0 && (
        <Card>
          <CardHeader
            title={t('charts.rpmBySeries')}
            subtitle={t('charts.topCount', { count: TOP_SERIES })}
          />
          <CardBody>
            <HBarList items={rpmRows} formatValue={vnd} />
          </CardBody>
        </Card>
      )}

      {!loading && (data?.byLanguage?.length ?? 0) > 0 && (
        <Card>
          <CardHeader title={t('ledger.byLanguageTitle')} subtitle={t('ledger.byLanguageSub')} />
          <CardBody>
            <HBarList
              data-testid='publisher-revenue-by-language'
              items={data!.byLanguage!.map((l) => ({
                label: ['vi', 'en', 'ja'].includes(l.language)
                  ? t(`lang.${l.language}`)
                  : l.language.toUpperCase(),
                value: l.revenueAmount,
                max: Math.max(1, ...data!.byLanguage!.map((x) => x.revenueAmount)),
                countText: vnd(l.revenueAmount),
                tooltip: t('ledger.unlockCount', { count: l.chapterUnlocks }),
              }))}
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
          <DataTable
            minWidth={760}
            density='compact'
            wrapperClassName='rounded-2xl border border-studio-line-soft bg-studio-paper-pure'
          >
            <thead className='text-xs text-studio-ink-subtle'>
              <tr>
                <th className='text-left font-medium'>{t('revenue.series')}</th>
                <th className='text-right font-medium'>{t('revenue.total')}</th>
                <th className='text-right font-medium'>{t('revenue.unlocks')}</th>
                <th className='text-right font-medium'>{t('revenue.pending')}</th>
                <th className='text-right font-medium'>{t('revenue.views')}</th>
                <th className='text-right font-medium'>{t('revenue.readers')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {seriesPage.pageItems.map((r) => (
                <tr key={r.seriesId}>
                  <td className='px-4 py-2.5 font-semibold text-studio-ink'>
                    <button
                      type='button'
                      onClick={() =>
                        navigate(publisherPaths.seriesRevenue(workspaceId, r.seriesId))
                      }
                      className='text-left hover:text-studio-accent hover:underline cursor-pointer'
                    >
                      {r.seriesTitle}
                    </button>
                  </td>
                  <td className='px-4 py-2.5 text-right tabular-nums font-semibold'>
                    {vnd(r.chapterRevenueVnd)}
                  </td>
                  <td className='px-4 py-2.5 text-right text-xs text-studio-ink-muted'>
                    {t('revenue.chapterUnlocksCount', { count: r.chapterUnlocks })}
                  </td>
                  <td className='px-4 py-2.5 text-right tabular-nums'>
                    {r.pendingCount > 0 ? (
                      <Badge tone='warning' appearance='solid' size='sm' className='font-semibold'>
                        {r.pendingCount}
                      </Badge>
                    ) : (
                      '0'
                    )}
                  </td>
                  <td className='px-4 py-2.5 text-right tabular-nums'>{fmt(r.totalViews)}</td>
                  <td className='px-4 py-2.5 text-right tabular-nums'>{fmt(r.uniqueReaders)}</td>
                  <td className='px-4 py-2.5 text-right'>
                    <Button
                      variant='secondary'
                      size='sm'
                      onClick={() =>
                        navigate(publisherPaths.seriesRevenue(workspaceId, r.seriesId))
                      }
                      trailingIcon={<ChevronRight className='w-3.5 h-3.5' />}
                    >
                      {t('revenue.manage')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )
      )}
      {!loading && seriesPage.totalPages > 1 && (
        <Pagination
          page={seriesPage.page}
          totalPages={seriesPage.totalPages}
          onPageChange={seriesPage.setPage}
          shown={seriesPage.pageItems.length}
          total={seriesPage.total}
          unit={t('publisher.catalog.seriesUnit')}
          className='border-t-0 px-0'
        />
      )}
    </div>
  );
};

export default PublisherRevenueView;
