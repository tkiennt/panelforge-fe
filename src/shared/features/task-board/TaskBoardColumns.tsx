import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CountChip, Skeleton } from '@/shared/ui';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { STAGE_KIND_DOTS } from './StageBadge';
import { TaskCard } from './TaskCard';
import {
  BIBLE_COLUMN,
  BOARD_COLUMNS,
  EXTRA_COLUMN,
  type BoardColumnId,
  type BoardLane,
  type BoardTask,
  isAssignable,
  isMine,
} from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';

export interface TaskBoardColumnsProps {
  chapterWork?: boolean;
  /** Bảng studio: cột trống gom thành một dòng chữ, cột nhiều việc rộng hơn và xếp thẻ nhiều hàng. */
  compact?: boolean;
  /** Giao diện gọn vuông cho cộng tác viên: ẩn cột trống, bỏ chấm màu, bỏ số 0. */
  contributor?: boolean;
  tasks: BoardTask[];
  lanes: BoardLane[] | null;
  laneLabel: (lane: BoardLane) => React.ReactNode;
  collapsedLanes: ReadonlySet<string>;
  onToggleLane: (key: string) => void;
  isLoading: boolean;
  now: number;
  showSeries: boolean;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
  /** Bảng vai sáng tác: thẻ của người xem có vạch cam để phân biệt khi xem việc mọi người. */
  viewerId?: string | null;
  /** Có thì cột công đoạn có ô chưa giao hiện nút giao cả cột (bảng nhúng trong tab Phân công). */
  /** Có thì bấm tên công đoạn để chọn/bỏ chọn mọi thẻ còn giao được trong cột. */
  onSelectColumn?: (tasks: BoardTask[]) => void;
  /** Có thì thẻ còn giao được hiện ô chọn; khoá theo `taskId`. */
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (task: BoardTask) => void;
  /** Nút thao tác cạnh tiêu đề cột (vd. giao việc dịch ở cột Translate của bảng Producer). */
  columnActions?: Partial<Record<BoardColumnId, React.ReactNode>>;
}

/**
 * Từ lg (1024px) các cột chia đều bề ngang nhưng không hẹp quá 8rem: khi danh sách chương mở ở
 * màn 1280 cột từng còn ~100px và badge bị cắt, nên thiếu chỗ thì trượt ngang. Màn hẹp hơn lg giữ
 * bề rộng tối thiểu 11rem.
 */
const gridClass = (columnCount: number) =>
  columnCount >= 9
    ? 'grid grid-cols-[repeat(9,minmax(11rem,1fr))] gap-1.5 lg:grid-cols-[repeat(9,minmax(8rem,1fr))]'
    : columnCount > BOARD_COLUMNS.length
      ? 'grid grid-cols-[repeat(8,minmax(11rem,1fr))] gap-1.5 lg:grid-cols-[repeat(8,minmax(8rem,1fr))]'
      : 'grid grid-cols-[repeat(7,minmax(11rem,1fr))] gap-1.5 lg:grid-cols-[repeat(7,minmax(8rem,1fr))]';

const columnDot = (id: BoardColumnId) =>
  id === 'review'
    ? taskStatusTokens.review.dot
    : id === 'chapterReview'
      ? taskStatusTokens.done.dot
      : STAGE_KIND_DOTS[id];

/** Các cột đã đại diện cho một công đoạn cụ thể nên không cần lặp lại StageBadge trên từng thẻ. */
const SINGLE_STAGE_COLUMNS: ReadonlySet<BoardColumnId> = new Set([
  'bible',
  'pencil',
  'ink',
  'color',
  'letter',
]);

/** Trạng thái hiển thị trong tóm tắt làn, theo thứ tự tiến độ. */
const SUMMARY_STATUSES: readonly { status: string; dotClass: string }[] = [
  { status: 'Unassigned', dotClass: taskStatusTokens.todo.dot },
  { status: 'Assigned', dotClass: 'bg-studio-ink-subtle' },
  { status: 'InProgress', dotClass: taskStatusTokens.doing.dot },
  { status: 'Submitted', dotClass: taskStatusTokens.review.dot },
  { status: 'UnderReview', dotClass: taskStatusTokens.review.dot },
  { status: 'ReworkRequired', dotClass: taskStatusTokens.fix.dot },
  { status: 'Approved', dotClass: taskStatusTokens.done.dot },
];

const SkeletonCards: React.FC<{ count: number; square?: boolean }> = ({ count, square }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <Skeleton key={i} className={cn('h-16 w-full', square ? 'rounded-none' : 'rounded-lg')} />
    ))}
  </>
);

/** Số việc theo trạng thái của một làn, để thấy tình hình chương khi làn đang thu gọn. */
const LaneStatusSummary: React.FC<{ tasks: BoardTask[]; contributor?: boolean }> = ({
  tasks,
  contributor = false,
}) => {
  const { statusLabel } = useBoardFormat();
  const contributorDot = (status: string) =>
    status === 'ReworkRequired'
      ? 'bg-studio-danger'
      : status === 'Approved'
        ? 'bg-studio-ink'
        : status === 'InProgress' || status === 'Assigned'
          ? 'bg-studio-accent'
          : 'bg-studio-line-strong';
  const parts = SUMMARY_STATUSES.map((entry) => ({
    ...entry,
    count: tasks.filter((task) => task.status === entry.status).length,
  })).filter((part) => part.count > 0);
  if (parts.length === 0) return null;
  return (
    <ul className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-studio-ink-muted'>
      {parts.map(({ status, dotClass, count }) => (
        <li key={status} className='inline-flex items-center gap-1'>
          <span
            className={cn(
              'size-2 shrink-0',
              contributor ? contributorDot(status) : cn('rounded-full', dotClass),
            )}
            aria-hidden='true'
          />
          <span className='font-semibold tabular-nums text-studio-ink'>{count}</span>
          {statusLabel(status)}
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
  isLoading,
  now,
  showSeries,
  onOpen,
  viewerId,
  onSelectColumn,
  selectedIds,
  onToggleSelect,
  columnActions,
  chapterWork,
  compact = false,
  contributor = false,
}) => {
  const { t } = useBoardFormat();

  const byColumn = (list: BoardTask[], id: BoardColumnId) =>
    list.filter((task) => task.columnId === id);
  const baseColumns: readonly BoardColumnId[] = tasks.some((task) => task.columnId === EXTRA_COLUMN)
    ? [...BOARD_COLUMNS.slice(0, -2), EXTRA_COLUMN, 'review', 'chapterReview']
    : BOARD_COLUMNS;
  const allColumns: readonly BoardColumnId[] = tasks.some((task) => task.columnId === BIBLE_COLUMN)
    ? [BIBLE_COLUMN, ...baseColumns]
    : baseColumns;

  const columns =
    (chapterWork || compact || contributor) && !isLoading
      ? allColumns.filter((id) => tasks.some((task) => task.columnId === id))
      : compact
        ? allColumns.slice(0, 3)
        : allColumns;
  const emptyColumns =
    compact && !contributor && !isLoading ? allColumns.filter((id) => !columns.includes(id)) : [];
  const layout =
    chapterWork || compact || contributor
      ? 'grid grid-flow-col auto-cols-[minmax(12.5rem,1fr)] gap-4'
      : gridClass(columns.length);
  /** Cột chia bề ngang theo số thẻ của làn đông nhất, tối đa gấp ba cột ít việc. */
  const columnWeight = (id: BoardColumnId) => {
    const most = Math.max(
      0,
      ...(lanes?.map((lane) => lane.tasks) ?? [tasks]).map((list) => byColumn(list, id).length),
    );
    return most > 6 ? 3 : most > 2 ? 2 : 1;
  };
  const layoutStyle = compact
    ? {
        gridTemplateColumns: columns
          .map((id) => `minmax(12.5rem, ${columnWeight(id)}fr)`)
          .join(' '),
      }
    : undefined;
  const renderCells = (list: BoardTask[], skeletonCount: number) => (
    <div className={layout} style={layoutStyle}>
      {columns.map((column) => {
        const cells = byColumn(list, column);
        return (
          <div
            key={column}
            className={
              compact
                ? 'grid min-w-0 grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] content-start gap-2'
                : 'flex min-h-16 min-w-0 flex-col gap-1.5 border-l border-studio-line-soft py-1 pl-1.5'
            }
          >
            {cells.map((task) => (
              <TaskCard
                chapterWork={chapterWork}
                compact={compact}
                contributor={contributor}
                key={`${task.seriesId}-${task.taskId}`}
                task={task}
                now={now}
                showSeries={showSeries}
                onOpen={onOpen}
                hideStage={SINGLE_STAGE_COLUMNS.has(column)}
                mine={viewerId ? isMine(task, viewerId) : undefined}
                onToggleSelect={onToggleSelect && isAssignable(task) ? onToggleSelect : undefined}
                selected={selectedIds?.has(task.taskId)}
              />
            ))}
            {isLoading && <SkeletonCards count={skeletonCount} square={contributor} />}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className='overflow-x-auto pb-2' data-testid='task-board-columns'>
      <div
        className={
          chapterWork
            ? 'flex min-w-0 flex-col gap-3 [&_button]:rounded-none [&_button]:shadow-none motion-reduce:[&_button]:transition-none [&_input]:accent-studio-ink'
            : compact
              ? 'flex min-w-0 flex-col gap-4'
              : 'flex min-w-max flex-col gap-4 lg:min-w-0'
        }
      >
        <div className={layout} style={layoutStyle}>
          {columns.map((column) => {
            const cells = byColumn(tasks, column);
            const overdue = cells.filter((task) => task.isOverdue).length;
            const selectable = onSelectColumn ? cells.filter(isAssignable) : [];
            const selectedCount = selectable.filter((task) => selectedIds?.has(task.taskId)).length;
            const columnName = t(`taskBoard.columns.${column}`);
            const pickable = !isLoading && selectable.length > 0;
            const boxClass = cn(
              'flex h-full w-full min-w-0 flex-col gap-1 border-b-2 px-2 py-1.5 text-left',
              selectedCount > 0 ? 'border-studio-accent-dark' : 'border-studio-line',
              pickable &&
                'cursor-pointer transition-[background-color,border-color,box-shadow] duration-300 hover:border-studio-accent-border hover:bg-studio-accent-soft/60 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent',
            );
            const header = (
              <>
                <span className='flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5'>
                  {!contributor && (
                    <span
                      className={cn('size-2 shrink-0 rounded-full', columnDot(column))}
                      aria-hidden='true'
                    />
                  )}
                  <span
                    className='line-clamp-2 min-w-0 text-sm leading-tight font-bold text-studio-ink'
                    title={columnName}
                  >
                    {columnName}
                  </span>
                  {isLoading ? (
                    <Skeleton className={cn('h-4 w-6', contributor && 'rounded-none')} />
                  ) : contributor ? (
                    cells.length > 0 && (
                      <span
                        className='text-xs font-semibold tabular-nums text-studio-ink-muted'
                        data-testid={`task-board-count-${column}`}
                      >
                        {cells.length}
                      </span>
                    )
                  ) : (
                    <CountChip data-testid={`task-board-count-${column}`}>{cells.length}</CountChip>
                  )}
                  {selectedCount > 0 && (
                    <span className='ml-auto text-xs font-semibold tabular-nums text-studio-accent-text'>
                      {t('taskBoard.selectedInColumn', {
                        count: selectedCount,
                        total: selectable.length,
                      })}
                    </span>
                  )}
                </span>
                {!isLoading && overdue > 0 && (
                  <span className='inline-flex items-center gap-1 text-xs text-studio-danger'>
                    <span
                      className={cn('size-1.5 bg-studio-danger', !contributor && 'rounded-full')}
                      aria-hidden='true'
                    />
                    {t('taskBoard.columns.overdue', { count: overdue })}
                  </span>
                )}
              </>
            );
            const action = columnActions?.[column];
            return (
              <div
                key={column}
                data-testid={`task-board-column-${column}`}
                className={cn('min-w-0', action && 'relative')}
              >
                {action && (
                  // Đặt ở đáy khung tiêu đề, không lồng trong nút chọn cột; cột hẹp nên không đặt cạnh tên.
                  <div className='absolute right-1.5 bottom-1.5 left-1.5 z-10 flex justify-end'>
                    {action}
                  </div>
                )}
                {pickable ? (
                  <button
                    type='button'
                    onClick={() => onSelectColumn?.(selectable)}
                    aria-pressed={selectedCount === selectable.length}
                    title={t('taskBoard.selectColumnTitle', {
                      stage: columnName,
                      count: selectable.length,
                    })}
                    data-testid={`task-board-select-${column}`}
                    className={cn(boxClass, action && 'pb-10')}
                  >
                    {header}
                  </button>
                ) : (
                  <div className={cn(boxClass, action && 'pb-10')}>{header}</div>
                )}
              </div>
            );
          })}
        </div>

        {lanes === null
          ? renderCells(tasks, 3)
          : lanes.map((lane, index) => {
              const open = !collapsedLanes.has(lane.key);
              return (
                <section
                  key={lane.key}
                  data-testid={`task-board-lane-section-${lane.key || 'none'}`}
                  className={cn(
                    'flex flex-col gap-2',
                    (!compact || index > 0) && 'border-t border-studio-line pt-3',
                  )}
                >
                  <div
                    className={cn(
                      'sticky flex w-fit max-w-[calc(100vw-4rem)] flex-wrap items-center gap-x-3 gap-y-1',
                      compact ? 'left-0' : 'left-2',
                    )}
                  >
                    <button
                      type='button'
                      aria-expanded={open}
                      onClick={() => onToggleLane(lane.key)}
                      data-testid={`task-board-lane-${lane.key || 'none'}`}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-1 py-0.5 text-sm font-bold text-studio-ink hover:bg-studio-hover focus-visible:outline-2 focus-visible:outline-studio-accent',
                        contributor ? 'min-h-9 rounded-none' : 'rounded-md',
                      )}
                    >
                      {open ? (
                        <ChevronDown className='size-4' aria-hidden='true' />
                      ) : (
                        <ChevronRight className='size-4' aria-hidden='true' />
                      )}
                      {laneLabel(lane)}
                      {contributor ? (
                        <span className='text-xs font-semibold tabular-nums text-studio-ink-muted'>
                          {lane.tasks.length}
                        </span>
                      ) : (
                        <CountChip>{lane.tasks.length}</CountChip>
                      )}
                    </button>
                    {/* Chỉ một làn thì số theo trạng thái đã có ở hàng lọc. */}
                    {(!compact || lanes.length > 1) && (
                      <LaneStatusSummary tasks={lane.tasks} contributor={contributor} />
                    )}
                  </div>
                  {open && renderCells(lane.tasks, 0)}
                </section>
              );
            })}
        {lanes !== null && isLoading && renderCells([], 2)}
        {emptyColumns.length > 0 && (
          <p className='text-xs text-studio-ink-muted' data-testid='task-board-empty-columns'>
            {t('taskBoard.emptyColumns', {
              columns: emptyColumns.map((id) => t(`taskBoard.columns.${id}`)).join(', '),
            })}
          </p>
        )}
      </div>
    </div>
  );
};
