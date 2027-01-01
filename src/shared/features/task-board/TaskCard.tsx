import React from 'react';
import { Clock, GitPullRequestArrow, Hourglass, RefreshCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { Badge, Tooltip } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { isDueSoon, type BoardTask } from './taskBoardModel';
import { StageBadge } from './StageBadge';
import { isDefaultBibleStage, useBoardFormat } from './useBoardFormat';

const STATUS_DOT_TEXT: Record<string, { dot: string; text: string }> = {
  Unassigned: { dot: taskStatusTokens.todo.dot, text: taskStatusTokens.todo.text },
  Assigned: {
    dot: 'bg-studio-ink-subtle',
    text: 'text-studio-ink-muted',
  },
  InProgress: { dot: taskStatusTokens.doing.dot, text: taskStatusTokens.doing.text },
  Submitted: { dot: taskStatusTokens.review.dot, text: taskStatusTokens.review.text },
  UnderReview: { dot: taskStatusTokens.review.dot, text: taskStatusTokens.review.text },
  ReworkRequired: { dot: taskStatusTokens.fix.dot, text: taskStatusTokens.fix.text },
  Approved: { dot: taskStatusTokens.done.dot, text: taskStatusTokens.done.text },
  Cancelled: { dot: taskStatusTokens.todo.dot, text: taskStatusTokens.todo.text },
};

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
  /** Ẩn badge công đoạn khi thẻ nằm trong cột đã phân theo đúng công đoạn đó. */
  hideStage?: boolean;
  chapterWork?: boolean;
  /** Thẻ hai dòng: tên việc, rồi trạng thái · người làm · hạn. */
  compact?: boolean;
  /** Thẻ vuông đơn sắc cho cộng tác viên, một dòng trạng thái chữ. */
  contributor?: boolean;
}

export const DueChip: React.FC<{ task: BoardTask; now: number }> = ({ task, now }) => {
  const { t, formatShort, formatDayMonth } = useBoardFormat();
  if (!task.dueDate) return null;
  const tone = task.isOverdue
    ? 'text-studio-danger'
    : isDueSoon(task, now)
      ? 'text-studio-warning'
      : 'text-studio-ink-subtle';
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
      <time dateTime={task.dueDate} title={formatShort(task.dueDate)}>
        {formatDayMonth(task.dueDate)}
      </time>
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
  hideStage = false,
  chapterWork,
  compact = false,
  contributor = false,
}) => {
  const { t, cellLabel, statusLabel, formatDayMonth } = useBoardFormat();
  const { lang } = useTranslation();
  const awaitingStage = workStageLabel(task.awaitingStageName ?? '', lang);
  const isWaiting =
    Boolean(task.awaitingStageName) && (task.status === 'Unassigned' || task.status === 'Assigned');
  const hasRework =
    (task.openChangeRequests > 0 || (task.reworkRound ?? 0) > 0) && task.status !== 'Approved';
  // Thẻ gọn ghi công đoạn ngay sau tên việc nên không cần thêm dòng.
  const showStageBadge = !hideStage && !compact;
  const stageText =
    task.columnId === 'translate' && task.languageCode
      ? task.languageCode.toUpperCase()
      : workStageLabel(task.stageName, lang);
  const upstreamDelayDays = task.upstreamDelayDays ?? task.gridTask?.upstreamDelayDays ?? 0;
  const upstreamTooltip =
    upstreamDelayDays > 0
      ? task.awaitingStageName
        ? t('taskBoard.cell.upstreamLateTooltip', {
            stage: awaitingStage,
            count: upstreamDelayDays,
          })
        : t('taskBoard.cell.upstreamLateTooltipNoStage', { count: upstreamDelayDays })
      : '';
  const showMetaRow =
    showStageBadge || hasRework || task.isInputOutdated || isWaiting || upstreamDelayDays > 0;
  const statusStyle = STATUS_DOT_TEXT[task.status] ?? STATUS_DOT_TEXT.Unassigned;
  const contributorStatusDot =
    task.status === 'ReworkRequired'
      ? 'bg-studio-danger'
      : task.status === 'Approved'
        ? 'bg-studio-ink'
        : task.status === 'Assigned' || task.status === 'InProgress'
          ? 'bg-studio-accent'
          : 'bg-studio-line-strong';
  const contributorStatusText =
    task.status === 'ReworkRequired'
      ? 'text-studio-danger'
      : task.status === 'Approved'
        ? 'text-studio-ink'
        : 'text-studio-ink-muted';
  // TASK-44.4: thẻ Bible ghi loại việc thay cho trạng thái lưới, kèm số mục chặn Gate 1.
  const bibleStatus = task.bibleCell
    ? task.bibleCell.kind === 'GateBlock'
      ? t('taskBoard.bible.gateBlock', { count: task.bibleCell.blockerCount ?? 0 })
      : task.bibleCell.kind === 'ArtistDesign' && task.status === 'ReworkRequired'
        ? t('taskBoard.bible.rework')
        : t(`myTodos.bible.kind.${task.bibleCell.kind}`)
    : null;
  const resolvedStatus = bibleStatus ?? statusLabel(task.status);
  // "Đã giao" là trạng thái thường gặp nhất: ở thẻ Producer cũ chỉ giữ chấm màu.
  const plainStatus = !compact && !contributor && !bibleStatus && task.status === 'Assigned';

  const status = (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap',
        contributor ? contributorStatusText : statusStyle.text,
      )}
      title={resolvedStatus}
      data-testid={`task-card-status-${task.taskId}`}
    >
      <span
        className={cn(
          'shrink-0',
          contributor
            ? cn('size-2', contributorStatusDot)
            : cn('size-1.5 rounded-full', statusStyle.dot),
        )}
        aria-hidden='true'
      />
      <span className={plainStatus ? 'sr-only' : undefined}>{resolvedStatus}</span>
    </span>
  );
  const bible = task.bibleCell?.kind === 'GateBlock' ? undefined : task.bibleCell;

  const card = (
    <button
      type='button'
      data-testid={`task-card-${task.taskId}`}
      onClick={(event) => onOpen(task, event.currentTarget)}
      className={cn(
        contributor
          ? 'flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-none border border-studio-line bg-studio-paper-pure px-2.5 py-2 text-left transition-colors hover:border-studio-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-studio-accent'
          : 'flex w-full min-w-0 flex-col gap-1.5 rounded-lg border border-studio-line-card bg-studio-raised px-2 py-1.5 text-left transition-colors hover:border-studio-accent-border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-studio-accent',
        onToggleSelect && 'pl-8',
        mine &&
          (contributor
            ? 'border-l-2 border-l-studio-accent'
            : 'border-l-[3px] border-l-studio-accent-dark bg-studio-turn/35'),
        selected &&
          (contributor
            ? 'border-studio-ink bg-studio-hover'
            : 'border-studio-accent-border bg-studio-accent-soft/60 ring-1 ring-studio-accent'),
      )}
    >
      <span className='flex min-w-0 flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5'>
        <span className='flex min-w-0 items-center gap-1.5'>
          {showSeries && (
            <>
              {!contributor && (
                <span
                  className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
                  aria-hidden='true'
                />
              )}
              <span className='sr-only'>{task.seriesTitle}</span>
            </>
          )}
          {compact ? (
            <span className='min-w-0 text-control leading-snug font-semibold break-words text-studio-ink'>
              {bible ? bible.entryName : cellLabel(task)}
              {(bible ? !isDefaultBibleStage(bible.stageName) : !hideStage) && (
                <span className='font-normal text-studio-ink-muted'>
                  {' · '}
                  {bible ? bible.stageName : stageText}
                </span>
              )}
            </span>
          ) : (
            <span
              className={cn(
                'min-w-0 text-xs font-semibold break-words text-studio-ink',
                !contributor && 'font-mono',
              )}
            >
              {cellLabel(task)}
            </span>
          )}
        </span>
        {mine && <span className='sr-only'>{t('taskBoard.cell.mine')}</span>}
        {!compact && !contributor && status}
      </span>
      {contributor && (
        <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs'>
          {status}
          {showStageBadge && <span className='text-studio-ink-muted'>{stageText}</span>}
          {hasRework && (task.reworkRound ?? 0) > 0 && (
            <span
              className='font-medium text-studio-danger'
              data-testid={`task-card-rework-${task.taskId}`}
            >
              {t('taskBoard.cell.reworkRound', { count: task.reworkRound })}
            </span>
          )}
        </span>
      )}
      {chapterWork && !task.assigneeUserId && !task.gridTask && !task.isInputOutdated && (
        <span className='text-xs text-studio-ink-muted'>
          {t('taskBoard.chapterWork.unavailable')}
        </span>
      )}
      {!contributor && showMetaRow && (
        <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
          {showStageBadge && (
            <StageBadge
              // Cột Dịch đã nói công đoạn, thẻ chỉ cần ngôn ngữ đích.
              stageName={
                task.columnId === 'translate' && task.languageCode
                  ? task.languageCode.toUpperCase()
                  : task.stageName
              }
              kind={task.bibleCell ? 'bible' : task.languageCode ? 'translate' : undefined}
              variant='inline'
            />
          )}
          {hasRework && (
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
                  t('taskBoard.cell.reworkDue', { date: formatDayMonth(task.reworkDueDate) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Badge>
          )}
          {task.isInputOutdated && (
            <span className='inline-flex max-w-full items-center gap-1 text-xs font-medium text-studio-warning'>
              <RefreshCcw className='size-3 shrink-0' aria-hidden='true' />
              <span className='truncate'>{t('taskBoard.cell.outdated')}</span>
            </span>
          )}
          {isWaiting && (
            // Cột hẹp: chỉ hiện đồng hồ cát + tên công đoạn đang chờ; câu đầy đủ ở title và cho trình đọc màn hình.
            <span
              className='inline-flex max-w-full items-center gap-1 text-xs text-studio-ink-muted'
              title={t('taskBoard.cell.awaiting', { stage: awaitingStage })}
            >
              <Hourglass className='size-3 shrink-0' aria-hidden='true' />
              <span className='min-w-0 truncate' aria-hidden='true'>
                {awaitingStage}
              </span>
              <span className='sr-only'>
                {t('taskBoard.cell.awaiting', { stage: awaitingStage })}
              </span>
            </span>
          )}
          {upstreamDelayDays > 0 && (
            <Tooltip content={upstreamTooltip}>
              <Badge
                tone='warning'
                icon={<Clock className='size-3.5' />}
                data-testid={`task-card-upstream-late-${task.taskId}`}
              >
                {t('taskBoard.cell.upstreamLate')}
              </Badge>
            </Tooltip>
          )}
        </span>
      )}
      {/* Người làm và hạn chung một hàng khi đủ chỗ; cột hẹp thì hạn xuống dòng để tên không bị cắt còn một chữ. */}
      <span className='flex min-w-0 flex-wrap items-center justify-between gap-x-1.5 gap-y-1'>
        {compact && status}
        <span className='flex min-w-0 items-center gap-1.5'>
          {task.assigneeName ? (
            <>
              <AvatarInitials
                id={task.assigneeUserId ?? task.assigneeName}
                name={task.assigneeName}
                size={16}
              />
              <span
                // Thẻ của mình đã có vạch cam và ảnh đại diện, không lặp tên.
                className={cn(
                  'truncate text-xs leading-tight text-studio-ink-muted',
                  mine && 'sr-only',
                )}
                title={task.assigneeName}
              >
                {task.assigneeName}
              </span>
            </>
          ) : compact && !bibleStatus && task.status === 'Unassigned' ? null : (
            <span className='truncate text-xs text-studio-ink-subtle'>
              {t('taskBoard.cell.unassigned')}
            </span>
          )}
        </span>
        <DueChip task={task} now={now} />
      </span>
    </button>
  );

  if (!onToggleSelect) return card;
  return (
    <div className='relative'>
      {card}
      <input
        type='checkbox'
        checked={selected}
        onChange={() => onToggleSelect(task)}
        aria-label={t('taskBoard.selection.toggle', {
          cell: cellLabel(task),
          stage: task.stageName,
        })}
        data-testid={`task-card-select-${task.taskId}`}
        className='absolute top-2.5 left-2.5 m-0 size-4 cursor-pointer accent-studio-accent-dark before:absolute before:-inset-3.5 before:content-[""] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent'
      />
    </div>
  );
};
