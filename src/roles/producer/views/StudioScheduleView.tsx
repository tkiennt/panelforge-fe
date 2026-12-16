import React from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { PageHeader, Card } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { SummaryBand, type SummaryBandItem } from '@/shared/ui/dashboard/SummaryBand';
import { X, AlertTriangle, CalendarClock, CalendarX, CalendarCheck } from 'lucide-react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { StudioScheduleTab } from '@/shared/views/studio-overview/StudioScheduleTab';
import { ChapterDueDateForm } from '@/shared/views/studio-overview/ChapterDueDateForm';
import { MyDeadlinesPanel } from '@/shared/features/my-todos/MyDeadlinesPanel';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { chapterStatusToPhase, type ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { getDefaultTabForPhase } from '../lib/chapterProduction';
import { GanttTimeline, type SeriesScheduleData } from '../components/GanttTimeline';
import {
  parseScheduleDate,
  isChapterOverdue,
  isChapterDueSoon,
  formatScheduleWaitText,
  sortAttentionChapters,
  formatDayMonth,
  type AttentionChapterItem,
} from '../lib/schedule';

type ScheduleView = 'production' | 'release';
export type ScheduleScope = 'mine' | 'studio';

export interface StudioScheduleViewProps {
  /** Ẩn form đặt hạn (vai không phải Producer). */
  readOnly?: boolean;
  /**
   * CTR-10 (plan 17 K2): `studio` (mặc định, Producer) hiện mọi series; `mine` chỉ series tôi là thành viên.
   * Không có công tắc sang cả studio: BE chỉ trả series người gọi là thành viên (Kiên chốt 05/12).
   */
  defaultScope?: ScheduleScope;
}

export const StudioScheduleView: React.FC<StudioScheduleViewProps> = ({
  readOnly = false,
  defaultScope = 'studio',
}) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation('workspace');
  const [searchParams, setSearchParams] = useSearchParams();
  const view: ScheduleView = searchParams.get('view') === 'release' ? 'release' : 'production';
  const setView = (next: string) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'release') params.set('view', 'release');
        else params.delete('view');
        return params;
      },
      { replace: true },
    );

  // Mốc thời gian render
  const [renderNow] = React.useState(() => new Date());

  // 1. Tải danh sách series của Studio
  const {
    data: allSeries = [],
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['workspace', workspaceId, 'series'],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const scope = defaultScope;
  // Vai nằm ở series (spec D10): series có `currentUserRole` là series của tôi.
  const scopedSeries = React.useMemo(
    () =>
      scope === 'mine' ? allSeries.filter((series) => series.currentUserRole != null) : allSeries,
    [scope, allSeries],
  );

  const seriesFilterId = searchParams.get('series');
  const filteredSeries = seriesFilterId
    ? allSeries.find((series) => series.id === seriesFilterId)
    : undefined;
  const seriesList = React.useMemo(
    () => (filteredSeries ? [filteredSeries] : scopedSeries),
    [filteredSeries, scopedSeries],
  );
  const autoExpandUndated = React.useMemo(
    () => (filteredSeries ? [filteredSeries.id] : undefined),
    [filteredSeries],
  );
  const clearSeriesFilter = () =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete('series');
        return params;
      },
      { replace: true },
    );

  // 2. Tải danh sách chương theo từng series (useQueries)
  const chaptersQueries = useQueries({
    queries: seriesList.map((series) => ({
      queryKey: ['series', series.id, 'chapters', 'schedule'],
      queryFn: () => chapterService.getChaptersBySeries(series.id, 1, 100),
      enabled: Boolean(series.id),
      staleTime: 60_000,
    })),
  });

  // 3. Tải thông tin progress/workload để hỗ trợ waitText
  const progressQueries = useQueries({
    queries: seriesList.map((series) => ({
      queryKey: ['series', series.id, 'progress'],
      queryFn: () => seriesService.getSeriesProgress(series.id),
      enabled: Boolean(series.id),
      staleTime: 60_000,
    })),
  });

  // Điều hướng tới chương với tab mặc định theo giai đoạn
  const handleSelectChapter = (
    seriesId: string,
    chapter: ChapterDto,
    phase: ChapterProductionPhase,
  ) => {
    const defaultTab = getDefaultTabForPhase(phase);
    const url = buildChapterProductionUrl(workspaceId, seriesId, {
      chapterId: chapter.id,
      tab: defaultTab,
    });
    navigate(url);
  };

  // Gom dữ liệu lịch cho GanttTimeline
  const timelineSeriesData: SeriesScheduleData[] = React.useMemo(() => {
    return seriesList.map((series, idx) => {
      const q = chaptersQueries[idx];
      const chaptersData = q?.data as PagedResult<ChapterDto> | ChapterDto[] | undefined;
      const chapters = Array.isArray(chaptersData) ? chaptersData : chaptersData?.items || [];

      return {
        series,
        chapters,
        isLoading: q?.isLoading,
        isError: q?.isError,
        onRetry: () => q?.refetch(),
      };
    });
  }, [seriesList, chaptersQueries]);

  // Gom danh sách chương cần chú ý (trễ hoặc <= 7 ngày)
  const attentionItems: AttentionChapterItem[] = React.useMemo(() => {
    const items: AttentionChapterItem[] = [];

    seriesList.forEach((series, sIdx) => {
      const q = chaptersQueries[sIdx];
      const chaptersData = q?.data as PagedResult<ChapterDto> | ChapterDto[] | undefined;
      const chapters = Array.isArray(chaptersData) ? chaptersData : chaptersData?.items || [];

      const progress = progressQueries[sIdx]?.data;

      chapters.forEach((chapter) => {
        const phase = chapterStatusToPhase(chapter.status);
        if (phase === 'published') return;

        const dueDate = parseScheduleDate(chapter.targetReleaseDate);
        if (!dueDate) return;

        const overdue = isChapterOverdue(dueDate, renderNow);
        const dueSoon = isChapterDueSoon(dueDate, renderNow);

        if (overdue || dueSoon) {
          const chProg = progress?.chapters?.find((c) => c.chapterId === chapter.id);
          const openCr = chProg?.overdueChangeRequests ?? 0;
          const waitingReview = chProg?.assignmentsByStatus?.['Review'] ?? 0;

          const waitText = formatScheduleWaitText({
            phase,
            openCr,
            waitingReview,
            isLocked: Boolean(chapter.isScriptFrozen),
            isHandedOff: chapter.status === 'HandedOffAndPublished',
          });

          items.push({
            seriesId: series.id,
            seriesName: series.title,
            chapter,
            dueDate,
            isOverdue: overdue,
            isDueSoon: dueSoon,
            phase,
            waitText,
          });
        }
      });
    });

    return sortAttentionChapters(items);
  }, [seriesList, chaptersQueries, progressQueries, renderNow]);

  // Dải tóm tắt Producer: chương chưa xuất bản chia theo hạn (trễ, ≤ 7 ngày, chưa đặt hạn, còn xa).
  const scheduleCounts = React.useMemo(() => {
    const counts = { active: 0, overdue: 0, dueSoon: 0, noDue: 0, onTrack: 0 };
    chaptersQueries.forEach((q) => {
      const data = q?.data as PagedResult<ChapterDto> | ChapterDto[] | undefined;
      const chapters = Array.isArray(data) ? data : data?.items || [];
      chapters.forEach((chapter) => {
        if (chapterStatusToPhase(chapter.status) === 'published') return;
        counts.active++;
        const due = parseScheduleDate(chapter.targetReleaseDate);
        if (!due) counts.noDue++;
        else if (isChapterOverdue(due, renderNow)) counts.overdue++;
        else if (isChapterDueSoon(due, renderNow)) counts.dueSoon++;
        else counts.onTrack++;
      });
    });
    return counts;
  }, [chaptersQueries, renderNow]);
  const scheduleReady =
    !isSeriesLoading && !isSeriesError && chaptersQueries.every((q) => !q.isLoading);
  const ofActive = (value: number) =>
    scheduleReady && scheduleCounts.active > 0
      ? {
          value,
          max: scheduleCounts.active,
          label: t('producer.schedule.bandOfActive', { value, max: scheduleCounts.active }),
        }
      : undefined;
  const bandValue = (value: number) => (scheduleReady ? value : '…');
  const scheduleBandItems: SummaryBandItem[] = [
    {
      id: 'overdue',
      icon: <AlertTriangle aria-hidden='true' />,
      label: t('producer.schedule.bandOverdue'),
      value: bandValue(scheduleCounts.overdue),
      tone: 'danger',
      meter: ofActive(scheduleCounts.overdue),
      muted: scheduleReady && scheduleCounts.overdue === 0,
      testId: 'schedule-band-overdue',
    },
    {
      id: 'due-soon',
      icon: <CalendarClock aria-hidden='true' />,
      label: t('producer.schedule.bandDueSoon'),
      value: bandValue(scheduleCounts.dueSoon),
      tone: 'default',
      meter: ofActive(scheduleCounts.dueSoon),
      muted: scheduleReady && scheduleCounts.dueSoon === 0,
      testId: 'schedule-band-due-soon',
    },
    {
      id: 'no-due',
      icon: <CalendarX aria-hidden='true' />,
      label: t('producer.schedule.bandNoDue'),
      value: bandValue(scheduleCounts.noDue),
      tone: 'warning',
      meter: ofActive(scheduleCounts.noDue),
      muted: scheduleReady && scheduleCounts.noDue === 0,
      testId: 'schedule-band-no-due',
    },
    {
      id: 'on-track',
      icon: <CalendarCheck aria-hidden='true' />,
      label: t('producer.schedule.bandOnTrack'),
      value: bandValue(scheduleCounts.onTrack),
      tone: 'default',
      meter: ofActive(scheduleCounts.onTrack),
      muted: scheduleReady && scheduleCounts.onTrack === 0,
      testId: 'schedule-band-on-track',
    },
  ];
  const showScheduleBand = scope === 'studio' && view === 'production' && seriesList.length > 0;

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-schedule-view'
    >
      <PageHeader
        title={t('producer.schedule.pageTitle')}
        description={scope === 'mine' ? t('producer.schedule.subtitleMine') : undefined}
        actions={
          <div className='flex flex-wrap items-center gap-2'>
            <SegTabs
              aria-label={t('producer.schedule.viewAria')}
              value={view}
              onChange={setView}
              items={[
                {
                  id: 'production',
                  label: t('producer.schedule.tabProduction'),
                  testId: 'schedule-tab-production',
                },
                {
                  id: 'release',
                  label: t('producer.schedule.tabRelease'),
                  testId: 'schedule-tab-release',
                },
              ]}
            />
          </div>
        }
        accentRule
      />

      {showScheduleBand && (
        <SummaryBand
          variant='tinted'
          aria-label={t('producer.schedule.bandLabel')}
          data-testid='schedule-summary'
          items={scheduleBandItems}
        />
      )}

      {filteredSeries && (
        <div
          className='flex items-center gap-2 text-xs text-studio-ink-muted dark:text-stone-300'
          data-testid='schedule-series-filter'
        >
          <span>{t('producer.schedule.filteredBySeries', { title: filteredSeries.title })}</span>
          <button
            type='button'
            onClick={clearSeriesFilter}
            className='focus-ring inline-flex cursor-pointer items-center gap-1 rounded-full border border-studio-line-soft/80 bg-studio-paper-pure px-2 py-0.5 font-medium text-studio-ink-muted hover:bg-studio-paper-warm dark:border-stone-700 dark:bg-studio-paper-pure dark:text-stone-200'
          >
            <X className='size-3.5' aria-hidden='true' />
            {t('producer.schedule.clearSeriesFilter')}
          </button>
        </div>
      )}

      {!isSeriesLoading && !isSeriesError && seriesList.length === 0 && scope === 'mine' ? (
        <EmptyState
          title={t('producer.schedule.noMySeries')}
          description={t('producer.schedule.noMySeriesHint')}
          data-testid='schedule-no-my-series'
        />
      ) : view === 'release' ? (
        <Panel className='p-4'>
          {isSeriesLoading ? (
            <div className='py-8 text-center text-sm text-studio-ink-subtle'>
              {t('common.loading')}
            </div>
          ) : isSeriesError ? (
            <div className='py-6 text-center text-sm text-rose-700 flex flex-col items-center gap-2'>
              <span>{t('producer.schedule.loadError')}</span>
              <button
                type='button'
                onClick={() => refetchSeries()}
                className='focus-ring px-3 py-1.5 text-xs font-medium text-studio-ink-muted bg-studio-hover hover:bg-studio-track rounded-lg cursor-pointer'
              >
                {t('common.retry')}
              </button>
            </div>
          ) : (
            <StudioScheduleTab
              seriesList={seriesList}
              workspaceId={workspaceId}
              isProducer
              embedded
            />
          )}
        </Panel>
      ) : (
        <>
          {scope === 'mine' && (
            <MyDeadlinesPanel workspaceId={workspaceId} seriesId={filteredSeries?.id} />
          )}

          {/* Main Gantt Timeline Panel */}
          <Panel className='p-4'>
            {isSeriesLoading ? (
              <div className='py-12 text-center text-sm text-studio-ink-subtle'>
                {t('common.loading')}
              </div>
            ) : isSeriesError ? (
              <div className='py-8 text-center text-sm text-rose-700 flex flex-col items-center gap-2'>
                <span>{t('producer.schedule.loadError')}</span>
                <button
                  type='button'
                  onClick={() => refetchSeries()}
                  className='focus-ring px-3 py-1.5 text-xs font-medium text-studio-ink-muted bg-studio-hover hover:bg-studio-track rounded-lg cursor-pointer'
                >
                  {t('common.retry')}
                </button>
              </div>
            ) : (
              <GanttTimeline
                seriesData={timelineSeriesData}
                now={renderNow}
                onSelectChapter={handleSelectChapter}
                collapseUndated
                highlightOverdue
                autoExpandUndated={autoExpandUndated}
                renderUndatedAction={
                  readOnly
                    ? undefined
                    : (seriesId, chapter) => (
                        <ChapterDueDateForm seriesId={seriesId} chapter={chapter} />
                      )
                }
              />
            )}
          </Panel>

          {/* Panel Cần chú ý (trễ hoặc còn <= 7 ngày) */}
          <Panel
            title={t('producer.schedule.attentionTitle')}
            note={t('producer.schedule.attentionNote')}
          >
            {attentionItems.length > 0 ? (
              <div
                className='divide-y divide-studio-line-soft dark:divide-stone-800'
                data-testid='attention-list'
              >
                {attentionItems.map((item) => {
                  const token = phaseTokens[item.phase] || phaseTokens.preProduction;
                  const phaseLabel = t(token.fullLabelKey, token.defaultFullLabel);
                  const actionLabel = item.isOverdue
                    ? t('producer.schedule.overdue')
                    : `${t('producer.schedule.duePrefix')} ${formatDayMonth(item.dueDate)}`;

                  return (
                    <div
                      key={`${item.seriesId}-${item.chapter.id}`}
                      className='grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3 first:pt-1 last:pb-1 group'
                    >
                      {/* Dot */}
                      <span
                        className={`size-2 rounded-full shrink-0 ${
                          item.isOverdue ? 'bg-rose-500' : 'bg-amber-500'
                        }`}
                        aria-hidden='true'
                      />

                      {/* Title & Description */}
                      <div className='min-w-0'>
                        <div className='text-sm font-bold text-studio-ink dark:text-stone-100 truncate'>
                          {item.seriesName} · Ch.{item.chapter.chapterNumber}
                          {item.chapter.title ? ` · ${item.chapter.title}` : ''}
                        </div>
                        <div className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate mt-0.5'>
                          {phaseLabel} · {item.waitText}
                        </div>
                      </div>

                      {/* Button */}
                      <button
                        type='button'
                        onClick={() => handleSelectChapter(item.seriesId, item.chapter, item.phase)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer shrink-0 ${
                          item.isOverdue
                            ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        {actionLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className='text-xs text-studio-ink-subtle dark:text-stone-400 py-2 m-0'>
                {t('producer.schedule.noAttention')}
              </p>
            )}
          </Panel>
        </>
      )}
    </div>
  );
};
