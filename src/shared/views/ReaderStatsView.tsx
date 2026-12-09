import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  BookOpenCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Eye,
  Gauge,
  MonitorSmartphone,
  Star,
  Users,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { Alert, Card, CardBody, CardHeader, EmptyState, PageHeader, Select } from '@/shared/ui';
import { StatBarChart, type StatBarDatum } from '@/shared/ui/charts/StatBarChart';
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
const LANGUAGE_OPTIONS = CONTENT_LANGUAGES;

/**
 * Owner 360° Dashboard (RDR-06, BR-32) — dùng chung cho Producer và Admin giám sát.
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
    <div className='p-6 max-w-6xl mx-auto space-y-6'>
      <PageHeader
        icon={<Eye className='w-5 h-5' aria-hidden='true' />}
        title={t('readerStats.title')}
        description={t('readerStats.subtitle')}
      />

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
        <div className='space-y-4 animate-pulse'>
          <div className='grid grid-cols-2 lg:grid-cols-4 gap-4'>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className='h-24 rounded-xl bg-studio-track/70' />
            ))}
          </div>
          <div className='h-56 rounded-xl bg-studio-track/70' />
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
          <div className='grid grid-cols-2 lg:grid-cols-4 gap-4 items-stretch'>
            <Kpi
              icon={<Eye className='w-4 h-4 text-blue-600' />}
              label={t('readerStats.totalViews')}
              value={fmt(totals.views)}
            />
            <Kpi
              icon={<Users className='w-4 h-4 text-blue-600' />}
              label={t('readerStats.uniqueReaders')}
              value={fmt(totals.uniqueReaders)}
            />
            <Kpi
              icon={<BookOpenCheck className='w-4 h-4 text-emerald-600' />}
              label={t('readerStats.completion')}
              value={sessionMetric(fmtPct(totals.completionRate))}
              hint={t('readerStats.completionHint', {
                completed: fmt(totals.completedReads),
                sessions: fmt(totals.trackedSessions),
              })}
            />
            <Kpi
              icon={<Clock className='w-4 h-4 text-studio-ink-subtle' />}
              label={t('readerStats.avgTime')}
              value={sessionMetric(fmtDuration(totals.avgReadingTimeSeconds))}
            />
            <Kpi
              icon={<MonitorSmartphone className='w-4 h-4 text-studio-ink-subtle' />}
              label={t('readerStats.platform')}
              value={sessionMetric(`${fmtPct(totals.webShare)} · ${fmtPct(totals.mobileShare)}`)}
              hint={t('readerStats.platformHint', {
                web: fmt(totals.webSessions),
                mobile: fmt(totals.mobileSessions),
              })}
            />
            <Kpi
              icon={<Star className='w-4 h-4 text-amber-500' />}
              label={t('readerStats.rating')}
              value={totals.ratingCount > 0 ? `${num.format(totals.ratingAverage)} / 5` : '—'}
              hint={t('readerStats.ratingHint', { count: fmt(totals.ratingCount) })}
            />
            <Kpi
              icon={<Coins className='w-4 h-4 text-emerald-600' />}
              label={t('readerStats.revenue')}
              value={vnd.format(totals.revenueVnd)}
              hint={t('readerStats.unlocksHint', { count: fmt(totals.unlocks) })}
            />
            <Kpi
              icon={<Gauge className='w-4 h-4 text-studio-ink-subtle' />}
              label={t('readerStats.rpm')}
              value={vnd.format(totals.rpm)}
              hint={t('readerStats.rpmHint')}
            />
          </div>
          {!hasSessions && (
            <p className='text-xs text-studio-ink-subtle'>{t('readerStats.noSessions')}</p>
          )}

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

          {data.byLanguage.length > 0 && (
            <Card>
              <CardHeader title={t('readerStats.byLanguage')} />
              <div className='overflow-x-auto'>
                <table className='w-full text-sm'>
                  <thead className='bg-head-wash border-b border-head-line text-xs text-kraft-ink uppercase tracking-wide font-semibold'>
                    <tr>
                      <th className='text-left px-4 py-3'>{t('readerStats.language')}</th>
                      <th className='text-right px-4 py-3'>{t('readerStats.viewShare')}</th>
                      {columns.map((c) => (
                        <th key={c} className='text-right px-4 py-3'>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft'>
                    {data.byLanguage.map((l) => (
                      <tr key={l.language}>
                        <td className='px-4 py-2.5 font-medium text-studio-ink'>
                          {formatContentLanguageName(l.language, lang)}
                        </td>
                        <td className='px-4 py-2.5 text-right font-mono tabular-nums'>
                          {totals.views > 0 ? fmtPct((l.stats.views * 100) / totals.views) : '—'}
                        </td>
                        {statCells(l.stats).map((v, i) => (
                          <td key={i} className='px-4 py-2.5 text-right font-mono tabular-nums'>
                            {i === 5 ? '—' : v}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {hasAnyValue(chartData) && (
            <Card>
              <CardHeader
                title={chartTitle}
                subtitle={
                  !singleSeries && series.length > TOP_SERIES
                    ? t('charts.topNote', { count: TOP_SERIES })
                    : undefined
                }
              />
              <CardBody>
                <StatBarChart
                  data={chartData}
                  variant={singleSeries ? 'sequence' : 'ranked'}
                  valueLabel={t('readerStats.views')}
                  formatValue={fmt}
                  ariaLabel={t('charts.ariaLabel', { title: chartTitle })}
                />
              </CardBody>
            </Card>
          )}

          {series.length === 0 ? (
            <EmptyState icon={<Eye className='w-8 h-8' />} title={t('readerStats.empty')} />
          ) : (
            <Card>
              <div className='overflow-x-auto'>
                <table className='w-full text-sm'>
                  <thead className='bg-head-wash border-b border-head-line text-xs text-kraft-ink uppercase tracking-wide font-semibold'>
                    <tr>
                      <th className='text-left px-4 py-3'>{t('readerStats.series')}</th>
                      {columns.map((c) => (
                        <th key={c} className='text-right px-4 py-3 whitespace-nowrap'>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft'>
                    {series.map((s) => {
                      const open = !!expanded[s.seriesId];
                      return (
                        <React.Fragment key={s.seriesId}>
                          <tr className='hover:bg-studio-paper-warm/70'>
                            <td className='px-4 py-2.5'>
                              <button
                                type='button'
                                onClick={() => setExpanded((e) => ({ ...e, [s.seriesId]: !open }))}
                                aria-expanded={open}
                                className='flex items-center gap-1.5 font-semibold text-studio-ink cursor-pointer'
                              >
                                {open ? (
                                  <ChevronDown className='w-4 h-4' aria-hidden='true' />
                                ) : (
                                  <ChevronRight className='w-4 h-4' aria-hidden='true' />
                                )}
                                {s.title}
                              </button>
                            </td>
                            {statCells(s.stats).map((v, i) => (
                              <td
                                key={i}
                                className='px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap'
                              >
                                {v}
                              </td>
                            ))}
                          </tr>
                          {open &&
                            s.chapters.map((c) => (
                              <tr
                                key={c.chapterId}
                                className='bg-studio-paper-warm/60 text-xs text-studio-ink-muted'
                              >
                                <td className='pl-10 pr-4 py-2'>
                                  <span className='font-medium text-studio-ink'>
                                    {t('readerStats.chapterLabel', { number: c.chapterNumber })}
                                  </span>
                                  {c.title && <span> · {c.title}</span>}
                                  {!c.isPublished && (
                                    <span className='ml-2 px-1.5 py-0.5 rounded bg-studio-hover text-studio-ink-muted border border-studio-line-soft'>
                                      {t('readerStats.unpublished')}
                                    </span>
                                  )}
                                </td>
                                {statCells(c.stats).map((v, i) => (
                                  <td
                                    key={i}
                                    className='px-4 py-2 text-right font-mono tabular-nums whitespace-nowrap'
                                  >
                                    {v}
                                  </td>
                                ))}
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className='px-4 py-2 text-xs text-studio-ink-subtle border-t border-studio-line-soft'>
                {t('readerStats.ratingNote')}
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

const Kpi: React.FC<{ icon: React.ReactNode; label: string; value: string; hint?: string }> = ({
  icon,
  label,
  value,
  hint,
}) => (
  <div className='rounded-xl border border-studio-line-soft/90 bg-studio-paper-pure p-4 shadow-xs'>
    <div className='flex items-center gap-1.5 text-xs font-medium text-studio-ink-subtle'>
      {icon}
      {label}
    </div>
    <div className='text-2xl font-mono font-bold text-studio-ink mt-1 tabular-nums'>{value}</div>
    {hint && <div className='mt-0.5 text-xs text-studio-ink-subtle'>{hint}</div>}
  </div>
);

export default ReaderStatsView;
