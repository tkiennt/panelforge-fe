import React, { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookCheck, CheckCircle2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/lib/utils';
import { assignmentService } from '@/services/assignment.service';
import { authService } from '@/services/auth.service';
import { taskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import type { TaskGridDto } from '@/types';

/** Ô Review cấp chương (Editor hoặc Producer duyệt) của chương, nếu series bật công đoạn này. */
export function findChapterReviewTask(taskGrid: TaskGridDto | undefined) {
  if (!taskGrid) return null;
  const stageIds = new Set(
    taskGrid.stages
      .filter(
        (s) => s.isEnabled !== false && s.allowedRole === 'Editor' && s.granularity === 'Chapter',
      )
      .map((s) => s.id),
  );
  return (
    taskGrid.tasks.find(
      (t) => !t.pageId && stageIds.has(t.pipelineStageId) && t.status !== 'Cancelled',
    ) ?? null
  );
}

/** Số trang đã qua duyệt Final: mọi ô cấp trang của trang đã duyệt. */
export function countPagesPastFinal(taskGrid: TaskGridDto | undefined, pageIds: string[]) {
  if (!taskGrid) return 0;
  return pageIds.filter((pageId) => {
    const cells = taskGrid.tasks.filter((t) => t.pageId === pageId && t.status !== 'Cancelled');
    return cells.length > 0 && cells.every((t) => t.status === 'Approved' && !t.isInputOutdated);
  }).length;
}

interface ChapterReviewBarProps {
  chapterId: string;
  taskGrid: TaskGridDto | undefined;
  pageIds: string[];
  canConfirm: boolean;
  onOpenReadTab?: () => void;
  onConfirmed?: () => void;
}

/**
 * Q42: người duyệt đọc lại cả chương rồi xác nhận duyệt cấp chương (khác duyệt từng trang ở tab Duyệt trang).
 * Quyết định 2026-12-10: Producer giao ô này cho Editor hoặc tự duyệt; ô đã giao thì chỉ người nhận xác nhận.
 */
export const ChapterReviewBar: React.FC<ChapterReviewBarProps> = ({
  chapterId,
  taskGrid,
  pageIds,
  canConfirm,
  onOpenReadTab,
  onConfirmed,
}) => {
  const { t } = useTranslation('production');
  const queryClient = useQueryClient();
  const reviewTask = useMemo(() => findChapterReviewTask(taskGrid), [taskGrid]);
  const done = useMemo(() => countPagesPastFinal(taskGrid, pageIds), [taskGrid, pageIds]);
  const total = pageIds.length;
  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
    enabled: canConfirm,
  });
  const assignee = reviewTask?.assigneeUserId ?? null;
  const assignedToOther = Boolean(assignee && meQuery.data?.id && assignee !== meQuery.data.id);

  const confirm = useMutation({
    mutationFn: () => assignmentService.confirmChapterReview(chapterId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: taskGridQueryKey(chapterId) });
      void queryClient.invalidateQueries({ queryKey: ['chapters'] });
      void queryClient.invalidateQueries({ queryKey: ['chapter', chapterId] });
      onConfirmed?.();
    },
  });

  if (!reviewTask) return null;
  const isConfirmed = reviewTask.status === 'Approved';
  const allFinal = total > 0 && done === total;

  return (
    <section
      data-testid='chapter-review-bar'
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 transition-colors',
        isConfirmed
          ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30'
          : allFinal
            ? 'border-orange-300 bg-studio-accent-soft/80 shadow-xs dark:border-orange-800 dark:bg-orange-950/30'
            : 'border-studio-line-soft bg-studio-paper-pure dark:border-stone-800 dark:bg-stone-900',
      )}
    >
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isConfirmed
            ? 'bg-emerald-600 text-white'
            : allFinal
              ? 'bg-orange-500 text-white'
              : 'bg-studio-paper-warm text-studio-ink-muted dark:bg-stone-800 dark:text-stone-300',
        )}
        aria-hidden='true'
      >
        <BookCheck className='w-4 h-4' />
      </span>
      <div className='min-w-0 flex-1'>
        <p className='text-sm font-semibold text-studio-ink dark:text-stone-100'>
          {t('production.readTab.chapterReview.title')}
          <span className='ml-2 text-xs font-medium text-studio-ink-subtle dark:text-stone-400'>
            {t('production.readTab.chapterReview.pagesFinal', { done, total })}
          </span>
        </p>
        {!isConfirmed && (
          <p className='text-xs text-studio-ink-muted dark:text-stone-300'>
            {!allFinal
              ? t('production.readTab.chapterReview.waitingPages')
              : canConfirm && assignedToOther
                ? t('production.readTab.chapterReview.assignedToOther')
                : t('production.readTab.chapterReview.hint')}
          </p>
        )}
        {confirm.isError && (
          <p role='alert' className='mt-1 text-xs text-rose-600 dark:text-rose-400'>
            {(confirm.error as Error).message}
          </p>
        )}
      </div>
      {isConfirmed ? (
        <span className='inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300'>
          <CheckCircle2 className='w-3.5 h-3.5' aria-hidden='true' />
          {t('production.readTab.chapterReview.confirmed')}
        </span>
      ) : (
        <div className='flex items-center gap-2'>
          {onOpenReadTab && (
            <Button size='sm' variant='secondary' onClick={onOpenReadTab}>
              {t('production.tabs.read', 'Đọc chương')}
            </Button>
          )}
          {canConfirm && !assignedToOther && (
            <Button
              size='sm'
              variant='primary'
              loading={confirm.isPending}
              disabled={!allFinal || confirm.isPending}
              onClick={() => confirm.mutate()}
              data-testid='confirm-chapter-review'
            >
              {t('production.readTab.chapterReview.confirm')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
};
