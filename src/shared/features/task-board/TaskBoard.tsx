import React, { useCallback, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Columns3, Inbox, List, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Alert, Button, EmptyState, PageHeader } from '@/shared/ui';
import { AssignPopover } from './AssignPopover';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { TaskAssignForm } from './TaskAssignForm';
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
  isAssignable,
  matchesFlag,
  QUICK_FLAGS,
  readBoardParams,
  sortByDue,
  uniqueOptions,
  type BoardColumnId,
  type BoardGroup,
  type BoardLane,
  type BoardScope,
  type BoardTask,
  type QuickFlag,
  type SelectOption,
} from './taskBoardModel';
import { useBoardFormat } from './useBoardFormat';
import { useTaskBoardData } from './useTaskBoardData';
import {
  mergeChapterTasks,
  useChapterBoardTasks,
  type LockedChapter,
} from './useChapterBoardTasks';

export interface TaskBoardProps {
  scope: BoardScope;
  /** Vai đã giải theo workspace/series; EDITOR chỉ xem và có lối vào duyệt trang. */
  viewerRole?: string | null;
  /**
   * Nhúng trong tab Phân công của một chương: khoá theo chương này, bỏ tiêu đề trang, ẩn lọc
   * chương/công đoạn. Tham số `chapter`, `stage` trên URL thuộc màn chương nên bảng không đọc.
   * Bảng nhúng lấy đủ ô của chương từ lưới công đoạn (cả việc chưa giao) và cho giao việc.
   */
  lockedChapter?: LockedChapter;
}

/** Bảng nhúng dùng tiêu đề mục gọn thay cho tiêu đề trang. */
const BoardHeader: React.FC<React.ComponentProps<typeof PageHeader> & { embedded: boolean }> = ({
  embedded,
  ...props
}) =>
  embedded ? (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
      <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100'>{props.title}</h3>
      <div className='text-xs text-stone-500 dark:text-stone-400'>{props.description}</div>
      <div className='ml-auto'>{props.actions}</div>
    </div>
  ) : (
    <PageHeader {...props} />
  );

const FILTER_KEYS = ['series', 'chapter', 'stage', 'assignee', 'flags', 'q'] as const;

export const TaskBoard: React.FC<TaskBoardProps> = ({ scope, viewerRole, lockedChapter }) => {
  const { workspaceId = '', seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useBoardFormat();
  const [now] = useState(() => Date.now());
  const [collapsedLanes, setCollapsedLanes] = useState<ReadonlySet<string>>(() => new Set());
  const [openTask, setOpenTask] = useState<{ key: string; opener: HTMLElement } | null>(null);
  /** Panel giao cả công đoạn, mở cạnh nút đầu cột. */
  const [columnTarget, setColumnTarget] = useState<{
    title: string;
    tasks: BoardTask[];
    anchor: HTMLElement;
  } | null>(null);
  /** Thẻ đã tích; panel giao việc mở cạnh thẻ vừa tích. */
  const [selection, setSelection] = useState<{
    chapterId?: string;
    ids: ReadonlySet<string>;
    anchor?: HTMLElement;
  }>(() => ({ ids: new Set() }));

  const lockedSeriesId = scope === 'series' ? seriesId : undefined;
  const lockedChapterId = lockedChapter?.id;
  const embedded = Boolean(lockedChapterId);
  const params = useMemo(
    () => readBoardParams(searchParams, scope, lockedSeriesId),
    [searchParams, scope, lockedSeriesId],
  );
  const { view } = params;
  const group = embedded && !searchParams.get('group') ? 'none' : params.group;
  const rawFilters = useMemo(
    () =>
      lockedChapterId
        ? { ...params.filters, chapterId: lockedChapterId, stage: null }
        : params.filters,
    [params.filters, lockedChapterId],
  );
  const seriesData = useTaskBoardData(workspaceId, scope, lockedSeriesId);
  const chapterData = useChapterBoardTasks(workspaceId, lockedChapter, seriesData.series[0], now);
  const data = useMemo(() => {
    if (!lockedChapterId) return seriesData;
    return {
      ...seriesData,
      tasks: chapterData.tasks
        ? mergeChapterTasks(seriesData.tasks, chapterData.tasks, lockedChapterId)
        : [],
      isLoading: seriesData.isLoading || chapterData.isLoading,
      seriesErrors:
        chapterData.error && seriesData.series[0]
          ? [
              ...seriesData.seriesErrors,
              {
                series: seriesData.series[0],
                message: chapterData.error.message,
                retry: () => void chapterData.refetch(),
              },
            ]
          : seriesData.seriesErrors,
    };
  }, [seriesData, chapterData, lockedChapterId]);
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
    updateParams(
      Object.fromEntries(
        FILTER_KEYS.filter((key) => !embedded || (key !== 'chapter' && key !== 'stage')).map(
          (key) => [key, null],
        ),
      ),
    );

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
      chapterId: embedded
        ? rawFilters.chapterId
        : chapterAllowed
          ? valid(rawFilters.chapterId, chapterOptions)
          : null,
      stage: valid(rawFilters.stage, stageOptions),
      assigneeId: valid(rawFilters.assigneeId, assigneeOptions),
    };
  }, [rawFilters, embedded, scope, data.isLoading, chapterOptions, stageOptions, assigneeOptions]);

  const selectFiltered = useMemo(
    () => applySelectFilters(data.tasks, filters),
    [data.tasks, filters],
  );
  const visible = useMemo(
    () => applyFlags(selectFiltered, filters.flags, now),
    [selectFiltered, filters.flags, now],
  );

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
    () => (group === 'none' ? null : groupTasks([...visible].sort(compareCell), group)),
    [visible, group],
  );
  const boardTasks = useMemo(() => [...visible].sort(compareCell), [visible]);
  const listTasks = useMemo(() => sortByDue(visible), [visible]);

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

  const canSelect = embedded && !isEditor && Boolean(chapterData.grid);
  const selectedTasks = useMemo(
    () =>
      canSelect && selection.chapterId === lockedChapterId
        ? data.tasks.filter((task) => selection.ids.has(task.taskId) && isAssignable(task))
        : [],
    [canSelect, selection, lockedChapterId, data.tasks],
  );
  const toggleSelect = (task: BoardTask, anchor: HTMLElement) => {
    setColumnTarget(null);
    setSelection((prev) => {
      const ids = new Set(prev.chapterId === lockedChapterId ? prev.ids : []);
      const adding = !ids.has(task.taskId);
      if (adding) ids.add(task.taskId);
      else ids.delete(task.taskId);
      return { chapterId: lockedChapterId, ids, anchor: adding ? anchor : prev.anchor };
    });
  };
  const clearSelection = () => setSelection({ ids: new Set() });
  const assignPanel = columnTarget
    ? columnTarget
    : selectedTasks.length > 0 && selection.anchor
      ? { title: t('taskBoard.drawer.assignTitle'), tasks: selectedTasks, anchor: selection.anchor }
      : null;
  const closeAssignPanel = () => {
    setColumnTarget(null);
    clearSelection();
  };
  const assignTitle = (column: BoardColumnId) =>
    `${t('taskBoard.assignColumn')} · ${t(`taskBoard.columns.${column}`)}`;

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
  const canClear = hasActiveFilters(embedded ? { ...filters, chapterId: null } : filters, scope);
  const allForbidden = data.forbiddenCount > 0 && data.forbiddenCount === data.series.length;
  const noTasksAtAll = !data.isLoading && data.tasks.length === 0;
  const noMatches = !data.isLoading && data.tasks.length > 0 && visible.length === 0;

  return (
    <div
      className={cn('flex min-w-0 flex-col gap-3.5', !embedded && 'px-7 pt-5 pb-10 max-md:p-4')}
      data-testid='task-board'
    >
      <BoardHeader
        embedded={embedded}
        icon={<Columns3 className='size-5' />}
        eyebrow={lockedSeries?.title || undefined}
        title={t('taskBoard.title')}
        description={
          selectedTasks.length > 0 ? (
            <span
              className='inline-flex flex-wrap items-center gap-x-2'
              data-testid='task-board-selection-bar'
            >
              <span className='font-semibold text-stone-800 dark:text-stone-200'>
                {t('taskBoard.selection.count', { count: selectedTasks.length })}
              </span>
              <span>·</span>
              <button
                type='button'
                onClick={clearSelection}
                className='cursor-pointer underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-orange-500'
              >
                {t('taskBoard.selection.clear')}
              </button>
            </span>
          ) : embedded ? (
            t('taskBoard.chapterNote')
          ) : (
            t('taskBoard.scopeNote')
          )
        }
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
            hideChapterAndStage={embedded}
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
              title={t('taskBoard.empty.filteredTitle')}
              action={
                canClear ? (
                  <Button onClick={clearFilters}>{t('taskBoard.filters.clear')}</Button>
                ) : undefined
              }
            />
          ) : view === 'list' ? (
            <TaskBoardList
              tasks={listTasks}
              isLoading={data.isLoading}
              now={now}
              showSeries={showSeries}
              onOpen={openDrawer}
            />
          ) : (
            <TaskBoardColumns
              tasks={boardTasks}
              lanes={lanes}
              laneLabel={laneLabel}
              collapsedLanes={collapsedLanes}
              onToggleLane={toggleLane}
              isLoading={data.isLoading}
              now={now}
              showSeries={showSeries}
              onOpen={openDrawer}
              onAssignColumn={
                canSelect
                  ? (column, tasks, anchor) => {
                      clearSelection();
                      setColumnTarget({ title: assignTitle(column), tasks, anchor });
                    }
                  : undefined
              }
              selectedIds={
                canSelect ? new Set(selectedTasks.map((task) => task.taskId)) : undefined
              }
              onToggleSelect={canSelect ? toggleSelect : undefined}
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
        grid={embedded && !isEditor ? chapterData.grid : null}
        onClose={closeDrawer}
      />
      {chapterData.grid && assignPanel && assignPanel.anchor.isConnected && (
        <AssignPopover
          anchor={assignPanel.anchor}
          title={assignPanel.title}
          description={[
            [...new Set(assignPanel.tasks.map((task) => task.stageName))].join(', '),
            formatPageRanges(assignPanel.tasks.map((task) => task.pageNumber ?? Number.NaN)),
          ]
            .filter(Boolean)
            .join(' · ')}
          closeLabel={t('taskBoard.drawer.close')}
          onClose={closeAssignPanel}
        >
          <TaskAssignForm
            workspaceId={workspaceId}
            seriesId={assignPanel.tasks[0].seriesId}
            grid={chapterData.grid}
            tasks={assignPanel.tasks.flatMap((task) => (task.gridTask ? [task.gridTask] : []))}
            onAssigned={closeAssignPanel}
          />
        </AssignPopover>
      )}
    </div>
  );
};

export default TaskBoard;
