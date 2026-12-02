import React from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CountChip, Skeleton } from '@/shared/ui';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { TaskCard } from './TaskCard';
import {
  BOARD_COLUMNS,
  type BoardColumnId,
  type BoardLane,
  type BoardTask,
} from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';

export interface TaskBoardColumnsProps {
  tasks: BoardTask[];
  lanes: BoardLane[] | null;
  laneLabel: (lane: BoardLane) => React.ReactNode;
  collapsedLanes: ReadonlySet<string>;
  onToggleLane: (key: string) => void;
  showApproved: boolean;
  onToggleApproved: () => void;
  isLoading: boolean;
  now: number;
  showSeries: boolean;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
}

const gridClass = (showApproved: boolean) =>
  showApproved
    ? 'grid grid-cols-[repeat(6,minmax(14rem,1fr))] gap-2'
    : 'grid grid-cols-[repeat(5,minmax(14rem,1fr))_8rem] gap-2';

const SkeletonCards: React.FC<{ count: number }> = ({ count }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <Skeleton key={i} className='h-16 w-full rounded-lg' />
    ))}
  </>
);

/** Số việc theo trạng thái của một làn, để thấy tình hình chương khi làn đang thu gọn. */
const LaneStatusSummary: React.FC<{ tasks: BoardTask[] }> = ({ tasks }) => {
  const { t } = useBoardFormat();
  const parts = BOARD_COLUMNS.map((column) => ({
    column,
    count: tasks.filter((task) => task.columnId === column.id).length,
  })).filter((part) => part.count > 0);
  if (parts.length === 0) return null;
  return (
    <ul className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-400'>
      {parts.map(({ column, count }) => (
        <li key={column.id} className='inline-flex items-center gap-1'>
          <span
            className={cn('size-2 shrink-0 rounded-full', taskStatusTokens[column.tone].dot)}
            aria-hidden='true'
          />
          <span className='font-semibold tabular-nums text-stone-800 dark:text-stone-200'>
            {count}
          </span>
          {t(`taskBoard.columns.${column.id}`)}
        </li>
      ))}
    </ul>
  );
};

export const TaskBoardColumns: React.FC<TaskBoardColumnsProps> = ({
  tasks,
  lanes,
  laneLabel,
  collapsedLanes,
  onToggleLane,
  showApproved,
  onToggleApproved,
  isLoading,
  now,
  showSeries,
  onOpen,
}) => {
  const { t } = useBoardFormat();

  const byColumn = (list: BoardTask[], id: BoardColumnId) =>
    list.filter((task) => task.columnId === id);

  const renderCells = (list: BoardTask[], skeletonCount: number) => (
    <div className={gridClass(showApproved)}>
      {BOARD_COLUMNS.map((column) => {
        const cells = byColumn(list, column.id);
        const collapsed = column.id === 'approved' && !showApproved;
        return (
          <div
            key={column.id}
            className='flex min-h-16 flex-col gap-1.5 rounded-lg bg-stone-100/70 p-1.5 dark:bg-stone-800/50'
          >
            {collapsed ? null : (
              <>
                {cells.map((task) => (
                  <TaskCard
                    key={`${task.seriesId}-${task.taskId}`}
                    task={task}
                    now={now}
                    showSeries={showSeries}
                    onOpen={onOpen}
                  />
                ))}
                {isLoading && <SkeletonCards count={skeletonCount} />}
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className='overflow-x-auto pb-2' data-testid='task-board-columns'>
      <div className='flex min-w-max flex-col gap-4'>
        <div className={gridClass(showApproved)}>
          {BOARD_COLUMNS.map((column) => {
            const cells = byColumn(tasks, column.id);
            const overdue = cells.filter((task) => task.isOverdue).length;
            const token = taskStatusTokens[column.tone];
            const isApproved = column.id === 'approved';
            return (
              <div
                key={column.id}
                data-testid={`task-board-column-${column.id}`}
                className='flex min-w-0 flex-col gap-1 rounded-lg border border-stone-200/80 bg-white px-2.5 py-2 shadow-xs dark:border-stone-700 dark:bg-stone-900'
              >
                <div className='flex items-center gap-1.5'>
                  <span
                    className={cn('size-2 shrink-0 rounded-full', token.dot)}
                    aria-hidden='true'
                  />
                  <h3 className='truncate text-sm font-bold text-stone-900 dark:text-stone-100'>
                    {t(`taskBoard.columns.${column.id}`)}
                  </h3>
                  {isLoading ? (
                    <Skeleton className='h-4 w-6' />
                  ) : (
                    <CountChip data-testid={`task-board-count-${column.id}`}>
                      {cells.length}
                    </CountChip>
                  )}
                  {isApproved && (
                    <button
                      type='button'
                      aria-expanded={showApproved}
                      aria-label={
                        showApproved
                          ? t('taskBoard.columns.hideApproved')
                          : t('taskBoard.columns.showApproved')
                      }
                      title={
                        showApproved
                          ? t('taskBoard.columns.hideApproved')
                          : t('taskBoard.columns.showApproved')
                      }
                      data-testid='task-board-toggle-approved'
                      onClick={onToggleApproved}
                      className='ml-auto grid size-7 shrink-0 place-items-center rounded-md text-stone-600 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-orange-500 dark:text-stone-300 dark:hover:bg-stone-800'
                    >
                      {showApproved ? (
                        <EyeOff className='size-4' aria-hidden='true' />
                      ) : (
                        <Eye className='size-4' aria-hidden='true' />
                      )}
                    </button>
                  )}
                </div>
                {!isLoading && overdue > 0 && (
                  <span className='inline-flex items-center gap-1 text-xs text-rose-700 dark:text-rose-300'>
                    <span className='size-1.5 rounded-full bg-rose-500' aria-hidden='true' />
                    {t('taskBoard.columns.overdue', { count: overdue })}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {lanes === null
          ? renderCells(tasks, 3)
          : lanes.map((lane) => {
              const open = !collapsedLanes.has(lane.key);
              return (
                <section
                  key={lane.key}
                  data-testid={`task-board-lane-section-${lane.key || 'none'}`}
                  className='flex flex-col gap-2 rounded-xl border border-stone-200/80 bg-white p-2 shadow-xs dark:border-stone-700 dark:bg-stone-900'
                >
                  <div className='sticky left-2 flex w-fit max-w-[calc(100vw-4rem)] flex-wrap items-center gap-x-3 gap-y-1'>
                    <button
                      type='button'
                      aria-expanded={open}
                      onClick={() => onToggleLane(lane.key)}
                      data-testid={`task-board-lane-${lane.key || 'none'}`}
                      className='inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-sm font-bold text-stone-900 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-orange-500 dark:text-stone-100 dark:hover:bg-stone-800'
                    >
                      {open ? (
                        <ChevronDown className='size-4' aria-hidden='true' />
                      ) : (
                        <ChevronRight className='size-4' aria-hidden='true' />
                      )}
                      {laneLabel(lane)}
                      <CountChip>{lane.tasks.length}</CountChip>
                    </button>
                    <LaneStatusSummary tasks={lane.tasks} />
                  </div>
                  {open && renderCells(lane.tasks, 0)}
                </section>
              );
            })}
        {lanes !== null && isLoading && renderCells([], 2)}
      </div>
    </div>
  );
};
