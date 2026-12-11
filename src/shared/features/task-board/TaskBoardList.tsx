import React from 'react';
import { cn } from '@/lib/utils';
import { Badge, Skeleton } from '@/shared/ui';
import { DueChip } from './TaskCard';
import type { BoardTask } from './taskBoardModel';
import { StageBadge } from './StageBadge';
import { STATUS_TONES, useBoardFormat } from './useBoardFormat';

export interface TaskBoardListProps {
  tasks: BoardTask[];
  isLoading: boolean;
  now: number;
  showSeries: boolean;
  hideCrIfAllZero?: boolean;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
}

const th = 'px-3 py-2 text-left font-semibold whitespace-nowrap';
const td = 'px-3 py-2 align-middle';

export const TaskBoardList: React.FC<TaskBoardListProps> = ({
  tasks,
  isLoading,
  now,
  showSeries,
  hideCrIfAllZero = false,
  onOpen,
}) => {
  const { t, cellLabel, statusLabel } = useBoardFormat();
  const showCrCol =
    !hideCrIfAllZero || tasks.some((task) => (task.openChangeRequests ?? 0) > 0);

  return (
    <div className='overflow-x-auto rounded-xl border border-studio-line-card bg-studio-raised shadow-studio-1'>
      <table className='w-full min-w-[48rem] border-collapse text-sm' data-testid='task-board-list'>
        <caption className='sr-only'>{t('taskBoard.list.caption')}</caption>
        <thead className='border-b border-head-line bg-head-wash text-xs tracking-wide text-kraft-ink uppercase'>
          <tr>
            {showSeries && (
              <th scope='col' className={th}>
                {t('taskBoard.list.series')}
              </th>
            )}
            <th scope='col' className={th}>
              {t('taskBoard.list.cell')}
            </th>
            <th scope='col' className={th}>
              {t('taskBoard.list.stage')}
            </th>
            <th scope='col' className={th}>
              {t('taskBoard.list.assignee')}
            </th>
            <th scope='col' className={th}>
              {t('taskBoard.list.status')}
            </th>
            <th scope='col' className={th}>
              {t('taskBoard.list.due')}
            </th>
            {showCrCol && (
              <th scope='col' className={cn(th, 'text-right')}>
                {t('taskBoard.list.cr')}
              </th>
            )}
          </tr>
        </thead>
        <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
          {tasks.map((task) => (
            <tr key={task.taskId} className='hover:bg-studio-paper-warm dark:hover:bg-stone-800/60'>
              {showSeries && (
                <td className={cn(td, 'max-w-48')}>
                  <span className='flex min-w-0 items-center gap-1.5'>
                    <span
                      className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
                      aria-hidden='true'
                    />
                    <span className='truncate text-studio-ink-muted dark:text-stone-300'>
                      {task.seriesTitle}
                    </span>
                  </span>
                </td>
              )}
              <td className={td}>
                <button
                  type='button'
                  data-testid={`task-row-${task.taskId}`}
                  onClick={(event) => onOpen(task, event.currentTarget)}
                  className='font-mono text-xs font-semibold text-studio-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 dark:text-stone-100'
                >
                  {cellLabel(task)}
                </button>
              </td>
              <td className={td}>
                <StageBadge
                  stageName={task.stageName}
                  kind={task.bibleCell ? 'bible' : task.languageCode ? 'translate' : undefined}
                />
              </td>
              <td className={cn(td, 'max-w-40 truncate text-studio-ink-muted dark:text-stone-300')}>
                {task.assigneeName ?? (
                  <span className='text-xs text-studio-ink-subtle'>
                    {t('taskBoard.cell.unassigned')}
                  </span>
                )}
              </td>
              <td className={td}>
                <Badge tone={STATUS_TONES[task.status] ?? 'neutral'}>
                  {statusLabel(task.status)}
                </Badge>
              </td>
              <td className={td}>
                {task.dueDate ? (
                  <DueChip task={task} now={now} />
                ) : (
                  <span className='text-xs text-studio-ink-subtle'>
                    {t('taskBoard.drawer.noDue')}
                  </span>
                )}
              </td>
              {showCrCol && (
                <td className={cn(td, 'text-right tabular-nums')}>
                  {task.openChangeRequests > 0 ? (
                    <span className='font-semibold text-rose-700 dark:text-rose-300'>
                      {task.openChangeRequests}
                    </span>
                  ) : (
                    <span className='text-studio-ink-subtle'>0</span>
                  )}
                </td>
              )}
            </tr>
          ))}
          {isLoading &&
            Array.from({ length: 3 }, (_, i) => (
              <tr key={`skeleton-${i}`} aria-hidden='true'>
                <td colSpan={showSeries ? 7 : 6} className={td}>
                  <Skeleton className='h-5 w-full' />
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
};
