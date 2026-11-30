import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import type { StageTaskDto } from '@/types';
import { useToast } from '@/shared/context/ToastContext';
import { lettererDeskKeys } from './useLettererDeskData';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

/** Bắt đầu / nộp / rút ô Chữ của trang đang mở trên bàn chữ. */
export function useLetterCellActions(
  chapterId: string | null,
  cell: StageTaskDto | null,
  checkLettering: () => Promise<string | null>,
) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const refreshGrid = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: lettererDeskKeys.taskGrid(chapterId ?? '') }),
      queryClient.invalidateQueries({ queryKey: ['letterer-series-lots'] }),
    ]);

  const start = useMutation({
    mutationFn: () => assignmentService.startStageTask(chapterId ?? '', cell?.id ?? ''),
    onSuccess: refreshGrid,
    onError: (err) =>
      toast.danger(
        t('production.lettererDesk.startFailed', 'Không bắt đầu được ô Chữ'),
        errorText(err),
      ),
  });

  const submit = useMutation({
    mutationFn: async () => {
      const problem = await checkLettering();
      if (problem) return { blocked: problem };
      await assignmentService.submitStageTasks(chapterId ?? '', [cell?.id ?? '']);
      return { blocked: null };
    },
    onSuccess: async ({ blocked }) => {
      if (blocked) {
        toast.warning(t('production.lettererDesk.submitBlocked', 'Chưa nộp được trang'), blocked);
        return;
      }
      toast.success(t('production.lettererDesk.submitted', 'Đã nộp chữ cho Editor duyệt'));
      await refreshGrid();
    },
    onError: (err) =>
      toast.danger(
        t('production.lettererDesk.submitFailed', 'Không nộp được ô Chữ'),
        errorText(err),
      ),
  });

  const withdraw = useMutation({
    mutationFn: () => assignmentService.withdrawStageTask(chapterId ?? '', cell?.id ?? ''),
    onSuccess: refreshGrid,
    onError: (err) =>
      toast.danger(
        t('production.lettererDesk.withdrawFailed', 'Không rút lại được ô Chữ'),
        errorText(err),
      ),
  });

  return {
    start: () => start.mutate(),
    submit: () => submit.mutate(),
    withdraw: () => withdraw.mutate(),
    isBusy: start.isPending || submit.isPending || withdraw.isPending,
  };
}
