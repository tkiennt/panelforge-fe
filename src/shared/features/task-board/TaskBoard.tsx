import React, { useCallback, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Columns3, Inbox, List, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Alert, Button, EmptyState, PageHeader } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { TaskBoardColumns } from './TaskBoardColumns';
import { TaskBoardFilters } from './TaskBoardFilters';
import { TaskBoardList } from './TaskBoardList';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import {
  applyFlags,
  applySelectFilters,
  BOARD_GROUPS,
  compareCell,
  groupTasks,
  hasActiveFilters,
  matchesFlag,
  QUICK_FLAGS,
  readBoardParams,
  sortByDue,
  uniqueOptions,
  type BoardGroup,
  type BoardLane,
  type BoardScope,
  type BoardTask,
  type QuickFlag,
  type SelectOption,
} from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';
import { useTaskBoardData } from './useTaskBoardData';

export interface TaskBoardProps {
  scope: BoardScope;
  /** Vai đã giải theo workspace/series; EDITOR chỉ xem và có lối vào duyệt trang. */
  viewerRole?: string | null;
}

const FILTER_KEYS = ['series', 'chapter', 'stage', 'assignee', 'flags', 'q'] as const;

export const TaskBoard: React.FC<TaskBoardProps> = ({ scope, viewerRole }) => {
  const { workspaceId = '', seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useBoardFormat();
  const [now] = useState(() => Date.now());
  const [showApproved, setShowApproved] = useState(false);
  const [collapsedLanes, setCollapsedLanes] = useState<ReadonlySet<string>>(() => new Set());
  const [openTask, setOpenTask] = useState<{ key: string; opener: HTMLElement } | null>(null);

  const lockedSeriesId = scope === 'series' ? seriesId : undefined;
  const { filters: rawFilters, view, group } = readBoardParams(searchParams, scope, lockedSeriesId);
  const data = useTaskBoardData(workspaceId, scope, lockedSeriesId);
  const isEditor = String(viewerRole ?? '').toUpperCase() === 'EDITOR';
  const showSeries = scope === 'studio';

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const toggleFlag = (flag: QuickFlag) => {
    const nextFlags = filters.flags.includes(flag)
      ? filters.flags.filter((f) => f !== flag)
      : [...filters.flags, flag];
    updateParams({ flags: QUICK_FLAGS.filter((f) => nextFlags.includes(f)).join(',') });
  };

  const clearFilters = () =>
    updateParams(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])));

  const seriesScoped = useMemo(
    () =>
      rawFilters.seriesId
        ? data.tasks.filter((task) => task.seriesId === rawFilters.seriesId)
        : data.tasks,
    [data.tasks, rawFilters.seriesId],
  );
  const seriesOptions = data.series.map((s) => ({ value: s.id, label: s.title }));
  const chapterOptions = useMemo(
    () =>
      uniqueOptions(
        seriesScoped,
        (task) => task.chapterId,
        (task) =>
          task.chapterTitle
            ? t('taskBoard.drawer.chapterTitled', {
                chapter: task.chapterNumber,
                title: task.chapterTitle,
              })
            : t('taskBoard.cell.chapter', { chapter: task.chapterNumber }),
        (a, b) => a.chapterNumber - b.chapterNumber,
      ),
    [seriesScoped, t],
  );
  const stageOptions = useMemo(
    () =>
      uniqueOptions(
        seriesScoped,
        (task) => task.stageName,
        (task) => task.stageName,
        (a, b) => a.stageOrder - b.stageOrder,
      ),
    [seriesScoped],
  );
  const assigneeOptions = useMemo(
    () =>
      uniqueOptions(
        seriesScoped,
        (task) => task.assigneeUserId,
        (task) => task.assigneeName ?? '',
        (a, b) => (a.assigneeName ?? '').localeCompare(b.assigneeName ?? ''),
      ),
    [seriesScoped],
  );

  /** Giá trị lọc không còn trong danh sách chọn bị bỏ qua, để ô chọn không hiện "Tất cả" khi vẫn đang lọc. */
  const filters = useMemo(() => {
    const valid = (value: string | null, options: SelectOption[]) =>
      value && (data.isLoading || options.some((o) => o.value === value)) ? value : null;
    const chapterAllowed = scope === 'series' || Boolean(rawFilters.seriesId);
    return {
      ...rawFilters,
      chapterId: chapterAllowed ? valid(rawFilters.chapterId, chapterOptions) : null,
      stage: valid(rawFilters.stage, stageOptions),
      assigneeId: valid(rawFilters.assigneeId, assigneeOptions),
    };
  }, [rawFilters, scope, data.isLoading, chapterOptions, stageOptions, assigneeOptions]);

  const selectFiltered = useMemo(
    () => applySelectFilters(data.tasks, filters),
    [data.tasks, filters],
  );
  const visible = useMemo(
    () => applyFlags(selectFiltered, filters.flags, now),
    [selectFiltered, filters.flags, now],
  );
  const shown = useMemo(
    () => (showApproved ? visible : visible.filter((task) => task.columnId !== 'approved')),
    [visible, showApproved],
  );
  const hiddenApproved = visible.length - shown.length;

  const flagCounts = useMemo(() => {
    if (data.isLoading) return null;
    return Object.fromEntries(
      QUICK_FLAGS.map((flag) => [
        flag,
        selectFiltered.filter((task) => matchesFlag(task, flag, now)).length,
      ]),
    ) as Record<QuickFlag, number>;
  }, [data.isLoading, selectFiltered, now]);

  const lanes = useMemo(
    () => (group === 'none' ? null : groupTasks([...shown].sort(compareCell), group)),
    [shown, group],
  );
  const boardTasks = useMemo(() => [...visible].sort(compareCell), [visible]);
  const listTasks = useMemo(() => sortByDue(shown), [shown]);

  const laneLabel = (lane: BoardLane): React.ReactNode => {
    const task = lane.task;
    switch (group) {
      case 'series':
        return (
          <span className='inline-flex items-center gap-1.5'>
            <span className={cn('size-2 rounded-full', task.seriesColorClass)} aria-hidden='true' />
            {task.seriesTitle}
          </span>
        );
      case 'chapter':
        return (
          <span className='inline-flex min-w-0 items-center gap-1.5'>
            {showSeries && (
              <>
                <span
                  className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
                  aria-hidden='true'
                />
                <span className='font-medium text-stone-600 dark:text-stone-400'>
                  {task.seriesTitle}
                </span>
              </>
            )}
            <span>{t('taskBoard.cell.chapter', { chapter: task.chapterNumber })}</span>
            {task.chapterTitle && (
              <span className='truncate font-medium text-stone-600 dark:text-stone-400'>
                · {task.chapterTitle}
              </span>
            )}
          </span>
        );
      case 'assignee':
        return task.assigneeName ? (
          <span className='inline-flex items-center gap-1.5'>
            <AvatarInitials
              id={task.assigneeUserId ?? task.assigneeName}
              name={task.assigneeName}
              size={18}
            />
            {task.assigneeName}
          </span>
        ) : (
          t('taskBoard.lane.unassigned')
        );
      case 'stage':
        return task.stageName;
      case 'none':
        return null;
    }
  };

  const toggleLane = (key: string) =>
    setCollapsedLanes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const taskKey = (task: BoardTask) => `${task.seriesId}:${task.taskId}`;
  const drawerTask = openTask
    ? (data.tasks.find((task) => taskKey(task) === openTask.key) ?? null)
    : null;
  const openDrawer = (task: BoardTask, opener: HTMLElement) =>
    setOpenTask({ key: taskKey(task), opener });
  const closeDrawer = () => {
    const opener = openTask?.opener;
    setOpenTask(null);
    if (opener?.isConnected) requestAnimationFrame(() => opener.focus());
  };
  if (openTask && !drawerTask && !data.isLoading) setOpenTask(null);

  const lockedSeries = scope === 'series' ? data.series[0] : undefined;
  const canClear = hasActiveFilters(filters, scope);
  const allForbidden = data.forbiddenCount > 0 && data.forbiddenCount === data.series.length;
  const noTasksAtAll = !data.isLoading && data.tasks.length === 0;
  const noMatches = !data.isLoading && data.tasks.length > 0 && shown.length === 0;

  return (
    <div
      className='flex min-w-0 flex-col gap-3.5 px-7 pt-5 pb-10 max-md:p-4'
      data-testid='task-board'
    >
      <PageHeader
        icon={<Columns3 className='size-5' />}
        eyebrow={lockedSeries?.title || undefined}
        title={t('taskBoard.title')}
        description={t('taskBoard.scopeNote')}
        actions={
          <div className='flex flex-wrap items-center gap-2'>
            {view === 'board' && (
              <label className='inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-400'>
                {t('taskBoard.group.label')}
                <select
                  data-testid='task-board-group'
                  value={group}
                  onChange={(event) => updateParams({ group: event.target.value })}
                  className='h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs text-stone-800 focus-visible:outline-2 focus-visible:outline-orange-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
                >
                  {BOARD_GROUPS.filter((g) => scope === 'studio' || g !== 'series').map(
                    (g: BoardGroup) => (
                      <option key={g} value={g}>
                        {t(`taskBoard.group.${g}`)}
                      </option>
                    ),
                  )}
                </select>
              </label>
            )}
            <SegTabs
              aria-label={t('taskBoard.view.aria')}
              value={view}
              onChange={(id) => updateParams({ view: id === 'list' ? 'list' : null })}
              items={[
                {
                  id: 'board',
                  label: t('taskBoard.view.board'),
                  icon: <Columns3 />,
                  testId: 'task-board-view-board',
                },
                {
                  id: 'list',
                  label: t('taskBoard.view.list'),
                  icon: <List />,
                  testId: 'task-board-view-list',
                },
              ]}
            />
          </div>
        }
      />

      {data.seriesListError ? (
        <Alert
          tone='danger'
          title={t('taskBoard.errors.seriesList')}
          action={
            <Button size='sm' onClick={data.seriesListError.retry}>
              {t('taskBoard.errors.retry')}
            </Button>
          }
        >
          {data.seriesListError.message}
        </Alert>
      ) : (
        <>
          <TaskBoardFilters
            scope={scope}
            filters={filters}
            seriesOptions={seriesOptions}
            chapterOptions={chapterOptions}
            stageOptions={stageOptions}
            assigneeOptions={assigneeOptions}
            flagCounts={flagCounts}
            canClear={canClear}
            onChange={(patch) =>
              updateParams(
                Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v || null])),
              )
            }
            onToggleFlag={toggleFlag}
            onClear={clearFilters}
          />

          {data.seriesErrors.map((error) => (
            <Alert
              key={error.series.id}
              tone='danger'
              title={
                error.series.title
                  ? t('taskBoard.errors.series', { series: error.series.title })
                  : t('taskBoard.errors.seriesUnnamed')
              }
              action={
                <Button size='sm' onClick={error.retry}>
                  {t('taskBoard.errors.retry')}
                </Button>
              }
            >
              {error.message}
            </Alert>
          ))}
          {data.forbiddenCount > 0 && (
            <p className='text-xs text-stone-500' data-testid='task-board-forbidden'>
              {t('taskBoard.errors.forbidden', { count: data.forbiddenCount })}
            </p>
          )}

          {noTasksAtAll && (data.seriesErrors.length > 0 || allForbidden) ? null : noTasksAtAll ? (
            <EmptyState
              icon={<Inbox />}
              title={t('taskBoard.empty.title')}
              description={t('taskBoard.empty.description')}
            />
          ) : noMatches ? (
            <EmptyState
              icon={<SearchX />}
              title={
                hiddenApproved > 0 && !canClear
                  ? t('taskBoard.empty.onlyApproved')
                  : t('taskBoard.empty.filteredTitle')
              }
              action={
                hiddenApproved > 0 || canClear ? (
                  <div className='flex flex-wrap justify-center gap-2'>
                    {hiddenApproved > 0 && (
                      <Button onClick={() => setShowApproved(true)}>
                        {t('taskBoard.empty.showApproved', { count: hiddenApproved })}
                      </Button>
                    )}
                    {canClear && (
                      <Button onClick={clearFilters}>{t('taskBoard.filters.clear')}</Button>
                    )}
                  </div>
                ) : undefined
              }
            />
          ) : view === 'list' ? (
            <div className='flex flex-col gap-2'>
              <div>
                <Button
                  size='sm'
                  variant='ghost'
                  aria-pressed={showApproved}
                  onClick={() => setShowApproved((v) => !v)}
                  data-testid='task-board-list-toggle-approved'
                >
                  {showApproved
                    ? t('taskBoard.columns.hideApproved')
                    : t('taskBoard.columns.showApproved')}
                </Button>
              </div>
              <TaskBoardList
                tasks={listTasks}
                isLoading={data.isLoading}
                now={now}
                showSeries={showSeries}
                onOpen={openDrawer}
              />
            </div>
          ) : (
            <TaskBoardColumns
              tasks={boardTasks}
              lanes={lanes}
              laneLabel={laneLabel}
              collapsedLanes={collapsedLanes}
              onToggleLane={toggleLane}
              showApproved={showApproved}
              onToggleApproved={() => setShowApproved((v) => !v)}
              isLoading={data.isLoading}
              now={now}
              showSeries={showSeries}
              onOpen={openDrawer}
            />
          )}
        </>
      )}

      <TaskDetailDrawer
        workspaceId={workspaceId}
        task={drawerTask}
        now={now}
        isEditor={isEditor}
        showSeries={showSeries}
        onClose={closeDrawer}
      />
    </div>
  );
};

export default TaskBoard;
