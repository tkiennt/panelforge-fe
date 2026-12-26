import React, { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Columns3, Inbox, List, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { Alert, Button, EmptyState, Input, PageHeader, Select } from '@/shared/ui';
import { ChapterWorkList } from './ChapterWorkList';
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
  /** Producer: danh sách theo người cần hành động, stage trên URL là ID công đoạn. */
  chapterWork?: boolean;
  /** Người xem; bảng vai sáng tác dùng để lọc "việc của tôi" và chọn hành động trong drawer. */
  currentUserId?: string | null;
  /** Chỉ bảng Producer nhúng truyền vào; vai sáng tác không có thao tác giao việc. */
  columnActions?: Partial<Record<BoardColumnId, React.ReactNode>>;
  /** Nút thêm ở đầu bảng, trước chọn nhóm và kiểu xem. */
  headerActions?: React.ReactNode;
  /** Bảng studio của Producer: đầu trang một hàng (kiểu xem trái, tab góc nhìn phải), tên trang ở thanh trên. */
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
      <h3 className='text-sm font-bold text-studio-ink'>{props.title}</h3>
      <div className='text-xs text-studio-ink-subtle'>{props.description}</div>
      <div className='ml-auto'>{props.actions}</div>
    </div>
  ) : (
    <PageHeader {...props} />
  );

const ME_ASSIGNEE = 'me';
const CONTRIBUTOR_LIST_ORDER: Record<StatusLane, number> = {
  fix: 0,
  doing: 1,
  todo: 2,
  review: 3,
  done: 4,
};
const FILTER_KEYS = ['series', 'chapter', 'stage', 'assignee', 'flags', 'q', 'who', 'st'] as const;

export const TaskBoard: React.FC<TaskBoardProps> = ({
  scope,
  viewerRole,
  lockedChapter,
  chapterWork: chapterWorkProp,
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
  const isContributor = role in CREATOR_DEFAULT_WHO;
  const creatorWho = lockedChapter ? undefined : CREATOR_DEFAULT_WHO[role];
  const creatorMode = Boolean(creatorWho);
  const defaultView = isContributor && !chapterWorkProp ? 'list' : 'board';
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
        defaultView,
      ),
    [searchParams, scope, lockedSeriesId, creatorWho, defaultView],
  );
  const chapterWork = Boolean(chapterWorkProp && embedded);
  const workGroup = params.group === 'stage' || params.group === 'assignee' ? params.group : 'need';
  const workView = searchParams.get('view') === 'board' ? 'board' : workGroup;
  const { view } = params;
  const group = chapterWork || (embedded && !searchParams.get('group')) ? 'none' : params.group;
  const rawFilters = useMemo(
    () =>
      lockedChapterId
        ? { ...params.filters, chapterId: lockedChapterId, stage: null }
        : params.filters,
    [params.filters, lockedChapterId],
  );
  const seriesData = useTaskBoardData(workspaceId, scope, lockedSeriesId, {
    creator: creatorMode,
    chapterWork,
  });
  const chapterData = useChapterBoardTasks(
    workspaceId,
    lockedChapter,
    seriesData.series[0],
    now,
    chapterWork,
  );
  const data = useMemo(() => {
    if (!lockedChapterId) return seriesData;
    return {
      ...seriesData,
      tasks: chapterData.tasks
        ? mergeChapterTasks(seriesData.tasks, chapterData.tasks, lockedChapterId, chapterWork)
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
  }, [seriesData, chapterData, lockedChapterId, chapterWork]);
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
        FILTER_KEYS.filter(
          (key) =>
            !embedded || (key !== 'chapter' && (chapterWork ? key !== 'series' : key !== 'stage')),
        ).map((key) => [key, null]),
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

  const stageId = chapterWork
    ? chapterData.grid?.stages.find((stage) => stage.id === searchParams.get('stage'))?.id
    : undefined;
  const workStageOptions = useMemo(
    () =>
      chapterWork
        ? uniqueOptions(
            data.tasks,
            (task) => task.gridTask?.pipelineStageId,
            (task) => workStageLabel(task.stageName, lang),
            (a, b) => a.stageOrder - b.stageOrder,
          )
        : [],
    [chapterWork, data.tasks, lang],
  );
  const selectFiltered = useMemo(() => {
    const tasks = stageId
      ? data.tasks.filter((task) => task.gridTask?.pipelineStageId === stageId)
      : data.tasks;
    const query =
      chapterWork && /^\d+$/.test(filters.query.trim())
        ? 'p' + filters.query.trim()
        : filters.query;
    return applySelectFilters(tasks, { ...filters, query }, currentUserId);
  }, [data.tasks, filters, currentUserId, stageId, chapterWork]);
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
  const boardTasks = useMemo(() => {
    const open =
      chapterWork && workView === 'board' && !filters.statuses.includes('done')
        ? visible.filter((task) => statusLaneOf(task) !== 'done')
        : [];
    // Mọi việc đã xong thì vẫn hiện thẻ, không báo nhầm là không khớp bộ lọc.
    return [...(open.length > 0 ? open : visible)].sort(compareCell);
  }, [visible, chapterWork, workView, filters.statuses]);
  const listTasks = useMemo(() => {
    const byDue = sortByDue(visible);
    if (!isContributor) return byDue;
    return [...byDue].sort(
      (a, b) => CONTRIBUTOR_LIST_ORDER[statusLaneOf(a)] - CONTRIBUTOR_LIST_ORDER[statusLaneOf(b)],
    );
  }, [visible, isContributor]);

  const laneLabel = (lane: BoardLane): React.ReactNode => {
    const task = lane.task;
    switch (group) {
      case 'series':
        return isContributor ? (
          task.seriesTitle
        ) : (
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
                {!isContributor && (
                  <span
                    className={cn('size-2 shrink-0 rounded-full', task.seriesColorClass)}
                    aria-hidden='true'
                  />
                )}
                <span className='font-medium text-studio-ink-muted'>{task.seriesTitle}</span>
              </>
            )}
            <span>{t('taskBoard.cell.chapter', { chapter: task.chapterNumber })}</span>
            {task.chapterTitle && (
              <span className='truncate font-medium text-studio-ink-muted'>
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
        const dotClass = isContributor
          ? lane === 'fix'
            ? 'bg-studio-danger'
            : lane === 'done'
              ? 'bg-studio-ink'
              : lane === 'doing'
                ? 'bg-studio-accent'
                : 'bg-studio-line-strong'
          : cn('rounded-full', taskStatusTokens[STATUS_LANE_TONE[lane]].dot);
        return (
          <span className='inline-flex items-center gap-1.5'>
            <span className={cn('size-2 shrink-0', dotClass)} aria-hidden='true' />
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
  const canClear =
    Boolean(stageId) ||
    hasActiveFilters(embedded ? { ...filters, chapterId: null } : filters, scope);
  const allForbidden = data.forbiddenCount > 0 && data.forbiddenCount === data.series.length;
  const noTasksAtAll = !data.isLoading && data.tasks.length === 0;
  const noMatches = !data.isLoading && data.tasks.length > 0 && boardTasks.length === 0;

  const viewControls = (
    <>
      {view === 'board' && (
        <label className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted'>
          {t('taskBoard.group.label')}
          <Select
            data-testid='task-board-group'
            value={group}
            onChange={(event) => updateParams({ group: event.target.value })}
            className={cn('h-8 w-32 py-0 text-xs', isContributor && 'min-h-10 rounded-none')}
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
        className={
          isContributor
            ? 'rounded-none border border-studio-ink bg-studio-paper-pure p-0 [&>button]:min-h-9 [&>button]:rounded-none [&>button[aria-selected=true]]:bg-studio-ink [&>button[aria-selected=true]]:text-studio-paper-pure [&>button[aria-selected=true]]:ring-0'
            : undefined
        }
        onChange={(id) =>
          updateParams({
            view: isContributor
              ? id === 'board'
                ? 'board'
                : null
              : id === 'list'
                ? 'list'
                : eyebrow
                  ? 'board'
                  : null,
          })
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
    </>
  );

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3.5',
        !embedded && 'px-7 pt-5 pb-10 max-md:p-4',
        !chapterWork && selectedTasks.length > 0 && 'pb-28',
      )}
      data-testid='task-board'
    >
      {chapterWork ? null : eyebrow ? (
        <>
          <h1 className='sr-only'>{t('chapterBoard.title')}</h1>
          {/* Bình thường tab góc nhìn nằm cùng hàng Series và ô tìm trong TaskBoardFilters. */}
          {data.seriesListError && <div className='ml-auto max-w-full'>{headerActions}</div>}
        </>
      ) : (
        <BoardHeader
          embedded={embedded}
          eyebrow={lockedSeries?.title}
          title={t('taskBoard.title')}
          actions={
            <div className='flex flex-wrap items-center gap-2'>
              {headerActions}
              {viewControls}
            </div>
          }
        />
      )}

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
          {chapterWork ? (
            <div className='flex min-w-0 flex-wrap items-center gap-2 pt-1'>
              <Input
                key={lockedChapterId}
                type='search'
                data-testid='task-board-search'
                aria-label={t('taskBoard.chapterWork.find')}
                placeholder={t('taskBoard.chapterWork.find')}
                defaultValue={filters.query}
                ref={(node) => {
                  if (node && document.activeElement !== node && node.value !== filters.query)
                    node.value = filters.query;
                }}
                onChange={(e) => updateParams({ q: e.target.value })}
                className='h-9.5 min-w-0 rounded-none border-studio-line text-control md:w-45'
              />
              <Select
                aria-label={t('taskBoard.filters.assignee')}
                value={filters.assigneeId ?? ''}
                onChange={(e) => updateParams({ assignee: e.target.value })}
                className='h-9.5 min-w-0 flex-1 rounded-none border-studio-line text-control md:max-w-52'
              >
                <option value=''>{t('taskBoard.filters.allAssignees')}</option>
                {assigneeOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label || t('taskBoard.chapterWork.unknown')}
                  </option>
                ))}
              </Select>
              <Select
                data-testid='task-board-stage'
                aria-label={t('taskBoard.filters.stage')}
                value={stageId ?? ''}
                onChange={(e) => updateParams({ stage: e.target.value })}
                className='h-9.5 min-w-0 flex-1 rounded-none border-studio-line text-control md:max-w-48'
              >
                <option value=''>{t('taskBoard.filters.allStages')}</option>
                {workStageOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
              {canClear && (
                <button
                  type='button'
                  className='focus-ring cursor-pointer p-1.5 text-control text-studio-ink-muted underline'
                  onClick={clearFilters}
                >
                  {t('taskBoard.filters.clear')}
                </button>
              )}
              <label className='flex min-w-0 items-center gap-2 text-control text-studio-ink-muted max-md:w-full md:ml-auto'>
                <span className='shrink-0'>{t('taskBoard.chapterWork.view')}</span>
                <Select
                  data-testid='task-board-group'
                  className='h-9.5 min-w-0 flex-1 rounded-none border-studio-line text-control md:w-44 md:flex-none'
                  value={workView}
                  onChange={(e) => {
                    const value = e.target.value;
                    updateParams({
                      view: value === 'board' ? 'board' : null,
                      group: value === 'stage' || value === 'assignee' ? value : null,
                    });
                  }}
                >
                  <option value='need'>{t('taskBoard.chapterWork.need')}</option>
                  <option value='stage'>{t('taskBoard.group.stage')}</option>
                  <option value='assignee'>{t('taskBoard.group.assignee')}</option>
                  <option value='board'>{t('taskBoard.chapterWork.board')}</option>
                </Select>
              </label>
            </div>
          ) : (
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
              contributor={isContributor}
              status={{ counts: statusCounts, onToggle: toggleStatus }}
              compact={eyebrow ? { tabs: headerActions, controls: viewControls } : undefined}
            />
          )}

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
          ) : noMatches && chapterWork ? (
            <p className='py-5 text-sm text-studio-ink-muted'>
              {t('taskBoard.empty.filteredTitle')}
            </p>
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
          ) : chapterWork && workView !== 'board' ? (
            <ChapterWorkList
              key={lockedChapterId}
              tasks={boardTasks}
              group={workGroup}
              isLoading={data.isLoading}
              selectedIds={selectedIds}
              onToggle={canSelect ? toggleMany : undefined}
              onAssign={(items) =>
                setSelection({
                  chapterId: lockedChapterId,
                  ids: new Set(items.map((item) => item.taskId)),
                })
              }
              onOpen={openDrawer}
            />
          ) : !chapterWork && view === 'list' ? (
            <TaskBoardList
              tasks={listTasks}
              isLoading={data.isLoading}
              now={now}
              showSeries={showSeries}
              hideCrIfAllZero={isContributor}
              contributor={isContributor}
              onOpen={openDrawer}
            />
          ) : (
            <TaskBoardColumns
              chapterWork={chapterWork}
              compact={eyebrow}
              contributor={isContributor}
              tasks={boardTasks}
              lanes={lanes}
              laneLabel={laneLabel}
              collapsedLanes={collapsedLanes}
              onToggleLane={toggleLane}
              isLoading={data.isLoading}
              now={now}
              // Tên làn đã nói Series thì thẻ không cần lặp chấm màu.
              showSeries={showSeries && !(eyebrow && (group === 'series' || group === 'chapter'))}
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
          chapterWork={chapterWork}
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
            chapterWork={chapterWork}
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
