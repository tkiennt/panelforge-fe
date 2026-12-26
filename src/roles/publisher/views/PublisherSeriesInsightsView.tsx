import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { publisherPaths } from '../lib/publisherPaths';
import { ArrowLeft, ChevronRight, Grid3X3 } from 'lucide-react';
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
import { Alert, Panel, ButtonLink, DataTable, Spinner } from '@/shared/ui';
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
  <Panel emphasis='frame' title={title}>
    <StatBarChart {...chart} />
  </Panel>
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

  const chapterUrl = (chapterId: string) =>
    `${publisherPaths.chapter(workspaceId, seriesId, chapterId)}${
      language ? `?section=editions&lang=${language}` : ''
    }`;

  return (
    <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
      <header className='flex flex-wrap justify-between items-center gap-2'>
        <h1 className='sr-only'>{data?.title ?? '…'}</h1>
        <Link
          to={publisherPaths.revenue(workspaceId)}
          className='focus-ring inline-flex items-center gap-1 text-sm text-studio-ink-muted hover:underline'
        >
          <ArrowLeft className='w-3.5 h-3.5' />
          {t('insights.back')}
        </Link>

        <div className='flex flex-wrap items-center gap-2'>
          <ButtonLink
            to={publisherPaths.series(workspaceId, seriesId)}
            size='sm'
            leadingIcon={<Grid3X3 />}
          >
            {t('insights.publishingMatrix')}
          </ButtonLink>
          {data && (
            <ButtonLink
              to={`${publisherPaths.payments(workspaceId)}?seriesId=${data.seriesId}`}
              size='sm'
              variant='primary'
            >
              {t('insights.transactions')}
            </ButtonLink>
          )}
        </div>
      </header>
      <LanguageFilter value={language} onChange={handleLanguageChange} />
      <div
        className='space-y-4'
        role='tabpanel'
        id={`language-panel-${language || 'all'}`}
        aria-labelledby={`language-tab-${language || 'all'}`}
      >
        {error && <Alert tone='danger'>{error}</Alert>}

        {loading && !data ? (
          <div className='flex justify-center py-16 text-studio-ink-subtle'>
            <Spinner size='md' tone='muted' label={t('common.loading')} />
          </div>
        ) : (
          data && (
            <>
              <StatCards stats={data.totals} />

              {(() => {
                const chapters = [...data.chapters].sort(
                  (a, b) => a.chapterNumber - b.chapterNumber,
                );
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
                const languageRevenue = data.byLanguage.map((l) => ({
                  key: l.language,
                  label: formatContentLanguageName(l.language, uiLang),
                  value: l.stats.revenueVnd,
                }));
                const languageTitle = t('insights.revenueByLanguage');
                const showLanguageRevenue =
                  !language && languageRevenue.length > 1 && hasAnyValue(languageRevenue);
                const aria = (title: string) => t('charts.ariaLabel', { title });
                const showViews = hasAnyValue(views);
                const showRevenue = hasAnyValue(revenue);
                const showRpm = hasAnyValue(rpm);
                const showLanguages = !language && byLanguage.length > 1 && hasAnyValue(byLanguage);
                if (
                  !showViews &&
                  !showRevenue &&
                  !showRpm &&
                  !showLanguages &&
                  !showLanguageRevenue
                )
                  return null;
                return (
                  <div className='grid grid-cols-1 xl:grid-cols-2 gap-4 xl:[&>*:last-child:nth-child(odd)]:col-span-2'>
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
                    {showLanguageRevenue && (
                      <ChartCard
                        title={languageTitle}
                        data={languageRevenue}
                        variant='ranked'
                        valueLabel={languageTitle}
                        formatValue={vnd}
                        ariaLabel={aria(languageTitle)}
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

              {!language &&
                data.byLanguage.some(
                  (l) =>
                    l.stats.views || l.stats.purchases || l.stats.ratingCount || l.stats.revenueVnd,
                ) && (
                  <Panel emphasis='frame' flush title={t('insights.byLanguage')}>
                    <DataTable minWidth={560} density='compact'>
                      <thead className='text-xs text-studio-ink-subtle'>
                        <tr>
                          <th className='text-left font-medium'>{t('insights.filterLabel')}</th>
                          <th className='text-right font-medium'>{t('insights.views')}</th>
                          <th className='text-right font-medium'>{t('insights.purchases')}</th>
                          <th className='text-right font-medium'>{t('insights.rating')}</th>
                          <th className='text-right font-medium'>{t('insights.revenue')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.byLanguage.map((l) => (
                          <tr key={l.language}>
                            <td className='font-medium'>
                              {formatContentLanguageName(l.language, uiLang)}
                            </td>
                            <td className='text-right tabular-nums'>{num(l.stats.views)}</td>
                            <td className='text-right tabular-nums'>{num(l.stats.purchases)}</td>
                            <td className='text-right tabular-nums'>
                              {l.stats.ratingCount
                                ? `${l.stats.ratingAverage.toFixed(1)} (${l.stats.ratingCount})`
                                : '—'}
                            </td>
                            <td className='text-right tabular-nums font-medium'>
                              {vnd(l.stats.revenueVnd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </DataTable>
                  </Panel>
                )}

              <Panel emphasis='frame' flush title={t('insights.chapterList')}>
                {data.chapters.length === 0 ? (
                  <p className='text-center text-sm text-studio-ink-subtle py-10'>
                    {t('insights.empty')}
                  </p>
                ) : (
                  <DataTable minWidth={820} density='compact'>
                    <thead className='text-xs text-studio-ink-subtle'>
                      <tr>
                        <th className='text-left font-medium'>{t('insights.chapter')}</th>
                        <th className='text-left font-medium'>{t('insights.languages')}</th>
                        <th className='text-right font-medium'>{t('insights.previewPages')}</th>
                        <th className='text-right font-medium'>{t('insights.views')}</th>
                        <th className='text-right font-medium'>{t('insights.purchases')}</th>
                        <th className='text-right font-medium'>{t('insights.revenue')}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.chapters.map((c) => (
                        <tr
                          key={c.chapterId}
                          className='cursor-pointer'
                          onClick={() => navigate(chapterUrl(c.chapterId))}
                        >
                          <td className='px-4 py-2.5'>
                            <Link
                              to={chapterUrl(c.chapterId)}
                              onClick={(e) => e.stopPropagation()}
                              className='focus-ring inline-block font-semibold text-studio-ink hover:underline'
                            >
                              {t('insights.chapterLabel', { number: c.chapterNumber })}
                              {c.title && (
                                <span className='font-normal text-studio-ink-muted'>
                                  {' '}
                                  · {c.title}
                                </span>
                              )}
                            </Link>
                            <div className='flex flex-wrap gap-2 text-xs'>
                              {c.isLocked && (
                                <span className='tabular-nums'>
                                  {`${t('insights.paid')} · ${vnd(c.priceVnd)}`}
                                </span>
                              )}
                              {!c.isPublished && (
                                <StatusText tone='waiting'>{t('insights.unpublished')}</StatusText>
                              )}
                            </div>
                          </td>
                          <td className='px-4 py-2.5 text-xs uppercase tracking-wide text-studio-ink-muted'>
                            {c.availableLanguages.join(' · ')}
                          </td>
                          <td className='px-4 py-2.5 text-right tabular-nums'>
                            {c.isLocked ? (
                              <span className='inline-flex items-center gap-1'>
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
                            <ChevronRight
                              className='ml-auto size-4 text-studio-ink-muted'
                              aria-hidden='true'
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                )}
              </Panel>
            </>
          )
        )}
      </div>
    </div>
  );
};

export default PublisherSeriesInsightsView;
