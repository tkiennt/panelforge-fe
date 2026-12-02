import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { TaskGridDto, StageTaskStatus } from '@/types';
import type { PipelineStageDto } from '@/services/pipeline.service';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { taskStatusTokens, type TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';

const STATUS_ORDER: TaskStatus[] = ['done', 'review', 'doing', 'fix', 'todo'];

export const toTaskStatus = (status: StageTaskStatus): TaskStatus | null => {
  switch (status) {
    case 'Approved':
      return 'done';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'InProgress':
      return 'doing';
    case 'ReworkRequired':
      return 'fix';
    case 'Unassigned':
    case 'Assigned':
      return 'todo';
    default:
      return null;
  }
};

type Counts = Record<TaskStatus, number>;

const emptyCounts = (): Counts => ({ done: 0, review: 0, doing: 0, fix: 0, todo: 0 });

export interface PipelineTabProps {
  chapterNumber: number;
  phase: ChapterProductionPhase;
  stages: PipelineStageDto[];
  isStagesLoading: boolean;
  stagesError: unknown;
  onRetryStages: () => void;
  taskGrid: TaskGridDto | null;
  isTaskGridLoading: boolean;
  taskGridError: unknown;
  onRetryTaskGrid: () => void;
  gate1StageId: string | null;
  /** Bỏ trống: thẻ công đoạn chỉ xem, không bấm được. */
  onOpenReview?: () => void;
  onOpenScript: () => void;
  /** Công đoạn chạy song song sau cổng duyệt bố cục (mũi tên "∥"). */
  parallelStageIds?: readonly string[];
}

const StackBar: React.FC<{ counts: Counts; total: number }> = ({ counts, total }) => (
  <div className='flex h-2.5 w-full gap-0.5 overflow-hidden rounded bg-stone-100 dark:bg-stone-800'>
    {total > 0 &&
      STATUS_ORDER.filter((s) => counts[s] > 0).map((s) => (
        <span
          key={s}
          className={cn('h-full', taskStatusTokens[s].dot)}
          style={{ width: `${(counts[s] / total) * 100}%` }}
        />
      ))}
  </div>
);

export const PipelineTab: React.FC<PipelineTabProps> = ({
  chapterNumber,
  phase,
  stages,
  isStagesLoading,
  stagesError,
  onRetryStages,
  taskGrid,
  isTaskGridLoading,
  taskGridError,
  onRetryTaskGrid,
  gate1StageId,
  onOpenReview,
  onOpenScript,
  parallelStageIds = [],
}) => {
  const { t } = useTranslation();

  const orderedStages = useMemo(
    () =>
      [...stages].filter((s) => s.isEnabled !== false).sort((a, b) => a.stageOrder - b.stageOrder),
    [stages],
  );
  const pageCount = taskGrid?.pages?.length ?? 0;

  const countsByStage = useMemo(() => {
    const map = new Map<string, Counts>();
    for (const st of orderedStages) map.set(st.id, emptyCounts());
    for (const task of taskGrid?.tasks ?? []) {
      const status = toTaskStatus(task.status);
      const counts = map.get(task.pipelineStageId);
      if (status && counts) counts[status] += 1;
    }
    return map;
  }, [orderedStages, taskGrid?.tasks]);

  // Trang có mọi ô (không tính ô đã huỷ) ở trạng thái Approved
  const fullyApprovedPages = useMemo(() => {
    const byPage = new Map<string, StageTaskStatus[]>();
    for (const task of taskGrid?.tasks ?? []) {
      if (!task.pageId || task.status === 'Cancelled') continue;
      const list = byPage.get(task.pageId) ?? [];
      list.push(task.status);
      byPage.set(task.pageId, list);
    }
    let done = 0;
    for (const statuses of byPage.values()) {
      if (statuses.length > 0 && statuses.every((s) => s === 'Approved')) done += 1;
    }
    return done;
  }, [taskGrid?.tasks]);

  if (phase === 'preProduction') {
    return (
      <EmptyState
        title={t(
          'production.pipelineTab.notStarted',
          { n: chapterNumber },
          `Chương ${chapterNumber} chưa bắt đầu sản xuất.`,
        )}
        action={
          <Button size='sm' variant='secondary' onClick={onOpenScript}>
            {t('production.pipelineTab.viewScript', 'Xem kịch bản')}
          </Button>
        }
      />
    );
  }

  if (isStagesLoading || isTaskGridLoading) {
    return <Skeleton className='h-40 w-full rounded-xl' />;
  }
  if (stagesError || taskGridError) {
    return (
      <Alert
        tone='danger'
        title={
          stagesError
            ? t('production.pipelineTab.stagesError', 'Không tải được pipeline')
            : t('production.pipelineTab.gridError', 'Không tải được lưới công đoạn')
        }
        action={
          <Button
            size='sm'
            variant='secondary'
            onClick={stagesError ? onRetryStages : onRetryTaskGrid}
          >
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      />
    );
  }

  const currentStageId = orderedStages.find((st) => {
    const c = countsByStage.get(st.id) ?? emptyCounts();
    const total = STATUS_ORDER.reduce((sum, s) => sum + c[s], 0);
    return total === 0 || c.done < total;
  })?.id;

  const producerChip =
    phase === 'published'
      ? t('production.pipelineTab.handedOff', 'Đã bàn giao')
      : phase === 'postProduction'
        ? t('production.pipelineTab.waitProducer', 'Chờ Producer chốt')
        : t('production.pipelineTab.waitReview', 'Chờ duyệt xong');

  return (
    <section
      className='rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900 p-4'
      data-testid='editor-pipeline-tab'
    >
      <h3 className='mb-3 text-sm font-bold text-stone-900 dark:text-stone-100'>
        {t(
          'production.pipelineTab.title',
          { pages: pageCount },
          `Pipeline sản xuất · ${pageCount} trang · chỉ xem`,
        )}
      </h3>
      <div className='flex flex-wrap items-stretch gap-x-1 gap-y-2'>
        {orderedStages.map((st, idx) => {
          const counts = countsByStage.get(st.id) ?? emptyCounts();
          const total = STATUS_ORDER.reduce((sum, s) => sum + counts[s], 0);
          const isGate1 = st.id === gate1StageId;
          const isParallel = parallelStageIds.includes(st.id);
          const CardTag = onOpenReview ? 'button' : 'div';
          return (
            <div key={st.id} className='flex items-stretch gap-1'>
              {idx > 0 &&
                (isParallel ? (
                  <span
                    className='shrink-0 self-center text-sm font-bold text-blue-600 dark:text-blue-400'
                    title={t(
                      'production.pipelineTab.parallelArrowTitle',
                      'Chữ làm song song với tranh',
                    )}
                  >
                    ∥
                  </span>
                ) : (
                  <ArrowRight
                    className='h-3.5 w-3.5 shrink-0 self-center text-stone-400 dark:text-stone-500'
                    aria-hidden='true'
                  />
                ))}
              <CardTag
                {...(onOpenReview ? { type: 'button' as const, onClick: onOpenReview } : {})}
                className={cn(
                  'w-32 shrink-0 space-y-1.5 rounded-lg border bg-white dark:bg-stone-900 p-2.5 text-left',
                  onOpenReview && 'hover:bg-stone-50 dark:hover:bg-stone-800/60',
                  st.id === currentStageId
                    ? 'border-2 border-orange-500'
                    : 'border-stone-200 dark:border-stone-800',
                )}
              >
                <div
                  title={st.name}
                  className='truncate text-xs font-bold text-stone-900 dark:text-stone-100'
                >
                  {st.name}
                </div>
                {isParallel && (
                  <div className='text-xs text-stone-500 dark:text-stone-400'>
                    {t('production.pipelineTab.parallelSub', 'Song song · sau duyệt bố cục')}
                  </div>
                )}
                <StackBar counts={counts} total={total} />
                <div className='flex flex-wrap items-center gap-1 text-xs text-stone-600 dark:text-stone-400'>
                  <span>
                    {t(
                      'production.pipelineTab.done',
                      { done: counts.done, total },
                      `${counts.done}/${total} xong`,
                    )}
                  </span>
                  {counts.fix > 0 && (
                    <span className={cn('rounded-full border px-1.5', taskStatusTokens.fix.chip)}>
                      {t('production.pipelineTab.fix', { n: counts.fix }, `${counts.fix} sửa`)}
                    </span>
                  )}
                  {counts.review > 0 && (
                    <span
                      className={cn('rounded-full border px-1.5', taskStatusTokens.review.chip)}
                    >
                      {t(
                        'production.pipelineTab.waiting',
                        { n: counts.review },
                        `${counts.review} chờ`,
                      )}
                    </span>
                  )}
                </div>
              </CardTag>
              {isGate1 && idx < orderedStages.length - 1 && (
                <>
                  <ArrowRight
                    className='h-3.5 w-3.5 shrink-0 self-center text-stone-400 dark:text-stone-500'
                    aria-hidden='true'
                  />
                  <div className='w-32 shrink-0 space-y-1.5 rounded-lg border border-dashed border-emerald-400 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-2.5'>
                    <div className='text-xs font-bold text-emerald-800 dark:text-emerald-300'>
                      {t('production.pipelineTab.layoutGate', 'Editor duyệt bố cục')}
                    </div>
                    <div
                      title={orderedStages[idx + 1].name}
                      className='truncate text-xs text-stone-500 dark:text-stone-400'
                    >
                      {t(
                        'production.pipelineTab.gateBefore',
                        { stage: orderedStages[idx + 1].name },
                        `Cổng trước ${orderedStages[idx + 1].name}`,
                      )}
                    </div>
                    <StackBar counts={{ ...emptyCounts(), done: counts.done }} total={total} />
                    {counts.review > 0 && (
                      <span
                        className={cn(
                          'inline-block rounded-full border px-1.5 text-xs',
                          taskStatusTokens.review.chip,
                        )}
                      >
                        {t(
                          'production.pipelineTab.waiting',
                          { n: counts.review },
                          `${counts.review} chờ`,
                        )}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
        <div className='flex items-stretch gap-1'>
          <ArrowRight
            className='h-3.5 w-3.5 shrink-0 self-center text-stone-400 dark:text-stone-500'
            aria-hidden='true'
          />
          <div className='w-32 shrink-0 space-y-1.5 rounded-lg border border-dashed border-emerald-400 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-2.5'>
            <div className='text-xs font-bold text-emerald-800 dark:text-emerald-300'>
              {t('production.pipelineTab.finalGate', 'Editor duyệt trang cuối')}
            </div>
            <div className='text-xs text-stone-600 dark:text-stone-400'>
              {t(
                'production.pipelineTab.done',
                { done: fullyApprovedPages, total: pageCount },
                `${fullyApprovedPages}/${pageCount} xong`,
              )}
            </div>
          </div>
        </div>
        <div className='flex items-stretch gap-1'>
          <ArrowRight
            className='h-3.5 w-3.5 shrink-0 self-center text-stone-400 dark:text-stone-500'
            aria-hidden='true'
          />
          <div className='w-32 shrink-0 space-y-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50 p-2.5'>
            <div className='text-xs font-bold text-stone-900 dark:text-stone-100'>
              {t('production.pipelineTab.producerSignOff', 'Producer chốt')}
            </div>
            <span className='inline-block rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-1.5 text-xs text-stone-600 dark:text-stone-300'>
              {producerChip}
            </span>
          </div>
        </div>
      </div>
      <StageLegend className='mt-3' />
    </section>
  );
};
