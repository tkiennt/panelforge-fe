import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button, ChoiceInput, Pressable, Skeleton } from '@/shared/ui';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { StageBadge } from './StageBadge';
import { useBoardFormat } from './useBoardFormat';
import {
  chapterWorkGroups,
  chapterWorkRows,
  isAssignable,
  STATUS_LANE_TONE,
  statusLaneOf,
  type BoardTask,
} from './taskBoardModel';

interface Props {
  tasks: BoardTask[];
  group: 'need' | 'stage' | 'assignee';
  isLoading: boolean;
  selectedIds: ReadonlySet<string>;
  onToggle?: (tasks: BoardTask[]) => void;
  onAssign: (tasks: BoardTask[]) => void;
  onOpen: (task: BoardTask, opener: HTMLElement) => void;
}

export const ChapterWorkList: React.FC<Props> = ({
  tasks,
  group,
  isLoading,
  selectedIds,
  onToggle,
  onAssign,
  onOpen,
}) => {
  const { t, cellLabel, statusLabel, formatShort } = useBoardFormat();
  const { lang } = useTranslation();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (key: string, open: boolean) => setExpanded((prev) => ({ ...prev, [key]: !open }));
  if (isLoading)
    return (
      <div aria-busy='true' className='space-y-2'>
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className='h-15 rounded-none' />
        ))}
      </div>
    );
  const stage = (task: BoardTask) =>
    task.languageCode
      ? t('taskBoard.chapterWork.translation', { language: task.languageCode.toUpperCase() })
      : workStageLabel(task.stageName, lang);
  const person = (task: BoardTask) =>
    task.assigneeUserId
      ? task.assigneeName || t('taskBoard.chapterWork.unknown')
      : t('taskBoard.lane.unassigned');
  const pageLabel = (row: BoardTask[]) =>
    t(row.length === 1 ? 'taskBoard.chapterWork.page' : 'taskBoard.chapterWork.pages', {
      range: formatPageRanges(
        row.map((task) => task.pageNumber ?? NaN),
        '',
      ),
    });
  const checkbox = (row: BoardTask[], label: string) => {
    if (!onToggle || !isAssignable(row[0])) return null;
    const count = row.filter((task) => selectedIds.has(task.taskId)).length;
    return (
      <ChoiceInput
        type='checkbox'
        aria-label={t('taskBoard.selection.toggle', { cell: label, stage: stage(row[0]) })}
        checked={count === row.length}
        ref={(node) => {
          if (node) node.indeterminate = count > 0 && count < row.length;
        }}
        onChange={() => onToggle(row)}
        data-testid={row.length === 1 ? 'task-card-select-' + row[0].taskId : undefined}
        className='size-4.5 accent-studio-ink'
      />
    );
  };
  const renderRow = (row: BoardTask[]) => {
    const task = row[0];
    const many = row.length > 1;
    const key = 'row:' + task.taskId;
    const open = expanded[key] ?? false;
    const label = task.bibleCell
      ? cellLabel(task)
      : task.pageNumber == null
        ? t('taskBoard.drawer.wholeChapter')
        : pageLabel(row);
    const cr = row.reduce((sum, item) => sum + item.openChangeRequests, 0);
    const outdated = task.gridTask?.isInputOutdated || task.isInputOutdated;
    const status =
      task.bibleCell?.kind === 'GateBlock'
        ? t('taskBoard.bible.gateBlock', { count: task.bibleCell.blockerCount ?? 0 })
        : statusLabel(task.status);
    return (
      <li key={key} className='border-b border-studio-line-soft'>
        <div className='grid min-h-15 grid-cols-[22px_minmax(0,1fr)] items-center gap-2.5 px-1.5 py-2 hover:bg-studio-hover @2xl:grid-cols-[28px_minmax(0,1fr)]'>
          <span className='flex self-start @2xl:self-center'>{checkbox(row, label)}</span>
          <Pressable
            type='button'
            data-testid={'task-card-' + task.taskId}
            aria-expanded={many ? open : undefined}
            onClick={(event) => (many ? toggle(key, open) : onOpen(task, event.currentTarget))}
            className='focus-ring grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_20px] items-center gap-x-3 gap-y-0.5 text-left text-control text-studio-ink-muted [overflow-wrap:anywhere] @2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_20px]'
          >
            <span className='min-w-0'>
              <strong className='block text-sm text-studio-ink'>{label}</strong>
              <span className='flex flex-wrap items-center gap-1 text-xs'>
                <StageBadge
                  variant='inline'
                  stageName={
                    task.columnId === 'chapterReview' && task.pageNumber == null
                      ? t('taskBoard.columns.chapterReview')
                      : task.languageCode
                        ? stage(task)
                        : task.stageName
                  }
                  className='[&>span:first-child]:hidden [&>span:last-child]:whitespace-normal'
                />
                {many && ' · ' + t('taskBoard.chapterWork.pageCount', { count: row.length })}
              </span>
            </span>
            <span className='col-start-1 @2xl:col-start-2'>{person(task)}</span>
            <span className='col-start-1 @2xl:col-start-3'>
              <span
                aria-hidden='true'
                className={cn(
                  'mr-1.5 inline-block size-2',
                  // Việc chờ chính Producer: màu cam như nút Giao việc.
                  task.status === 'Unassigned'
                    ? 'bg-studio-accent'
                    : taskStatusTokens[STATUS_LANE_TONE[statusLaneOf(task)]].dot,
                )}
              />
              <span
                className={cn(
                  statusLaneOf(task) === 'fix' && 'font-semibold text-studio-danger',
                  task.status === 'Unassigned' && 'font-semibold text-studio-warning',
                )}
              >
                {status}
              </span>
              {(task.reworkRound ?? 0) > 0 &&
                ' · ' + t('taskBoard.cell.reworkRound', { count: task.reworkRound })}
              {cr > 0 && (
                <span className='block text-studio-danger'>
                  {t('taskBoard.cell.openCr', { count: cr })}
                </span>
              )}
              {task.reworkDueDate && (
                <span className='block'>
                  {t('taskBoard.cell.reworkDue', { date: formatShort(task.reworkDueDate) })}
                </span>
              )}
              {task.dueDate && (
                <span className={cn('block', task.isOverdue && 'font-semibold text-studio-danger')}>
                  {t(task.isOverdue ? 'taskBoard.cell.overdue' : 'taskBoard.cell.due')}{' '}
                  {formatShort(task.dueDate)}
                </span>
              )}
              {task.awaitingStageName && (
                <span className='block'>
                  {t('taskBoard.cell.awaiting', {
                    stage: workStageLabel(task.awaitingStageName, lang),
                  })}
                </span>
              )}
              {outdated ? (
                <span className='block'>{t('taskBoard.cell.outdated')}</span>
              ) : (
                !task.assigneeUserId &&
                !task.gridTask && (
                  <span className='block'>{t('taskBoard.chapterWork.unavailable')}</span>
                )
              )}
            </span>
            <ChevronRight
              aria-hidden='true'
              className={cn(
                'col-start-2 row-start-1 size-4 @2xl:col-start-4',
                many && open && 'rotate-90',
              )}
            />
          </Pressable>
        </div>
        {many && open && (
          <div className='flex flex-wrap gap-2 pb-2 pl-9'>
            {row.map((item) => (
              <span
                className='inline-flex items-center gap-1.5 border border-studio-line px-2'
                key={item.taskId}
              >
                {checkbox([item], pageLabel([item]))}
                <Pressable
                  type='button'
                  onClick={(e) => onOpen(item, e.currentTarget)}
                  className='focus-ring min-h-9 cursor-pointer text-xs hover:underline'
                >
                  {pageLabel([item])}
                </Pressable>
              </span>
            ))}
          </div>
        )}
      </li>
    );
  };
  return (
    <div className='@container min-w-0 space-y-3.5'>
      {chapterWorkGroups(tasks, group).map(({ key, task, tasks: items }) => {
        const open = expanded[key] ?? key !== 'done';
        const label =
          key === 'done' || group === 'need'
            ? t('taskBoard.chapterWork.' + key)
            : group === 'stage'
              ? stage(task)
              : person(task);
        return (
          <section key={key} data-testid={'chapter-work-' + key}>
            <div className='flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-studio-line py-1'>
              <h3 className='min-w-0'>
                <Pressable
                  type='button'
                  aria-expanded={open}
                  onClick={() => toggle(key, open)}
                  className='focus-ring flex max-w-full min-h-9 cursor-pointer items-center gap-2.5 text-left text-lg font-bold text-studio-ink [overflow-wrap:anywhere]'
                >
                  <ChevronRight
                    aria-hidden='true'
                    className={cn('size-4 shrink-0', open && 'rotate-90')}
                  />
                  {label}
                  <span
                    className={cn(
                      'text-control font-semibold tabular-nums',
                      key === 'assign' ? 'text-studio-accent-text' : 'text-studio-ink-muted',
                    )}
                  >
                    {items.length}
                  </span>
                </Pressable>
              </h3>
              {key === 'assign' && onToggle && (
                <Button
                  size='sm'
                  variant={selectedIds.size ? 'secondary' : 'primary'}
                  onClick={() => onAssign(items)}
                >
                  {t('taskBoard.drawer.assignTitle')}
                </Button>
              )}
            </div>
            {open && <ul>{chapterWorkRows(items).map(renderRow)}</ul>}
          </section>
        );
      })}
    </div>
  );
};
