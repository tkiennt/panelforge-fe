import React, { useMemo } from 'react';
import { chapterReadinessQueryKey } from '@/shared/lib/chapterQueryKeys';
import { Link, useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { isForbiddenError, retryUnlessForbidden, seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { AvatarInitials, Panel, PhasePill } from '@/shared/ui/dashboard';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import type { TaskGridDto } from '@/types';

const formatPageRanges = (numbers: number[]) => {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (const n of sorted.slice(1).concat(Number.NaN)) {
    if (n === prev + 1) {
      prev = n;
      continue;
    }
    ranges.push(start === prev ? String(start) : `${start}–${prev}`);
    start = n;
    prev = n;
  }
  return ranges.join(', ');
};

/** E06 · Nhân sự series chỉ xem: phân công theo chương đang làm, khối lượng theo người. */
export const EditorSeriesCrewView: React.FC = () => {
  const { t, lang } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const membersQuery = useQuery({
    queryKey: ['series-members', seriesId],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: Boolean(seriesId),
  });
  const chaptersQuery = useQuery({
    queryKey: ['series-chapters', seriesId, 100],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });
  const pipelineQuery = useQuery({
    queryKey: ['series-pipeline', seriesId],
    queryFn: () => pipelineService.getSeriesPipeline(seriesId),
    enabled: Boolean(seriesId),
  });
  const progressQuery = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
    staleTime: 60 * 1000,
    retry: retryUnlessForbidden,
  });
  const workloadForbidden = isForbiddenError(progressQuery.error);

  const activeChapters = useMemo(
    () =>
      (chaptersQuery.data?.items ?? [])
        .filter((c) => chapterStatusToPhase(c.status) !== 'published')
        .sort((a, b) => a.chapterNumber - b.chapterNumber),
    [chaptersQuery.data],
  );

  const gridQueries = useQueries({
    queries: activeChapters.map((c) => ({
      queryKey: ['task-grid', c.id],
      queryFn: () => assignmentService.getTaskGrid(c.id),
      enabled: chapterStatusToPhase(c.status) !== 'preProduction',
      staleTime: 30 * 1000,
    })),
  });
  const readinessQueries = useQueries({
    queries: activeChapters.map((c) => ({
      queryKey: chapterReadinessQueryKey(c.id),
      queryFn: () => chapterService.getChapterReadiness(c.id),
      staleTime: 30 * 1000,
    })),
  });

  const stageName = useMemo(
    () => new Map((pipelineQuery.data?.stages ?? []).map((s) => [s.id, s.name])),
    [pipelineQuery.data],
  );

  const members = useMemo(
    () => (membersQuery.data ?? []).filter((m) => m.status === undefined || m.status === 'Active'),
    [membersQuery.data],
  );

  const workload = useMemo(
    () =>
      [...(progressQuery.data?.workload ?? [])].sort(
        (a, b) => b.overdue - a.overdue || b.open - a.open,
      ),
    [progressQuery.data],
  );

  const numberFmt = new Intl.NumberFormat(lang);

  const roleLabel = (role: string | null | undefined) => {
    const raw = String(role ?? '');
    if (!raw) return '';
    return t(`workspace.shelf.role.${raw.toLowerCase()}`, raw);
  };

  const chapterShort = (n: number) => t('production.seriesCrew.chapterShort', { number: n });

  const cellText = (grid: TaskGridDto | undefined, userId: string) => {
    if (!grid) return null;
    const pageNumber = new Map(grid.pages.map((p) => [p.id, p.pageNumber]));
    const activeLots = new Set(grid.lots.filter((l) => l.status === 'Active').map((l) => l.id));
    const groups = new Map<string, { stageId: string; pages: number[] }>();
    for (const task of grid.tasks) {
      if (task.assigneeUserId !== userId || task.status === 'Cancelled') continue;
      if (task.lotId ? !activeLots.has(task.lotId) : task.status === 'Approved') continue;
      const key = task.lotId ?? `stage:${task.pipelineStageId}`;
      const group = groups.get(key) ?? { stageId: task.pipelineStageId, pages: [] };
      const page = task.pageId ? pageNumber.get(task.pageId) : undefined;
      if (page !== undefined) group.pages.push(page);
      groups.set(key, group);
    }
    if (groups.size === 0) return null;
    return [...groups.values()]
      .map(({ stageId, pages }) => {
        const stage = stageName.get(stageId) ?? '';
        return pages.length > 0
          ? t(
              'production.seriesCrew.lotPages',
              { stage, pages: formatPageRanges(pages) },
              `${stage} · Tr.${formatPageRanges(pages)}`,
            )
          : stage;
      })
      .join(', ');
  };

  const openWork = (userId: string) => {
    let open = 0;
    let overdue = 0;
    for (const q of gridQueries) {
      for (const l of q.data?.lots ?? []) {
        if (l.assigneeUserId !== userId || l.status !== 'Active') continue;
        open += Math.max(0, l.taskCount - l.approvedCount);
        if (l.isOverdue) overdue += 1;
      }
    }
    return { open, overdue };
  };

  const missingSetup = activeChapters.filter((c, idx) => {
    const checks = readinessQueries[idx]?.data?.checks ?? [];
    return checks.some((ch) => ch.group === 'SETUP' && ch.mandatory && !ch.passed);
  });

  const isLoading = membersQuery.isLoading || chaptersQuery.isLoading;
  const loadError = membersQuery.error ?? chaptersQuery.error;

  return (
    <div className='space-y-3.5 px-7 pb-10 pt-5 max-md:p-4' data-testid='editor-series-crew'>
      <PageHeader
        title={t('production.seriesCrew.title', 'Nhân sự')}
        description={seriesQuery.data?.title ?? ''}
      />
      <Panel
        title={t('production.seriesCrew.panelTitle', 'Nhân sự theo chương · chương đang làm')}
        actions={
          <span className='rounded-full border border-studio-line-soft bg-studio-hover px-2 py-px text-xs text-studio-ink-muted dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'>
            {t('production.seriesCrew.readOnly', 'Chỉ xem · Producer phân công')}
          </span>
        }
      >
        {isLoading ? (
          <Skeleton className='h-40 w-full' />
        ) : loadError ? (
          <Alert
            tone='danger'
            title={t('production.seriesCrew.loadError', 'Không tải được nhân sự')}
            action={
              <Button
                size='sm'
                variant='secondary'
                onClick={() => {
                  void membersQuery.refetch();
                  void chaptersQuery.refetch();
                }}
              >
                {t('production.retry', 'Thử lại')}
              </Button>
            }
          />
        ) : members.length === 0 ? (
          <EmptyState
            icon={<Users className='h-4 w-4' aria-hidden='true' />}
            title={t('production.seriesCrew.emptyTitle', 'Series chưa có thành viên')}
            description={t(
              'production.seriesCrew.emptyDesc',
              'Producer thêm thành viên và phân công trong màn Nhân sự của series.',
            )}
          />
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full min-w-[640px] text-left text-sm'>
              <thead>
                <tr className='border-b border-studio-line-soft text-xs text-studio-ink-subtle dark:border-stone-800 dark:text-stone-400'>
                  <th className='p-2 font-medium'>
                    {t('production.seriesCrew.member', 'Thành viên')}
                  </th>
                  {activeChapters.map((c) => (
                    <th key={c.id} className='p-2 font-medium'>
                      <Link
                        to={buildChapterProductionUrl(workspaceId, seriesId, { chapterId: c.id })}
                        className='inline-flex items-center gap-1.5 hover:text-studio-ink hover:underline dark:hover:text-stone-100'
                      >
                        {chapterShort(c.chapterNumber)}
                        <PhasePill chapterStatus={c.status} variant='short' />
                      </Link>
                    </th>
                  ))}
                  <th className='p-2 font-medium'>
                    {t('production.seriesCrew.openWork', 'Việc mở')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const work = openWork(m.userId);
                  return (
                    <tr
                      key={m.userId}
                      className='border-b border-studio-line-soft dark:border-stone-800'
                    >
                      <td className='p-2'>
                        <span className='flex items-center gap-2'>
                          <AvatarInitials id={m.userId} name={m.fullName} />
                          <span>
                            <span className='block font-semibold text-studio-ink dark:text-stone-100'>
                              {m.fullName}
                            </span>
                            <span className='block text-xs text-studio-ink-subtle dark:text-stone-400'>
                              {roleLabel(m.seriesRole)}
                            </span>
                          </span>
                        </span>
                      </td>
                      {activeChapters.map((c, idx) => {
                        const q = gridQueries[idx];
                        const text = cellText(q?.data ?? undefined, m.userId);
                        return (
                          <td
                            key={c.id}
                            className='p-2 text-xs text-studio-ink-muted dark:text-stone-300'
                          >
                            {q?.isLoading ? <Skeleton className='h-4 w-16' /> : (text ?? '—')}
                          </td>
                        );
                      })}
                      <td className='p-2 text-xs'>
                        <span className='tabular-nums'>{work.open}</span>
                        {work.overdue > 0 && (
                          <span className='ml-1.5 rounded-full border border-rose-200 bg-rose-50 px-1.5 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-400'>
                            {t(
                              'production.seriesCrew.overdue',
                              { n: work.overdue },
                              `${work.overdue} trễ`,
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {missingSetup.length > 0 && (
          <p className='mt-3 flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-400'>
            <AlertTriangle className='h-3.5 w-3.5' aria-hidden='true' />
            {t(
              'production.seriesCrew.missingSetup',
              { list: missingSetup.map((c) => chapterShort(c.chapterNumber)).join(', ') },
              `${missingSetup.map((c) => chapterShort(c.chapterNumber)).join(', ')} chưa phân công đủ.`,
            )}
          </p>
        )}
      </Panel>

      {!workloadForbidden && (
        <Panel
          title={t('production.seriesCrew.workloadTitle', 'Khối lượng theo người')}
          note={t('production.seriesCrew.workloadNote', 'toàn series')}
        >
          {progressQuery.isLoading ? (
            <Skeleton className='h-32 w-full' />
          ) : progressQuery.isError ? (
            <Alert
              tone='danger'
              title={t('production.seriesCrew.workloadError', 'Không tải được khối lượng')}
              action={
                <Button size='sm' variant='secondary' onClick={() => void progressQuery.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            />
          ) : workload.length === 0 ? (
            <p className='py-4 text-center text-xs text-studio-ink-subtle dark:text-stone-400'>
              {t('production.seriesCrew.workloadEmpty', 'Chưa có việc được giao')}
            </p>
          ) : (
            <div className='overflow-x-auto'>
              <table
                className='w-full min-w-[560px] text-left text-sm'
                data-testid='editor-workload'
              >
                <thead>
                  <tr className='border-b border-studio-line-soft text-xs text-studio-ink-subtle dark:border-stone-800 dark:text-stone-400'>
                    <th className='p-2 font-medium'>
                      {t('production.seriesCrew.member', 'Thành viên')}
                    </th>
                    <th className='p-2 font-medium'>
                      {t('production.seriesCrew.colRole', 'Vai trò')}
                    </th>
                    <th className='p-2 text-right font-medium'>
                      {t('production.seriesCrew.openWork', 'Việc mở')}
                    </th>
                    <th className='p-2 text-right font-medium'>
                      {t('production.seriesCrew.colOverdue', 'Trễ hạn')}
                    </th>
                    <th className='p-2 text-right font-medium'>
                      {t('production.seriesCrew.colWaitingReview', 'Chờ duyệt')}
                    </th>
                    <th className='p-2 text-right font-medium'>
                      {t('production.seriesCrew.colDone', 'Đã xong')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {workload.map((w) => (
                    <tr
                      key={`${w.userId}-${w.role}`}
                      className='border-b border-studio-line-soft dark:border-stone-800'
                    >
                      <td className='p-2 font-medium text-studio-ink dark:text-stone-100'>
                        {w.fullName}
                      </td>
                      <td className='p-2 text-xs text-studio-ink-muted dark:text-stone-400'>
                        {roleLabel(w.role)}
                      </td>
                      <td className='p-2 text-right tabular-nums text-studio-ink-muted dark:text-stone-300'>
                        {numberFmt.format(w.open)}
                      </td>
                      <td
                        className={
                          w.overdue > 0
                            ? 'p-2 text-right font-semibold tabular-nums text-rose-700 dark:text-rose-400'
                            : 'p-2 text-right tabular-nums text-studio-ink-faint dark:text-stone-500'
                        }
                      >
                        {numberFmt.format(w.overdue)}
                      </td>
                      <td className='p-2 text-right tabular-nums text-studio-ink-muted dark:text-stone-300'>
                        {numberFmt.format(w.waitingReview)}
                      </td>
                      <td className='p-2 text-right tabular-nums text-studio-ink-muted dark:text-stone-300'>
                        {numberFmt.format(w.done)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
};

export default EditorSeriesCrewView;
