import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import {
  pageCommentService,
  type PageCommentApiError,
  type PageCommentDto,
} from '@/services/pageComment.service';
import type { StageTaskDto, TaskGridStageDto } from '@/types';
import { PageCommentList } from '@/shared/features/page-comments/PageCommentList';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { useToast } from '@/shared/context/ToastContext';
import { useTranslation } from '@/lib/i18n';

/** Trạng thái ô mà BE cho phép chuyển góp ý thành yêu cầu sửa (ConvertPageCommentToRework). */
const REWORKABLE_STATUSES = new Set(['Approved', 'Submitted', 'UnderReview', 'ReworkRequired']);

export interface PageNotesSectionProps {
  chapterId: string;
  seriesId: string;
  comments: PageCommentDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  pageTasks: StageTaskDto[];
  stages: TaskGridStageDto[];
  /** Editor hoặc Producer được resolve / reopen / rework (PageCommentsController). */
  canManage: boolean;
  /** Chuyển thành yêu cầu sửa chỉ khi chương đang sản xuất. */
  canRework: boolean;
}

export const PageNotesSection: React.FC<PageNotesSectionProps> = ({
  chapterId,
  seriesId,
  comments,
  isLoading,
  isError,
  onRetry,
  pageTasks,
  stages,
  canManage,
  canRework,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reworkCommentId, setReworkCommentId] = useState<string | null>(null);
  const [pickedReworkTaskId, setPickedReworkTaskId] = useState<string | null>(null);

  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);

  // Công đoạn sau cùng đứng đầu: thường là ô Editor muốn trả về
  const reworkCandidates = useMemo(
    () =>
      pageTasks
        .filter((task) => REWORKABLE_STATUSES.has(task.status))
        .sort(
          (a, b) =>
            (stageById.get(b.pipelineStageId)?.stageOrder ?? 0) -
            (stageById.get(a.pipelineStageId)?.stageOrder ?? 0),
        ),
    [pageTasks, stageById],
  );

  // Lưới đổi (ô vừa duyệt / bị trả) thì lựa chọn cũ có thể không còn hợp lệ
  const reworkTaskId =
    pickedReworkTaskId && reworkCandidates.some((task) => task.id === pickedReworkTaskId)
      ? pickedReworkTaskId
      : (reworkCandidates[0]?.id ?? null);

  const runAction = async (
    commentId: string,
    action: () => Promise<PageCommentDto>,
    successMsg: string,
  ) => {
    if (busyId) return;
    setBusyId(commentId);
    try {
      await action();
      toast.success(successMsg);
      setReworkCommentId(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['series', seriesId, 'pageComments', chapterId],
        }),
        queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] }),
        queryClient.invalidateQueries({
          queryKey: ['chapters', chapterId, 'changeRequests', 'strict'],
        }),
      ]);
    } catch (err) {
      const apiErr = err as PageCommentApiError;
      if (apiErr.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: ['series', seriesId, 'pageComments', chapterId],
        });
        void queryClient.invalidateQueries({ queryKey: ['task-grid', chapterId] });
      }
      toast.danger(
        t('production.review.pageNotes.actionError', 'Không thể cập nhật ghi chú'),
        apiErr.message,
      );
    } finally {
      setBusyId(null);
    }
  };

  const openRework = (commentId: string) => {
    setReworkCommentId(commentId);
    setPickedReworkTaskId(null);
  };

  const renderActions = (comment: PageCommentDto) => {
    if (!canManage) return null;
    const isBusy = busyId === comment.id;

    if (reworkCommentId === comment.id) {
      return (
        <div className='mt-2 space-y-1'>
          {reworkCandidates.length > 1 && (
            <label className='block text-xs font-semibold text-studio-ink-muted dark:text-stone-300'>
              {t('production.review.pageNotes.reworkTarget', 'Ô nhận yêu cầu sửa')}
              <select
                value={reworkTaskId ?? ''}
                onChange={(e) => setPickedReworkTaskId(e.target.value)}
                className='mt-1 w-full rounded-md border border-studio-line-soft dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-800 px-2 py-1 text-xs text-studio-ink dark:text-stone-200'
              >
                {reworkCandidates.map((task) => (
                  <option key={task.id} value={task.id}>
                    {stageById.get(task.pipelineStageId)?.name ?? task.pipelineStageId}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ReasonForm
            label={t('production.review.pageNotes.reworkPrompt', 'Lý do yêu cầu sửa')}
            confirmLabel={t('production.review.pageNotes.reworkBtn', 'Chuyển thành yêu cầu sửa')}
            busy={isBusy || !reworkTaskId}
            initialValue={comment.message}
            onConfirm={(reason) => {
              if (!reworkTaskId) return;
              const stageTaskId = reworkTaskId;
              void runAction(
                comment.id,
                () =>
                  pageCommentService.convertToRework(chapterId, comment.id, {
                    stageTaskId,
                    reason,
                  }),
                t(
                  'production.review.pageNotes.reworkSuccess',
                  'Đã chuyển ghi chú thành yêu cầu sửa',
                ),
              );
            }}
            onCancel={() => setReworkCommentId(null)}
          />
        </div>
      );
    }

    if (comment.status === 'Open') {
      return (
        <div className='flex flex-wrap items-center gap-3 pt-1.5 mt-1.5 border-t border-studio-line-soft/80 dark:border-stone-800'>
          <button
            type='button'
            disabled={isBusy}
            onClick={() =>
              void runAction(
                comment.id,
                () => pageCommentService.resolve(chapterId, comment.id),
                t('production.review.pageNotes.resolveSuccess', 'Đã đóng ghi chú'),
              )
            }
            className='text-xs font-semibold text-emerald-700 hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-300 disabled:opacity-50'
          >
            {t('production.review.pageNotes.resolveBtn', 'Đã xem, đóng')}
          </button>
          {canRework && reworkCandidates.length > 0 && (
            <button
              type='button'
              disabled={isBusy}
              onClick={() => openRework(comment.id)}
              className='text-xs font-semibold text-rose-600 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300 disabled:opacity-50'
            >
              {t('production.review.pageNotes.reworkBtn', 'Chuyển thành yêu cầu sửa')}
            </button>
          )}
        </div>
      );
    }

    if (comment.status === 'Resolved') {
      return (
        <div className='pt-1.5 mt-1.5 border-t border-studio-line-soft/80 dark:border-stone-800'>
          <button
            type='button'
            disabled={isBusy}
            onClick={() =>
              void runAction(
                comment.id,
                () => pageCommentService.reopen(chapterId, comment.id),
                t('production.review.pageNotes.reopenSuccess', 'Đã mở lại ghi chú'),
              )
            }
            className='text-xs font-semibold text-amber-700 hover:text-amber-900 dark:text-amber-400 dark:hover:text-amber-300 disabled:opacity-50'
          >
            {t('production.review.pageNotes.reopenBtn', 'Mở lại')}
          </button>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      className='space-y-2 pt-2 border-t border-studio-line-soft dark:border-stone-800'
      data-testid='page-notes-section'
    >
      <h4 className='text-xs font-bold text-studio-ink-muted dark:text-stone-300'>
        {t(
          'production.review.pageNotes.title',
          { count: comments.length },
          `Ghi chú trang (${comments.length})`,
        )}
      </h4>

      {isError ? (
        <Alert tone='danger'>
          <div className='flex items-center justify-between gap-2'>
            <span>{t('production.review.pageNotes.loadError', 'Không thể tải ghi chú trang')}</span>
            <Button size='sm' variant='secondary' onClick={onRetry}>
              <RefreshCw className='w-3.5 h-3.5 mr-1' />
              {t('production.retry', 'Thử lại')}
            </Button>
          </div>
        </Alert>
      ) : isLoading ? (
        <Skeleton className='h-14 w-full rounded-lg' />
      ) : (
        <PageCommentList
          comments={comments}
          showStatus
          emptyText={t('production.review.pageNotes.empty', 'Chưa có ghi chú cho trang này.')}
          renderCommentActions={renderActions}
        />
      )}
    </div>
  );
};
