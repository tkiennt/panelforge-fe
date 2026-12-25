import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/shared/ui';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { DueChip } from './TaskCard';
import type { BoardTask } from './taskBoardModel';
import { STATUS_TONES, useBoardFormat } from './useBoardFormat';

export interface TaskBoardListProps {
  tasks: BoardTask[];
  isLoading: boolean;
  now: number;
  showSeries: boolean;
  hideCrIfAllZero?: boolean;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
}

const th = 'px-3 py-2 text-left font-medium whitespace-nowrap first:pl-5 last:pr-5';
const td = 'px-3 py-2.5 align-middle first:pl-5 last:pr-5';

/** Đỏ là phải sửa, cam là đang chờ duyệt; còn lại trung tính. */
const statusDot = (status: string) =>
  STATUS_TONES[status] === 'danger'
    ? 'bg-studio-danger'
    : STATUS_TONES[status] === 'warning'
      ? 'bg-studio-accent'
      : 'bg-studio-line-control';

export const TaskBoardList: React.FC<TaskBoardListProps> = ({
  tasks,
  isLoading,
  now,
  showSeries,
  hideCrIfAllZero = false,
  onOpen,
}) => {
  const { t, cellLabel, statusLabel } = useBoardFormat();
  const { lang } = useTranslation();
  const showCrCol = !hideCrIfAllZero || tasks.some((task) => (task.openChangeRequests ?? 0) > 0);

  return (
    <div className='overflow-x-auto'>
      <table className='w-full min-w-[48rem] border-collapse text-sm' data-testid='task-board-list'>
        <caption className='sr-only'>{t('taskBoard.list.caption')}</caption>
        <thead className='border-b border-studio-line-soft text-xs text-studio-ink-muted'>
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
        <tbody className='divide-y divide-studio-line-soft'>
          {tasks.map((task) => (
            <tr key={task.taskId} className='hover:bg-studio-hover'>
              {showSeries && (
                <td className={cn(td, 'max-w-48')}>
                  <span className='flex min-w-0 items-center gap-1.5'>
                    <span
                      className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
                      aria-hidden='true'
                    />
                    <span className='truncate text-studio-ink-muted'>{task.seriesTitle}</span>
                  </span>
                </td>
              )}
              <td className={td}>
                <button
                  type='button'
                  data-testid={`task-row-${task.taskId}`}
                  onClick={(event) => onOpen(task, event.currentTarget)}
                  className='cursor-pointer text-left text-sm font-semibold text-studio-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent'
                >
                  {cellLabel(task)}
                </button>
              </td>
              <td className={td}>
                <span className='text-studio-ink-muted'>
                  {workStageLabel(task.stageName, lang)}
                </span>
              </td>
              <td className={cn(td, 'max-w-40 truncate text-studio-ink-muted')}>
                {task.assigneeName ?? (
                  <span className='text-xs text-studio-ink-subtle'>
                    {t('taskBoard.cell.unassigned')}
                  </span>
                )}
              </td>
              <td className={td}>
                <span className='inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-studio-ink'>
                  <span className={cn('size-2', statusDot(task.status))} aria-hidden='true' />
                  {statusLabel(task.status)}
                </span>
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
                    <span className='font-semibold text-studio-danger'>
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
