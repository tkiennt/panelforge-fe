import React, { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { BarChart, type BarChartDatum } from '@/shared/ui/dashboard/BarChart';
import { HBarList, type HBarItem } from '@/shared/ui/dashboard/HBarList';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Tabs } from '@/shared/ui/Tabs';

type InsightTab = 'schedule' | 'firstPass' | 'aging' | 'weekly' | 'reasons' | 'translation';

const emptyBox =
  'flex h-[150px] items-center justify-center px-4 text-center text-xs text-studio-ink-subtle';

/**
 * Số liệu phụ của Series gom vào một panel có tab (lịch phát hành, chất lượng duyệt, nhịp độ,
 * bản dịch) thay vì mỗi số liệu một thẻ. Tab chỉ hiện khi BE trả dữ liệu cho nó.
 */
export const SeriesInsightsPanel: React.FC<{
  stats: SeriesReviewStatsDto | undefined;
  throughput: { week: string; count: number }[] | undefined;
  crReasons: { label: string; value: number }[] | null;
  originalLanguage?: string;
}> = ({ stats, throughput, crReasons, originalLanguage }) => {
  const { t } = useTranslation('production');
  const k = (key: string, params?: Record<string, string | number>, fallback?: string) =>
    t(`producerOverview.${key}`, params, fallback);
  const [picked, setPicked] = useState<InsightTab | null>(null);

  const quality = stats?.quality;
  const schedule = stats?.schedule;
  const releases: HBarItem[] = schedule
    ? (['onTime', 'late', 'overdue', 'upcoming'] as const)
        .map((key) => ({ label: k(`insights.schedule.${key}`), value: schedule[key] }))
        .filter((item) => item.value > 0)
    : [];
  const aging: HBarItem[] = quality
    ? (['underDay', 'oneToThree', 'threeToSeven', 'sevenPlus', 'unknownAge'] as const)
        .map((key) => ({ label: k(`insights.aging.${key}`), value: quality[key] }))
        .filter((item) => item.value > 0)
    : [];
  const translations = (stats?.editionProgress ?? []).filter(
    (row) => row.language !== originalLanguage,
  );
  const languages = [...new Set(translations.map((row) => row.language))].sort();

  const available: InsightTab[] = [];
  if (releases.length) available.push('schedule');
  if (quality?.firstDecisions) available.push('firstPass');
  if (aging.length) available.push('aging');
  if (throughput) available.push('weekly');
  if (crReasons) available.push('reasons');
  if (languages.length) available.push('translation');
  if (available.length === 0) return null;
  const tab = picked && available.includes(picked) ? picked : available[0];

  const notes: Partial<Record<InsightTab, string>> = {
    schedule: k('insights.scheduleNote'),
    firstPass: k('insights.firstPassNote'),
    weekly: k('insights.weeklyNote'),
    reasons: k('panels.crReasonsNote'),
    translation: k('insights.translationNote'),
  };

  const body = (() => {
    switch (tab) {
      case 'schedule':
        return <HBarList items={releases} />;
      case 'firstPass':
        return quality?.firstDecisions ? (
          <HBarList
            items={[
              {
                label: `${quality.firstPass} / ${quality.firstDecisions}`,
                value: quality.firstPass,
                max: quality.firstDecisions,
                tone: 'ok',
                countText: `${Math.round((quality.firstPass * 100) / quality.firstDecisions)}%`,
              },
            ]}
          />
        ) : null;
      case 'aging':
        return <HBarList items={aging} />;
      case 'weekly':
        return throughput && throughput.length > 0 ? (
          <BarChart
            data={throughput.map((p, idx): BarChartDatum => ({
              label: p.week,
              value: p.count,
              tone: idx === throughput.length - 1 ? 'brand' : 'doing',
              tooltip: k('tooltips.weeklyPages', { count: p.count }),
            }))}
            height={150}
          />
        ) : (
          <div className={emptyBox}>{k('panels.weeklyPagesEmpty')}</div>
        );
      case 'reasons':
        return crReasons && crReasons.length > 0 ? (
          <HBarList
            items={crReasons.map((r) => ({
              label: r.label,
              value: r.value,
              tooltip: `${r.label}\n${k('tooltips.requests', { count: r.value })}`,
            }))}
          />
        ) : (
          <div className={emptyBox}>{k('panels.crReasonsEmpty')}</div>
        );
      case 'translation':
        return (
          <TranslationTable
            chapters={stats?.chapters ?? []}
            languages={languages}
            rows={translations}
            k={k}
          />
        );
    }
  })();

  return (
    <Panel data-testid='panel-series-insights' title={k('insights.title')} note={notes[tab]}>
      <Tabs
        className='mb-3'
        aria-label={k('insights.title')}
        value={tab}
        onChange={(id) => setPicked(id as InsightTab)}
        items={available.map((id) => ({
          id,
          label: k(`insights.tabs.${id}`),
          testId: `series-insights-tab-${id}`,
        }))}
      />
      <div role='tabpanel' data-testid={`series-insights-${tab}`}>
        {body}
      </div>
    </Panel>
  );
};

type EditionRow = NonNullable<SeriesReviewStatsDto['editionProgress']>[number];

const TranslationTable: React.FC<{
  chapters: SeriesReviewStatsDto['chapters'];
  languages: string[];
  rows: EditionRow[];
  k: (key: string, params?: Record<string, string | number>, fallback?: string) => string;
}> = ({ chapters, languages, rows, k }) => {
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
                {code.toUpperCase()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chapters.map((chapter) => (
            <tr key={chapter.chapterId} className='border-t border-studio-line-soft'>
              <th scope='row' className='py-2 pr-2 font-semibold text-studio-ink'>
                {chapter.chapterNumber}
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
