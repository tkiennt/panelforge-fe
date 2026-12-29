import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { buildWorkspacePath } from '@/app/routePaths';
import { ArrowLeft, ChevronDown, ChevronRight, Eye } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  Alert,
  ButtonLink,
  DataTable,
  EmptyState,
  Pagination,
  Pressable,
  Select,
  useClientPagination,
} from '@/shared/ui';
import { StatBarChart, type StatBarDatum } from '@/shared/ui/charts/StatBarChart';
import { HBarList, Panel, SegTabs } from '@/shared/ui/dashboard';
import { hasAnyValue, rankWithOther } from '@/shared/ui/charts/chartData';
import {
  workspaceService,
  type ReaderTimeseriesDto,
  type ReadershipDashboardDto,
  type ReadershipStatsDto,
} from '@/services/workspace.service';
import { TimeseriesPresetTabs, TrendCard } from '@/shared/ui/charts/TrendCard';
import { rangeForPreset, type TimeseriesPreset } from '@/shared/ui/charts/timeseriesRange';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { CONTENT_LANGUAGES } from '@/services/payment.service';

const TOP_SERIES = 8;
const SERIES_PAGE_SIZE = 10;
const LANGUAGE_OPTIONS = CONTENT_LANGUAGES;

/**
 * Owner 360° Dashboard (RDR-06, BR-32) — dùng chung cho Producer và Publisher.
 * Mọi số liệu lọc theo kỳ, ấn bản ngôn ngữ và bộ truyện (route /series/:seriesId); chỉ số liệu thật từ Backend.
 */
export const ReaderStatsView: React.FC = () => {
  const { t, lang } = useTranslation('payments');
  const { workspaceId: paramWorkspaceId, seriesId } = useParams();
  const activeWsId = (() => {
    try {
      const saved = localStorage.getItem('activeWorkspace');
      if (saved) return JSON.parse(saved)?.id;
    } catch {
      // ignore
    }
    return undefined;
  })();
  const workspaceId = paramWorkspaceId || activeWsId;

  const [preset, setPreset] = useState<TimeseriesPreset>('30d');
  const [metric, setMetric] = useState('completionRate');
  const [language, setLanguage] = useState<string>('');
  const range = useMemo(() => rangeForPreset(preset), [preset]);

  const [data, setData] = useState<ReadershipDashboardDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    seriesId ? { [seriesId]: true } : {},
  );

  const num = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const pct = useMemo(
    () => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 }),
    [lang],
  );
  const vnd = useMemo(
    () =>
      new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }),
    [lang],
  );
  const fmt = (n: number) => num.format(n);
  const fmtPct = (n: number) => pct.format(n / 100);
  const fmtDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? t('readerStats.durationMinSec', { m, s }) : t('readerStats.durationSec', { s });
  };

  useEffect(() => {
    if (!workspaceId) {
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    workspaceService
      .getReadershipDashboard(workspaceId, {
        seriesId,
        language: language || undefined,
        from: range.from,
        to: range.to,
      })
      .then((res) => mounted && setData(res))
      .catch((err) => mounted && setError(getApiErrorMessage(err) || t('readerStats.loadError')))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, [workspaceId, seriesId, language, range, t]);

  const [trend, setTrend] = useState<ReaderTimeseriesDto | null>(null);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendLoading, setTrendLoading] = useState(false);

  useEffect(() => {
    if (!workspaceId) return;
    let mounted = true;
    setTrend(null);
    setTrendLoading(true);
    setTrendError(null);
    workspaceService
      .getReaderTimeseries(workspaceId, { ...range, seriesId, language: language || undefined })
      .then((res) => mounted && setTrend(res))
      .catch(
        (err) => mounted && setTrendError(getApiErrorMessage(err) || t('charts.trendLoadError')),
      )
      .finally(() => mounted && setTrendLoading(false));
    return () => {
      mounted = false;
    };
  }, [workspaceId, seriesId, language, range, t]);

  const series = data?.series ?? [];
  const seriesPage = useClientPagination(series, SERIES_PAGE_SIZE);
  const totals = data?.totals;
  const hasSessions = (totals?.trackedSessions ?? 0) > 0;

  // Một bộ truyện → cột theo chương (giữ thứ tự chương); nhiều bộ → xếp hạng bộ truyện, gộp đuôi vào "Khác".
  const singleSeries = series.length === 1 ? series[0] : null;
  const chartData: StatBarDatum[] = singleSeries
    ? singleSeries.chapters.map((c) => ({
        key: c.chapterId,
        label: t('charts.chapterTick', { number: c.chapterNumber }),
        value: c.stats.views,
      }))
    : rankWithOther(
        series.map((s) => ({ key: s.seriesId, label: s.title, value: s.stats.views })),
        TOP_SERIES,
        t('charts.other'),
      );
  const chartTitle = singleSeries
    ? t('charts.viewsByChapterOf', { title: singleSeries.title })
    : t('charts.viewsBySeries');

  const sessionMetric = (value: string) => (hasSessions ? value : '—');

  const measures = [
    { id: 'completionRate', label: t('readerStats.completion') },
    { id: 'avgReadingTimeSeconds', label: t('readerStats.avgTime') },
    { id: 'ratingAverage', label: t('readerStats.rating') },
  ];
  const comparisons = (
    singleSeries
      ? singleSeries.chapters.map((c) => ({
          label: t('charts.chapterTick', { number: c.chapterNumber }),
          stats: c.stats,
        }))
      : series.map((s) => ({ label: s.title, stats: s.stats }))
  )
    .filter(({ stats }) =>
      metric === 'ratingAverage' ? stats.ratingCount > 0 : stats.trackedSessions > 0,
    )
    .map(({ label, stats }) => {
      if (metric === 'ratingAverage')
        return {
          label,
          value: stats.ratingAverage,
          max: 5,
          countText: num.format(stats.ratingAverage) + '/5 (' + fmt(stats.ratingCount) + ')',
        };
      if (metric === 'avgReadingTimeSeconds')
        return {
          label,
          value: stats.avgReadingTimeSeconds,
          countText: fmtDuration(stats.avgReadingTimeSeconds),
        };
      return {
        label,
        value: stats.completionRate,
        max: 100,
        countText: fmtPct(stats.completionRate),
      };
    });

  const statCells = (s: ReadershipStatsDto) => [
    fmt(s.views),
    fmt(s.uniqueReaders),
    s.trackedSessions > 0 ? fmtPct(s.completionRate) : '—',
    s.trackedSessions > 0 ? fmtDuration(s.avgReadingTimeSeconds) : '—',
    s.trackedSessions > 0 ? fmtPct(s.mobileShare) : '—',
    s.ratingCount > 0 ? `${num.format(s.ratingAverage)} (${fmt(s.ratingCount)})` : '—',
    vnd.format(s.revenueVnd),
  ];
  const columns = [
    t('readerStats.views'),
    t('readerStats.uniqueReaders'),
    t('readerStats.completion'),
    t('readerStats.avgTime'),
    t('readerStats.mobileShare'),
    t('readerStats.rating'),
    t('readerStats.revenue'),
  ];

  return (
    <div className='flex min-w-0 flex-col gap-4 px-7 pt-5 pb-10 max-md:p-4'>
      <header className='flex flex-wrap items-center justify-between gap-3'>
        <h1 className='text-xl font-bold text-studio-ink'>{t('readerStats.title')}</h1>
        {workspaceId && (
          <ButtonLink
            size='sm'
            leadingIcon={<ArrowLeft />}
            to={buildWorkspacePath(workspaceId, 'revenue')}
          >
            {t('readerStats.backToRevenue')}
          </ButtonLink>
        )}
      </header>

      <div className='flex flex-wrap items-end justify-between gap-3'>
        <TimeseriesPresetTabs value={preset} onChange={setPreset} />
        <label className='flex items-center gap-2 text-xs font-medium text-studio-ink-muted'>
          {t('readerStats.languageFilter')}
          <Select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className='w-auto min-w-40'
          >
            <option value=''>{t('readerStats.allLanguages')}</option>
            {LANGUAGE_OPTIONS.map((code) => (
              <option key={code} value={code}>
                {formatContentLanguageName(code, lang)}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {loading && (
        <div className='space-y-4 animate-pulse' aria-hidden='true'>
          <div className='h-52 border border-studio-ink bg-studio-track/70' />
          <div className='grid gap-4 lg:grid-cols-2'>
            <div className='h-72 border border-studio-ink bg-studio-track/70' />
            <div className='h-72 border border-studio-ink bg-studio-track/70' />
          </div>
        </div>
      )}
      {error && <Alert tone='danger'>{error}</Alert>}

      {!workspaceId && !loading && !error && (
        <EmptyState
          icon={<Eye className='w-8 h-8' />}
          title={t('readerStats.noWorkspace', 'Chọn Studio để xem thống kê lượt đọc.')}
        />
      )}

      {data && totals && !loading && (
        <>
          <dl className='grid grid-cols-2 gap-px border border-studio-ink bg-studio-line-soft lg:grid-cols-4'>
            <Kpi label={t('readerStats.totalViews')} value={fmt(totals.views)} />
            <Kpi label={t('readerStats.uniqueReaders')} value={fmt(totals.uniqueReaders)} />
            <Kpi
              label={t('readerStats.completion')}
              value={sessionMetric(fmtPct(totals.completionRate))}
              hint={
                hasSessions
                  ? t('readerStats.completionHint', {
                      completed: fmt(totals.completedReads),
                      sessions: fmt(totals.trackedSessions),
                    })
                  : undefined
              }
            />
            <Kpi
              label={t('readerStats.avgTime')}
              value={sessionMetric(fmtDuration(totals.avgReadingTimeSeconds))}
            />
            <Kpi
              label={t('readerStats.platform')}
              value={sessionMetric(`${fmtPct(totals.webShare)} · ${fmtPct(totals.mobileShare)}`)}
              hint={
                hasSessions
                  ? t('readerStats.platformHint', {
                      web: fmt(totals.webSessions),
                      mobile: fmt(totals.mobileSessions),
                    })
                  : undefined
              }
            />
            <Kpi
              label={t('readerStats.rating')}
              value={totals.ratingCount > 0 ? `${num.format(totals.ratingAverage)} / 5` : '—'}
              hint={
                totals.ratingCount > 0
                  ? t('readerStats.ratingHint', { count: fmt(totals.ratingCount) })
                  : undefined
              }
            />
            <Kpi
              label={t('readerStats.revenue')}
              value={vnd.format(totals.revenueVnd)}
              hint={t('readerStats.unlocksHint', { count: fmt(totals.unlocks) })}
            />
            <Kpi
              label={t('readerStats.rpm')}
              value={vnd.format(totals.rpm)}
              hint={t('readerStats.rpmHint')}
            />
          </dl>
          {!hasSessions && (
            <p className='text-xs text-studio-ink-subtle'>{t('readerStats.noSessions')}</p>
          )}

          <div className='grid gap-4 xl:grid-cols-2'>
            <TrendCard
              title={t('charts.viewsOverTime')}
              points={(trend?.points ?? []).map((p) => ({
                periodStart: p.periodStart,
                value: p.views,
              }))}
              granularity={trend?.granularity ?? range.granularity}
              valueLabel={t('readerStats.views')}
              formatValue={fmt}
              loading={trendLoading}
              error={trendError}
            />

            <TrendCard
              title={t('readerStats.uniqueReaders')}
              points={(trend?.points ?? []).map((p) => ({
                periodStart: p.periodStart,
                value: p.uniqueReaders,
              }))}
              granularity={trend?.granularity ?? range.granularity}
              valueLabel={t('readerStats.uniqueReaders')}
              formatValue={fmt}
              loading={trendLoading}
              error={trendError}
            />
          </div>

          {(hasAnyValue(chartData) || hasSessions || totals.ratingCount > 0) && (
            <div className='grid gap-4 xl:grid-cols-2'>
              {hasAnyValue(chartData) && (
                <Panel
                  emphasis='frame'
                  className='xl:only:col-span-2'
                  title={chartTitle}
                  note={
                    !singleSeries && series.length > TOP_SERIES
                      ? t('charts.topNote', { count: TOP_SERIES })
                      : undefined
                  }
                >
                  <StatBarChart
                    data={chartData}
                    variant={singleSeries ? 'sequence' : 'ranked'}
                    valueLabel={t('readerStats.views')}
                    formatValue={fmt}
                    ariaLabel={t('charts.ariaLabel', { title: chartTitle })}
                  />
                </Panel>
              )}
              {(hasSessions || totals.ratingCount > 0) && (
                <Panel
                  emphasis='frame'
                  className='xl:only:col-span-2'
                  title={t(
                    singleSeries ? 'readerStats.qualityByChapter' : 'readerStats.qualityBySeries',
                  )}
                >
                  <SegTabs
                    items={measures}
                    value={metric}
                    onChange={setMetric}
                    aria-label={t('readerStats.metricLabel')}
                    className='mb-3 max-w-full overflow-auto'
                  />
                  <div className='max-h-72 overflow-auto'>
                    <HBarList items={comparisons} />
                  </div>
                </Panel>
              )}
            </div>
          )}

          {data.byLanguage.length > 0 && (
            <Panel emphasis='frame' flush title={t('readerStats.byLanguage')}>
              <DataTable minWidth={900} aria-label={t('readerStats.byLanguage')}>
                <thead>
                  <tr>
                    <th scope='col'>{t('readerStats.language')}</th>
                    <th scope='col' className='text-right'>
                      {t('readerStats.viewShare')}
                    </th>
                    {columns.map((c) => (
                      <th key={c} scope='col' className='text-right'>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.byLanguage.map((l) => (
                    <tr key={l.language}>
                      <td className='font-medium'>{formatContentLanguageName(l.language, lang)}</td>
                      <td className={numberCell}>
                        {totals.views > 0 ? fmtPct((l.stats.views * 100) / totals.views) : '—'}
                      </td>
                      {statCells(l.stats).map((v, i) => (
                        <td key={i} className={numberCell}>
                          {i === 5 ? '—' : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </Panel>
          )}

          {series.length === 0 ? (
            <EmptyState icon={<Eye className='w-8 h-8' />} title={t('readerStats.empty')} />
          ) : (
            <Panel
              emphasis='frame'
              flush
              title={t('readerStats.detail')}
              note={t('readerStats.ratingNote')}
            >
              <DataTable minWidth={900} aria-label={t('readerStats.detail')}>
                <thead>
                  <tr>
                    <th scope='col'>{t('readerStats.series')}</th>
                    {columns.map((c) => (
                      <th key={c} scope='col' className='text-right'>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {seriesPage.pageItems.map((s) => {
                    const open = !!expanded[s.seriesId];
                    const Chevron = open ? ChevronDown : ChevronRight;
                    return (
                      <React.Fragment key={s.seriesId}>
                        <tr>
                          <td>
                            <Pressable
                              onClick={() => setExpanded((e) => ({ ...e, [s.seriesId]: !open }))}
                              aria-expanded={open}
                              className='focus-ring flex items-center gap-1.5 text-left font-semibold text-studio-ink'
                            >
                              <Chevron className='size-4 shrink-0' aria-hidden='true' />
                              {s.title}
                            </Pressable>
                          </td>
                          {statCells(s.stats).map((v, i) => (
                            <td key={i} className={numberCell}>
                              {v}
                            </td>
                          ))}
                        </tr>
                        {open &&
                          s.chapters.map((c) => (
                            <tr
                              key={c.chapterId}
                              className='bg-studio-zone text-xs text-studio-ink-muted'
                            >
                              <td className='!pl-10'>
                                <span className='font-medium text-studio-ink'>
                                  {t('readerStats.chapterLabel', { number: c.chapterNumber })}
                                </span>
                                {c.title && <span> · {c.title}</span>}
                                {!c.isPublished && <span> · {t('readerStats.unpublished')}</span>}
                              </td>
                              {statCells(c.stats).map((v, i) => (
                                <td key={i} className={numberCell}>
                                  {v}
                                </td>
                              ))}
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </DataTable>
              {seriesPage.totalPages > 1 && (
                <Pagination
                  page={seriesPage.page}
                  totalPages={seriesPage.totalPages}
                  onPageChange={seriesPage.setPage}
                  shown={seriesPage.pageItems.length}
                  total={seriesPage.total}
                  unit={t('readerStats.series')}
                />
              )}
            </Panel>
          )}
        </>
      )}
    </div>
  );
};

const numberCell = 'whitespace-nowrap text-right tabular-nums';

const Kpi: React.FC<{ label: string; value: string; hint?: string }> = ({ label, value, hint }) => (
  <div className='bg-studio-paper-pure px-5 py-4 max-sm:px-3.5'>
    <dt className='text-control text-studio-ink-muted'>{label}</dt>
    <dd className='mt-1 text-2xl font-bold tabular-nums text-studio-ink max-sm:text-xl'>{value}</dd>
    {hint && <dd className='mt-0.5 text-xs text-studio-ink-muted'>{hint}</dd>}
  </div>
);

export default ReaderStatsView;
