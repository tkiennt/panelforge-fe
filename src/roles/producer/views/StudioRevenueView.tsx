import { useThemeColors } from '@/shared/lib/themeColors';
import React, { useMemo, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  ChevronDown,
  Eye,
  BookOpen,
  CalendarDays,
  Wallet,
  Coins,
  Trophy,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { buildWorkspacePath } from '@/app/routePaths';
import { PageHeader } from '@/shared/ui/Surface';
import { DashboardErrorState, SegTabs } from '@/shared/ui/dashboard';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SummaryBand } from '@/shared/ui/dashboard/SummaryBand';
import { MiniBars } from '@/shared/ui/dashboard/MiniBars';
import { fmt, money, formatMonth } from '@/shared/ui/dashboard/format';
import { Button, EmptyState, Alert, Pagination, Skeleton, useClientPagination } from '@/shared/ui';
import { StatBarChart, type StatBarDatum } from '@/shared/ui/charts/StatBarChart';
import { hasAnyValue, rankWithOther } from '@/shared/ui/charts/chartData';
import { TimeseriesPresetTabs } from '@/shared/ui/charts/TrendCard';
import { StatLineChart } from '@/shared/ui/charts/StatLineChart';
import { rangeForPreset, type TimeseriesPreset } from '@/shared/ui/charts/timeseriesRange';
import { seriesService } from '@/services/series.service';
import { monetizationService } from '@/services/payment.service';
import { workspaceService, type ReaderTimeseriesDto } from '@/services/workspace.service';
import { studioRevenueService } from '@/services/studioRevenue.service';
import { RevenueTrendChart, ShareDonut } from '../components/RevenueCharts';
import { formatCurrency } from '@/lib/format';
import { getSeriesToken } from '../lib/seriesTokens';
import { getLanguageToken } from '../lib/langTokens';
import {
  calculateMonthOverMonthGrowth,
  getLeadingSeries,
  calculateSeriesShares,
  summarizeSeriesRevenue,
} from '../lib/revenue';

const TOP_SERIES = 8;

const TOP_SHARE_SERIES = 10;

const SERIES_PAGE_SIZE = 20;

export const StudioRevenueView: React.FC = () => {
  const colors = useThemeColors();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation('workspace');
  const locale = lang === 'en' ? 'en' : 'vi';

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const monthsSinceYearStart = now.getUTCMonth() + 1;
  const monthsParam = searchParams.get('months') || '6';
  const isYearPeriod = monthsParam === '12' || monthsParam === 'year';
  const monthsCount = isYearPeriod ? monthsSinceYearStart : 6;

  const handlePeriodChange = (val: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('months', val);
    setSearchParams(next);
  };

  // 1. Tải danh sách series
  const {
    data: seriesList = [],
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    errorUpdateCount: seriesErrorCount,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'series'],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // 2. Tải số liệu doanh thu theo tháng
  const {
    data: monthlyData,
    isLoading: isMonthlyLoading,
    isError: isMonthlyError,
    errorUpdateCount: monthlyErrorCount,
    refetch: refetchMonthly,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'revenue', 'monthly', monthsCount],
    queryFn: () => studioRevenueService.getStudioRevenueMonthly(workspaceId, monthsCount),
    enabled: Boolean(workspaceId),
    // Keep the old months on screen while the new period loads, so bars and KPI digits morph.
    placeholderData: keepPreviousData,
  });

  // 3. Tải số liệu doanh thu theo ngôn ngữ
  const {
    data: languageData,
    isLoading: isLangLoading,
    isError: isLangError,
    errorUpdateCount: langErrorCount,
    refetch: refetchLang,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'revenue', 'languages', monthsCount],
    queryFn: () => studioRevenueService.getStudioRevenueLanguages(workspaceId, monthsCount),
    enabled: Boolean(workspaceId),
  });

  // 4. Tải lượt đọc từ monetization service
  const {
    data: readerStats,
    isLoading: isReaderLoading,
    isError: isReaderError,
    errorUpdateCount: readerErrorCount,
    refetch: refetchReader,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'reader-stats'],
    queryFn: () => monetizationService.getReaderStats(workspaceId),
    enabled: Boolean(workspaceId),
  });

  // A refetch with no data drops back to pending; once a query has failed, keep its error widget
  // mounted through the retry so the countdown, backoff and attempt dots carry on.
  const seriesFailed = isSeriesError || (isSeriesLoading && seriesErrorCount > 0);
  const monthlyFailed = isMonthlyError || (isMonthlyLoading && monthlyErrorCount > 0);
  const langFailed = isLangError || (isLangLoading && langErrorCount > 0);
  const readerFailed = isReaderError || (isReaderLoading && readerErrorCount > 0);

  // 5. Timeseries trend for ReaderStats panel
  const [trendPreset, setTrendPreset] = useState<TimeseriesPreset>('30d');
  const {
    data: trendData,
    isLoading: isTrendLoading,
    isError: isTrendError,
  } = useQuery<ReaderTimeseriesDto | null>({
    queryKey: ['workspace', workspaceId, 'reader-timeseries', trendPreset],
    queryFn: () =>
      workspaceService.getReaderTimeseries(workspaceId, {
        ...rangeForPreset(trendPreset),
      }),
    enabled: Boolean(workspaceId),
  });
  const trendPoints = (trendData?.points ?? []).map((p) => ({
    periodStart: p.periodStart,
    value: p.views,
  }));

  const [expandedSeries, setExpandedSeries] = useState<Record<string, boolean>>({});

  const currentMonthIdx = (monthlyData?.months.length ?? 0) - 1;
  const rawCurrentMonth = currentMonthIdx >= 0 ? monthlyData?.months[currentMonthIdx] : undefined;
  const rawPrevMonth = currentMonthIdx > 0 ? monthlyData?.months[currentMonthIdx - 1] : undefined;

  const currentMonthNumber = rawCurrentMonth
    ? parseInt(String(rawCurrentMonth).replace(/\D/g, ''), 10) || now.getUTCMonth() + 1
    : now.getUTCMonth() + 1;

  const prevMonthNumber = rawPrevMonth
    ? parseInt(String(rawPrevMonth).replace(/\D/g, ''), 10) ||
      (now.getUTCMonth() === 0 ? 12 : now.getUTCMonth())
    : now.getUTCMonth() === 0
      ? 12
      : now.getUTCMonth();

  const prevMonthLabel = formatMonth(prevMonthNumber, locale);

  // "tr" làm tròn khoản nhỏ thành "0 tr"; số gọn theo Intl giữ được 150 N ₫.
  const compactFmt = useMemo(
    () => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    [locale],
  );
  const compactNumber = (n: number) => compactFmt.format(n);
  const compactVnd = (n: number) => `${compactFmt.format(n)} ₫`;

  const monthlyTotals = useMemo(
    () =>
      monthlyData?.months.map((_, i) =>
        monthlyData.seriesBreakdown.reduce((sum, sb) => sum + (sb.monthlyAmounts[i] || 0), 0),
      ) ?? [],
    [monthlyData],
  );

  // Tổng doanh thu tháng hiện tại & tháng trước
  const currentMonthTotal = useMemo(() => {
    if (!monthlyData || currentMonthIdx < 0) return 0;
    return monthlyData.seriesBreakdown.reduce(
      (sum, s) => sum + (s.monthlyAmounts[currentMonthIdx] || 0),
      0,
    );
  }, [monthlyData, currentMonthIdx]);

  const prevMonthTotal = useMemo(() => {
    if (!monthlyData || currentMonthIdx <= 0) return 0;
    return monthlyData.seriesBreakdown.reduce(
      (sum, s) => sum + (s.monthlyAmounts[currentMonthIdx - 1] || 0),
      0,
    );
  }, [monthlyData, currentMonthIdx]);

  // % tăng trưởng so với tháng trước
  const momGrowth = useMemo(() => {
    return calculateMonthOverMonthGrowth(currentMonthTotal, prevMonthTotal);
  }, [currentMonthTotal, prevMonthTotal]);

  // Tổng toàn kỳ
  const totalPeriodVnd = useMemo(() => {
    if (!monthlyData) return 0;
    return monthlyData.seriesBreakdown.reduce((sum, s) => {
      return sum + s.monthlyAmounts.reduce((a, b) => a + b, 0);
    }, 0);
  }, [monthlyData]);

  // Lượt đọc toàn bộ
  const totalReads = useMemo(() => {
    if (readerStats?.totalViews) return readerStats.totalViews;
    return 0;
  }, [readerStats]);

  // A dash alone reads as "broken"; say why the revenue cards are empty.
  const publishedChapterCount = useMemo(
    () =>
      readerStats?.series.reduce(
        (sum, s) => sum + s.chapters.filter((c) => c.isPublished).length,
        0,
      ) ?? 0,
    [readerStats],
  );
  const emptyReason =
    publishedChapterCount === 0
      ? t('producer.revenue.kpiNoPublishedSub')
      : t('producer.revenue.kpiNoRevenueSub');
  const revenueEmptyReason =
    !isMonthlyLoading &&
    !monthlyFailed &&
    !isReaderLoading &&
    (!monthlyData || totalPeriodVnd === 0)
      ? emptyReason
      : undefined;
  const readsEmptyReason =
    !isReaderLoading && !readerFailed && totalReads === 0 && publishedChapterCount === 0
      ? t('producer.revenue.kpiNoPublishedSub')
      : undefined;

  const orderedSeriesIds = useMemo(() => seriesList.map((s) => s.id), [seriesList]);

  // Series dẫn đầu và tỷ trọng: cùng kỳ với biểu đồ (6 tháng hoặc cả năm), không chỉ tháng cuối.
  const leadingSeries = useMemo(() => {
    if (!monthlyData) return null;
    const seriesItems = monthlyData.seriesBreakdown.map((s) => ({
      title: s.seriesTitle,
      amountVnd: s.monthlyAmounts.reduce((a, b) => a + b, 0),
    }));
    return getLeadingSeries(seriesItems, totalPeriodVnd);
  }, [monthlyData, totalPeriodVnd]);

  const seriesShares = useMemo(() => {
    if (!monthlyData) return [];
    const items = monthlyData.seriesBreakdown.map((s) => ({
      seriesId: s.seriesId,
      seriesTitle: s.seriesTitle,
      amountVnd: s.monthlyAmounts.reduce((a, b) => a + b, 0),
    }));
    return calculateSeriesShares(items).sort((a, b) => b.amountVnd - a.amountVnd);
  }, [monthlyData]);

  // Nhiều bộ: giữ 9 bộ lớn nhất trong kỳ, gộp phần còn lại thành "Khác" (tổng 10 đường/lát).
  const topSeriesIds = useMemo(
    () => new Set(seriesShares.slice(0, TOP_SHARE_SERIES - 1).map((s) => s.seriesId)),
    [seriesShares],
  );
  const hasOtherSeries = seriesShares.length > TOP_SHARE_SERIES;
  const trendLines = useMemo(() => {
    if (!monthlyData) return [];
    const shown = hasOtherSeries
      ? monthlyData.seriesBreakdown.filter((s) => topSeriesIds.has(s.seriesId))
      : monthlyData.seriesBreakdown;
    const lines = shown.map((sb) => ({
      key: sb.seriesId,
      label: sb.seriesTitle,
      color: getSeriesToken(sb.seriesId, orderedSeriesIds).hex,
      values: sb.monthlyAmounts,
    }));
    if (hasOtherSeries) {
      lines.push({
        key: '__other',
        label: t('producer.revenue.otherSeries'),
        color: colors.chartOther,
        values: monthlyData.months.map((_, i) =>
          monthlyData.seriesBreakdown
            .filter((s) => !topSeriesIds.has(s.seriesId))
            .reduce((sum, s) => sum + (s.monthlyAmounts[i] || 0), 0),
        ),
      });
    }
    return lines;
  }, [monthlyData, hasOtherSeries, topSeriesIds, orderedSeriesIds, t, colors]);
  const shareSlices = useMemo(() => {
    const shown = hasOtherSeries ? seriesShares.slice(0, TOP_SHARE_SERIES - 1) : seriesShares;
    const slices = shown.map((item) => ({
      key: item.seriesId,
      label: item.seriesTitle,
      value: item.amountVnd,
      color: getSeriesToken(item.seriesId, orderedSeriesIds).hex,
    }));
    if (hasOtherSeries) {
      slices.push({
        key: '__other',
        label: t('producer.revenue.otherSeries'),
        value: seriesShares.slice(TOP_SHARE_SERIES - 1).reduce((sum, s) => sum + s.amountVnd, 0),
        color: colors.chartOther,
      });
    }
    return slices;
  }, [seriesShares, hasOtherSeries, orderedSeriesIds, t, colors]);

  // Ngôn ngữ
  const langRevenues = useMemo(() => {
    if (!languageData?.languages) return [];
    const totalPeriod = languageData.languages.reduce((sum, l) => sum + l.totalAmountVnd, 0);
    return languageData.languages.map((l) => {
      const pct = totalPeriod > 0 ? Math.round((l.totalAmountVnd / totalPeriod) * 100) : 0;
      return {
        ...l,
        percent: pct,
      };
    });
  }, [languageData]);

  // Chưa có đồng doanh thu nào: một khối hướng dẫn thay cho ba ô "chưa có dữ liệu" rời rạc.
  const noRevenueYet =
    !isMonthlyLoading &&
    !isMonthlyError &&
    !isLangLoading &&
    !isLangError &&
    totalPeriodVnd === 0 &&
    langRevenues.every((l) => l.totalAmountVnd <= 0);

  // Bảng theo series
  const seriesSummary = useMemo(() => {
    if (seriesList.length === 0) return [];
    const revMap: Record<string, number> = {};
    monthlyData?.seriesBreakdown.forEach((s) => {
      revMap[s.seriesId] = s.monthlyAmounts.reduce((a, b) => a + b, 0);
    });

    const pubMap: Record<string, number> = {};
    const readsMap: Record<string, number> = {};

    readerStats?.series.forEach((s) => {
      pubMap[s.seriesId] = s.chapters.filter((c) => c.isPublished).length;
      readsMap[s.seriesId] = s.views;
    });

    return summarizeSeriesRevenue(
      seriesList.map((s) => ({ seriesId: s.id, seriesTitle: s.title })),
      revMap,
      pubMap,
      readsMap,
    );
  }, [seriesList, monthlyData, readerStats]);
  const seriesPage = useClientPagination(seriesSummary, SERIES_PAGE_SIZE);

  // ReaderStats chart data
  const readerSeries = readerStats?.series ?? [];
  const chartData: StatBarDatum[] = rankWithOther(
    readerSeries.map((s) => ({ key: s.seriesId, label: s.title, value: s.views })),
    TOP_SERIES,
    t('charts.other', 'Khác'),
  );

  const periodLabelTranslated = isYearPeriod
    ? t('producer.revenue.periodYear', { year: currentYear })
    : t('producer.revenue.period6mShort', '6 tháng');

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-revenue-view'
    >
      {/* Header */}
      <PageHeader
        title={t('producer.revenue.title', 'Doanh thu studio')}
        actions={
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              size='sm'
              onClick={() => navigate(buildWorkspacePath(workspaceId, 'revenue/readers'))}
            >
              {lang === 'en' ? 'Reader insights' : 'Thống kê độc giả'}
            </Button>
            <Button
              size='sm'
              leadingIcon={<Wallet />}
              onClick={() => navigate(buildWorkspacePath(workspaceId, 'revenue/payments'))}
            >
              {t('producer.revenue.paymentsLink')}
            </Button>
            <SegTabs
              sliding
              aria-label={t('producer.revenue.selectPeriodAria', 'Chọn kỳ doanh thu')}
              value={isYearPeriod ? '12' : '6'}
              onChange={handlePeriodChange}
              items={[
                {
                  id: '6',
                  label: t('producer.revenue.period6m', '6 tháng gần nhất'),
                  testId: 'revenue-period-6',
                },
                {
                  id: '12',
                  label: t('producer.revenue.periodYear', { year: currentYear }),
                  testId: 'revenue-period-12',
                },
              ]}
            />
          </div>
        }
        accentRule
      />

      <SummaryBand
        variant='tinted'
        aria-label={t('producer.revenue.bandLabel')}
        data-testid='revenue-summary'
        items={[
          {
            id: 'month',
            icon: <Coins aria-hidden='true' />,
            label: t('producer.revenue.kpiCurrentMonth', { month: currentMonthNumber }),
            value: isMonthlyLoading ? '…' : monthlyData ? compactVnd(currentMonthTotal) : '—',
            hint: momGrowth
              ? `${momGrowth.formatted} ${t('producer.revenue.growthSuffix', { month: prevMonthLabel })}`
              : revenueEmptyReason,
            tone: 'default',
            visual:
              monthlyTotals.length > 1 && monthlyTotals.some((v) => v > 0) ? (
                <MiniBars
                  tone='ok'
                  height={28}
                  label={t('producer.revenue.trendAria', { period: periodLabelTranslated })}
                  data={monthlyTotals.map((v, i) => ({
                    value: v,
                    title: `${formatMonth(monthlyData?.months[i] ?? '', locale)}: ${formatCurrency(v, 'VND', lang)}`,
                  }))}
                />
              ) : undefined,
            testId: 'revenue-kpi-month',
          },
          {
            id: 'period',
            icon: <Wallet aria-hidden='true' />,
            label: t('producer.revenue.kpiPeriod', { period: periodLabelTranslated }),
            value: isMonthlyLoading ? '…' : monthlyData ? compactVnd(totalPeriodVnd) : '—',
            hint: revenueEmptyReason,
            tone: 'default',
            visual:
              totalPeriodVnd > 0 && monthlyData ? (
                <span
                  role='img'
                  aria-label={t('producer.revenue.periodShareAria', {
                    period: periodLabelTranslated,
                  })}
                  className='flex h-1.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-stone-800'
                >
                  {monthlyData.seriesBreakdown.map((sb) => {
                    const sum = sb.monthlyAmounts.reduce((a, b) => a + b, 0);
                    return sum > 0 ? (
                      <span
                        key={sb.seriesId}
                        title={`${sb.seriesTitle}: ${formatCurrency(sum, 'VND', lang)}`}
                        className={getSeriesToken(sb.seriesId, orderedSeriesIds).bgClass}
                        style={{ flex: sum }}
                      />
                    ) : null;
                  })}
                </span>
              ) : undefined,
            testId: 'revenue-kpi-period',
          },
          {
            id: 'reads',
            icon: <Eye aria-hidden='true' />,
            label: t('producer.revenue.kpiTotalReads', 'Lượt đọc (toàn bộ)'),
            value: isReaderLoading
              ? '…'
              : readerStats?.totalViews != null
                ? fmt(totalReads, locale)
                : '—',
            hint: readsEmptyReason,
            tone: 'default',
            visual:
              chartData.length > 1 && chartData.some((c) => c.value > 0) ? (
                <MiniBars
                  tone='doing'
                  height={28}
                  highlightLast={false}
                  label={t('producer.revenue.readsBySeriesAria')}
                  data={chartData.map((c) => ({
                    value: c.value,
                    title: `${c.label}: ${fmt(c.value, locale)}`,
                  }))}
                />
              ) : undefined,
            onActivate: () => navigate(buildWorkspacePath(workspaceId, 'revenue/readers')),
            testId: 'revenue-kpi-reads',
          },
          {
            id: 'leading',
            icon: <Trophy aria-hidden='true' />,
            label: t('producer.revenue.kpiLeadingSeries', 'Series dẫn đầu'),
            value: leadingSeries ? (
              <span className='block truncate text-lg' title={leadingSeries.title}>
                {leadingSeries.title}
              </span>
            ) : (
              '—'
            ),
            hint:
              leadingSeries && leadingSeries.percent > 0
                ? t('producer.revenue.shareOfPeriod', {
                    percent: leadingSeries.percent,
                    period: periodLabelTranslated,
                  })
                : revenueEmptyReason,
            tone: 'warning',
            meter:
              leadingSeries && leadingSeries.percent > 0
                ? {
                    value: leadingSeries.percent,
                    max: 100,
                    label: `${leadingSeries.percent}%`,
                  }
                : undefined,
            testId: 'revenue-kpi-leading',
          },
        ]}
      />

      {noRevenueYet ? (
        <EmptyState
          data-testid='revenue-empty'
          className='mt-1'
          icon={<Coins aria-hidden='true' />}
          title={t('producer.revenue.emptyAllTitle')}
          description={t('producer.revenue.emptyAllDesc')}
          actionLabel={t('producer.revenue.emptyAllAction')}
          actionIcon={<CalendarDays aria-hidden='true' />}
          onAction={() => navigate(`/workspaces/${workspaceId}/schedule?view=release`)}
        />
      ) : (
        <>
          {/* Lưới 2 cột: Theo tháng (1.6fr) · Tỷ trọng theo series (1fr) */}
          <div className='grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3.5 mt-1'>
            {/* Panel Theo tháng */}
            <Panel title={t('producer.revenue.monthlyTitle', 'Theo tháng')} className='p-4'>
              {isMonthlyLoading && !monthlyFailed ? (
                <Skeleton className='h-48 rounded-lg' />
              ) : monthlyFailed ? (
                <DashboardErrorState
                  title={t('producer.revenue.loadError', 'Không thể tải số liệu doanh thu')}
                  onRetry={() => refetchMonthly({ throwOnError: true })}
                />
              ) : !monthlyData || monthlyData.months.length === 0 ? (
                <EmptyState
                  title={t('producer.revenue.emptyMonthlyTitle', 'Chưa có dữ liệu theo tháng')}
                  description={t(
                    'producer.revenue.emptyMonthlyDesc',
                    'Dữ liệu doanh thu hàng tháng sẽ hiển thị khi có phát sinh giao dịch.',
                  )}
                />
              ) : (
                <RevenueTrendChart
                  months={monthlyData.months.map((m) => formatMonth(m, locale))}
                  lines={trendLines}
                  totalLabel={t('producer.revenue.trendTotal')}
                  formatValue={(n) => formatCurrency(n, 'VND', lang)}
                  formatAxis={compactNumber}
                  ariaLabel={t('producer.revenue.trendAria', { period: periodLabelTranslated })}
                />
              )}
            </Panel>

            {/* Panel Tỷ trọng theo series */}
            <Panel
              title={t('producer.revenue.seriesShareTitle', 'Tỷ trọng theo series')}
              note={periodLabelTranslated}
              className='p-4'
            >
              {isMonthlyLoading && !monthlyFailed ? (
                <Skeleton className='h-48 rounded-lg' />
              ) : monthlyFailed ? (
                <DashboardErrorState
                  title={t('producer.revenue.loadError', 'Không thể tải số liệu doanh thu')}
                  onRetry={() => refetchMonthly({ throwOnError: true })}
                  autoRetrySeconds={0}
                />
              ) : seriesShares.length === 0 ? (
                <EmptyState
                  title={t('producer.revenue.emptyShareTitle', 'Chưa có tỷ trọng')}
                  description={t(
                    'producer.revenue.emptyShareDesc',
                    'Chưa có dữ liệu tỷ trọng doanh thu giữa các series.',
                  )}
                />
              ) : (
                <ShareDonut
                  testId='revenue-series-share'
                  slices={shareSlices}
                  formatValue={(n) => formatCurrency(n, 'VND', lang)}
                  ariaLabel={t('producer.revenue.seriesShareAria', {
                    month: periodLabelTranslated,
                  })}
                />
              )}
            </Panel>
          </div>

          {/* Panel Theo ngôn ngữ */}
          <Panel
            title={t('producer.revenue.languageTitle', 'Theo ngôn ngữ')}
            note={t('producer.revenue.languageNote', 'bản gốc và bản dịch đã phát hành')}
            className='p-4 mt-1'
          >
            {isLangLoading && !langFailed ? (
              <Skeleton className='h-40 rounded-lg' />
            ) : langFailed ? (
              <DashboardErrorState
                title={t('producer.revenue.loadError', 'Không thể tải số liệu doanh thu')}
                onRetry={() => refetchLang({ throwOnError: true })}
              />
            ) : langRevenues.length === 0 ? (
              <EmptyState
                title={t('producer.revenue.emptyLangTitle', 'Chưa có doanh thu theo ngôn ngữ')}
                description={t(
                  'producer.revenue.emptyLangDesc',
                  'Dữ liệu doanh thu phân bổ theo ngôn ngữ phát hành sẽ xuất hiện tại đây.',
                )}
              />
            ) : (
              <>
                <div className='grid items-center gap-4 md:grid-cols-[10rem_minmax(0,1fr)]'>
                  <ShareDonut
                    testId='revenue-language-share'
                    showList={false}
                    slices={langRevenues.map((l) => {
                      const token = getLanguageToken(l.code);
                      return {
                        key: l.code,
                        label: token.label,
                        value: l.totalAmountVnd,
                        color: token.hex,
                      };
                    })}
                    formatValue={(n) => formatCurrency(n, 'VND', lang)}
                    ariaLabel={t('producer.revenue.languageShareAria', {
                      month: periodLabelTranslated,
                    })}
                  />
                  {/* Bảng 5 cột */}
                  <div className='overflow-x-auto'>
                    <table className='w-full text-sm text-left border-collapse min-w-[500px]'>
                      <thead className='text-xs font-medium text-studio-ink-subtle border-b border-studio-line-soft dark:border-stone-800'>
                        <tr>
                          <th scope='col' className='py-2 px-3'>
                            {t('producer.revenue.colLanguage', 'Ngôn ngữ')}
                          </th>
                          <th scope='col' className='py-2 px-3 text-right font-medium'>
                            {t('producer.revenue.kpiPeriod', { period: periodLabelTranslated })}
                          </th>
                          <th scope='col' className='py-2 px-3 text-right font-medium'>
                            {t('producer.revenue.colShare', 'Tỷ trọng')}
                          </th>
                          <th scope='col' className='py-2 px-3 text-right font-medium'>
                            {t('producer.revenue.kpiCurrentMonth', { month: currentMonthNumber })}
                          </th>
                          <th scope='col' className='py-2 px-3'>
                            {t('producer.revenue.colPublishedSeries', 'Series phát hành')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800 text-xs'>
                        {langRevenues.map((l) => {
                          const token = getLanguageToken(l.code);
                          return (
                            <tr
                              key={l.code}
                              className='hover:bg-studio-paper-warm/50 dark:hover:bg-stone-800/40'
                            >
                              <td className='py-2.5 px-3 font-semibold text-studio-ink dark:text-stone-100 flex items-center gap-1.5'>
                                <span className={`w-2.5 h-2.5 rounded-full ${token.bgClass}`} />
                                <span>{token.label}</span>
                              </td>
                              <td className='py-2.5 px-3 text-right font-bold text-studio-ink dark:text-stone-100 tabular-nums font-mono'>
                                {compactVnd(l.totalAmountVnd)}
                              </td>
                              <td className='py-2.5 px-3 text-right text-studio-ink-subtle tabular-nums font-mono'>
                                {l.percent}%
                              </td>
                              <td className='py-2.5 px-3 text-right text-studio-ink-muted dark:text-stone-300 tabular-nums font-mono'>
                                {compactVnd(l.monthAmountVnd)}
                              </td>
                              <td className='py-2.5 px-3 text-studio-ink-muted dark:text-stone-400'>
                                {l.seriesTitles.join(', ')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </Panel>
        </>
      )}

      {/* Panel Theo series */}
      <Panel
        title={t('producer.revenue.seriesTitle', 'Theo series')}
        note={t('producer.revenue.seriesNote', 'bấm để xem từng chương')}
        className='p-4 mt-1'
      >
        {isSeriesLoading && !seriesFailed ? (
          <Skeleton className='h-40 rounded-lg' />
        ) : seriesFailed ? (
          <DashboardErrorState
            title={t('producer.revenue.loadError', 'Không thể tải số liệu series')}
            onRetry={() => refetchSeries({ throwOnError: true })}
          />
        ) : seriesSummary.length === 0 ? (
          <p className='text-xs text-studio-ink-subtle py-4 text-center'>
            {t('producer.revenue.emptyRevenue', 'Chưa có dữ liệu doanh thu')}
          </p>
        ) : (
          <>
            <div className='overflow-x-auto'>
              <table className='w-full text-sm text-left border-collapse min-w-[620px]'>
                <thead className='text-xs font-medium text-studio-ink-subtle border-b border-studio-line-soft dark:border-stone-800'>
                  <tr>
                    <th scope='col' className='py-2.5 px-3'>
                      {t('producer.revenue.colSeriesName', 'Series')}
                    </th>
                    <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                      {t('producer.revenue.colPublishedChapters', 'Chương phát hành')}
                    </th>
                    <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                      {t('producer.revenue.colReads', 'Lượt đọc')}
                    </th>
                    <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                      {t('producer.revenue.colRevenue', 'Doanh thu')}
                    </th>
                    <th scope='col' className='py-2.5 px-3 text-right font-medium'>
                      {t('producer.revenue.colAvgPerChapter', 'TB / chương')}
                    </th>
                    <th scope='col' className='py-2.5 px-2 w-8' />
                  </tr>
                </thead>
                <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800 text-xs'>
                  {seriesPage.pageItems.map((s) => {
                    const token = getSeriesToken(s.seriesId, orderedSeriesIds);
                    return (
                      <tr
                        key={s.seriesId}
                        onClick={() =>
                          navigate(`/workspaces/${workspaceId}/series/${s.seriesId}/revenue`)
                        }
                        className='hover:bg-studio-paper-warm/70 dark:hover:bg-stone-800/40 cursor-pointer transition-colors group'
                        role='button'
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigate(`/workspaces/${workspaceId}/series/${s.seriesId}/revenue`);
                          }
                        }}
                      >
                        <td className='py-3 px-3'>
                          <div className='flex items-center gap-2'>
                            <span className={`w-2 h-2 rounded-full ${token.bgClass}`} />
                            <span className='font-bold text-studio-ink dark:text-stone-100 group-hover:text-[var(--studio-accent)] transition-colors'>
                              {s.seriesTitle}
                            </span>
                          </div>
                        </td>
                        <td className='py-3 px-3 text-right text-studio-ink-muted dark:text-stone-300 tabular-nums font-mono'>
                          {s.publishedChapters}
                        </td>
                        <td className='py-3 px-3 text-right text-studio-ink-muted dark:text-stone-300 tabular-nums font-mono'>
                          {fmt(s.reads, locale)}
                        </td>
                        <td className='py-3 px-3 text-right font-bold text-studio-ink dark:text-stone-100 tabular-nums font-mono'>
                          {s.revenueVnd > 0 ? money(s.revenueVnd, locale) : '—'}
                        </td>
                        <td className='py-3 px-3 text-right text-studio-ink-muted dark:text-stone-400 tabular-nums font-mono'>
                          {s.averagePerChapterVnd !== null && s.averagePerChapterVnd > 0
                            ? money(s.averagePerChapterVnd, locale)
                            : '—'}
                        </td>
                        <td className='py-3 px-2 text-right text-studio-ink-subtle group-hover:text-studio-ink-muted transition-colors'>
                          <ChevronRight className='w-4 h-4 ml-auto' />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {seriesPage.totalPages > 1 && (
              <Pagination
                className='-mx-4 -mb-4 mt-1 px-4'
                page={seriesPage.page}
                totalPages={seriesPage.totalPages}
                onPageChange={seriesPage.setPage}
                shown={seriesPage.pageItems.length}
                total={seriesPage.total}
                unit={t('producer.revenue.seriesUnit')}
              />
            )}
          </>
        )}
      </Panel>

      {/* Item 9: Panel "Lượt đọc" (Khôi phục chức năng của ReaderStatsView.tsx) */}
      <Panel
        title={t('producer.revenue.readerPanelTitle', 'Lượt đọc')}
        note={t(
          'producer.revenue.readerPanelSubtitle',
          'Độc giả riêng biệt, biểu đồ thời gian và lượt đọc từng chương',
        )}
        className='p-4 mt-1'
      >
        {isReaderLoading && !readerFailed ? (
          <Skeleton className='h-48 rounded-lg' />
        ) : readerFailed ? (
          <DashboardErrorState
            title={t('producer.revenue.loadError', 'Không thể tải thống kê lượt đọc')}
            onRetry={() => refetchReader({ throwOnError: true })}
          />
        ) : !readerStats ? (
          <EmptyState
            icon={<Eye className='w-8 h-8' />}
            title={t('readerStats.empty', 'Không có dữ liệu lượt đọc')}
          />
        ) : (
          <div className='space-y-5'>
            {/* Hai con số nằm cùng một dòng trong panel, không tách thành thẻ riêng. */}
            <dl className='flex flex-wrap items-baseline gap-x-8 gap-y-2'>
              <div className='flex items-baseline gap-2'>
                <dt className='text-xs font-medium text-studio-ink-subtle'>
                  {t('readerStats.totalViews', 'Tổng lượt đọc')}
                </dt>
                <dd className='font-mono text-2xl font-bold tabular-nums text-studio-ink dark:text-stone-100'>
                  {fmt(readerStats.totalViews, locale)}
                </dd>
              </div>
              <div className='flex items-baseline gap-2'>
                <dt className='text-xs font-medium text-studio-ink-subtle'>
                  {t('readerStats.uniqueReaders', 'Độc giả riêng biệt')}
                </dt>
                <dd className='font-mono text-2xl font-bold tabular-nums text-studio-ink dark:text-stone-100'>
                  {fmt(readerStats.totalUniqueReaders, locale)}
                </dd>
              </div>
            </dl>

            <section className='space-y-3' aria-labelledby='reader-trend-heading'>
              <div className='flex flex-wrap items-end justify-between gap-2'>
                <h3
                  id='reader-trend-heading'
                  className='text-sm font-bold text-studio-ink dark:text-stone-100'
                >
                  {t('charts.viewsOverTime', 'Lượt đọc theo thời gian')}
                </h3>
                <TimeseriesPresetTabs value={trendPreset} onChange={setTrendPreset} />
              </div>
              {isTrendLoading ? (
                <div className='h-60 rounded-lg bg-studio-track animate-pulse' />
              ) : isTrendError ? (
                <Alert tone='danger'>{t('charts.trendLoadError', 'Lỗi tải biểu đồ')}</Alert>
              ) : trendPoints.some((p) => p.value > 0) ? (
                <StatLineChart
                  data={trendPoints}
                  granularity={trendData?.granularity ?? rangeForPreset(trendPreset).granularity}
                  locale={lang}
                  valueLabel={t('readerStats.views', 'Lượt đọc')}
                  formatValue={(n) => fmt(n, locale)}
                  ariaLabel={t('charts.lineAriaLabel', {
                    title: t('charts.viewsOverTime', 'Lượt đọc theo thời gian'),
                  })}
                />
              ) : (
                <p className='py-8 text-center text-sm text-studio-ink-subtle'>
                  {t('charts.trendEmpty')}
                </p>
              )}
            </section>

            {hasAnyValue(chartData) && (
              <section
                className='space-y-3 border-t border-studio-line-soft pt-4 dark:border-stone-800'
                aria-labelledby='reader-series-heading'
              >
                <h3
                  id='reader-series-heading'
                  className='text-sm font-bold text-studio-ink dark:text-stone-100'
                >
                  {t('charts.viewsBySeries', 'Lượt đọc theo bộ truyện')}
                  {readerSeries.length > TOP_SERIES && (
                    <span className='ml-2 text-xs font-normal text-studio-ink-subtle'>
                      {t('charts.topNote', { count: TOP_SERIES }, `Top ${TOP_SERIES} bộ truyện`)}
                    </span>
                  )}
                </h3>
                <StatBarChart
                  data={chartData}
                  variant='ranked'
                  valueLabel={t('readerStats.views', 'Lượt đọc')}
                  formatValue={(n) => fmt(n, locale)}
                  ariaLabel={t('charts.ariaLabel', 'Biểu đồ xếp hạng lượt đọc theo bộ truyện')}
                />
              </section>
            )}

            {/* Bảng mở rộng tới từng chương */}
            {readerSeries.length > 0 && (
              <div className='overflow-x-auto border-t border-studio-line-soft dark:border-stone-800'>
                <table className='w-full text-xs text-left border-collapse min-w-[560px]'>
                  <thead className='bg-studio-paper-warm/80 dark:bg-stone-800/60 border-b border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 uppercase tracking-wide font-semibold'>
                    <tr>
                      <th className='py-2.5 px-3'>{t('readerStats.series', 'Bộ truyện')}</th>
                      <th className='py-2.5 px-3 text-right'>
                        {t('readerStats.views', 'Lượt đọc')}
                      </th>
                      <th className='py-2.5 px-3 text-right'>
                        {t('readerStats.uniqueReaders', 'Độc giả')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                    {readerSeries.map((s) => {
                      const isOpen = Boolean(expandedSeries[s.seriesId]);
                      return (
                        <React.Fragment key={s.seriesId}>
                          <tr className='hover:bg-studio-paper-warm/70 dark:hover:bg-stone-800/40 transition-colors'>
                            <td className='px-3 py-2.5'>
                              <button
                                type='button'
                                onClick={() =>
                                  setExpandedSeries((prev) => ({
                                    ...prev,
                                    [s.seriesId]: !isOpen,
                                  }))
                                }
                                aria-expanded={isOpen}
                                className='flex items-center gap-1.5 font-semibold text-studio-ink dark:text-stone-100 hover:text-orange-600 cursor-pointer'
                              >
                                {isOpen ? (
                                  <ChevronDown className='w-3.5 h-3.5 text-studio-ink-faint' />
                                ) : (
                                  <ChevronRight className='w-3.5 h-3.5 text-studio-ink-faint' />
                                )}
                                <span>{s.title}</span>
                              </button>
                            </td>
                            <td className='px-3 py-2.5 text-right font-mono tabular-nums text-studio-ink dark:text-stone-200'>
                              {fmt(s.views, locale)}
                            </td>
                            <td className='px-3 py-2.5 text-right font-mono tabular-nums text-studio-ink dark:text-stone-200'>
                              {fmt(s.uniqueReaders, locale)}
                            </td>
                          </tr>
                          {isOpen &&
                            s.chapters.map((c) => (
                              <tr
                                key={c.chapterId}
                                className='bg-studio-paper-warm/50 dark:bg-stone-850/40 text-studio-ink-muted dark:text-stone-400'
                              >
                                <td className='pl-8 pr-3 py-1.5'>
                                  <span className='font-medium text-studio-ink dark:text-stone-200'>
                                    {t(
                                      'readerStats.chapterLabel',
                                      { number: c.chapterNumber },
                                      `Chương ${c.chapterNumber}`,
                                    )}
                                  </span>
                                  {c.title && <span> · {c.title}</span>}
                                  {!c.isPublished && (
                                    <span className='ml-2 px-1.5 py-0.5 rounded text-xs bg-studio-hover dark:bg-stone-800 text-studio-ink-muted dark:text-stone-400 border border-studio-line-soft dark:border-stone-700'>
                                      {t('readerStats.unpublished', 'Chưa phát hành')}
                                    </span>
                                  )}
                                </td>
                                <td className='px-3 py-1.5 text-right font-mono tabular-nums'>
                                  {fmt(c.views, locale)}
                                </td>
                                <td className='px-3 py-1.5 text-right font-mono tabular-nums'>
                                  {fmt(c.uniqueReaders, locale)}
                                </td>
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
};
