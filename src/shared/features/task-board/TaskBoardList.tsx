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
  contributor?: boolean;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
}

const th = 'px-3 py-2 text-left font-medium whitespace-nowrap first:pl-5 last:pr-5';
const td = 'px-3 py-2.5 align-middle first:pl-5 last:pr-5';

/** Đỏ = cần sửa, cam = cần làm/đang làm, xám = chờ, mực = xong. */
const statusDot = (status: string, contributor = false) =>
  contributor
    ? status === 'ReworkRequired'
      ? 'bg-studio-danger'
      : status === 'Approved'
        ? 'bg-studio-ink'
        : status === 'Assigned' || status === 'InProgress'
          ? 'bg-studio-accent'
          : 'bg-studio-line-strong'
    : STATUS_TONES[status] === 'danger'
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
  contributor = false,
  onOpen,
}) => {
  const { t, cellLabel, statusLabel } = useBoardFormat();
  const { lang } = useTranslation();
  const showCrCol = !hideCrIfAllZero || tasks.some((task) => (task.openChangeRequests ?? 0) > 0);
  const showDueCol = !contributor || tasks.some((task) => Boolean(task.dueDate));
  const colCount = 4 + (showSeries ? 1 : 0) + (showDueCol ? 1 : 0) + (showCrCol ? 1 : 0);
  const dueLabel = (task: BoardTask) =>
    task.dueDate ? (
      <DueChip task={task} now={now} />
    ) : contributor ? null : (
      <span className='text-xs text-studio-ink-subtle'>{t('taskBoard.drawer.noDue')}</span>
    );

  return (
    <div
      className={cn(
        'min-w-0 md:overflow-x-auto',
        contributor && 'border border-studio-ink bg-studio-paper-pure',
      )}
    >
      <table
        className='w-full border-collapse text-sm md:min-w-[42rem]'
        data-testid='task-board-list'
      >
        <caption className='sr-only'>{t('taskBoard.list.caption')}</caption>
        <thead className='border-b border-studio-line-soft text-xs text-studio-ink-muted max-md:sr-only'>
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
            {showDueCol && (
              <th scope='col' className={th}>
                {t('taskBoard.list.due')}
              </th>
            )}
            {showCrCol && (
              <th scope='col' className={cn(th, 'text-right')}>
                {t('taskBoard.list.cr')}
              </th>
            )}
          </tr>
        </thead>
        <tbody className='divide-y divide-studio-line-soft max-md:block'>
          {tasks.map((task) => {
            const stageText = workStageLabel(task.stageName, lang);
            const mobileMeta = [showSeries && task.seriesTitle, stageText]
              .filter(Boolean)
              .join(' · ');
            return (
              <tr
                key={task.taskId}
                className='hover:bg-studio-hover max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-baseline max-md:gap-x-3 max-md:gap-y-1 max-md:px-4 max-md:py-3'
              >
                {showSeries && (
                  <td className={cn(td, 'max-w-48 max-md:hidden')}>
                    {contributor ? (
                      <span className='block truncate text-studio-ink-muted'>
                        {task.seriesTitle}
                      </span>
                    ) : (
                      <span className='flex min-w-0 items-center gap-1.5'>
                        <span
                          className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
                          aria-hidden='true'
                        />
                        <span className='truncate text-studio-ink-muted'>{task.seriesTitle}</span>
                      </span>
                    )}
                  </td>
                )}
                <td
                  className={cn(
                    td,
                    'max-md:col-start-1 max-md:row-start-1 max-md:min-w-0 max-md:p-0',
                  )}
                >
                  <button
                    type='button'
                    data-testid={`task-row-${task.taskId}`}
                    onClick={(event) => onOpen(task, event.currentTarget)}
                    className='cursor-pointer text-left text-sm font-semibold text-studio-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent max-md:inline-flex max-md:min-h-8 max-md:items-center max-md:break-words'
                  >
                    {cellLabel(task)}
                  </button>
                </td>
                <td className={cn(td, 'max-md:hidden')}>
                  <span className='text-studio-ink-muted'>{stageText}</span>
                </td>
                <td className={cn(td, 'max-w-40 truncate text-studio-ink-muted max-md:hidden')}>
                  {task.assigneeName ?? (
                    <span className='text-xs text-studio-ink-subtle'>
                      {t('taskBoard.cell.unassigned')}
                    </span>
                  )}
                </td>
                <td
                  className={cn(
                    td,
                    'max-md:col-start-2 max-md:row-start-1 max-md:justify-self-end max-md:p-0',
                  )}
                >
                  <span className='inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-studio-ink'>
                    <span
                      className={cn('size-2', statusDot(task.status, contributor))}
                      aria-hidden='true'
                    />
                    {statusLabel(task.status)}
                  </span>
                </td>
                {showDueCol && <td className={cn(td, 'max-md:hidden')}>{dueLabel(task)}</td>}
                {showCrCol && (
                  <td className={cn(td, 'text-right tabular-nums max-md:hidden')}>
                    {task.openChangeRequests > 0 ? (
                      <span className='font-semibold text-studio-danger'>
                        {task.openChangeRequests}
                      </span>
                    ) : (
                      <span className='text-studio-ink-subtle'>—</span>
                    )}
                  </td>
                )}
                <td className='col-span-2 row-start-2 p-0 text-xs text-studio-ink-muted md:hidden'>
                  <span className='inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5'>
                    <span>{mobileMeta}</span>
                    {task.dueDate && (
                      <>
                        <span aria-hidden='true'>·</span>
                        <DueChip task={task} now={now} />
                      </>
                    )}
                  </span>
                </td>
              </tr>
            );
          })}
          {isLoading &&
            Array.from({ length: 3 }, (_, i) => (
              <tr key={`skeleton-${i}`} aria-hidden='true' className='max-md:block'>
                <td colSpan={colCount} className={cn(td, 'max-md:block')}>
                  <Skeleton className='h-5 w-full' />
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
};
