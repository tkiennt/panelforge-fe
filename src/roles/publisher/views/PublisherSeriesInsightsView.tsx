import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import { ArrowLeft, AlertTriangle, Eye, ChevronRight, Grid3X3 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  CONTENT_LANGUAGES,
  monetizationService,
  type ContentLanguage,
  type SeriesInsightsDto,
} from '@/services/payment.service';
import { LanguageFilter, StatCards } from '../components/MonetizationWidgets';
import { useMoney } from '../components/useMoney';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { Card, CardBody, CardHeader, Spinner } from '@/shared/ui';
import { StatBarChart, type StatBarDatum } from '@/shared/ui/charts/StatBarChart';
import { hasAnyValue } from '@/shared/ui/charts/chartData';
import { calculateRpm } from '../lib/rpm';

const ChartCard: React.FC<{
  title: string;
  data: StatBarDatum[];
  valueLabel: string;
  formatValue: (n: number) => string;
  variant?: 'ranked' | 'sequence';
  ariaLabel: string;
}> = ({ title, ...chart }) => (
  <Card>
    <CardHeader title={title} />
    <CardBody>
      <StatBarChart {...chart} />
    </CardBody>
  </Card>
);

/**
 * Publisher → General → chọn bộ truyện: dashboard tổng (lượt xem, lượt mua, đánh giá, doanh thu) lọc theo ngôn ngữ,
 * và danh sách chương; bấm một chương để vào màn chương có sidebar General / Manage.
 */
export const PublisherSeriesInsightsView: React.FC = () => {
  const { t, lang: uiLang } = useTranslation('payments');
  const { workspaceId = '', seriesId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { num, vnd } = useMoney();
  const initialLangParam = searchParams.get('lang') ?? '';
  const initialLang: ContentLanguage | '' = CONTENT_LANGUAGES.includes(
    initialLangParam as ContentLanguage,
  )
    ? (initialLangParam as ContentLanguage)
    : '';
  const [language, setLanguage] = useState<ContentLanguage | ''>(initialLang);
  const [data, setData] = useState<SeriesInsightsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleLanguageChange = (nextLang: ContentLanguage | '') => {
    setLanguage(nextLang);
    const nextParams = new URLSearchParams(searchParams);
    if (nextLang) {
      nextParams.set('lang', nextLang);
    } else {
      nextParams.delete('lang');
    }
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    monetizationService
      .getSeriesInsights(seriesId, language || undefined)
      .then((res) => mounted && setData(res))
      .catch((err) => mounted && setError(getApiErrorMessage(err) || t('insights.loadError')))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, [seriesId, language, t]);

  return (
    <div className='p-6 max-w-7xl mx-auto space-y-6'>
      <div className='flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-5 border-b border-studio-line-soft'>
        <div>
          <Link
            to={publisherPaths.revenue(workspaceId)}
            className='inline-flex items-center gap-1 text-xs text-studio-ink-subtle hover:text-studio-ink'
          >
            <ArrowLeft className='w-3.5 h-3.5' />
            {t('insights.back')}
          </Link>
          <h1 className='text-xl font-bold text-studio-ink tracking-tight mt-1'>
            {data?.title ?? '…'}
          </h1>
          {data && <p className='text-xs text-studio-ink-subtle'>{data.workspaceName}</p>}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <LanguageFilter value={language} onChange={handleLanguageChange} />
          <Link
            to={publisherPaths.series(workspaceId, seriesId)}
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-studio-line-soft text-xs font-medium hover:bg-studio-paper-warm'
          >
            <Grid3X3 className='w-3.5 h-3.5 text-studio-accent' />
            {uiLang === 'en' ? 'Publishing Matrix' : 'Ma trận xuất bản'}
          </Link>
          {data && (
            <Link
              to={`${publisherPaths.payments(workspaceId)}?seriesId=${data.seriesId}`}
              className='px-3 py-1.5 rounded-xl border border-studio-line-soft text-xs font-medium hover:bg-studio-paper-warm'
            >
              {t('insights.transactions')}
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className='flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm'>
          <AlertTriangle className='w-4 h-4' />
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className='flex justify-center py-16 text-studio-ink-subtle'>
          <Spinner size='md' tone='muted' label={t('common.loading')} />
        </div>
      ) : (
        data && (
          <>
            <StatCards stats={data.totals} />

            {(() => {
              const chapters = [...data.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
              const tick = (n: number) => t('charts.chapterTick', { number: n });
              const views = chapters.map((c) => ({
                key: c.chapterId,
                label: tick(c.chapterNumber),
                value: c.stats.views,
              }));
              const revenue = chapters.map((c) => ({
                key: c.chapterId,
                label: tick(c.chapterNumber),
                value: c.stats.revenueVnd,
              }));
              const rpm = chapters.map((c) => ({
                key: c.chapterId,
                label: tick(c.chapterNumber),
                value: calculateRpm(c.stats.revenueVnd, c.stats.views),
              }));
              const byLanguage = data.byLanguage.map((l) => ({
                key: l.language,
                label: formatContentLanguageName(l.language, uiLang),
                value: l.stats.views,
              }));
              const aria = (title: string) => t('charts.ariaLabel', { title });
              const showViews = hasAnyValue(views);
              const showRevenue = hasAnyValue(revenue);
              const showRpm = hasAnyValue(rpm);
              const showLanguages = !language && byLanguage.length > 1 && hasAnyValue(byLanguage);
              if (!showViews && !showRevenue && !showRpm && !showLanguages) return null;
              return (
                <div className='grid grid-cols-1 lg:grid-cols-2 gap-4'>
                  {showViews && (
                    <ChartCard
                      title={t('charts.viewsByChapter')}
                      data={views}
                      valueLabel={t('insights.views')}
                      formatValue={num}
                      ariaLabel={aria(t('charts.viewsByChapter'))}
                    />
                  )}
                  {showRevenue && (
                    <ChartCard
                      title={t('charts.revenueByChapter')}
                      data={revenue}
                      valueLabel={t('insights.revenue')}
                      formatValue={num}
                      ariaLabel={aria(t('charts.revenueByChapter'))}
                    />
                  )}
                  {showRpm && (
                    <ChartCard
                      title={t('charts.rpmByChapter')}
                      data={rpm}
                      variant='sequence'
                      valueLabel={t('charts.rpmByChapter')}
                      formatValue={num}
                      ariaLabel={aria(t('charts.rpmByChapter'))}
                    />
                  )}
                  {showLanguages && (
                    <ChartCard
                      title={t('charts.viewsByLanguage')}
                      data={byLanguage}
                      variant='ranked'
                      valueLabel={t('insights.views')}
                      formatValue={num}
                      ariaLabel={aria(t('charts.viewsByLanguage'))}
                    />
                  )}
                </div>
              );
            })()}

            {!language && (
              <section>
                <h2 className='text-sm font-bold text-studio-ink mb-2'>
                  {t('insights.byLanguage')}
                </h2>
                <div className='rounded-2xl border border-studio-line-soft bg-studio-paper-pure overflow-x-auto'>
                  <table className='w-full text-sm min-w-[560px]'>
                    <thead className='bg-studio-paper-warm text-xs text-studio-ink-subtle'>
                      <tr>
                        <th className='text-left font-medium px-4 py-2'>
                          {t('insights.filterLabel')}
                        </th>
                        <th className='text-left font-medium px-4 py-2'>
                          {uiLang === 'en' ? 'Currency' : 'Tiền tệ'}
                        </th>
                        <th className='text-right font-medium px-4 py-2'>{t('insights.views')}</th>
                        <th className='text-right font-medium px-4 py-2'>
                          {t('insights.purchases')}
                        </th>
                        <th className='text-right font-medium px-4 py-2'>{t('insights.rating')}</th>
                        <th className='text-right font-medium px-4 py-2'>
                          {t('insights.revenue')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byLanguage.map((l) => (
                        <tr key={l.language} className='border-t border-[#F0F0F0]'>
                          <td className='px-4 py-2 font-medium'>
                            {formatContentLanguageName(l.language, uiLang)}
                          </td>
                          <td className='px-4 py-2 text-xs font-mono text-studio-ink-subtle'>
                            VND
                          </td>
                          <td className='px-4 py-2 text-right tabular-nums'>
                            {num(l.stats.views)}
                          </td>
                          <td className='px-4 py-2 text-right tabular-nums'>
                            {num(l.stats.purchases)}
                          </td>
                          <td className='px-4 py-2 text-right tabular-nums'>
                            {l.stats.ratingCount
                              ? `${l.stats.ratingAverage.toFixed(1)}★ (${l.stats.ratingCount})`
                              : '—'}
                          </td>
                          <td className='px-4 py-2 text-right tabular-nums font-medium'>
                            {vnd(l.stats.revenueVnd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section>
              <h2 className='text-sm font-bold text-studio-ink mb-2'>
                {t('insights.chapterList')}
              </h2>
              {data.chapters.length === 0 ? (
                <p className='text-center text-sm text-studio-ink-subtle py-10'>
                  {t('insights.empty')}
                </p>
              ) : (
                <div className='rounded-2xl border border-studio-line-soft bg-studio-paper-pure overflow-x-auto'>
                  <table className='w-full text-sm min-w-[820px]'>
                    <thead className='bg-studio-paper-warm text-xs text-studio-ink-subtle'>
                      <tr>
                        <th className='text-left font-medium px-4 py-2'>{t('insights.chapter')}</th>
                        <th className='text-left font-medium px-4 py-2'>
                          {t('insights.languages')}
                        </th>
                        <th className='text-right font-medium px-4 py-2'>
                          {t('insights.previewPages')}
                        </th>
                        <th className='text-right font-medium px-4 py-2'>{t('insights.views')}</th>
                        <th className='text-right font-medium px-4 py-2'>
                          {t('insights.purchases')}
                        </th>
                        <th className='text-right font-medium px-4 py-2'>
                          {t('insights.revenue')}
                        </th>
                        <th className='px-4 py-2' />
                      </tr>
                    </thead>
                    <tbody>
                      {data.chapters.map((c) => (
                        <tr
                          key={c.chapterId}
                          className='border-t border-[#F0F0F0] hover:bg-studio-paper-warm cursor-pointer'
                          onClick={() =>
                            navigate(
                              `${publisherPaths.chapter(workspaceId, seriesId, c.chapterId)}${
                                language ? `?section=editions&lang=${language}` : ''
                              }`,
                            )
                          }
                        >
                          <td className='px-4 py-2.5'>
                            <div className='font-semibold text-studio-ink'>
                              {t('insights.chapterLabel', { number: c.chapterNumber })}
                              {c.title && (
                                <span className='font-normal text-studio-ink-muted'>
                                  {' '}
                                  · {c.title}
                                </span>
                              )}
                            </div>
                            <div className='flex gap-1.5 mt-0.5 text-xs'>
                              <span
                                className={`px-1.5 py-0.5 rounded ${
                                  c.isLocked
                                    ? 'bg-studio-accent-soft text-orange-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {c.isLocked
                                  ? `${t('insights.paid')} · ${vnd(c.priceVnd)}`
                                  : t('insights.free')}
                              </span>
                              {!c.isPublished && (
                                <span className='px-1.5 py-0.5 rounded bg-studio-hover text-studio-ink-subtle'>
                                  {t('insights.unpublished')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className='px-4 py-2.5 text-xs uppercase tracking-wide text-studio-ink-muted'>
                            {c.availableLanguages.join(' · ')}
                          </td>
                          <td className='px-4 py-2.5 text-right tabular-nums'>
                            {c.isLocked ? (
                              <span className='inline-flex items-center gap-1'>
                                <Eye className='w-3 h-3 text-emerald-600' />
                                {c.previewPages}/{c.pageCount}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className='px-4 py-2.5 text-right tabular-nums'>
                            {num(c.stats.views)}
                          </td>
                          <td className='px-4 py-2.5 text-right tabular-nums'>
                            {num(c.stats.purchases)}
                          </td>
                          <td className='px-4 py-2.5 text-right tabular-nums font-semibold'>
                            {vnd(c.stats.revenueVnd)}
                          </td>
                          <td className='px-4 py-2.5 text-right'>
                            <span className='inline-flex items-center gap-1 text-xs font-medium text-studio-accent'>
                              {t('insights.manage')}
                              <ChevronRight className='w-3.5 h-3.5' />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
};

export default PublisherSeriesInsightsView;
