import React, { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService } from '@/services/pipeline.service';
import { PageHeader } from '@/shared/ui/Surface';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { AvatarInitials, Panel, PhasePill } from '@/shared/ui/dashboard';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import type { TaskGridDto } from '@/types';

/** E06 · Nhân sự series chỉ xem: phân công theo chương đang làm, việc mở, cảnh báo thiếu phân công. */
export const EditorSeriesCrewView: React.FC = () => {
  const { t } = useTranslation();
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
      queryKey: ['chapter-readiness', c.id],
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

  const cellText = (grid: TaskGridDto | undefined, userId: string) => {
    if (!grid) return null;
    const lots = grid.lots.filter((l) => l.assigneeUserId === userId && l.status === 'Active');
    if (lots.length === 0) return null;
    return lots
      .map((l) =>
        t(
          'production.seriesCrew.lot',
          { stage: stageName.get(l.pipelineStageId) ?? '', n: l.taskCount },
          `${stageName.get(l.pipelineStageId) ?? ''} · ${l.taskCount} ô`,
        ),
      )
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
          <span className='rounded-full border border-stone-200 bg-stone-100 px-2 py-px text-xs text-stone-600'>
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
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full min-w-[640px] text-left text-[13px]'>
              <thead>
                <tr className='border-b border-stone-200 text-xs text-stone-500'>
                  <th className='p-2 font-medium'>
                    {t('production.seriesCrew.member', 'Thành viên')}
                  </th>
                  {activeChapters.map((c) => (
                    <th key={c.id} className='p-2 font-medium'>
                      <span className='inline-flex items-center gap-1.5'>
                        {`Ch.${c.chapterNumber}`}
                        <PhasePill chapterStatus={c.status} variant='short' />
                      </span>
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
                    <tr key={m.userId} className='border-b border-stone-100'>
                      <td className='p-2'>
                        <span className='flex items-center gap-2'>
                          <AvatarInitials id={m.userId} name={m.fullName} />
                          <span>
                            <span className='block font-semibold text-stone-900'>{m.fullName}</span>
                            <span className='block text-xs text-stone-500'>{m.seriesRole}</span>
                          </span>
                        </span>
                      </td>
                      {activeChapters.map((c, idx) => {
                        const q = gridQueries[idx];
                        const text = cellText(q?.data ?? undefined, m.userId);
                        return (
                          <td key={c.id} className='p-2 text-xs text-stone-700'>
                            {q?.isLoading ? <Skeleton className='h-4 w-16' /> : (text ?? '—')}
                          </td>
                        );
                      })}
                      <td className='p-2 text-xs'>
                        <span className='tabular-nums'>{work.open}</span>
                        {work.overdue > 0 && (
                          <span className='ml-1.5 rounded-full border border-rose-200 bg-rose-50 px-1.5 text-rose-700'>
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
          <p className='mt-3 flex items-center gap-1.5 text-xs text-amber-800'>
            <AlertTriangle className='h-3.5 w-3.5' aria-hidden='true' />
            {t(
              'production.seriesCrew.missingSetup',
              { list: missingSetup.map((c) => `Ch.${c.chapterNumber}`).join(', ') },
              `${missingSetup.map((c) => `Ch.${c.chapterNumber}`).join(', ')} chưa phân công đủ.`,
            )}
          </p>
        )}
      </Panel>
    </div>
  );
};

export default EditorSeriesCrewView;
