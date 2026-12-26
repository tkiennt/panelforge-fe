import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { calculateRpm } from '../lib/rpm';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { monetizationService, type PublisherRevenueDto } from '@/services/payment.service';
import {
  Panel,
  Tabs,
  Button,
  DataTable,
  HBarList,
  Pagination,
  SearchInput,
  Spinner,
  useClientPagination,
  Alert,
} from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { hasAnyValue, rankWithOther } from '@/shared/ui/charts/chartData';
import type { ReaderTimeseriesDto } from '@/services/workspace.service';
import { StatLineChart } from '@/shared/ui/charts/StatLineChart';
import {
  TIMESERIES_PRESETS,
  rangeForPreset,
  type TimeseriesPreset,
} from '@/shared/ui/charts/timeseriesRange';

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
    <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
      <h1 className='text-xl font-bold'>{t('revenue.title')}</h1>

      <div className='flex flex-wrap gap-2.5'>
        <SearchInput
          type='text'
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={t('revenue.searchPlaceholder')}
          aria-label={t('revenue.searchPlaceholder')}
          clearLabel={t('common.clear')}
          className='flex-1 min-w-[200px] max-sm:basis-full'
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

      {error && <Alert tone='danger'>{error}</Alert>}

      <Tabs
        idPrefix='period'
        aria-label={t('charts.period')}
        value={preset}
        onChange={(id) => setPreset(id as TimeseriesPreset)}
        items={TIMESERIES_PRESETS.map((id) => ({ id, label: t(`charts.preset.${id}`) }))}
      />
      <div
        role='tabpanel'
        id={`period-panel-${preset}`}
        aria-labelledby={`period-tab-${preset}`}
        className='space-y-4'
      >
        {s && s.pendingCount > 0 && (
          <StatusText tone='todo' data-testid='publisher-revenue-kpi-pending'>
            {t('revenue.pending')} · {fmt(s.pendingCount)} ({t('revenue.pendingNow')})
          </StatusText>
        )}
        {trendLoading ? (
          <div className='flex justify-center py-10'>
            <Spinner label={t('common.loading')} />
          </div>
        ) : trendError ? (
          trendError !== error && <Alert tone='danger'>{trendError}</Alert>
        ) : !periodViews && !periodRevenue ? (
          <p className='text-sm text-studio-ink-muted py-4'>{t('charts.trendEmpty')}</p>
        ) : (
          <div className='grid gap-4 xl:grid-cols-2 xl:[&>*:only-child]:col-span-2'>
            {periodRevenue !== 0 && (
              <Panel
                emphasis='frame'
                title={t('charts.revenueOverTime')}
                actions={
                  <strong data-testid='publisher-revenue-kpi-revenue' className='tabular-nums'>
                    {vnd(periodRevenue)}
                  </strong>
                }
              >
                <StatLineChart
                  data={trendPoints.map((p) => ({
                    periodStart: p.periodStart,
                    value: p.revenueVnd,
                  }))}
                  granularity={trendGranularity}
                  locale={lang}
                  valueLabel={t('revenue.chapterRevenue')}
                  formatValue={fmt}
                  ariaLabel={t('charts.lineAriaLabel', { title: t('charts.revenueOverTime') })}
                />
              </Panel>
            )}
            {periodViews !== 0 && (
              <Panel
                emphasis='frame'
                title={t('charts.viewsOverTime')}
                actions={
                  <strong data-testid='publisher-revenue-kpi-views' className='tabular-nums'>
                    {fmt(periodViews)}
                  </strong>
                }
              >
                <StatLineChart
                  data={trendPoints.map((p) => ({ periodStart: p.periodStart, value: p.views }))}
                  granularity={trendGranularity}
                  locale={lang}
                  valueLabel={t('revenue.views')}
                  formatValue={fmt}
                  ariaLabel={t('charts.lineAriaLabel', { title: t('charts.viewsOverTime') })}
                />
              </Panel>
            )}
          </div>
        )}
      </div>

      {!loading && hasAnyValue(revenueBySeries) && (
        <Panel
          emphasis='frame'
          title={t('charts.revenueBySeries')}
          note={
            (data?.series.length ?? 0) > TOP_SERIES
              ? t('charts.topNote', { count: TOP_SERIES })
              : undefined
          }
        >
          <StatBarChart
            data={revenueBySeries}
            variant='ranked'
            valueLabel={t('revenue.total')}
            formatValue={fmt}
            ariaLabel={t('charts.ariaLabel', { title: t('charts.revenueBySeries') })}
          />
        </Panel>
      )}

      {!loading && rpmRows.length > 0 && (
        <Panel
          emphasis='frame'
          title={t('charts.rpmBySeries')}
          note={
            rpmRows.length === TOP_SERIES ? t('charts.topCount', { count: TOP_SERIES }) : undefined
          }
        >
          <HBarList items={rpmRows} formatValue={vnd} />
        </Panel>
      )}

      {!loading && data?.byLanguage?.some((l) => l.revenueAmount || l.chapterUnlocks) && (
        <Panel emphasis='frame' title={t('ledger.byLanguageTitle')}>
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
        </Panel>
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
            wrapperClassName='border border-studio-ink bg-studio-paper-pure'
            minWidth={760}
            density='compact'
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
                      className='focus-ring text-left hover:underline cursor-pointer'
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
                      <StatusText tone='todo'>{r.pendingCount}</StatusText>
                    ) : (
                      '—'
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
