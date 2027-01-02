import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { BarChart, type BarChartDatum } from '@/shared/ui/dashboard/BarChart';
import { HBarList, type HBarItem } from '@/shared/ui/dashboard/HBarList';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';

/** Màu theo mức cần để ý: càng chờ lâu hoặc càng trễ càng nóng. */
const SCHEDULE_TONE = { onTime: 'ok', late: 'warn', overdue: 'bad', upcoming: 'doing' } as const;
const AGING_TONE = {
  underDay: 'ok',
  oneToThree: 'doing',
  threeToSeven: 'warn',
  sevenPlus: 'bad',
  unknownAge: 'muted',
} as const;

export const SeriesInsightsPanel: React.FC<{
  stats: SeriesReviewStatsDto | undefined;
  throughput: { week: string; count: number }[] | undefined;
  crReasons: { label: string; value: number }[] | null;
  originalLanguage?: string;
}> = ({ stats, throughput, crReasons, originalLanguage }) => {
  const { t, lang } = useTranslation('production');
  const k = (key: string, params?: Record<string, string | number>, fallback?: string) =>
    t(`producerOverview.${key}`, params, fallback);
  const quality = stats?.quality;
  const schedule = stats?.schedule;
  const releases: HBarItem[] = schedule
    ? (['onTime', 'late', 'overdue', 'upcoming'] as const)
        .map((key) => ({
          label: k(`insights.schedule.${key}`),
          value: schedule[key],
          tone: SCHEDULE_TONE[key],
        }))
        .filter((item) => item.value > 0)
    : [];
  const aging: HBarItem[] = quality
    ? (['underDay', 'oneToThree', 'threeToSeven', 'sevenPlus', 'unknownAge'] as const)
        .map((key) => ({
          label: k(`insights.aging.${key}`),
          value: quality[key],
          tone: AGING_TONE[key],
        }))
        .filter((item) => item.value > 0)
    : [];
  const translations = (stats?.editionProgress ?? []).filter(
    (row) => row.language !== originalLanguage,
  );
  const languages = [...new Set(translations.map((row) => row.language))].sort();

  const available: string[] = [];
  if (releases.length) available.push('schedule');
  if (quality?.firstDecisions) available.push('firstPass');
  if (aging.length) available.push('aging');
  if (throughput?.length) available.push('weekly');
  if (crReasons?.length) available.push('reasons');
  if (languages.length) available.push('translation');
  // Bảng dịch ít cột lấp nốt ô trống của hàng cuối; nhiều ngôn ngữ thì trải hết bề ngang.
  const translationWide = languages.length > 2 || available.length % 2 === 1;
  const notes: Record<string, string> = {
    aging: k('insights.agingNote'),
    schedule: k('insights.scheduleNote'),
    firstPass: k('insights.firstPassNote'),
    weekly: k('insights.weeklyNote'),
    reasons: k('panels.crReasonsNote'),
    translation: k('insights.translationNote'),
  };

  const body = (tab: string) => {
    switch (tab) {
      case 'schedule':
        return <HBarList items={releases} />;
      case 'firstPass':
        return quality?.firstDecisions ? (
          <p className='flex items-baseline gap-2 tabular-nums'>
            <span className='text-2xl font-bold text-studio-ink'>
              {Math.round((quality.firstPass * 100) / quality.firstDecisions)}%
            </span>
            <span className='text-sm text-studio-ink-muted'>
              {`${quality.firstPass} / ${quality.firstDecisions}`}
            </span>
          </p>
        ) : null;
      case 'aging':
        return <HBarList items={aging} />;
      case 'weekly':
        if (!throughput?.some((p) => p.count > 0))
          return <p className='text-sm text-studio-ink-muted'>{k('insights.weeklyEmpty')}</p>;
        return throughput.length > 0 ? (
          <BarChart
            data={throughput.map((p, idx): BarChartDatum => ({
              label: p.week,
              value: p.count,
              tone: idx === throughput.length - 1 ? 'brand' : 'doing',
              tooltip: k('tooltips.weeklyPages', { count: p.count }),
            }))}
            height={150}
          />
        ) : null;
      case 'reasons':
        return crReasons && crReasons.length > 0 ? (
          <HBarList
            items={crReasons.map((r) => ({
              label: r.label,
              value: r.value,
              tooltip: `${r.label}\n${k('tooltips.requests', { count: r.value })}`,
            }))}
          />
        ) : null;
      case 'translation':
        return (
          <TranslationTable
            chapters={stats?.chapters ?? []}
            languages={languages}
            rows={translations}
            lang={lang}
            k={k}
          />
        );
    }
  };
  return (
    <div
      data-testid='panel-series-insights'
      className='grid grid-cols-1 gap-x-6 gap-y-6 lg:grid-cols-2'
    >
      {available.length === 0 && <p className='text-studio-ink-muted'>{k('panels.noData')}</p>}
      {available.map((id) => (
        <section
          key={id}
          data-testid={'series-insights-' + id}
          className={cn(
            'min-w-0 space-y-2',
            id === 'translation' && translationWide && 'lg:col-span-2',
          )}
        >
          <h3 className='text-sm font-semibold text-studio-ink'>{k('insights.tabs.' + id)}</h3>
          <p className='text-xs text-studio-ink-muted'>{notes[id]}</p>
          {body(id)}
        </section>
      ))}
    </div>
  );
};

type EditionRow = NonNullable<SeriesReviewStatsDto['editionProgress']>[number];

const TranslationTable: React.FC<{
  chapters: SeriesReviewStatsDto['chapters'];
  languages: string[];
  rows: EditionRow[];
  lang: string;
  k: (key: string, params?: Record<string, string | number>, fallback?: string) => string;
}> = ({ chapters, languages, rows, lang, k }) => {
  const byChapter = new Map(rows.map((row) => [`${row.chapterId}:${row.language}`, row]));
  return (
    <div className='max-h-80 overflow-auto'>
      <table className='w-full text-left text-xs tabular-nums'>
        <thead className='text-studio-ink-subtle'>
          <tr>
            <th scope='col' className='py-2 pr-2 font-medium'>
              {k('insights.translation.chapter')}
            </th>
            {languages.map((code) => (
              <th scope='col' key={code} className='p-2 font-medium'>
                {getLanguageName(code, lang)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chapters.map((chapter) => (
            <tr key={chapter.chapterId} className='border-t border-studio-line-soft'>
              <th scope='row' className='py-2 pr-2 font-semibold text-studio-ink'>
                {k('insights.translation.chapterShort', { number: chapter.chapterNumber })}
              </th>
              {languages.map((code) => {
                const row = byChapter.get(`${chapter.chapterId}:${code}`);
                if (!row) {
                  return (
                    <td key={code} className='p-2 text-studio-ink-subtle'>
                      -
                    </td>
                  );
                }
                // Trạng thái là chữ có chấm màu, không dùng badge: một dòng có nhiều ngôn ngữ.
                const dot =
                  row.rework > 0
                    ? 'bg-studio-danger'
                    : row.status === 'Published'
                      ? 'bg-studio-success'
                      : row.status === 'InReview'
                        ? 'bg-studio-warning'
                        : 'bg-studio-ink-faint';
                return (
                  <td key={code} className='whitespace-nowrap p-2 text-studio-ink'>
                    <span className='inline-flex items-center gap-1.5'>
                      <span className={cn('size-2 rounded-full', dot)} aria-hidden='true' />
                      {k(`insights.translation.status.${row.status}`, {}, row.status)}
                    </span>
                    {row.total > 0 && (
                      <span className='ml-2 text-studio-ink-muted'>
                        {row.approved}/{row.total}
                      </span>
                    )}
                    {row.waiting > 0 && (
                      <span className='text-studio-ink-muted'>
                        {' · '}
                        {k('insights.translation.waiting', { count: row.waiting })}
                      </span>
                    )}
                    {row.rework > 0 && (
                      <span className='text-studio-danger'>
                        {' · '}
                        {k('insights.translation.rework', { count: row.rework })}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
