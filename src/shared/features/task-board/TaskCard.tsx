import React from 'react';
import { Clock, GitPullRequestArrow, Hourglass, RefreshCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import '@/styles/modules/lucian/lucian-178.css';
import '@/styles/modules/lucian/lucian-433.css';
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
  /** Có thì thẻ có ô chọn để giao nhiều việc một lần. */
  onToggleSelect?: (task: BoardTask) => void;
  selected?: boolean;
  /** Việc của người xem (bảng vai sáng tác): vạch cam bên trái và nhãn cho trình đọc màn hình. */
  mine?: boolean;
}

export const DueChip: React.FC<{ task: BoardTask; now: number }> = ({ task, now }) => {
  const { t, formatShort } = useBoardFormat();
  if (!task.dueDate) return null;
  const tone = task.isOverdue
    ? 'text-rose-700 dark:text-rose-300'
    : isDueSoon(task, now)
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-studio-ink-subtle dark:text-stone-400';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 text-xs whitespace-nowrap tabular-nums',
        tone,
      )}
    >
      <Clock className='size-3.5' aria-hidden='true' />
      <span className='sr-only'>
        {task.isOverdue ? t('taskBoard.cell.overdue') : t('taskBoard.cell.due')}
      </span>
      {formatShort(task.dueDate)}
    </span>
  );
};

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  now,
  showSeries,
  onOpen,
  onToggleSelect,
  selected = false,
  mine = false,
}) => {
  const { t, cellLabel, statusLabel, formatShort } = useBoardFormat();
  const isWaiting =
    Boolean(task.awaitingStageName) && (task.status === 'Unassigned' || task.status === 'Assigned');
  // TASK-44.4: thẻ Bible ghi loại việc thay cho trạng thái lưới, kèm số mục chặn Gate 1.
  const bibleStatus = task.bibleCell
    ? task.bibleCell.kind === 'GateBlock'
      ? t('taskBoard.bible.gateBlock', { count: task.bibleCell.blockerCount ?? 0 })
      : task.bibleCell.kind === 'ArtistDesign' && task.status === 'ReworkRequired'
        ? t('taskBoard.bible.rework')
        : t(`myTodos.bible.kind.${task.bibleCell.kind}`)
    : null;

  const card = (
    <button
      type='button'
      data-testid={`task-card-${task.taskId}`}
      onClick={(event) => onOpen(task, event.currentTarget)}
      className={cn(
        'flex w-full min-w-0 flex-col gap-1 rounded-lg border border-studio-line-soft/80 bg-studio-paper-pure px-2 py-1.5 text-left shadow-xs transition-colors hover:border-studio-accent-border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500 dark:border-stone-700 dark:bg-stone-900',
        onToggleSelect && 'pl-8',
        mine && 'border-l-[3px] border-l-orange-500 dark:border-l-orange-400',
        selected &&
          'border-orange-400 bg-studio-accent-soft/60 shadow-md ring-1 ring-orange-400 dark:bg-orange-950/30',
      )}
    >
      <span className='flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1'>
        {showSeries && (
          <>
            <span
              className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
              aria-hidden='true'
            />
            <span className='sr-only'>{task.seriesTitle}</span>
          </>
        )}
        <span className='shrink-0 font-mono text-xs font-semibold text-studio-ink dark:text-stone-100'>
          {cellLabel(task)}
        </span>
        {mine && <span className='sr-only'>{t('taskBoard.cell.mine')}</span>}
        <Badge
          tone={STATUS_TONES[task.status] ?? 'neutral'}
          className='ml-auto max-w-full px-1.5 whitespace-normal'
          title={bibleStatus ?? statusLabel(task.status)}
          data-testid={`task-card-status-${task.taskId}`}
        >
          <span className='min-w-0'>{bibleStatus ?? statusLabel(task.status)}</span>
        </Badge>
      </span>
      <span className='flex min-w-0 flex-wrap items-center gap-1'>
        <StageBadge
          stageName={task.stageName}
          kind={task.bibleCell ? 'bible' : task.languageCode ? 'translate' : undefined}
          className='px-1.5'
        />
        {(task.openChangeRequests > 0 || (task.reworkRound ?? 0) > 0) &&
          task.status !== 'Approved' && (
            <Badge
              tone='danger'
              icon={<GitPullRequestArrow className='size-3.5' />}
              className='max-w-full rounded-md px-1.5 whitespace-normal'
              data-testid={`task-card-rework-${task.taskId}`}
            >
              {[
                (task.reworkRound ?? 0) > 0 &&
                  t('taskBoard.cell.reworkRound', { count: task.reworkRound }),
                task.openChangeRequests > 0 &&
                  t('taskBoard.cell.openCr', { count: task.openChangeRequests }),
                task.reworkDueDate &&
                  t('taskBoard.cell.reworkDue', { date: formatShort(task.reworkDueDate) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Badge>
          )}
        {task.isInputOutdated && (
          <Badge
            tone='warning'
            icon={<RefreshCcw className='size-3.5' />}
            className='max-w-full rounded-md px-1.5 whitespace-normal'
          >
            {t('taskBoard.cell.outdated')}
          </Badge>
        )}
        {isWaiting && (
          // Cột hẹp: chỉ hiện đồng hồ cát + tên công đoạn đang chờ; câu đầy đủ ở title và cho trình đọc màn hình.
          <Badge
            tone='neutral'
            icon={<Hourglass className='size-3.5' />}
            className='max-w-full px-1.5'
            title={t('taskBoard.cell.awaiting', { stage: task.awaitingStageName ?? '' })}
          >
            <span className='min-w-0 truncate' aria-hidden='true'>
              {task.awaitingStageName}
            </span>
            <span className='sr-only'>
              {t('taskBoard.cell.awaiting', { stage: task.awaitingStageName ?? '' })}
            </span>
          </Badge>
        )}
      </span>
      {/* Người làm và hạn tự xuống dòng khi cột hẹp, để tên không bị cắt cụt và hạn không gãy chữ. */}
      <span className='flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5'>
        <span className='flex min-w-0 flex-[1_1_5rem] items-center gap-1.5'>
          {task.assigneeName ? (
            <>
              <AvatarInitials
                id={task.assigneeUserId ?? task.assigneeName}
                name={task.assigneeName}
                size={18}
              />
              <span
                className='line-clamp-2 min-w-0 text-xs leading-tight break-words text-studio-ink-muted dark:text-stone-300'
                title={task.assigneeName}
              >
                {task.assigneeName}
              </span>
            </>
          ) : (
            <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
              {t('taskBoard.cell.unassigned')}
            </span>
          )}
        </span>
        <span className='ml-auto'>
          <DueChip task={task} now={now} />
        </span>
      </span>
    </button>
  );

  if (!onToggleSelect) return card;
  return (
    <div className='u178-item relative' data-selected={selected}>
      {card}
      <span className='absolute top-2.5 left-2.5 grid size-[18px]'>
        <input
          type='checkbox'
          checked={selected}
          onChange={() => onToggleSelect(task)}
          aria-label={t('taskBoard.selection.toggle', {
            cell: cellLabel(task),
            stage: task.stageName,
          })}
          data-testid={`task-card-select-${task.taskId}`}
          className='u433-in peer'
        />
        <span className='u433-cb' aria-hidden='true'>
          <svg viewBox='0 0 12 12'>
            <path d='M2.2 6.3 4.9 9 9.8 3.2' />
          </svg>
        </span>
      </span>
    </div>
  );
};
