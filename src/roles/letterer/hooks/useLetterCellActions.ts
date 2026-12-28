import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import type { StageTaskDto } from '@/types';
import { useToast } from '@/shared/context/ToastContext';
import {
  needsStartBeforeSubmit,
  readStageTaskError,
} from '@/shared/features/production/stageTaskSubmit';
import { lettererDeskKeys } from './useLettererDeskData';

/**
 * Bắt đầu / nộp / rút ô Chữ của trang đang mở. Điều kiện chặn, thứ tự bắt đầu → nộp và cách báo lỗi
 * giống luồng nộp ô của bàn vẽ Artist (`needsStartBeforeSubmit`, `readStageTaskError`).
 */
export function useLetterCellActions(
  chapterId: string | null,
  cell: StageTaskDto | null,
  checkLettering: (pageIds?: readonly string[]) => Promise<string | null>,
  pageNumber: number | null,
  /** Nhắc không chặn sau khi nộp (vd SFX sát mép khung, plan 14 §3.4); null = không có gì cần nhắc. */
  noticeAfterSubmit?: (pageIds?: readonly string[]) => string | null,
  /** Plan 43 A7: lệnh ghi trả 403 (không còn giữ việc). */
  onForbidden?: () => void,
) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const refreshGrid = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: lettererDeskKeys.taskGrid(chapterId ?? '') }),
      queryClient.invalidateQueries({ queryKey: ['letterer-series-lots'] }),
      queryClient.invalidateQueries({ queryKey: ['letterer-task-lots'] }),
      queryClient.invalidateQueries({ queryKey: ['me', 'work'] }),
    ]);

  const reportError = async (err: unknown, fallbackTitle: string) => {
    const { status, message, isRuleViolation } = readStageTaskError(err);
    if (status === 403) onForbidden?.();
    const shown = message || t('artist.deskView.retryLater');
    setError(shown);
    if (isRuleViolation && message) toast.error(message);
    else toast.error(fallbackTitle, shown);
    if (status === 409) await refreshGrid();
  };

  const start = useMutation({
    mutationFn: () => assignmentService.startStageTask(chapterId ?? '', cell?.id ?? ''),
    onMutate: () => setError(null),
    onSuccess: refreshGrid,
    onError: (err) =>
      reportError(err, t('production.lettererDesk.startFailed', 'Không bắt đầu được ô Chữ')),
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!chapterId || !cell) return { blocked: null, submitted: false, notice: null };
      // Nộp từng trang: chỉ kiểm đủ chữ trên trang của ô đang nộp, trang khác chưa xong không chặn.
      const scope = cell.pageId ? [cell.pageId] : undefined;
      const problem = await checkLettering(scope);
      if (problem) return { blocked: problem, submitted: false, notice: null };
      if (needsStartBeforeSubmit(cell)) {
        await assignmentService.startStageTask(chapterId, cell.id);
      }
      await assignmentService.submitStageTasks(chapterId, [cell.id]);
      return { blocked: null, submitted: true, notice: noticeAfterSubmit?.(scope) ?? null };
    },
    onMutate: () => setError(null),
    onSuccess: async ({ blocked, submitted, notice }) => {
      if (blocked) {
        setError(blocked);
        toast.warning(t('artist.deskView.submitLetterBlockedTitle'), blocked);
        return;
      }
      if (!submitted) return;
      const title = t('artist.deskView.submitPageSuccessTitle', { page: pageNumber ?? 1 });
      if (notice) toast.warning(title, notice);
      else toast.success(title, t('artist.deskView.submitPageSuccessDesc'));
      await refreshGrid();
    },
    onError: (err) => reportError(err, t('artist.deskView.submitStageErrorTitle')),
  });

  const withdraw = useMutation({
    mutationFn: () => assignmentService.withdrawStageTask(chapterId ?? '', cell?.id ?? ''),
    onMutate: () => setError(null),
    onSuccess: async () => {
      toast.success(
        t('artist.deskView.withdrawSuccessTitle'),
        t('artist.deskView.withdrawSuccessDesc'),
      );
      await refreshGrid();
    },
    onError: (err) => reportError(err, t('artist.deskView.withdrawErrorFallback')),
  });

  return {
    start: () => start.mutate(),
    submit: () => submit.mutate(),
    withdraw: () => withdraw.mutate(),
    isBusy: start.isPending || submit.isPending || withdraw.isPending,
    error,
    clearError: () => setError(null),
  };
}
