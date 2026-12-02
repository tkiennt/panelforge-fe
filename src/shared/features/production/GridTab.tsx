import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { LayoutGrid, ArrowRight, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { taskStatusTokens, type TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import {
  assignmentService,
  type AssignStageTaskLotsRequest,
  type StageTaskLotRequest,
} from '@/services/assignment.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';
import { buildChapterProductionUrl } from '@/app/routePaths';
import { formatDate } from '@/shared/ui/dashboard/format';
import type { StageTaskDto, TaskGridDto } from '@/types/pipeline';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import {
  toggleCell,
  toggleColumn,
  toggleRow,
  formatPageRanges,
  isLayoutGateBlocked,
  eligibleAssignees,
  buildCellKey,
  parseCellKey,
  mapGridTaskStatus,
} from '@/shared/lib/taskGridSelection';

export interface GridTabChapterInfo {
  chapter: ChapterDto;
  phase: ChapterProductionPhase;
}

export interface GridTabProps {
  chapterInfo: GridTabChapterInfo;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string;
  currentUserRole?: string | null;
  onNavigateTab: (tab: string, stageId?: string) => void;
  onShowToast?: (title: string, desc: string) => void;
  /** Chỉ xem: ẩn mọi thao tác giao việc, bỏ khung Phân công. */
  readOnly?: boolean;
  /** Khoá cache lưới của view cha, để dùng chung một lần tải. */
  taskGridQueryKey?: readonly unknown[];
  /** Chế độ chỉ xem: bấm ô chờ duyệt mở trang đó. */
  onOpenReviewPage?: (pageNumber: number) => void;
}

const LEGEND_STATUSES: TaskStatus[] = ['todo', 'doing', 'review', 'fix', 'done'];
const STATUS_ORDER: TaskStatus[] = ['done', 'review', 'doing', 'fix', 'todo'];

const CELL_STATUS_CLASSES: Record<TaskStatus, string> = {
  done: 'bg-emerald-500 dark:bg-emerald-600 text-white',
  review: 'bg-amber-500 dark:bg-amber-600 text-white',
  doing: 'bg-blue-500 dark:bg-blue-600 text-white',
  fix: 'bg-rose-500 dark:bg-rose-600 text-white',
  todo: 'bg-stone-300 dark:bg-stone-700 opacity-60 text-stone-700 dark:text-stone-300',
};

const layoutGateBackground = (stripe: number, gap: number) =>
  `repeating-linear-gradient(135deg, var(--studio-line) 0, var(--studio-line) ${stripe}px, var(--studio-paper-card) ${stripe}px, var(--studio-paper-card) ${gap}px)`;

export const GridTab: React.FC<GridTabProps> = ({
  chapterInfo,
  workspaceId,
  seriesId,
  currentUserId,
  currentUserRole,
  onNavigateTab,
  onShowToast,
  readOnly = false,
  taskGridQueryKey,
  onOpenReviewPage,
}) => {
  const { t } = useTranslation('production');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { chapter, phase } = chapterInfo;
  const urlStage = searchParams.get('stage');

  // --- State ---
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [selectedAssignee, setSelectedAssignee] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [reworkComment, setReworkComment] = useState<string>('');
  const [reworkRound, setReworkRound] = useState<number>(1);
  const [reviewerName, setReviewerName] = useState<string>('');

  const initialStageAppliedRef = useRef<string | null>(null);

  // --- Queries ---
  const {
    data: grid,
    isLoading: isGridLoading,
    refetch: refetchGrid,
  } = useQuery<TaskGridDto>({
    queryKey: taskGridQueryKey ?? ['chapters', chapter.id, 'taskGrid'],
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: Boolean(chapter.id) && phase !== 'preProduction',
  });

  const { data: members = [] } = useQuery<WorkspaceMemberDto[]>({
    queryKey: ['workspaces', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });

  const { data: seriesProgress } = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId) && !readOnly,
  });

  // Map workloads from seriesProgress
  const workloadMap = useMemo(() => {
    const map = new Map<string, { open: number; overdue: number }>();
    for (const w of seriesProgress?.workload || []) {
      map.set(w.userId, { open: w.open, overdue: w.overdue });
    }
    return map;
  }, [seriesProgress?.workload]);

  // Fallback workload counts: count unfinished tasks assigned in current chapter grid
  const fallbackWorkloads = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of grid?.tasks || []) {
      if (task.assigneeUserId && mapGridTaskStatus(task.status) !== 'done') {
        counts.set(task.assigneeUserId, (counts.get(task.assigneeUserId) || 0) + 1);
      }
    }
    return counts;
  }, [grid?.tasks]);

  // Enabled sorted stages & pages
  const sortedStages = useMemo(() => {
    return [...(grid?.stages || [])].sort((a, b) => a.stageOrder - b.stageOrder);
  }, [grid?.stages]);

  const sortedPages = useMemo(() => {
    return [...(grid?.pages || [])].sort((a, b) => a.pageNumber - b.pageNumber);
  }, [grid?.pages]);

  // Map task by `${pageId}:${stageId}`
  const taskMap = useMemo(() => {
    const map = new Map<string, StageTaskDto>();
    for (const task of grid?.tasks || []) {
      if (task.pageId && task.status !== 'Cancelled') {
        const key = buildCellKey(task.pageId, task.pipelineStageId);
        map.set(key, task);
      }
    }
    return map;
  }, [grid?.tasks]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.userId, m.fullName || m.email?.split('@')[0] || m.userId);
    }
    return map;
  }, [members]);

  const lotDueMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const lot of grid?.lots || []) {
      if (lot.dueDate) map.set(lot.id, lot.dueDate);
    }
    return map;
  }, [grid?.lots]);

  const stageAssigneeNames = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!readOnly) return map;
    for (const task of taskMap.values()) {
      if (!task.assigneeUserId) continue;
      const name = memberNameMap.get(task.assigneeUserId);
      if (!name) continue;
      const names = map.get(task.pipelineStageId) ?? [];
      if (!names.includes(name)) names.push(name);
      map.set(task.pipelineStageId, names);
    }
    return map;
  }, [readOnly, taskMap, memberNameMap]);

  // Xoá vùng chọn khi đổi chapter
  useEffect(() => {
    setSelection(new Set());
    initialStageAppliedRef.current = null;
  }, [chapter.id]);

  // Tự động chọn sẵn cột khi URL có stage=
  useEffect(() => {
    if (
      !readOnly &&
      urlStage &&
      sortedPages.length > 0 &&
      sortedStages.length > 0 &&
      initialStageAppliedRef.current !== `${chapter.id}:${urlStage}`
    ) {
      const stageExists = sortedStages.some((s) => s.id === urlStage);
      if (stageExists) {
        initialStageAppliedRef.current = `${chapter.id}:${urlStage}`;
        const colKeys = sortedPages.map((p) => buildCellKey(p.id, urlStage));
        setSelection(new Set(colKeys));
      }
    }
  }, [readOnly, urlStage, sortedPages, sortedStages, chapter.id]);

  // --- Selection Handlers ---
  const handleToggleCell = useCallback((cellKey: string) => {
    setSelection((prev) => toggleCell(prev, cellKey));
  }, []);

  const handleToggleColumn = useCallback(
    (stageId: string) => {
      const colKeys = sortedPages.map((p) => buildCellKey(p.id, stageId));
      setSelection((prev) => toggleColumn(prev, colKeys));
    },
    [sortedPages],
  );

  const handleToggleRow = useCallback(
    (pageId: string) => {
      const rowKeys = sortedStages.map((s) => buildCellKey(pageId, s.id));
      setSelection((prev) => toggleRow(prev, rowKeys));
    },
    [sortedStages],
  );

  const handleClearSelection = useCallback(() => {
    setSelection(new Set());
  }, []);

  // --- Eligible Assignees ---
  const eligibleCandidates = useMemo(() => {
    if (selection.size === 0) return [];
    return eligibleAssignees(selection, sortedStages, members);
  }, [selection, sortedStages, members]);

  // Synchronize assign panel state when selection changes
  useEffect(() => {
    if (selection.size === 0) {
      setSelectedAssignee('');
      setDueDate('');
      setReworkComment('');
      setReviewerName('');
    } else if (selection.size === 1) {
      const [cellKey] = Array.from(selection);
      const task = taskMap.get(cellKey);
      const parsed = parseCellKey(cellKey);
      const stage = sortedStages.find((s) => s.id === parsed?.stageId);
      const stageCandidates = stage ? eligibleAssignees([stage.id], sortedStages, members) : [];

      if (task?.assigneeUserId && stageCandidates.some((c) => c.userId === task.assigneeUserId)) {
        setSelectedAssignee(task.assigneeUserId);
      } else {
        setSelectedAssignee(stageCandidates[0]?.userId ?? '');
      }

      const lot = task?.lotId ? grid?.lots.find((l) => l.id === task.lotId) : undefined;
      setDueDate(
        lot?.dueDate
          ? lot.dueDate.slice(0, 10)
          : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      );

      if (task && mapGridTaskStatus(task.status) === 'fix') {
        setReworkComment(task.reopenReason?.trim() || task.lastDecisionComment?.trim() || '');
        setReworkRound(task.reworkRound || task.attemptCount || 1);
        setReviewerName(members.find((m) => m.userId === task.reviewerUserId)?.fullName ?? '');
      } else {
        setReworkComment('');
        setReviewerName('');
      }
    } else {
      // selection.size >= 2
      setDueDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
      setSelectedAssignee((prev) => {
        if (prev && eligibleCandidates.some((c) => c.userId === prev)) {
          return prev;
        }
        return eligibleCandidates[0]?.userId ?? '';
      });
    }
  }, [selection, taskMap, sortedStages, members, grid?.lots, eligibleCandidates]);

  // --- Multi-cell Selection Derived Stats ---
  const multiCellStats = useMemo(() => {
    if (selection.size < 2) {
      return {
        selectedStageNames: [],
        selectedPageNumbers: [],
        countByStatus: {} as Record<TaskStatus, number>,
        doneCount: 0,
        assignableTasks: [] as StageTaskDto[],
      };
    }

    const stageIdSet = new Set<string>();
    const pageIdSet = new Set<string>();
    const countByStatus: Record<TaskStatus, number> = {
      done: 0,
      review: 0,
      doing: 0,
      fix: 0,
      todo: 0,
    };
    const assignableTasks: StageTaskDto[] = [];
    let doneCount = 0;

    for (const cellKey of selection) {
      const parsed = parseCellKey(cellKey);
      if (parsed) {
        stageIdSet.add(parsed.stageId);
        pageIdSet.add(parsed.pageId);
      }
      const task = taskMap.get(cellKey);
      const st = mapGridTaskStatus(task?.status);
      countByStatus[st] = (countByStatus[st] || 0) + 1;

      if (st === 'done') {
        doneCount++;
      } else if (task) {
        assignableTasks.push(task);
      }
    }

    const selectedStageNames = sortedStages.filter((s) => stageIdSet.has(s.id)).map((s) => s.name);

    const selectedPageNumbers = sortedPages
      .filter((p) => pageIdSet.has(p.id))
      .map((p) => p.pageNumber);

    return {
      selectedStageNames,
      selectedPageNumbers,
      countByStatus,
      doneCount,
      assignableTasks,
    };
  }, [selection, sortedStages, sortedPages, taskMap]);

  // --- Assign Action Handlers ---
  const handleSaveSingle = async () => {
    if (selection.size !== 1 || !selectedAssignee) return;
    const [cellKey] = Array.from(selection);
    const parsed = parseCellKey(cellKey);
    if (!parsed) return;
    const task = taskMap.get(cellKey);
    if (!task) return;
    if (mapGridTaskStatus(task.status) === 'done') return;

    setIsSaving(true);
    try {
      const dueIso = dueDate ? new Date(`${dueDate}T23:59:59`).toISOString() : null;
      const request: AssignStageTaskLotsRequest = {
        lots: [
          {
            pipelineStageId: parsed.stageId,
            assigneeUserId: selectedAssignee,
            taskIds: [task.id],
            dueDate: dueIso,
          },
        ],
        dryRun: false,
        reassign: true,
        confirmStartedWork: true,
        expectedRowVersions: task.rowVersion ? { [task.id]: task.rowVersion } : undefined,
      };

      await assignmentService.assignTaskGridLots(chapter.id, request);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['chapters', chapter.id, 'taskGrid'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'progress'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'reviewStats'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'chapters'] }),
      ]);

      const assigneeMember = members.find((m) => m.userId === selectedAssignee);
      const assigneeName =
        assigneeMember?.fullName || assigneeMember?.email?.split('@')[0] || selectedAssignee;

      onShowToast?.(
        t('production.gridTab.assignSuccessTitle', 'Phân công việc'),
        t(
          'production.gridTab.assignSuccessDesc',
          { count: 1, name: assigneeName },
          `Đã giao 1 việc cho ${assigneeName}`,
        ),
      );
      setSelection(new Set());
    } catch (err: any) {
      if (err?.status === 409 || err?.code === 'CONFLICT') {
        await refetchGrid();
        onShowToast?.(
          t('production.gridTab.conflictTitle', 'Xung đột dữ liệu'),
          err?.message ||
            t(
              'production.gridTab.conflictDesc',
              'Lưới công việc đã được cập nhật bởi người khác. Đang tải lại...',
            ),
        );
      } else {
        onShowToast?.(
          t('production.gridTab.conflictTitle', 'Lỗi phân công'),
          err?.message || 'Có lỗi xảy ra khi phân công.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleBatchAssign = async () => {
    if (selection.size < 2 || !selectedAssignee) return;
    const { assignableTasks } = multiCellStats;
    if (assignableTasks.length === 0) return;

    setIsSaving(true);
    try {
      const dueIso = dueDate ? new Date(`${dueDate}T23:59:59`).toISOString() : null;
      const tasksByStage = new Map<string, StageTaskDto[]>();
      for (const t of assignableTasks) {
        const list = tasksByStage.get(t.pipelineStageId) || [];
        list.push(t);
        tasksByStage.set(t.pipelineStageId, list);
      }

      const lots: StageTaskLotRequest[] = [];
      for (const [stageId, stageTasks] of tasksByStage.entries()) {
        lots.push({
          pipelineStageId: stageId,
          assigneeUserId: selectedAssignee,
          taskIds: stageTasks.map((t) => t.id),
          dueDate: dueIso,
        });
      }

      const expectedRowVersions: Record<string, number> = {};
      for (const t of assignableTasks) {
        expectedRowVersions[t.id] = t.rowVersion;
      }

      const request: AssignStageTaskLotsRequest = {
        lots,
        dryRun: false,
        reassign: true,
        confirmStartedWork: true,
        expectedRowVersions:
          Object.keys(expectedRowVersions).length > 0 ? expectedRowVersions : undefined,
      };

      await assignmentService.assignTaskGridLots(chapter.id, request);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['chapters', chapter.id, 'taskGrid'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'progress'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'reviewStats'] }),
        queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'chapters'] }),
      ]);

      const assigneeMember = members.find((m) => m.userId === selectedAssignee);
      const assigneeName =
        assigneeMember?.fullName || assigneeMember?.email?.split('@')[0] || selectedAssignee;

      onShowToast?.(
        t('production.gridTab.assignSuccessTitle', 'Phân công việc'),
        t(
          'production.gridTab.assignSuccessDesc',
          { count: assignableTasks.length, name: assigneeName },
          `Đã giao ${assignableTasks.length} việc cho ${assigneeName}`,
        ),
      );
      setSelection(new Set());
    } catch (err: any) {
      if (err?.status === 409 || err?.code === 'CONFLICT') {
        await refetchGrid();
        onShowToast?.(
          t('production.gridTab.conflictTitle', 'Xung đột dữ liệu'),
          err?.message ||
            t(
              'production.gridTab.conflictDesc',
              'Lưới công việc đã được cập nhật bởi người khác. Đang tải lại...',
            ),
        );
      } else {
        onShowToast?.(
          t('production.gridTab.conflictTitle', 'Lỗi phân công'),
          err?.message || 'Có lỗi xảy ra khi phân công.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleNavigateReadPage = (pageNumber?: number) => {
    const p = pageNumber || 1;
    const url = buildChapterProductionUrl(workspaceId, seriesId, {
      chapterId: chapter.id,
      tab: 'read',
      page: String(p),
    });
    navigate(url);
    onNavigateTab('read');
  };

  // --- Render Pre-production Empty State ---
  if (phase === 'preProduction') {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <LayoutGrid className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.gridTab.notStartedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa bắt đầu sản xuất.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.gridTab.notStartedDesc',
            'Lưới công đoạn chỉ mở sau khi chương được bắt đầu sản xuất.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.gridTab.viewPreBtn', 'Xem tiền sản xuất')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  // --- Render Active Task Grid Board ---
  return (
    <div className='space-y-3.5'>
      {/* Chú giải trên (mb 10): 5 trạng thái + ô sọc “Chờ duyệt bố cục” */}
      <div className='flex items-center gap-3 flex-wrap text-xs text-stone-600 dark:text-stone-400'>
        {LEGEND_STATUSES.map((st) => {
          const token = taskStatusTokens[st];
          return (
            <div key={st} className='flex items-center gap-1.5'>
              <span
                className={cn(
                  'size-2.5 rounded-[3px] shrink-0',
                  st === 'todo' ? 'bg-stone-300 dark:bg-stone-600 opacity-60' : token.dot,
                )}
                aria-hidden='true'
              />
              <span>{t(token.labelKey, token.defaultLabel)}</span>
            </div>
          );
        })}
        <div className='flex items-center gap-1.5'>
          <span
            className='size-2.5 rounded-[3px] shrink-0 border border-stone-200 dark:border-stone-700'
            style={{ background: layoutGateBackground(2, 5) }}
            aria-hidden='true'
          />
          <span>{t('production.gridTab.legendLayoutGate', 'Chờ duyệt bố cục')}</span>
        </div>
      </div>

      {/* Lưới 1fr 290px (≤900px 1 cột) */}
      <div
        className={cn(
          'grid grid-cols-1 gap-3.5 items-start',
          !readOnly && 'md:grid-cols-[1fr_290px]',
        )}
      >
        {/* Panel cuộn ngang chứa bảng min-width: 540px */}
        <Panel className='overflow-x-auto min-w-0 p-4'>
          {isGridLoading ? (
            <div className='flex items-center justify-center p-12 text-stone-400'>
              <Loader2 className='w-6 h-6 animate-spin mr-2' />
              <span className='text-xs'>
                {t('production.gridTab.loading', 'Đang tải lưới công đoạn...')}
              </span>
            </div>
          ) : (
            <table className='w-full min-w-[540px] border-collapse text-left text-xs'>
              <thead>
                <tr>
                  <th className='w-16 min-w-[64px] text-xs font-medium text-stone-500 dark:text-stone-400 p-2 border-b border-stone-200 dark:border-stone-800 whitespace-nowrap text-left'>
                    {t('production.gridTab.pageColHeader', 'Trang')}
                  </th>
                  {sortedStages.map((stage) => (
                    <th
                      key={stage.id}
                      className='p-2 border-b border-stone-200 dark:border-stone-800 whitespace-nowrap text-left'
                    >
                      {readOnly ? (
                        <div className='max-w-40'>
                          <div
                            title={stage.name}
                            className='truncate px-1.5 py-1 text-xs font-semibold text-stone-700 dark:text-stone-300'
                          >
                            {stage.name}
                          </div>
                          {(stageAssigneeNames.get(stage.id)?.length ?? 0) > 0 && (
                            <div
                              title={stageAssigneeNames.get(stage.id)?.join(', ')}
                              className='truncate px-1.5 text-xs font-normal text-stone-500 dark:text-stone-400'
                            >
                              {stageAssigneeNames.get(stage.id)?.join(', ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          type='button'
                          onClick={() => handleToggleColumn(stage.id)}
                          title={t(
                            'production.gridTab.selectColTitle',
                            { name: stage.name },
                            `Chọn cả cột ${stage.name}`,
                          )}
                          className='text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 rounded px-1.5 py-1 cursor-pointer transition-colors'
                        >
                          {stage.name}
                        </button>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedPages.map((page) => (
                  <tr key={page.id}>
                    <td className='p-1 border-b border-stone-100 dark:border-stone-800/60 whitespace-nowrap'>
                      {readOnly ? (
                        <span className='px-1.5 py-1 text-xs text-stone-500 dark:text-stone-400'>
                          {t(
                            'production.gridTab.pageRowLabel',
                            { number: page.pageNumber },
                            `Tr.${page.pageNumber}`,
                          )}
                        </span>
                      ) : (
                        <button
                          type='button'
                          onClick={() => handleToggleRow(page.id)}
                          title={t(
                            'production.gridTab.selectRowTitle',
                            { number: page.pageNumber },
                            `Chọn cả trang ${page.pageNumber}`,
                          )}
                          className='text-xs text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 rounded px-1.5 py-1 cursor-pointer transition-colors'
                        >
                          {t(
                            'production.gridTab.pageRowLabel',
                            { number: page.pageNumber },
                            `Tr.${page.pageNumber}`,
                          )}
                        </button>
                      )}
                    </td>
                    {sortedStages.map((stage) => {
                      const cellKey = buildCellKey(page.id, stage.id);
                      const isSelected = selection.has(cellKey);
                      const isBlocked = isLayoutGateBlocked(grid, page.id, stage.id);
                      const task = taskMap.get(cellKey);
                      const taskStatus = mapGridTaskStatus(task?.status);

                      const statusLabel = t(
                        taskStatusTokens[taskStatus].labelKey,
                        taskStatusTokens[taskStatus].defaultLabel,
                      );
                      const ariaLabel =
                        t(
                          'production.gridTab.cellAriaLabel',
                          {
                            page: page.pageNumber,
                            stage: stage.name,
                            status: statusLabel,
                          },
                          `Trang ${page.pageNumber} ${stage.name} ${statusLabel}`,
                        ) +
                        (isBlocked
                          ? t('production.gridTab.layoutGateAriaSuffix', ' · chờ duyệt bố cục')
                          : '');

                      const title = isBlocked
                        ? t(
                            'production.gridTab.layoutGateTitle',
                            'Chờ Editor duyệt bố cục (phác thảo)',
                          )
                        : statusLabel;

                      if (readOnly) {
                        const dueIso = task?.lotId ? lotDueMap.get(task.lotId) : undefined;
                        const detail = [
                          title,
                          task?.assigneeUserId
                            ? (memberNameMap.get(task.assigneeUserId) ?? '')
                            : t('production.gridTab.unassigned', 'Chưa giao'),
                          dueIso
                            ? t(
                                'production.gridTab.dueOn',
                                { date: formatDate(dueIso) },
                                `Hạn ${formatDate(dueIso)}`,
                              )
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        const cellClass = cn(
                          'h-[22px] min-w-[60px] w-full rounded-[5px] box-border block',
                          !isBlocked && CELL_STATUS_CLASSES[taskStatus],
                        );
                        const cellStyle = isBlocked
                          ? { background: layoutGateBackground(3, 7) }
                          : undefined;
                        const canOpen = taskStatus === 'review' && Boolean(onOpenReviewPage);
                        return (
                          <td
                            key={stage.id}
                            className='p-1 border-b border-stone-100 dark:border-stone-800/60 text-center'
                          >
                            {canOpen ? (
                              <button
                                type='button'
                                aria-label={`${ariaLabel} · ${detail}`}
                                title={detail}
                                onClick={() => onOpenReviewPage?.(page.pageNumber)}
                                style={cellStyle}
                                className={cn(cellClass, 'cursor-pointer hover:brightness-95')}
                              />
                            ) : (
                              <div
                                role='img'
                                aria-label={`${ariaLabel} · ${detail}`}
                                title={detail}
                                style={cellStyle}
                                className={cellClass}
                              />
                            )}
                          </td>
                        );
                      }

                      return (
                        <td
                          key={stage.id}
                          className='p-1 border-b border-stone-100 dark:border-stone-800/60 text-center'
                        >
                          <button
                            type='button'
                            aria-pressed={isSelected}
                            aria-label={ariaLabel}
                            title={title}
                            onClick={() => handleToggleCell(cellKey)}
                            style={
                              isBlocked ? { background: layoutGateBackground(3, 7) } : undefined
                            }
                            className={cn(
                              'h-[22px] min-w-[60px] w-full rounded-[5px] cursor-pointer transition-all box-border block',
                              !isBlocked && CELL_STATUS_CLASSES[taskStatus],
                              isSelected
                                ? 'outline outline-2 outline-stone-900 dark:outline-stone-100 outline-offset-1 ring-2 ring-stone-900 dark:ring-stone-100'
                                : 'hover:brightness-95',
                            )}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        {!readOnly && (
          <Panel className='sticky top-3 self-start min-w-0 p-4'>
            {selection.size === 0 && (
              <div className='space-y-3'>
                <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center justify-between'>
                  {t('production.gridTab.assignmentTitle', 'Phân công')}
                </h3>
                <p className='text-xs text-stone-500 dark:text-stone-400 leading-relaxed'>
                  {t(
                    'production.gridTab.unselectedHint',
                    'Bấm ô để chọn. Bấm tên công đoạn hoặc số trang để chọn cả cột / cả trang, rồi giao cho một người.',
                  )}
                </p>
              </div>
            )}

            {selection.size === 1 &&
              (() => {
                const [cellKey] = Array.from(selection);
                const parsed = parseCellKey(cellKey);
                const page = sortedPages.find((p) => p.id === parsed?.pageId);
                const stage = sortedStages.find((s) => s.id === parsed?.stageId);
                const task = taskMap.get(cellKey);
                const taskStatus = mapGridTaskStatus(task?.status);
                const isDone = taskStatus === 'done';

                return (
                  <div className='space-y-3'>
                    <div className='flex items-center justify-between gap-2'>
                      <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100 truncate'>
                        {t(
                          'production.gridTab.singleCellTitle',
                          { page: page?.pageNumber, stage: stage?.name },
                          `Trang ${page?.pageNumber} · ${stage?.name}`,
                        )}
                      </h3>
                      <Button size='sm' variant='secondary' onClick={handleClearSelection}>
                        {t('production.gridTab.deselectBtn', 'Bỏ chọn')}
                      </Button>
                    </div>

                    <div>
                      <span
                        className={cn(
                          'text-xs font-medium rounded-full px-2 py-0.5 border inline-block',
                          taskStatusTokens[taskStatus].chip,
                        )}
                      >
                        {t(
                          taskStatusTokens[taskStatus].labelKey,
                          taskStatusTokens[taskStatus].defaultLabel,
                        )}
                      </span>
                    </div>

                    <div>
                      <label className='text-xs text-stone-500 dark:text-stone-400 mb-1 block'>
                        {t('production.gridTab.assigneeLabel', 'Người làm')}
                      </label>
                      <select
                        value={selectedAssignee}
                        onChange={(e) => setSelectedAssignee(e.target.value)}
                        className='text-[13px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 p-2 w-full focus:outline-none focus:ring-1 focus:ring-orange-500'
                      >
                        <option value=''>
                          {t('production.gridTab.selectAssigneePlaceholder', 'Chọn người làm...')}
                        </option>
                        {eligibleCandidates.map((m) => {
                          const openCount =
                            workloadMap.get(m.userId)?.open ?? fallbackWorkloads.get(m.userId) ?? 0;
                          return (
                            <option key={m.userId} value={m.userId}>
                              {m.fullName || m.email?.split('@')[0]} · {openCount} việc
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label className='text-xs text-stone-500 dark:text-stone-400 mb-1 block'>
                        {t('production.gridTab.dueDateLabel', 'Hạn')}
                      </label>
                      <input
                        type='date'
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className='text-[13px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 p-2 w-full focus:outline-none focus:ring-1 focus:ring-orange-500'
                      />
                    </div>

                    {taskStatus === 'fix' && (
                      <div className='p-2.5 rounded-lg border border-transparent bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 text-xs'>
                        <b className='text-xs text-rose-600 dark:text-rose-400 font-bold block mb-1'>
                          {t('production.gridTab.reworkTitle', 'Yêu cầu sửa')}
                        </b>
                        {reworkComment && <div className='leading-normal'>{reworkComment}</div>}
                        {reviewerName && (
                          <div className='text-stone-500 dark:text-stone-400 mt-1 text-xs'>
                            {t(
                              'production.gridTab.reworkSubtitle',
                              { name: reviewerName, round: reworkRound },
                              `Editor ${reviewerName} · vòng ${reworkRound}`,
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <Button
                      variant='primary'
                      loading={isSaving}
                      disabled={isDone || isSaving}
                      title={
                        isDone ? t('production.gridTab.savedDoneTitle', 'Việc đã xong') : undefined
                      }
                      onClick={handleSaveSingle}
                      className='mt-3 w-full'
                    >
                      {t('production.gridTab.saveBtn', 'Lưu')}
                    </Button>

                    <div className='flex items-center gap-2 mt-2 pt-1'>
                      <Button
                        className='flex-1'
                        size='sm'
                        variant='secondary'
                        onClick={() => handleNavigateReadPage(page?.pageNumber)}
                      >
                        {t('production.gridTab.readPageBtn', 'Đọc trang')}
                      </Button>
                    </div>
                  </div>
                );
              })()}

            {selection.size >= 2 &&
              (() => {
                const {
                  selectedStageNames,
                  selectedPageNumbers,
                  countByStatus,
                  doneCount,
                  assignableTasks,
                } = multiCellStats;

                const assignableCount = selection.size - doneCount;
                const hasNoCandidates = eligibleCandidates.length === 0;
                const canAssign =
                  !hasNoCandidates && Boolean(selectedAssignee) && assignableCount > 0;

                return (
                  <div className='space-y-3'>
                    <div className='flex items-center justify-between gap-2'>
                      <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100 truncate'>
                        {t(
                          'production.gridTab.multiCellTitle',
                          { count: selection.size },
                          `Đã chọn ${selection.size} ô`,
                        )}
                      </h3>
                      <Button size='sm' variant='secondary' onClick={handleClearSelection}>
                        {t('production.gridTab.deselectBtn', 'Bỏ chọn')}
                      </Button>
                    </div>

                    <div className='text-xs text-stone-500 dark:text-stone-400'>
                      {selectedStageNames.join(', ')} · {formatPageRanges(selectedPageNumbers)}
                    </div>

                    <div className='flex items-center gap-1.5 flex-wrap'>
                      {STATUS_ORDER.filter((st) => countByStatus[st] > 0).map((st) => {
                        const token = taskStatusTokens[st];
                        return (
                          <span
                            key={st}
                            className={cn(
                              'text-xs font-medium rounded-full px-2 py-0.5 border',
                              token.chip,
                            )}
                          >
                            {countByStatus[st]}{' '}
                            {t(token.labelKey, token.defaultLabel).toLowerCase()}
                          </span>
                        );
                      })}
                    </div>

                    <div>
                      <label className='text-xs text-stone-500 dark:text-stone-400 mb-1 block'>
                        {t('production.gridTab.assignToLabel', 'Giao cho')}
                      </label>
                      {hasNoCandidates ? (
                        <p className='text-xs text-rose-600 dark:text-rose-400 font-medium leading-relaxed my-1'>
                          {t(
                            'production.gridTab.noEligibleAssignee',
                            { count: selectedStageNames.length },
                            `Không ai làm được cả ${selectedStageNames.length} công đoạn đã chọn — hãy chọn theo từng công đoạn.`,
                          )}
                        </p>
                      ) : (
                        <select
                          value={selectedAssignee}
                          onChange={(e) => setSelectedAssignee(e.target.value)}
                          className='text-[13px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 p-2 w-full focus:outline-none focus:ring-1 focus:ring-orange-500'
                        >
                          <option value=''>
                            {t('production.gridTab.selectAssigneePlaceholder', 'Chọn người làm...')}
                          </option>
                          {eligibleCandidates.map((m) => {
                            const openCount =
                              workloadMap.get(m.userId)?.open ??
                              fallbackWorkloads.get(m.userId) ??
                              0;
                            const overdueCount = workloadMap.get(m.userId)?.overdue ?? 0;
                            return (
                              <option key={m.userId} value={m.userId}>
                                {m.fullName || m.email?.split('@')[0]} · {openCount} việc
                                {overdueCount > 0 ? ` · ${overdueCount} trễ` : ''}
                              </option>
                            );
                          })}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className='text-xs text-stone-500 dark:text-stone-400 mb-1 block'>
                        {t('production.gridTab.dueDateLabel', 'Hạn')}
                      </label>
                      <input
                        type='date'
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className='text-[13px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 p-2 w-full focus:outline-none focus:ring-1 focus:ring-orange-500'
                      />
                    </div>

                    {doneCount > 0 && (
                      <p className='text-xs text-stone-500 dark:text-stone-400 mt-2'>
                        {t(
                          'production.gridTab.doneCellsRetained',
                          { count: doneCount },
                          `${doneCount} ô đã xong sẽ được giữ nguyên.`,
                        )}
                      </p>
                    )}

                    <Button
                      variant='primary'
                      loading={isSaving}
                      disabled={!canAssign || isSaving}
                      onClick={handleBatchAssign}
                      className='mt-3 w-full'
                    >
                      {t(
                        'production.gridTab.batchAssignBtn',
                        { count: assignableCount },
                        `Giao ${assignableCount} việc`,
                      )}
                    </Button>
                  </div>
                );
              })()}
          </Panel>
        )}
      </div>
    </div>
  );
};
