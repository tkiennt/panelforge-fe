import React from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { X } from 'lucide-react';
import { Button, Tabs } from '@/shared/ui';
import { EmptyState } from '@/shared/ui/EmptyState';
import { StudioBoardTabs } from '../components/StudioBoardTabs';
import { StudioScheduleTab } from '@/shared/views/studio-overview/StudioScheduleTab';
import { ChapterDueDateForm } from '@/shared/views/studio-overview/ChapterDueDateForm';
import { MyDeadlinesPanel } from '@/shared/features/my-todos/MyDeadlinesPanel';
import { assignmentService } from '@/services/assignment.service';
import { filterTodos, todosFromMyWork } from '@/shared/lib/myTodos';
import { seriesService, type SeriesDto } from '@/services/series.service';
import type { ChapterDto } from '@/services/chapter.service';
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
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
      queryKey: allChaptersQueryKey(series.id),
      queryFn: () => fetchAllChapters(series.id),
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

  // Dùng chung cache `['me', 'work']` với MyDeadlinesPanel để biết có hạn cá nhân hay không.
  const myWorkQuery = useQuery({
    queryKey: ['me', 'work'],
    queryFn: () => assignmentService.getMyWork(),
    enabled: scope === 'mine',
    staleTime: 30 * 1000,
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
      const chapters = q?.data ?? [];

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
      const chapters = q?.data ?? [];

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
      const chapters = q?.data ?? [];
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
  const scheduleBandItems = [
    {
      id: 'overdue',
      label: t('producer.schedule.bandOverdue'),
      value: scheduleCounts.overdue,
      tone: 'danger',
      testId: 'schedule-band-overdue',
    },
    {
      id: 'due-soon',
      label: t('producer.schedule.bandDueSoon'),
      value: scheduleCounts.dueSoon,
      tone: 'default',
      testId: 'schedule-band-due-soon',
    },
    {
      id: 'no-due',
      label: t('producer.schedule.bandNoDue'),
      value: scheduleCounts.noDue,
      tone: 'warning',
      testId: 'schedule-band-no-due',
    },
    {
      id: 'on-track',
      label: t('producer.schedule.bandOnTrack'),
      value: scheduleCounts.onTrack,
      tone: 'default',
      testId: 'schedule-band-on-track',
    },
  ].filter((item) => item.value > 0);
  const myDatedCount = React.useMemo(
    () =>
      scope === 'mine'
        ? filterTodos(todosFromMyWork(myWorkQuery.data ?? []), {
            workspaceId,
            seriesId: filteredSeries?.id,
            kind: ['script', 'lot'],
          }).filter((todo) => todo.dueDate).length
        : 0,
    [scope, myWorkQuery.data, workspaceId, filteredSeries?.id],
  );
  const datedChapterCount = React.useMemo(() => {
    let count = 0;
    chaptersQueries.forEach((q) => {
      (q?.data ?? []).forEach((chapter) => {
        if (chapterStatusToPhase(chapter.status) === 'published') return;
        if (parseScheduleDate(chapter.targetReleaseDate)) count++;
      });
    });
    return count;
  }, [chaptersQueries]);
  const unreleasedChapterCount = React.useMemo(() => {
    let count = 0;
    chaptersQueries.forEach((q) => {
      (q?.data ?? []).forEach((chapter) => {
        if (chapterStatusToPhase(chapter.status) !== 'published') count++;
      });
    });
    return count;
  }, [chaptersQueries]);
  const chaptersReady =
    !isSeriesLoading && !isSeriesError && chaptersQueries.every((q) => !q.isLoading && !q.isError);
  const nothingHasDueDate =
    chaptersReady &&
    datedChapterCount === 0 &&
    (scope !== 'mine' || (!myWorkQuery.isLoading && !myWorkQuery.isError && myDatedCount === 0));

  const showScheduleBand = scope === 'studio' && view === 'production' && seriesList.length > 0;

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='studio-schedule-view'
    >
      {scope === 'studio' ? (
        <>
          <h1 className='text-xl font-bold lg:sr-only'>{t('producer.schedule.pageTitle')}</h1>
          <StudioBoardTabs
            workspaceId={workspaceId}
            value='schedule'
            schedule={{ view, onChange: setView }}
          />
        </>
      ) : (
        <>
          <PageHeader
            title={t('producer.schedule.pageTitle')}
            description={
              view === 'production' && !nothingHasDueDate
                ? t('producer.schedule.subtitleMine')
                : undefined
            }
          />
          <Tabs
            idPrefix='studio-schedule'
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
        </>
      )}
      <div
        role='tabpanel'
        id={'studio-schedule-panel-' + view}
        aria-labelledby={'studio-schedule-tab-' + view}
        className='flex flex-col gap-3.5 min-w-0 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_a]:min-h-10'
      >
        {showScheduleBand && scheduleReady && scheduleBandItems.length > 0 && (
          <section
            className='flex flex-wrap gap-x-5 gap-y-1 text-sm text-studio-ink-muted'
            aria-label={t('producer.schedule.bandLabel')}
            data-testid='schedule-summary'
          >
            {scheduleBandItems.map((item) => (
              <span
                key={item.id}
                data-testid={item.testId}
                className={item.tone === 'danger' ? 'text-studio-danger' : undefined}
              >
                <strong>{item.value}</strong> {item.label}
              </span>
            ))}
          </section>
        )}

        {filteredSeries && (
          <div
            className='flex items-center gap-2 text-xs text-studio-ink-muted'
            data-testid='schedule-series-filter'
          >
            <span>{t('producer.schedule.filteredBySeries', { title: filteredSeries.title })}</span>
            <button
              type='button'
              onClick={clearSeriesFilter}
              className='focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1 border border-studio-line bg-studio-paper-pure px-2 py-0.5 font-medium text-studio-ink-muted hover:border-studio-ink hover:bg-studio-hover hover:text-studio-ink'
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
          <Panel emphasis='frame'>
            {isSeriesLoading ? (
              <div className='py-8 text-center text-sm text-studio-ink-subtle'>
                {t('common.loading')}
              </div>
            ) : isSeriesError ? (
              <div className='py-6 text-center text-sm text-studio-danger flex flex-col items-center gap-2'>
                <span>{t('producer.schedule.loadError')}</span>
                <Button size='sm' onClick={() => refetchSeries()}>
                  {t('common.retry')}
                </Button>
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
        ) : nothingHasDueDate ? (
          <Panel
            emphasis='frame'
            flush={unreleasedChapterCount > 0}
            title={
              showScheduleBand && scheduleReady && scheduleBandItems.length > 0
                ? undefined
                : t('producer.schedule.noDeadlinesTitle')
            }
            data-testid='schedule-empty-dated'
          >
            {unreleasedChapterCount > 0 ? (
              <GanttTimeline
                seriesData={timelineSeriesData}
                now={renderNow}
                onSelectChapter={handleSelectChapter}
                renderUndatedAction={
                  readOnly
                    ? undefined
                    : (seriesId, chapter) => (
                        <ChapterDueDateForm seriesId={seriesId} chapter={chapter} />
                      )
                }
              />
            ) : (
              <p className='text-sm text-studio-ink-muted'>
                {t('producer.schedule.noDeadlinesDesc')}
              </p>
            )}
          </Panel>
        ) : (
          <>
            {scope === 'mine' && (
              <MyDeadlinesPanel
                workspaceId={workspaceId}
                seriesId={filteredSeries?.id}
                hideWhenEmpty
              />
            )}

            <Panel emphasis='frame'>
              {isSeriesLoading ? (
                <div className='py-12 text-center text-sm text-studio-ink-subtle'>
                  {t('common.loading')}
                </div>
              ) : isSeriesError ? (
                <div className='py-8 text-center text-sm text-studio-danger flex flex-col items-center gap-2'>
                  <span>{t('producer.schedule.loadError')}</span>
                  <Button size='sm' onClick={() => refetchSeries()}>
                    {t('common.retry')}
                  </Button>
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

            {attentionItems.length > 0 && (
              <Panel
                emphasis='frame'
                flush
                title={t('producer.schedule.attentionTitle')}
                count={attentionItems.length}
              >
                <div className='divide-y divide-studio-line-soft' data-testid='attention-list'>
                  {attentionItems.map((item) => {
                    const token = phaseTokens[item.phase] || phaseTokens.preProduction;
                    const phaseLabel = t(token.fullLabelKey, token.defaultFullLabel);
                    const actionLabel = item.isOverdue
                      ? t('producer.schedule.overdue')
                      : `${t('producer.schedule.duePrefix')} ${formatDayMonth(item.dueDate)}`;

                    return (
                      <div
                        key={`${item.seriesId}-${item.chapter.id}`}
                        className='grid grid-cols-[auto_1fr_auto] items-center gap-3 px-5 py-3 hover:bg-studio-hover'
                      >
                        <span
                          className={`size-2 shrink-0 ${
                            item.isOverdue ? 'bg-studio-danger' : 'bg-studio-accent'
                          }`}
                          aria-hidden='true'
                        />

                        <div className='min-w-0'>
                          <div className='truncate text-sm font-bold text-studio-ink'>
                            {item.seriesName} · Ch.{item.chapter.chapterNumber}
                            {item.chapter.title ? ` · ${item.chapter.title}` : ''}
                          </div>
                          <div className='mt-0.5 truncate text-xs text-studio-ink-muted'>
                            {phaseLabel} · {item.waitText}
                          </div>
                        </div>

                        <Button
                          size='sm'
                          variant='secondary'
                          className={`min-h-10 rounded-none ${item.isOverdue ? 'text-studio-danger' : ''}`}
                          onClick={() =>
                            handleSelectChapter(item.seriesId, item.chapter, item.phase)
                          }
                        >
                          {actionLabel}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </Panel>
            )}
          </>
        )}
      </div>
    </div>
  );
};
