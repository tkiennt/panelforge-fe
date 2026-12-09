import React, { useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui';
import { cn } from '@/lib/utils';
import { useToast } from '@/shared/context/ToastContext';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { assignmentService, type AssignStageTaskLotsRequest } from '@/services/assignment.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import {
  defaultAssignee,
  eligibleAssignees,
  initialDueDate,
  isAssignConflict,
  planTaskAssignment,
  seriesAssignableMembers,
  startedHolders,
} from '@/shared/lib/taskGridSelection';
import { handoverInfo } from '@/shared/lib/handover';
import type { HandoverReason, HandoverTakeover, StageTaskDto, TaskGridDto } from '@/types/pipeline';
import { taskGridQueryKey, workspaceMembersQueryKey } from './useChapterBoardTasks';

export interface TaskAssignFormProps {
  workspaceId: string;
  seriesId: string;
  grid: TaskGridDto;
  /** Ô sẽ giao; mọi ô phải thuộc `grid`. Ô khoá (đã nộp, đang duyệt, đã duyệt, huỷ, đầu vào đã đổi) bị bỏ qua. */
  tasks: StageTaskDto[];
  onAssigned?: () => void;
  /** Xếp ngang một hàng (thanh giao việc ở đáy màn hình). */
  inline?: boolean;
}

const inputClass =
  'h-9 w-full rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-sm text-studio-ink focus-visible:outline-2 focus-visible:outline-orange-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100';

/** Giao một hoặc nhiều ô của lưới công đoạn cho một người, gom theo công đoạn thành lô. */
export const TaskAssignForm: React.FC<TaskAssignFormProps> = ({
  workspaceId,
  seriesId,
  grid,
  tasks,
  onAssigned,
  inline = false,
}) => {
  const { t } = useTranslation('production');
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const assigneeId = useId();
  const dueId = useId();

  // ASG-11: ô khoá không đổi người được; BE cũng từ chối nên bỏ trước và báo số ô bỏ qua.
  const assignable = useMemo(
    () => tasks.filter((task) => handoverInfo(task).group !== 'locked'),
    [tasks],
  );
  const skippedLocked = tasks.length - assignable.length;
  const stageIds = useMemo(
    () => [...new Set(assignable.map((task) => task.pipelineStageId))],
    [assignable],
  );

  const { data: workspaceMembers = [], isSuccess: workspaceMembersLoaded } = useQuery({
    queryKey: workspaceMembersQueryKey(workspaceId),
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const { data: seriesMembers = [], isSuccess: seriesMembersLoaded } = useQuery({
    queryKey: ['series', seriesId, 'members'],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: Boolean(workspaceId && seriesId),
  });
  const members = useMemo(
    () => seriesAssignableMembers(workspaceMembers, seriesMembers),
    [workspaceMembers, seriesMembers],
  );
  const { data: progress } = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });
  const workload = useMemo(
    () => new Map((progress?.workload ?? []).map((w) => [w.userId, w])),
    [progress?.workload],
  );
  const candidates = useMemo(
    () => eligibleAssignees(stageIds, grid.stages, members),
    [stageIds, grid.stages, members],
  );

  const assignees = new Set(assignable.map((task) => task.assigneeUserId ?? ''));
  const current = assignees.size === 1 ? [...assignees][0] : '';
  const [picked, setPicked] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState(() => initialDueDate(grid, assignable));
  const [isSaving, setIsSaving] = useState(false);
  const [reason, setReason] = useState<HandoverReason | ''>('');
  const [takeover, setTakeover] = useState<HandoverTakeover>('Continue');
  const [note, setNote] = useState('');
  const selected = defaultAssignee(
    picked,
    current,
    candidates.map((c) => c.userId),
  );
  // ASG-11: chuyển ô đang làm dở là bàn giao — BE bắt buộc lý do (Khác cần ghi chú).
  const plannedHolders = selected
    ? startedHolders(planTaskAssignment(grid, assignable, selected, dueDate).tasks).filter(
        (holder) => holder !== selected,
      )
    : [];
  const isHandover = plannedHolders.length > 0;
  const handoverIncomplete = isHandover && (!reason || (reason === 'Other' && !note.trim()));

  const nameOf = (userId: string) => {
    const member = members.find((m) => m.userId === userId);
    return member?.fullName || member?.email?.split('@')[0] || userId;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || assignable.length === 0) return;
    const plan = planTaskAssignment(grid, assignable, selected, dueDate);
    if (plan.tasks.length === 0) {
      toast.info(
        t('production.gridTab.noChangeTitle'),
        t('production.gridTab.noChangeDesc', { name: nameOf(selected) }),
      );
      return;
    }
    // Người đang giữ được chọn lại (chỉ đổi hạn) không phải bàn giao.
    const holders = startedHolders(plan.tasks).filter((holder) => holder !== selected);
    if (holders.length > 0 && handoverIncomplete) return;
    if (holders.length > 0) {
      const confirmed = await confirm({
        title: t('production.gridTab.reassignStartedTitle'),
        description: t('production.gridTab.reassignStartedDesc', {
          holders: holders.map(nameOf).join(', '),
          count: plan.tasks.filter(
            (task) => task.assigneeUserId && holders.includes(task.assigneeUserId),
          ).length,
          name: nameOf(selected),
        }),
        confirmLabel: t('production.gridTab.reassignStartedConfirm'),
        variant: 'warning',
      });
      if (!confirmed) return;
    }
    setIsSaving(true);
    const request: AssignStageTaskLotsRequest = {
      lots: plan.lots,
      dryRun: false,
      reassign: plan.reassign,
      confirmStartedWork: holders.length > 0,
      expectedRowVersions: Object.fromEntries(plan.tasks.map((task) => [task.id, task.rowVersion])),
      ...(holders.length > 0 && reason ? { reason, takeover, note: note.trim() || null } : {}),
    };
    try {
      await assignmentService.assignTaskGridLots(grid.chapterId, request);
      await Promise.all(
        [
          taskGridQueryKey(grid.chapterId),
          ['series', seriesId, 'activeTasks'],
          ['series', seriesId, 'progress'],
          ['series', seriesId, 'reviewStats'],
          ['series', seriesId, 'chapters'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      toast.success(
        t('production.gridTab.assignSuccessTitle'),
        t('production.gridTab.assignSuccessDesc', {
          count: plan.tasks.length,
          name: nameOf(selected),
        }),
      );
      onAssigned?.();
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string } | null;
      if (isAssignConflict(error)) {
        await queryClient.invalidateQueries({ queryKey: taskGridQueryKey(grid.chapterId) });
        toast.warning(
          t('production.gridTab.conflictTitle'),
          error?.message || t('production.gridTab.conflictDesc'),
        );
      } else {
        toast.danger(t('production.gridTab.assignFailedTitle'), error?.message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      className={inline ? 'flex flex-wrap items-end gap-3' : 'flex flex-col gap-3'}
      onSubmit={submit}
      data-testid='task-assign-form'
    >
      <div className={cn(inline && 'w-60')}>
        <label
          htmlFor={assigneeId}
          className='mb-1 block text-xs text-studio-ink-subtle dark:text-stone-400'
        >
          {t('production.gridTab.assignToLabel')}
        </label>
        {candidates.length === 0 && workspaceMembersLoaded && seriesMembersLoaded ? (
          <p className='text-xs font-medium text-rose-600 dark:text-rose-400'>
            {t('production.gridTab.noEligibleAssignee', { count: stageIds.length })}
          </p>
        ) : (
          <select
            id={assigneeId}
            value={selected}
            onChange={(e) => setPicked(e.target.value)}
            className={inputClass}
            data-testid='task-assign-assignee'
          >
            <option value=''>{t('production.gridTab.selectAssigneePlaceholder')}</option>
            {candidates.map((m) => {
              const load = workload.get(m.userId);
              return (
                <option key={m.userId} value={m.userId}>
                  {t('production.chapterProduction.assigneeOption', {
                    name: m.fullName || m.email?.split('@')[0],
                    open: load?.open ?? 0,
                  })}
                  {load?.overdue
                    ? ` · ${t('production.chapterProduction.assigneeOverdue', { count: load.overdue })}`
                    : ''}
                </option>
              );
            })}
          </select>
        )}
      </div>
      <div className={cn(inline && 'w-40')}>
        <label
          htmlFor={dueId}
          className='mb-1 block text-xs text-studio-ink-subtle dark:text-stone-400'
        >
          {t('production.gridTab.dueDateLabel')}
        </label>
        <input
          id={dueId}
          type='date'
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className={inputClass}
          data-testid='task-assign-due'
        />
      </div>
      {isHandover && (
        <fieldset
          className={cn('flex flex-col gap-2', inline && 'w-full')}
          data-testid='task-assign-handover'
        >
          <p className='text-xs text-amber-700 dark:text-amber-400'>
            {t('pipeline.taskGridV3.handover.startedWarning', {
              count: assignable.filter((task) => handoverInfo(task).group === 'handover').length,
            })}
          </p>
          <label className='text-xs text-studio-ink-subtle dark:text-stone-400'>
            {t('pipeline.taskGridV3.handover.reasonLabel')}
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as HandoverReason | '')}
              className={cn(inputClass, 'mt-1')}
              data-testid='task-assign-reason'
            >
              <option value=''>{t('pipeline.taskGridV3.handover.reasonPlaceholder')}</option>
              {(['Absent', 'Slow', 'Quality', 'Other'] as const).map((r) => (
                <option key={r} value={r}>
                  {t(`pipeline.taskGridV3.handover.reason${r}`)}
                </option>
              ))}
            </select>
          </label>
          <label className='text-xs text-studio-ink-subtle dark:text-stone-400'>
            {t('pipeline.taskGridV3.handover.takeoverLabel')}
            <select
              value={takeover}
              onChange={(e) => setTakeover(e.target.value as HandoverTakeover)}
              className={cn(inputClass, 'mt-1')}
              data-testid='task-assign-takeover'
            >
              <option value='Continue'>{t('pipeline.taskGridV3.handover.takeoverContinue')}</option>
              <option value='Restart'>{t('pipeline.taskGridV3.handover.takeoverRestart')}</option>
            </select>
          </label>
          <label className='text-xs text-studio-ink-subtle dark:text-stone-400'>
            {t('pipeline.taskGridV3.handover.noteLabel')}
            <textarea
              rows={2}
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('pipeline.taskGridV3.handover.notePlaceholder')}
              className={cn(inputClass, 'mt-1 h-auto py-1.5')}
              data-testid='task-assign-note'
            />
          </label>
          {reason === 'Other' && !note.trim() && (
            <p className='text-xs text-rose-600 dark:text-rose-400'>
              {t('pipeline.taskGridV3.handover.noteRequired')}
            </p>
          )}
        </fieldset>
      )}
      {skippedLocked > 0 && (
        <p
          className='text-xs text-studio-ink-subtle dark:text-stone-400'
          data-testid='task-assign-skipped'
        >
          {t('production.gridTab.skippedLocked', { count: skippedLocked })}
        </p>
      )}
      <Button
        type='submit'
        variant='primary'
        leadingIcon={<UserPlus className='size-4' />}
        loading={isSaving}
        disabled={!selected || isSaving || assignable.length === 0 || handoverIncomplete}
        data-testid='task-assign-submit'
      >
        {t('production.gridTab.batchAssignBtn', { count: assignable.length })}
      </Button>
    </form>
  );
};
