import React from 'react';
import { Clock, GitPullRequestArrow, Hourglass, RefreshCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { isDueSoon, type BoardTask } from './taskBoardModel';
import { StageBadge } from './StageBadge';
import { STATUS_TONES, useBoardFormat } from './useBoardFormat';

export interface TaskCardProps {
  task: BoardTask;
  now: number;
  showSeries: boolean;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
}

export const DueChip: React.FC<{ task: BoardTask; now: number }> = ({ task, now }) => {
  const { t, formatShort } = useBoardFormat();
  if (!task.dueDate) return null;
  const tone = task.isOverdue
    ? 'text-rose-700 dark:text-rose-300'
    : isDueSoon(task, now)
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-stone-500 dark:text-stone-400';
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 text-xs tabular-nums', tone)}>
      <Clock className='size-3.5' aria-hidden='true' />
      <span className='sr-only'>
        {task.isOverdue ? t('taskBoard.cell.overdue') : t('taskBoard.cell.due')}
      </span>
      {formatShort(task.dueDate)}
    </span>
  );
};

export const TaskCard: React.FC<TaskCardProps> = ({ task, now, showSeries, onOpen }) => {
  const { t, cellLabel, statusLabel } = useBoardFormat();
  const isWaiting =
    Boolean(task.awaitingStageName) && (task.status === 'Unassigned' || task.status === 'Assigned');

  return (
    <button
      type='button'
      data-testid={`task-card-${task.taskId}`}
      onClick={(event) => onOpen(task, event.currentTarget)}
      className='flex w-full flex-col gap-1.5 rounded-lg border border-stone-200/80 bg-white px-2.5 py-2 text-left shadow-xs transition-colors hover:border-orange-300 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500 dark:border-stone-700 dark:bg-stone-900'
    >
      <span className='flex min-w-0 items-center gap-1.5'>
        {showSeries && (
          <>
            <span
              className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
              aria-hidden='true'
            />
            <span className='sr-only'>{task.seriesTitle}</span>
          </>
        )}
        <span className='shrink-0 font-mono text-xs font-semibold text-stone-900 dark:text-stone-100'>
          {cellLabel(task)}
        </span>
        <Badge
          tone={STATUS_TONES[task.status] ?? 'neutral'}
          className='ml-auto'
          data-testid={`task-card-status-${task.taskId}`}
        >
          {statusLabel(task.status)}
        </Badge>
      </span>
      <span className='flex min-w-0 flex-wrap items-center gap-1'>
        <StageBadge stageName={task.stageName} kind={task.languageCode ? 'translate' : undefined} />
        {task.openChangeRequests > 0 && (
          <Badge tone='danger' icon={<GitPullRequestArrow className='size-3.5' />}>
            {t('taskBoard.cell.openCr', { count: task.openChangeRequests })}
          </Badge>
        )}
        {task.isInputOutdated && (
          <Badge tone='warning' icon={<RefreshCcw className='size-3.5' />}>
            {t('taskBoard.cell.outdated')}
          </Badge>
        )}
        {isWaiting && (
          <Badge tone='neutral' icon={<Hourglass className='size-3.5' />} className='max-w-full'>
            <span className='min-w-0 truncate'>
              {t('taskBoard.cell.awaiting', { stage: task.awaitingStageName ?? '' })}
            </span>
          </Badge>
        )}
      </span>
      <span className='flex min-w-0 items-center gap-1.5'>
        {task.assigneeName ? (
          <>
            <AvatarInitials
              id={task.assigneeUserId ?? task.assigneeName}
              name={task.assigneeName}
              size={18}
            />
            <span className='truncate text-xs text-stone-700 dark:text-stone-300'>
              {task.assigneeName}
            </span>
          </>
        ) : (
          <span className='text-xs text-stone-500 dark:text-stone-400'>
            {t('taskBoard.cell.unassigned')}
          </span>
        )}
        <span className='ml-auto'>
          <DueChip task={task} now={now} />
        </span>
      </span>
    </button>
  );
};
