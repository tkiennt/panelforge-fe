import React, { useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { seriesService } from '@/services/series.service';
import { chapterService, type ChapterDto, type PagedResult } from '@/services/chapter.service';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { Panel } from '@/shared/ui/dashboard';
import {
  formatWorkDeadline,
  parseWorkCalendarDate,
  workDaysRemaining,
} from '@/shared/lib/workDisplay';
import { chapterStatusToPhase, type ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { formatDayMonth } from '@/shared/lib/schedule';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { GanttTimeline, type SeriesScheduleData } from '@/shared/ui/dashboard';
import { useLettererTodos } from '../hooks/useLettererTodos';

const toDate = (value?: string | null) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

interface AttentionRow {
  chapter: ChapterDto;
  seriesId: string;
  seriesTitle: string;
  due: Date;
  phase: ChapterProductionPhase;
  isWorkDeadline: boolean;
}

export const LettererScheduleView: React.FC = () => {
  const { t, lang } = useTranslation('workspace');
  const navigate = useNavigate();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams] = useSearchParams();
  const selectedSeriesId = searchParams.get('series');
  const lettererTodos = useLettererTodos(workspaceId);

  const seriesQuery = useQuery({
    queryKey: ['workspace-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  const relevantSeries = useMemo(() => {
    const list = seriesQuery.data ?? [];
    return list.filter(
      (s) =>
        lettererTodos.seriesIdsWithWork.has(s.id) &&
        (!selectedSeriesId || s.id === selectedSeriesId),
    );
  }, [seriesQuery.data, lettererTodos.seriesIdsWithWork, selectedSeriesId]);

  const chapterQueries = useQueries({
    queries: relevantSeries.map((s) => ({
      queryKey: ['series-chapters', s.id, 100],
      queryFn: () => chapterService.getChaptersBySeries(s.id, 1, 100),
      staleTime: 60 * 1000,
      enabled: Boolean(s.id),
    })),
  });

  const lettererChapterIds = useMemo(() => {
    const ids = new Set<string>();
    for (const lot of lettererTodos.lots) {
      if (lot.chapterId) ids.add(lot.chapterId);
    }
    for (const ed of lettererTodos.editionTasks) {
      if (ed.chapterId) ids.add(ed.chapterId);
    }
    return ids;
  }, [lettererTodos.lots, lettererTodos.editionTasks]);

  const today = useMemo(() => new Date(), []);

  const getLettererWaitText = (chapter: ChapterDto, phase: ChapterProductionPhase) => {
    if (phase === 'production') {
      const chapterLots = lettererTodos.lots.filter((l) => l.chapterId === chapter.id);
      let ready = 0;
      let rework = 0;

      for (const lot of chapterLots) {
        for (const task of lot.tasks || []) {
          const st = task.status;
          if (st === 'ReworkRequired') {
            rework++;
          } else if (task.isStartable || st === 'InProgress') {
            ready++;
          }
        }
      }

      return t('letterer.schedule.waitTextProduction', {
        ready,
        rework,
        defaultValue: `${ready} trang đặt chữ được · ${rework} cần sửa`,
      });
    }

    const token = phaseTokens[phase] || phaseTokens.preProduction;
    return t(token.fullLabelKey, token.defaultFullLabel);
  };

  const handleSelectChapter = (seriesId: string, chapter: ChapterDto) => {
    navigate(buildChapterProductionUrl(workspaceId, seriesId, { chapterId: chapter.id }));
  };

  const timelineSeriesData: SeriesScheduleData[] = useMemo(() => {
    return relevantSeries.map((series, idx) => {
      const q = chapterQueries[idx];
      const chaptersData = q?.data as PagedResult<ChapterDto> | ChapterDto[] | undefined;
      const allChapters = Array.isArray(chaptersData) ? chaptersData : chaptersData?.items || [];
      const chapters = allChapters.filter((c) => lettererChapterIds.has(c.id));

      return {
        series,
        chapters,
        isLoading: q?.isLoading,
        isError: q?.isError,
        onRetry: () => q?.refetch(),
      };
    });
  }, [relevantSeries, chapterQueries, lettererChapterIds]);

  const workDeadlineByChapter = useMemo(() => {
    const deadlines = new Map<string, Date>();
    for (const lot of lettererTodos.lots) {
      if (
        !lot.tasks.some((task) =>
          ['Assigned', 'InProgress', 'ReworkRequired'].includes(task.status),
        )
      )
        continue;
      const due = toDate(lot.dueDate);
      const current = deadlines.get(lot.chapterId);
      if (due && (!current || due < current)) deadlines.set(lot.chapterId, due);
    }
    return deadlines;
  }, [lettererTodos.lots]);

  const attention = useMemo(() => {
    const items: AttentionRow[] = [];

    relevantSeries.forEach((s, idx) => {
      const q = chapterQueries[idx];
      const chaptersData = q?.data as PagedResult<ChapterDto> | ChapterDto[] | undefined;
      const allChapters = Array.isArray(chaptersData) ? chaptersData : chaptersData?.items || [];

      allChapters
        .filter(
          (c) => lettererChapterIds.has(c.id) && chapterStatusToPhase(c.status) !== 'published',
        )
        .forEach((c) => {
          const workDue = workDeadlineByChapter.get(c.id);
          const due = workDue ?? toDate(c.targetReleaseDate);
          if (!due) return;
          if (workDaysRemaining(due, today) <= 7) {
            items.push({
              chapter: c,
              seriesId: s.id,
              seriesTitle: s.title,
              due,
              phase: chapterStatusToPhase(c.status),
              isWorkDeadline: Boolean(workDue),
            });
          }
        });
    });

    return items.sort((a, b) => a.due.getTime() - b.due.getTime());
  }, [relevantSeries, chapterQueries, lettererChapterIds, today, workDeadlineByChapter]);

  const hasLoading =
    seriesQuery.isLoading || lettererTodos.isLoading || chapterQueries.some((q) => q.isLoading);
  const hasError =
    seriesQuery.isError || lettererTodos.isLotsError || lettererTodos.isEditionsError;

  return (
    <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4' data-testid='letterer-schedule'>
      <PageHeader
        title={t('letterer.schedule.title', 'Lịch hạn')}
        description={t('letterer.schedule.subtitle', 'Các chương đang làm · 6 tuần · chỉ xem')}
      />

      {hasError ? (
        <Alert
          tone='danger'
          title={t('letterer.schedule.loadError', 'Không tải được lịch hạn')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                if (seriesQuery.isError) void seriesQuery.refetch();
                if (lettererTodos.isLotsError) lettererTodos.refetchLots();
                if (lettererTodos.isEditionsError) lettererTodos.refetchEditions();
              }}
            >
              {t('common.retry', 'Thử lại')}
            </Button>
          }
        />
      ) : hasLoading ? (
        <Skeleton className='h-64 w-full rounded-xl' />
      ) : relevantSeries.length === 0 ? (
        <Panel className='p-8 text-center text-sm text-studio-ink-subtle'>
          {t(
            'letterer.schedule.emptySchedule',
            'Chưa có chương nào có việc của bạn trong lịch hạn.',
          )}
        </Panel>
      ) : (
        <>
          <Panel
            title={t('letterer.schedule.attentionTitle', 'Cần chú ý')}
            note={t('letterer.schedule.attentionNote', 'trễ hoặc còn ≤ 7 ngày')}
          >
            {attention.length === 0 ? (
              <p className='py-4 text-center text-xs text-studio-ink-faint'>
                {t('letterer.schedule.noAttention', 'Không có chương nào sắp đến hạn.')}
              </p>
            ) : (
              <ul className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                {attention.map((r) => {
                  const overdue = workDaysRemaining(r.due, today) < 0;
                  const waitInfo = getLettererWaitText(r.chapter, r.phase);
                  const targetUrl = buildChapterProductionUrl(workspaceId, r.seriesId, {
                    chapterId: r.chapter.id,
                  });

                  return (
                    <li
                      key={r.chapter.id}
                      className='flex flex-wrap items-center gap-3 py-2.5 text-xs'
                    >
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          overdue ? 'bg-rose-500' : 'bg-amber-500',
                        )}
                      />
                      <span className='min-w-0 flex-1'>
                        <span className='block font-semibold text-studio-ink dark:text-stone-100'>
                          {`${r.seriesTitle} · Ch.${r.chapter.chapterNumber}`}
                        </span>
                        <span className='block text-studio-ink-subtle'>{waitInfo}</span>
                        <span className='block text-studio-ink-muted'>
                          {t(
                            r.isWorkDeadline
                              ? 'letterer.schedule.workDeadline'
                              : 'letterer.schedule.releaseDeadline',
                            { date: formatWorkDeadline(r.due, lang) },
                          )}
                        </span>
                      </span>
                      <Link
                        to={targetUrl}
                        className='rounded-lg border border-studio-line-soft px-2.5 py-1 text-xs font-medium text-studio-ink-muted hover:bg-studio-paper-warm dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                      >
                        {overdue
                          ? t('letterer.schedule.overdue', 'Trễ')
                          : t('letterer.schedule.openChapter')}
                        <span className='sr-only'>
                          {' '}
                          · {r.seriesTitle} · Ch.{r.chapter.chapterNumber}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel className='p-4'>
            <GanttTimeline
              seriesData={timelineSeriesData}
              now={today}
              onSelectChapter={handleSelectChapter}
              getWaitText={getLettererWaitText}
              parseDeadline={parseWorkCalendarDate}
              formatDeadline={(date) => formatWorkDeadline(date, lang)}
              formatDayLabel={(date) =>
                lang === 'en'
                  ? formatDate(date, { day: '2-digit', month: '2-digit' }, lang)
                  : formatDayMonth(date)
              }
            />
          </Panel>
        </>
      )}
    </div>
  );
};

export default LettererScheduleView;
