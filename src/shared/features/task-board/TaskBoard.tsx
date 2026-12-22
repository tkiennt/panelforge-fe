import React, { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Columns3, Inbox, List, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { Alert, Button, EmptyState, PageHeader, Select } from '@/shared/ui';
import { AssignBar } from './AssignBar';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { TaskAssignForm } from './TaskAssignForm';
import { AvatarInitials } from '@/shared/ui/dashboard/AvatarInitials';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { TaskBoardColumns } from './TaskBoardColumns';
import { TaskBoardFilters } from './TaskBoardFilters';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import { TaskBoardList } from './TaskBoardList';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import {
  applyFlags,
  applySelectFilters,
  applyStatusLanes,
  boardGroupsFor,
  compareCell,
  CREATOR_FLAGS,
  STATUS_LANE_TONE,
  STATUS_LANES,
  statusLaneOf,
  groupTasks,
  hasActiveFilters,
  matchesFlag,
  QUICK_FLAGS,
  readBoardParams,
  selectedVisibleTasks,
  sortByDue,
  uniqueOptions,
  type BoardColumnId,
  type BoardGroup,
  type BoardLane,
  type BoardScope,
  type BoardTask,
  type QuickFlag,
  type SelectOption,
  type StatusLane,
  type WhoFilter,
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
  /** Người xem; bảng vai sáng tác dùng để lọc "việc của tôi" và chọn hành động trong drawer. */
  currentUserId?: string | null;
  /** Chỉ bảng Producer nhúng truyền vào; vai sáng tác không có thao tác giao việc. */
  columnActions?: Partial<Record<BoardColumnId, React.ReactNode>>;
  /** Nút thêm ở đầu bảng, trước chọn nhóm và kiểu xem. */
  headerActions?: React.ReactNode;
  /** Hiện nhãn nhóm "Điều phối Studio" trên tiêu đề (bảng studio của Producer). */
  eyebrow?: boolean;
}

/**
 * Vai sáng tác xem bảng việc theo làn trạng thái, lọc việc của mình hay người khác; không giao việc.
 * Artist, Letterer và thành viên thường mặc định thấy việc của mình; Editor, Writer thấy mọi việc của series.
 */
const CREATOR_DEFAULT_WHO: Record<string, WhoFilter> = {
  ARTIST: 'me',
  LETTERER: 'me',
  MEMBER: 'me',
  EDITOR: 'all',
  WRITER: 'all',
};

/** Bảng nhúng dùng tiêu đề mục gọn thay cho tiêu đề trang. */
const BoardHeader: React.FC<React.ComponentProps<typeof PageHeader> & { embedded: boolean }> = ({
  embedded,
  ...props
}) =>
  embedded ? (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
      <h3 className='text-sm font-bold text-studio-ink dark:text-stone-100'>{props.title}</h3>
      <div className='text-xs text-studio-ink-subtle dark:text-stone-400'>{props.description}</div>
      <div className='ml-auto'>{props.actions}</div>
    </div>
  ) : (
    <PageHeader {...props} />
  );

const ME_ASSIGNEE = 'me';
const FILTER_KEYS = ['series', 'chapter', 'stage', 'assignee', 'flags', 'q', 'who', 'st'] as const;

export const TaskBoard: React.FC<TaskBoardProps> = ({
  scope,
  viewerRole,
  lockedChapter,
  currentUserId,
  columnActions,
  headerActions,
  eyebrow = false,
}) => {
  const { workspaceId = '', seriesId } = useParams<{ workspaceId: string; seriesId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useBoardFormat();
  const { lang } = useTranslation();
  const [now] = useState(() => Date.now());
  const role = String(viewerRole ?? '').toUpperCase();
  const creatorWho = lockedChapter ? undefined : CREATOR_DEFAULT_WHO[role];
  const creatorMode = Boolean(creatorWho);
  /** Làn Hoàn thành dài và ít khi cần mở, nên thu gọn sẵn. */
  const [collapsedLanes, setCollapsedLanes] = useState<ReadonlySet<string>>(
    () => new Set(creatorMode ? ['done'] : []),
  );
  const [openTask, setOpenTask] = useState<{ key: string; opener: HTMLElement } | null>(null);
  /** Thẻ đã tích (từng thẻ hoặc cả cột công đoạn); có thẻ thì hiện thanh giao việc ở đáy. */
  const [selection, setSelection] = useState<{
    chapterId?: string;
    ids: ReadonlySet<string>;
  }>(() => ({ ids: new Set() }));

  const lockedSeriesId = scope === 'series' ? seriesId : undefined;
  const lockedChapterId = lockedChapter?.id;
  const embedded = Boolean(lockedChapterId);
  const params = useMemo(
    () =>
      readBoardParams(
        searchParams,
        scope,
        lockedSeriesId,
        creatorWho ? { defaultWho: creatorWho } : undefined,
      ),
    [searchParams, scope, lockedSeriesId, creatorWho],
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
  const seriesData = useTaskBoardData(workspaceId, scope, lockedSeriesId, {
    creator: creatorMode,
  });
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
  const isEditor = role === 'EDITOR';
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
    const order = creatorMode ? CREATOR_FLAGS : QUICK_FLAGS;
    updateParams({ flags: order.filter((f) => nextFlags.includes(f)).join(',') });
  };

  const toggleStatus = (lane: StatusLane) => {
    const next = filters.statuses.includes(lane)
      ? filters.statuses.filter((l) => l !== lane)
      : [...filters.statuses, lane];
    updateParams({ st: STATUS_LANES.filter((l) => next.includes(l)).join(',') });
  };
  /** Chọn "của tôi" thì bỏ người làm cụ thể; ngược lại chọn một người thì xem mọi việc của họ. */
  const setWho = (who: WhoFilter) =>
    updateParams({
      who: who === creatorWho ? null : who,
      ...(who === 'me' ? { assignee: null } : {}),
    });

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
        (task) => workStageLabel(task.stageName, lang),
        (a, b) => a.stageOrder - b.stageOrder,
      ),
    [seriesScoped, lang],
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
      // `?assignee=me`: URL không mang id của chính người xem (TASK-63).
      assigneeId: valid(
        rawFilters.assigneeId === ME_ASSIGNEE ? (currentUserId ?? null) : rawFilters.assigneeId,
        assigneeOptions,
      ),
    };
  }, [
    rawFilters,
    embedded,
    scope,
    data.isLoading,
    chapterOptions,
    stageOptions,
    assigneeOptions,
    currentUserId,
  ]);

  const selectFiltered = useMemo(
    () => applySelectFilters(data.tasks, filters, currentUserId),
    [data.tasks, filters, currentUserId],
  );
  const statusFiltered = useMemo(
    () => applyStatusLanes(selectFiltered, filters.statuses),
    [selectFiltered, filters.statuses],
  );
  const visible = useMemo(
    () => applyFlags(statusFiltered, filters.flags, now),
    [statusFiltered, filters.flags, now],
  );

  const shownFlags = creatorMode ? CREATOR_FLAGS : QUICK_FLAGS;
  const flagCounts = useMemo(() => {
    if (data.isLoading) return null;
    return Object.fromEntries(
      shownFlags.map((flag) => [
        flag,
        statusFiltered.filter((task) => matchesFlag(task, flag, now)).length,
      ]),
    ) as Record<QuickFlag, number>;
  }, [data.isLoading, statusFiltered, now, shownFlags]);
  /** Số việc mỗi làn sau các bộ lọc khác (người, chương, cờ), để biết bật làn nào sẽ thấy gì. */
  const statusCounts = useMemo(() => {
    if (data.isLoading) return null;
    const flagged = applyFlags(selectFiltered, filters.flags, now);
    return Object.fromEntries(
      STATUS_LANES.map((lane) => [
        lane,
        flagged.filter((task) => statusLaneOf(task) === lane).length,
      ]),
    ) as Record<StatusLane, number>;
  }, [data.isLoading, selectFiltered, filters.flags, now]);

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
                <span className='font-medium text-studio-ink-muted dark:text-stone-400'>
                  {task.seriesTitle}
                </span>
              </>
            )}
            <span>{t('taskBoard.cell.chapter', { chapter: task.chapterNumber })}</span>
            {task.chapterTitle && (
              <span className='truncate font-medium text-studio-ink-muted dark:text-stone-400'>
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
        return workStageLabel(task.stageName, lang);
      case 'status': {
        const lane = statusLaneOf(task);
        return (
          <span className='inline-flex items-center gap-1.5'>
            <span
              className={cn('size-2 rounded-full', taskStatusTokens[STATUS_LANE_TONE[lane]].dot)}
              aria-hidden='true'
            />
            {t(`taskBoard.lanes.${lane}`)}
          </span>
        );
      }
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

  // Chọn nhiều ô để giao việc chỉ dành cho Producer; Editor và vai sáng tác chỉ xem bảng nhúng.
  const canSelect = embedded && !(role in CREATOR_DEFAULT_WHO) && Boolean(chapterData.grid);
  const selectedTasks = useMemo(
    () =>
      canSelect && selection.chapterId === lockedChapterId
        ? selectedVisibleTasks(visible, selection.ids)
        : [],
    [canSelect, selection, lockedChapterId, visible],
  );
  /** Bật/tắt một nhóm thẻ: chọn hết nếu còn thẻ chưa chọn, bỏ hết nếu đã chọn đủ. */
  const toggleMany = (tasks: BoardTask[]) =>
    setSelection((prev) => {
      const ids = new Set(prev.chapterId === lockedChapterId ? prev.ids : []);
      const allSelected = tasks.every((task) => ids.has(task.taskId));
      for (const task of tasks) {
        if (allSelected) ids.delete(task.taskId);
        else ids.add(task.taskId);
      }
      return { chapterId: lockedChapterId, ids };
    });
  const clearSelection = () => setSelection({ ids: new Set() });
  const selectedIds = useMemo(
    () => new Set(selectedTasks.map((task) => task.taskId)),
    [selectedTasks],
  );

  const taskKey = (task: BoardTask) => `${task.seriesId}:${task.taskId}`;
  const drawerTask = openTask
    ? (data.tasks.find((task) => taskKey(task) === openTask.key) ?? null)
    : null;
  // Thẻ Bible không có ngăn chi tiết: mở thẳng mục Bible hoặc tab Tiền sản xuất của chương.
  const openDrawer = (task: BoardTask, opener: HTMLElement) => {
    if (task.href) {
      navigate(task.href);
      return;
    }
    setOpenTask({ key: taskKey(task), opener });
  };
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
      className={cn(
        'flex min-w-0 flex-col gap-3.5',
        !embedded && 'px-7 pt-5 pb-10 max-md:p-4',
        selectedTasks.length > 0 && 'pb-28',
      )}
      data-testid='task-board'
    >
      <BoardHeader
        embedded={embedded}
        eyebrow={lockedSeries?.title || (eyebrow ? t('chapterBoard.eyebrow') : undefined)}
        title={eyebrow ? t('chapterBoard.title') : t('taskBoard.title')}
        description={
          embedded
            ? t('taskBoard.chapterNote')
            : creatorMode
              ? t('taskBoard.creatorNote')
              : t('taskBoard.scopeNote')
        }
        actions={
          <div className='flex flex-wrap items-center gap-2'>
            {headerActions}
            {view === 'board' && (
              <label className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted dark:text-stone-400'>
                {t('taskBoard.group.label')}
                <Select
                  data-testid='task-board-group'
                  value={group}
                  onChange={(event) => updateParams({ group: event.target.value })}
                  className='h-8 w-32 py-0 text-xs'
                >
                  {boardGroupsFor(scope, creatorMode).map((g: BoardGroup) => (
                    <option key={g} value={g}>
                      {t(`taskBoard.group.${g}`)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <SegTabs
              aria-label={t('taskBoard.view.aria')}
              value={view}
              onChange={(id) =>
                updateParams({ view: id === 'list' ? 'list' : eyebrow ? 'board' : null })
              }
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
              updateParams({
                ...Object.fromEntries(
                  Object.entries(patch).map(([k, v]) => [
                    k,
                    k === 'assignee' && v && v === currentUserId ? ME_ASSIGNEE : v || null,
                  ]),
                ),
                // Chọn một người cụ thể nghĩa là xem việc của họ, bỏ lọc "của tôi".
                ...(creatorMode && patch.assignee ? { who: 'all' } : {}),
              })
            }
            onToggleFlag={toggleFlag}
            onClear={clearFilters}
            creator={creatorMode ? { flags: CREATOR_FLAGS, onWho: setWho } : undefined}
            status={{ counts: statusCounts, onToggle: toggleStatus }}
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
            <p className='text-xs text-studio-ink-subtle' data-testid='task-board-forbidden'>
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
              viewerId={creatorMode ? currentUserId : undefined}
              selectedIds={canSelect ? selectedIds : undefined}
              onToggleSelect={canSelect ? (task) => toggleMany([task]) : undefined}
              onSelectColumn={canSelect ? toggleMany : undefined}
              columnActions={columnActions}
            />
          )}
        </>
      )}

      <TaskDetailDrawer
        workspaceId={workspaceId}
        task={drawerTask}
        now={now}
        isEditor={isEditor}
        creator={creatorMode ? { role, userId: currentUserId ?? null } : undefined}
        showSeries={showSeries}
        grid={embedded && !isEditor ? chapterData.grid : null}
        onClose={closeDrawer}
      />
      {chapterData.grid && selectedTasks.length > 0 && (
        <AssignBar
          title={t('taskBoard.selection.count', { count: selectedTasks.length })}
          description={[
            [
              ...new Set(
                [...selectedTasks]
                  .sort((a, b) => a.stageOrder - b.stageOrder)
                  .map((task) => workStageLabel(task.stageName, lang)),
              ),
            ].join(', '),
            formatPageRanges(selectedTasks.map((task) => task.pageNumber ?? Number.NaN)),
          ]
            .filter(Boolean)
            .join(' · ')}
          closeLabel={t('taskBoard.selection.clear')}
          onClose={clearSelection}
        >
          <TaskAssignForm
            inline
            workspaceId={workspaceId}
            seriesId={selectedTasks[0].seriesId}
            grid={chapterData.grid}
            tasks={selectedTasks.flatMap((task) => (task.gridTask ? [task.gridTask] : []))}
            onAssigned={clearSelection}
          />
        </AssignBar>
      )}
    </div>
  );
};

export default TaskBoard;
