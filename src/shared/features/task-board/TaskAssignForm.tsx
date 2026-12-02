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
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import { taskGridQueryKey, workspaceMembersQueryKey } from './useChapterBoardTasks';

export interface TaskAssignFormProps {
  workspaceId: string;
  seriesId: string;
  grid: TaskGridDto;
  /** Ô sẽ giao; mọi ô phải thuộc `grid`. Ô đã duyệt hoặc đã huỷ bị bỏ qua. */
  tasks: StageTaskDto[];
  onAssigned?: () => void;
  /** Xếp ngang một hàng (thanh giao việc ở đáy màn hình). */
  inline?: boolean;
}

const inputClass =
  'h-9 w-full rounded-lg border border-stone-200 bg-white px-2 text-sm text-stone-900 focus-visible:outline-2 focus-visible:outline-orange-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100';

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

  const assignable = useMemo(
    () => tasks.filter((task) => task.status !== 'Approved' && task.status !== 'Cancelled'),
    [tasks],
  );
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
  const selected = defaultAssignee(
    picked,
    current,
    candidates.map((c) => c.userId),
  );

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
    const holders = startedHolders(plan.tasks);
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
          className='mb-1 block text-xs text-stone-500 dark:text-stone-400'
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
        <label htmlFor={dueId} className='mb-1 block text-xs text-stone-500 dark:text-stone-400'>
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
      <Button
        type='submit'
        variant='primary'
        leadingIcon={<UserPlus className='size-4' />}
        loading={isSaving}
        disabled={!selected || isSaving || assignable.length === 0}
        data-testid='task-assign-submit'
      >
        {t('production.gridTab.batchAssignBtn', { count: assignable.length })}
      </Button>
    </form>
  );
};
