import React from 'react';
import { Clock, GitPullRequestArrow, Hourglass, RefreshCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { isDueSoon, type BoardTask } from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';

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
  const { t, cellLabel } = useBoardFormat();
  const isWaiting =
    Boolean(task.awaitingStageName) &&
    (task.columnId === 'unassigned' || task.columnId === 'assigned');
  const hasFlags = task.openChangeRequests > 0 || task.isInputOutdated || isWaiting;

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
        <span className='ml-auto truncate rounded-full border border-stone-200 bg-stone-100 px-2 text-xs text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'>
          {task.stageName}
        </span>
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
      {hasFlags && (
        <span className='flex flex-wrap gap-1'>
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
              <span className='truncate'>
                {t('taskBoard.cell.awaiting', { stage: task.awaitingStageName ?? '' })}
              </span>
            </Badge>
          )}
        </span>
      )}
    </button>
  );
};
