import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { taskGridQueryKey as defaultTaskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { LayoutGrid, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { taskStatusTokens, type TaskStatus } from '@/shared/ui/dashboard/statusTokens';
import { assignmentService } from '@/services/assignment.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import type { StageTaskDto, TaskGridDto, TaskGridStageDto } from '@/types/pipeline';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import {
  isLayoutGateBlocked,
  buildCellKey,
  mapGridTaskStatus,
} from '@/shared/lib/taskGridSelection';
import { Button, Spinner } from '@/shared/ui';

export interface GridTabChapterInfo {
  chapter: ChapterDto;
  phase: ChapterProductionPhase;
}

export interface GridTabProps {
  chapterInfo: GridTabChapterInfo;
  workspaceId: string;
  seriesId: string;
  onNavigateTab: (tab: string, stageId?: string) => void;
  /** Khoá cache lưới của view cha, để dùng chung một lần tải. */
  taskGridQueryKey?: readonly unknown[];
  /** Chế độ chỉ xem: bấm ô chờ duyệt mở trang đó. */
  onOpenReviewPage?: (pageNumber: number) => void;
  /** CTR-05: viền cam ô của người này (vai sáng tác xem lưới chỉ đọc, ô của mình nổi lên). */
  highlightUserId?: string;
  taskDeskHref?: (stage: TaskGridStageDto, pageNumber: number) => string | undefined;
  onOpenScriptDesk?: () => void;
}

const LEGEND_STATUSES: TaskStatus[] = ['todo', 'doing', 'review', 'fix', 'done'];
const STATUS_ORDER: TaskStatus[] = ['done', 'review', 'doing', 'fix', 'todo'];

const CELL_STATUS_CLASSES: Record<TaskStatus, string> = {
  done: 'bg-emerald-500 dark:bg-emerald-600 text-white',
  review: 'bg-amber-500 dark:bg-amber-600 text-white',
  doing: 'bg-blue-500 dark:bg-blue-600 text-white',
  fix: 'bg-rose-500 dark:bg-rose-600 text-white',
  todo: 'bg-stone-300 dark:bg-stone-700 opacity-60 text-studio-ink-muted dark:text-stone-300',
};

const layoutGateBackground = (stripe: number, gap: number) =>
  `repeating-linear-gradient(135deg, var(--studio-line) 0, var(--studio-line) ${stripe}px, var(--studio-paper-card) ${stripe}px, var(--studio-paper-card) ${gap}px)`;

export const GridTab: React.FC<GridTabProps> = ({
  chapterInfo,
  workspaceId,
  seriesId,
  onNavigateTab,
  taskGridQueryKey,
  onOpenReviewPage,
  highlightUserId,
  taskDeskHref,
  onOpenScriptDesk,
}) => {
  const { t, lang } = useTranslation('production');

  const { chapter, phase } = chapterInfo;

  // --- Queries ---
  const { data: grid, isLoading: isGridLoading } = useQuery<TaskGridDto>({
    queryKey: taskGridQueryKey ?? defaultTaskGridQueryKey(chapter.id),
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: Boolean(chapter.id) && phase !== 'preProduction',
  });

  const { data: members = [] } = useQuery<WorkspaceMemberDto[]>({
    queryKey: ['workspaces', workspaceId, 'members'],
    queryFn: () => workspaceService.getMembers(workspaceId),
    enabled: Boolean(workspaceId),
  });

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
    for (const task of taskMap.values()) {
      if (!task.assigneeUserId) continue;
      const name = memberNameMap.get(task.assigneeUserId);
      if (!name) continue;
      const names = map.get(task.pipelineStageId) ?? [];
      if (!names.includes(name)) names.push(name);
      map.set(task.pipelineStageId, names);
    }
    return map;
  }, [taskMap, memberNameMap]);

  // --- Render Pre-production Empty State ---
  if (phase === 'preProduction') {
    return (
      <div className='p-8 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure text-center'>
        <LayoutGrid className='w-10 h-10 mx-auto mb-3 text-studio-ink-faint dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-studio-ink dark:text-stone-200 mb-1'>
          {t(
            'production.gridTab.notStartedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa bắt đầu sản xuất.',
          )}
        </h3>
        <p className='text-xs text-studio-ink-subtle dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.gridTab.notStartedDesc',
            'Lưới công đoạn chỉ mở sau khi chương được bắt đầu sản xuất.',
          )}
        </p>
        <Button variant='secondary' size='sm' onClick={() => onNavigateTab('pre')}>
          {t('production.gridTab.viewPreBtn', 'Xem tiền sản xuất')}
          <ArrowRight className='w-3.5 h-3.5' />
        </Button>
        {onOpenScriptDesk && (
          <Button size='sm' className='ms-2' onClick={onOpenScriptDesk}>
            {t('production.author.openWriter')}
          </Button>
        )}
      </div>
    );
  }

  // --- Render Active Task Grid Board ---
  return (
    <div className='space-y-3.5'>
      {/* Chú giải trên (mb 10): 5 trạng thái + ô sọc “Chờ duyệt bố cục” */}
      <div className='flex items-center gap-3 flex-wrap text-xs text-studio-ink-muted dark:text-stone-400'>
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
            className='size-2.5 rounded-[3px] shrink-0 border border-studio-line-soft dark:border-stone-700'
            style={{ background: layoutGateBackground(2, 5) }}
            aria-hidden='true'
          />
          <span>{t('production.gridTab.legendLayoutGate', 'Chờ duyệt bố cục')}</span>
        </div>
        {highlightUserId && (
          <div className='flex items-center gap-1.5'>
            <span
              className='size-2.5 shrink-0 rounded-[3px] ring-2 ring-orange-500'
              aria-hidden='true'
            />
            <span>{t('production.gridTab.legendMine')}</span>
          </div>
        )}
      </div>

      <div className='flex flex-col gap-3.5'>
        {/* Panel cuộn ngang chứa bảng min-width: 540px */}
        <Panel className='overflow-x-auto min-w-0 p-4'>
          {isGridLoading ? (
            <div className='flex items-center justify-center p-12 text-studio-ink-faint'>
              <Spinner size='lg' tone='current' className='mr-2' />
              <span className='text-xs'>
                {t('production.gridTab.loading', 'Đang tải lưới công đoạn...')}
              </span>
            </div>
          ) : (
            <table className='w-full min-w-[540px] border-collapse text-left text-xs'>
              <thead>
                <tr>
                  <th className='w-16 min-w-[64px] text-xs font-medium text-studio-ink-subtle dark:text-stone-400 p-2 border-b border-studio-line-soft dark:border-stone-800 whitespace-nowrap text-left'>
                    {t('production.gridTab.pageColHeader', 'Trang')}
                  </th>
                  {sortedStages.map((stage) => (
                    <th
                      key={stage.id}
                      className='p-2 border-b border-studio-line-soft dark:border-stone-800 whitespace-nowrap text-left'
                    >
                      <div className='max-w-40'>
                        <div
                          title={workStageLabel(stage.name, lang)}
                          className='truncate px-1.5 py-1 text-xs font-semibold text-studio-ink-muted dark:text-stone-300'
                        >
                          {workStageLabel(stage.name, lang)}
                        </div>
                        {(stageAssigneeNames.get(stage.id)?.length ?? 0) > 0 && (
                          <div
                            title={stageAssigneeNames.get(stage.id)?.join(', ')}
                            className='truncate px-1.5 text-xs font-normal text-studio-ink-subtle dark:text-stone-400'
                          >
                            {stageAssigneeNames.get(stage.id)?.join(', ')}
                          </div>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedPages.map((page) => (
                  <tr key={page.id}>
                    <td className='p-1 border-b border-studio-line-soft dark:border-stone-800/60 whitespace-nowrap'>
                      <span className='px-1.5 py-1 text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {t(
                          'production.gridTab.pageRowLabel',
                          { number: page.pageNumber },
                          `Tr.${page.pageNumber}`,
                        )}
                      </span>
                    </td>
                    {sortedStages.map((stage) => {
                      const cellKey = buildCellKey(page.id, stage.id);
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
                          `Trang ${page.pageNumber} ${workStageLabel(stage.name, lang)} ${statusLabel}`,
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

                      const dueIso = task?.lotId ? lotDueMap.get(task.lotId) : undefined;
                      const isMine =
                        Boolean(highlightUserId) && task?.assigneeUserId === highlightUserId;
                      const lockReason =
                        isMine && !isBlocked
                          ? phase !== 'production' || !chapter.isScriptFrozen
                            ? t('production.gridTab.lockedScriptNotFrozen', 'Kịch bản chưa khoá')
                            : task && !task.isStartable && taskStatus === 'todo'
                              ? t('production.gridTab.lockedPrevStage', 'Chờ công đoạn trước')
                              : ''
                          : '';
                      const detail = [
                        title,
                        task?.assigneeUserId
                          ? (memberNameMap.get(task.assigneeUserId) ?? '')
                          : t('production.gridTab.unassigned', 'Chưa giao'),
                        dueIso
                          ? t(
                              'production.gridTab.dueOn',
                              { date: formatWorkDeadline(dueIso, lang) },
                              `Hạn ${formatWorkDeadline(dueIso, lang)}`,
                            )
                          : '',
                        lockReason,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      const cellClass = cn(
                        'h-[22px] min-w-[60px] w-full rounded-[5px] box-border block',
                        !isBlocked && CELL_STATUS_CLASSES[taskStatus],
                        isMine &&
                          'ring-2 ring-orange-500 ring-offset-1 ring-offset-studio-paper-pure',
                      );
                      const cellStyle = isBlocked
                        ? { background: layoutGateBackground(3, 7) }
                        : undefined;
                      const deskHref =
                        isMine &&
                        task &&
                        !isBlocked &&
                        (task.isStartable || taskStatus === 'doing' || taskStatus === 'fix')
                          ? taskDeskHref?.(stage, page.pageNumber)
                          : undefined;
                      const canOpen = taskStatus === 'review' && Boolean(onOpenReviewPage);
                      return (
                        <td
                          key={stage.id}
                          className='p-1 border-b border-studio-line-soft dark:border-stone-800/60 text-center'
                        >
                          {deskHref ? (
                            <Link
                              to={deskHref}
                              aria-label={ariaLabel}
                              title={detail}
                              style={cellStyle}
                              className={cn(
                                cellClass,
                                'cursor-pointer hover:brightness-90 focus-visible:outline-2 focus-visible:outline-studio-accent',
                              )}
                            />
                          ) : canOpen ? (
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
                              aria-label={`${ariaLabel} · ${detail}${isMine ? ` · ${t('production.gridTab.legendMine')}` : ''}`}
                              title={detail}
                              style={cellStyle}
                              className={cellClass}
                              data-mine={isMine || undefined}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  );
};
