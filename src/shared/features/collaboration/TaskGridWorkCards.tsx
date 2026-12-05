import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  History,
  Loader2,
  Lock,
  Palette,
  PenTool,
  Play,
  RotateCcw,
  Send,
  Type,
  Unlock,
  Undo2,
  User,
} from 'lucide-react';
import {
  assignmentService,
  type MyTaskCellDto,
  type MyTaskLotDto,
  type StageTaskDto,
  type StageTaskSubmissionDto,
  type TaskGridReviewItemDto,
} from '@/services/assignment.service';
import { panelService } from '@/services/panel.service';
import {
  parseStageTaskPanelLayout,
  resolveReworkDecisionComments,
  resolveReworkReasonDisplay,
} from '@/types';
import { useTranslation } from '@/lib/i18n';
import { describeStartError, errorMessage } from './collaborationRules';
import { lotHref } from '@/shared/views/myWorkItems';
import { isOpenWorkCell } from '@/shared/lib/personalWork';
import { formatWorkDeadline, workRoleLabel, workStageLabel } from '@/shared/lib/workDisplay';
import { ReworkDueField } from '@/shared/features/task-board/ReworkDueField';
import { suggestReworkDue } from '@/shared/lib/handover';
import { dueInputToIso } from '@/shared/lib/taskGridSelection';
import { PanelChangeItemsPicker } from './PanelChangeItemsPicker';
import {
  buildPanelChangeItems,
  getPanelChangeItemsIssue,
  type PanelCommentDraft,
} from './panelChangeItems';
import { AiBackgroundQuestionsModal } from '@/shared/features/ai-agents/AiBackgroundQuestionsModal';
import type { AiBackgroundAnswerDto, AiBackgroundQuestionDto } from '@/types/pipeline';

export interface MyTaskLotViewItem extends MyTaskLotDto {
  assigneeUserId?: string | null;
}

const CELL_STATUS_CLS: Record<string, string> = {
  Unassigned: 'bg-studio-hover text-studio-ink-muted border-studio-line',
  Assigned: 'bg-sky-50 text-sky-800 border-sky-300',
  InProgress: 'bg-amber-50 text-amber-900 border-amber-300',
  Submitted: 'bg-violet-50 text-violet-900 border-violet-300',
  UnderReview: 'bg-indigo-50 text-indigo-900 border-indigo-300',
  Approved: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  ReworkRequired: 'bg-rose-50 text-rose-900 border-rose-300',
};

type TranslateFn = (
  key: string,
  paramsOrFallback?: Record<string, string | number> | string,
  fallback?: string,
) => string;

const cellScopeLabel = (pageNumber: number | null | undefined, t: TranslateFn) =>
  pageNumber != null
    ? t('collaboration.taskGrid.scopePage', { page: pageNumber })
    : t('collaboration.taskGrid.scopeWholeChapter');

interface TaskLotWorkCardProps {
  workspaceId?: string;
  lot: MyTaskLotViewItem;
  isOwner: boolean;
  assigneeName?: string;
  highlightedId?: string | null;
  showSeriesHeader?: boolean;
  hideCompletedCells?: boolean;
  onChanged: () => void;
  onCellsUpdated?: (
    chapterId: string,
    updates: Array<Partial<StageTaskDto> & { id: string }>,
  ) => void;
  onToast?: (title: string, desc: string) => void;
}

export const TaskLotWorkCard: React.FC<TaskLotWorkCardProps> = ({
  workspaceId,
  lot,
  isOwner,
  assigneeName,
  highlightedId,
  showSeriesHeader = false,
  hideCompletedCells = false,
  onChanged,
  onCellsUpdated,
  onToast,
}) => {
  const { t, lang } = useTranslation('pipeline');
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reworkComments, setReworkComments] = useState<Record<string, string>>({});
  const [panelNumberById, setPanelNumberById] = useState<Record<string, number>>({});

  useEffect(() => {
    if (typeof panelService?.getPanelsByPage !== 'function') return;
    const flaggedPageIds = Array.from(
      new Set(
        lot.tasks
          .filter(
            (c) =>
              (c.status === 'ReworkRequired' || c.isInputOutdated) &&
              Boolean(c.pageId) &&
              (c.flaggedPanelIds?.length ?? 0) > 0,
          )
          .map((c) => c.pageId as string),
      ),
    );
    if (flaggedPageIds.length === 0) return;

    let alive = true;
    Promise.all(
      flaggedPageIds.map((pid) => panelService.getPanelsByPage(pid).catch(() => [])),
    ).then((lists) => {
      if (!alive) return;
      const map: Record<string, number> = {};
      for (const panels of lists) {
        panels.forEach((p, idx) => {
          if (p?.id) map[p.id] = p.panelNumber || p.readingOrder || idx + 1;
        });
      }
      if (Object.keys(map).length > 0) {
        setPanelNumberById((prev) => ({ ...prev, ...map }));
      }
    });
    return () => {
      alive = false;
    };
  }, [lot.tasks]);

  useEffect(() => {
    let alive = true;
    resolveReworkDecisionComments(
      lot.chapterId,
      lot.tasks,
      typeof assignmentService.getStageTaskSubmissions === 'function'
        ? (cId, tId) => assignmentService.getStageTaskSubmissions(cId, tId)
        : undefined,
    ).then((map) => {
      if (alive) setReworkComments(map);
    });
    return () => {
      alive = false;
    };
  }, [lot.chapterId, lot.tasks]);

  const roleUpper = String(lot.assignedRole || '').toUpperCase();
  const inProgressCells = lot.tasks.filter((c) => c.status === 'InProgress' && !c.isInputOutdated);
  const approvedCount = lot.tasks.filter((c) => c.status === 'Approved').length;
  const isLotHighlighted =
    Boolean(highlightedId) &&
    (lot.id === highlightedId || lot.tasks.some((c) => c.id === highlightedId));

  const handleStartCell = async (cell: MyTaskCellDto) => {
    setBusyKey(`start:${cell.id}`);
    setError(null);
    try {
      const updated = await assignmentService.startStageTask(lot.chapterId, cell.id);
      onToast?.(
        cell.status === 'ReworkRequired'
          ? t('collaboration.taskGrid.startedReworkToast')
          : t('collaboration.taskGrid.startedToast'),
        `${workStageLabel(lot.stageName, lang)} · ${cellScopeLabel(cell.pageNumber, t)}`,
      );
      if (onCellsUpdated) {
        onCellsUpdated(lot.chapterId, [
          { ...updated, id: cell.id, status: updated?.status ?? 'InProgress', isStartable: false },
        ]);
      } else {
        onChanged();
      }
    } catch (err) {
      const { title, message } = describeStartError(err);
      setError(message);
      onToast?.(title, message);
    } finally {
      setBusyKey(null);
    }
  };

  const [pendingAiBgSubmit, setPendingAiBgSubmit] = useState<{
    taskIds: string[];
    scopeDesc: string;
    questions: AiBackgroundQuestionDto[];
  } | null>(null);

  const executeSubmitCells = async (
    taskIds: string[],
    scopeDesc: string,
    aiBackgroundAnswers?: AiBackgroundAnswerDto[],
  ) => {
    setBusyKey(taskIds.length === 1 ? `submit:${taskIds[0]}` : 'submitAll');
    setError(null);
    try {
      const updated = await assignmentService.submitStageTasks(
        lot.chapterId,
        taskIds,
        aiBackgroundAnswers,
      );
      onToast?.(
        t('collaboration.taskGrid.submittedGridToast'),
        `${workStageLabel(lot.stageName, lang)} · ${scopeDesc}`,
      );
      if (
        onCellsUpdated &&
        Array.isArray(updated) &&
        updated.length > 0 &&
        !updated.some((c) => c.status === 'Approved')
      ) {
        onCellsUpdated(
          lot.chapterId,
          taskIds.map((id, idx) => ({
            ...(updated[idx] || {}),
            id,
            status: updated[idx]?.status ?? 'Submitted',
            reopenReason: updated[idx]?.reopenReason ?? null,
            isStartable: false,
          })),
        );
      } else {
        onChanged();
      }
      setPendingAiBgSubmit(null);
    } catch (err: any) {
      const msg = errorMessage(err, t('collaboration.taskGrid.submitCellError'));
      setError(msg);
      onToast?.(t('collaboration.taskGrid.submitErrorTitle'), msg);
      if (err?.status === 409 || err?.response?.status === 409) {
        onChanged();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitCells = async (taskIds: string[], scopeDesc: string) => {
    if (taskIds.length === 0) return;
    if (typeof assignmentService.getAiBackgroundQuestions === 'function') {
      setBusyKey(taskIds.length === 1 ? `submit:${taskIds[0]}` : 'submitAll');
      setError(null);
      const questions = await assignmentService
        .getAiBackgroundQuestions(lot.chapterId, taskIds)
        .catch(() => []);
      if (Array.isArray(questions) && questions.length > 0) {
        setBusyKey(null);
        setPendingAiBgSubmit({ taskIds, scopeDesc, questions });
        return;
      }
    }
    await executeSubmitCells(taskIds, scopeDesc);
  };

  const handleWithdrawCell = async (cell: MyTaskCellDto) => {
    setBusyKey(`withdraw:${cell.id}`);
    setError(null);
    try {
      const updated = await assignmentService.withdrawStageTask(lot.chapterId, cell.id);
      onToast?.(
        t('taskGridV3.withdrawSuccessTitle', 'Đã rút bài'),
        `${workStageLabel(lot.stageName, lang)} · ${cellScopeLabel(cell.pageNumber, t)}`,
      );
      if (onCellsUpdated) {
        onCellsUpdated(lot.chapterId, [
          { ...updated, id: cell.id, status: updated?.status ?? 'InProgress', isStartable: false },
        ]);
      } else {
        onChanged();
      }
    } catch (err: any) {
      const msg = errorMessage(err, t('collaboration.taskGrid.withdrawError'));
      setError(msg);
      onToast?.(t('taskGridV3.withdrawErrorTitle', 'Không thể rút bài'), msg);
      if (err?.status === 409 || err?.response?.status === 409) {
        onChanged();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const baseSeriesPath =
    workspaceId && lot.seriesId ? `/workspaces/${workspaceId}/series/${lot.seriesId}` : null;

  return (
    <article
      id={`assignment-${lot.id}`}
      data-testid={`task-lot-card-${lot.id}`}
      className={`rounded-2xl border bg-studio-paper-pure p-3 space-y-2 shadow-xs transition-all ${
        isLotHighlighted
          ? 'border-studio-accent ring-2 ring-studio-accent/30 bg-[#FFFDF9]'
          : 'border-studio-line'
      }`}
    >
      <div className='flex flex-wrap items-start justify-between gap-2.5'>
        <div className='space-y-1 min-w-0'>
          {showSeriesHeader && (
            <div className='inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-studio-accent-text bg-studio-accent-soft px-2.5 py-0.5 rounded-md border border-studio-accent/30'>
              <span>{lot.seriesTitle}</span>
              <span>·</span>
              <span>
                {t('collaboration.taskGrid.chapterLabel', { number: lot.chapterNumber })}
                {lot.chapterTitle ? `: ${lot.chapterTitle}` : ''}
              </span>
            </div>
          )}
          <div className='flex flex-wrap items-center gap-2'>
            <span className='px-2.5 py-0.5 rounded-lg bg-[#1C1917] text-white text-xs font-bold'>
              {lot.stageOrder}. {workStageLabel(lot.stageName, lang)}
            </span>
            <span className='px-2 py-0.5 rounded-md bg-studio-paper border border-studio-line text-xs font-mono font-semibold text-studio-ink'>
              {t('collaboration.taskGrid.approvedCells', {
                approved: approvedCount,
                total: lot.tasks.length,
              })}
            </span>
            {lot.isOverdue && (
              <span className='px-2 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-800 text-xs font-bold'>
                {t('collaboration.taskGrid.overdue')}
              </span>
            )}
          </div>
          {lot.brief && <p className='text-sm font-semibold text-studio-ink'>{lot.brief}</p>}
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          {isOwner && inProgressCells.length > 0 && lot.tasks.length > 1 && (
            <button
              type='button'
              data-testid='submit-whole-lot-btn'
              disabled={busyKey !== null}
              onClick={() =>
                void handleSubmitCells(
                  inProgressCells.map((c) => c.id),
                  t('collaboration.taskGrid.inProgressCellsScope', {
                    count: inProgressCells.length,
                  }),
                )
              }
              className='inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50'
            >
              {busyKey === 'submitAll' || busyKey?.startsWith('submit:') ? (
                <Loader2 className='w-3.5 h-3.5 animate-spin' />
              ) : (
                <Send className='w-3.5 h-3.5' />
              )}
              <span>
                {t('taskGridV3.submitWholeLotCount', {
                  count: inProgressCells.length,
                  defaultValue: `Nộp cả lô (${inProgressCells.length} ô)`,
                })}
              </span>
            </button>
          )}

          {isOwner && baseSeriesPath && roleUpper === 'WRITER' && (
            <Link
              to={`${baseSeriesPath}/script/editor?chapterId=${encodeURIComponent(lot.chapterId)}`}
              className='h-8 px-3 rounded-xl border border-studio-accent-hover/30 bg-[#FFF1EC] hover:bg-[#FFE6DC] text-studio-accent-hover text-xs font-semibold inline-flex items-center gap-1.5'
            >
              <PenTool className='w-3.5 h-3.5 text-studio-accent-hover' />
              <span>
                {t('collaboration.writerStudio.openScriptChapter', { chapter: lot.chapterNumber })}{' '}
                →
              </span>
            </Link>
          )}
          {isOwner && workspaceId && baseSeriesPath && roleUpper === 'ARTIST' && (
            <Link
              to={lotHref(workspaceId, lot)}
              data-testid='lot-open-artist-desk'
              className='h-8 px-3 rounded-xl bg-accent text-white hover:bg-accent-dark text-xs font-semibold inline-flex items-center gap-1.5'
            >
              <Palette className='w-3.5 h-3.5' aria-hidden='true' />
              <span>{t('collaboration.taskGrid.openArtistDesk')}</span>
            </Link>
          )}
          {isOwner && workspaceId && baseSeriesPath && roleUpper === 'LETTERER' && (
            <Link
              to={lotHref(workspaceId, lot)}
              className='h-8 px-3 rounded-xl border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-900 text-xs font-semibold inline-flex items-center gap-1.5'
            >
              <Type className='w-3.5 h-3.5 text-pink-600' />
              <span>{t('collaboration.taskGrid.openLetteringCanvas')}</span>
            </Link>
          )}
          {baseSeriesPath && (
            <Link
              to={`${baseSeriesPath}/workspace?chapterId=${encodeURIComponent(lot.chapterId)}`}
              className='h-8 px-3 rounded-xl border border-studio-line bg-studio-paper-card hover:bg-studio-paper text-studio-ink text-xs font-semibold inline-flex items-center gap-1'
            >
              <span>{t('collaboration.taskGrid.openGridV3')}</span>
              <ArrowUpRight className='w-3.5 h-3.5' />
            </Link>
          )}
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-4 text-xs text-studio-ink-muted'>
        {assigneeName && (
          <span className='inline-flex items-center gap-1'>
            <User className='w-3.5 h-3.5 text-studio-accent' />
            <strong>{t('collaboration.taskGrid.assigneeLabel')}</strong> {assigneeName} (
            {workRoleLabel(lot.assignedRole, lang)})
          </span>
        )}
        {lot.dueDate && (
          <span className='inline-flex items-center gap-1'>
            <Calendar className='w-3.5 h-3.5 text-studio-ink-faint' />
            <strong>{t('collaboration.taskGrid.dueLabel')}</strong>{' '}
            {formatWorkDeadline(lot.dueDate, lang)}
          </span>
        )}
      </div>

      {error && (
        <div
          role='alert'
          className='p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2'
        >
          <AlertTriangle className='w-4 h-4 shrink-0 text-rose-600 mt-0.5' />
          {error.includes('\n') ? (
            <ul className='list-disc pl-4 space-y-0.5 whitespace-pre-line break-words'>
              {error
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
            </ul>
          ) : (
            <span className='whitespace-pre-line break-words'>{error}</span>
          )}
        </div>
      )}

      <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1'>
        {lot.tasks
          .filter((cell) => !hideCompletedCells || isOpenWorkCell(cell))
          .map((cell) => {
            const metaCls =
              CELL_STATUS_CLS[cell.status] ??
              'bg-studio-hover text-studio-ink-muted border-studio-line';
            const metaLabel = t(`collaboration.taskGrid.status.${cell.status}`, cell.status);
            const canStart =
              isOwner &&
              roleUpper !== 'ARTIST' &&
              (cell.status === 'Assigned' || cell.status === 'ReworkRequired');
            const canSubmit = isOwner && cell.status === 'InProgress';
            const canWithdraw = isOwner && cell.status === 'Submitted';
            const attemptCount = cell.attemptCount ?? 0;
            const isHighlighted = highlightedId === cell.id;
            const reworkDisplay = resolveReworkReasonDisplay(cell, reworkComments[cell.id]);
            const reworkTooltip = reworkDisplay
              ? reworkDisplay.kind === 'reopen'
                ? `${t('taskGridV3.reopenReasonPrefix', 'Producer mở lại:')} ${reworkDisplay.text}`
                : `${t('taskGridV3.lastDecisionLabel', 'Nhận xét lần duyệt gần nhất')}: ${reworkDisplay.text}`
              : undefined;

            return (
              <div
                key={cell.id}
                id={`assignment-${cell.id}`}
                data-testid={`lot-cell-${cell.id}`}
                title={reworkTooltip}
                className={`rounded-xl border p-2.5 text-xs flex flex-col justify-between gap-2 ${
                  isHighlighted
                    ? 'border-studio-accent bg-studio-accent-soft ring-2 ring-studio-accent/30'
                    : 'border-studio-line-soft bg-studio-paper-card'
                }`}
              >
                <div className='space-y-1'>
                  <div className='flex items-center justify-between gap-2 flex-wrap'>
                    <span className='font-bold text-studio-ink'>
                      {cellScopeLabel(cell.pageNumber, t)}
                    </span>
                    <div className='flex items-center gap-1'>
                      {attemptCount > 0 && (
                        <span
                          data-testid={`lot-cell-attempt-${cell.id}`}
                          className='px-1.5 py-0.5 rounded bg-studio-hover border border-studio-line-soft text-xs font-mono font-semibold text-studio-ink-muted'
                        >
                          {t('taskGridV3.attemptBadge', {
                            count: attemptCount,
                            defaultValue: `Lần nộp #${attemptCount}`,
                          })}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${metaCls}`}
                      >
                        {metaLabel}
                      </span>
                    </div>
                  </div>

                  {reworkDisplay && (
                    <div
                      data-testid={
                        reworkDisplay.kind === 'reopen'
                          ? `lot-cell-rework-reopen-${cell.id}`
                          : `lot-cell-rework-comment-${cell.id}`
                      }
                      className='rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-xs text-rose-900'
                    >
                      {reworkDisplay.kind === 'reopen' ? (
                        <>
                          🔄{' '}
                          <span className='font-semibold'>
                            {t('taskGridV3.reopenReasonPrefix', 'Producer mở lại:')}
                          </span>{' '}
                          {reworkDisplay.text}
                        </>
                      ) : (
                        <>
                          💬{' '}
                          <span className='font-semibold'>
                            {t('taskGridV3.lastDecisionPrefix', 'Nhận xét gần nhất:')}
                          </span>{' '}
                          {reworkDisplay.text}
                        </>
                      )}
                    </div>
                  )}

                  {cell.isInputOutdated && (
                    <div className='rounded-lg bg-amber-50 border border-amber-300 px-2 py-1 text-xs text-amber-900'>
                      <span className='font-semibold'>
                        {t('collaboration.taskGrid.inputOutdatedLabel')}
                      </span>{' '}
                      {cell.outdatedReason || t('collaboration.taskGrid.inputOutdatedDefault')}
                    </div>
                  )}

                  {(cell.status === 'ReworkRequired' || cell.isInputOutdated) &&
                    (cell.flaggedPanelIds?.length ?? 0) > 0 &&
                    (() => {
                      const nums = Array.from(
                        new Set(
                          (cell.flaggedPanelIds ?? [])
                            .map((pid) => panelNumberById[pid])
                            .filter((n): n is number => Number.isFinite(n)),
                        ),
                      ).sort((a, b) => a - b);
                      return (
                        <div
                          data-testid={`lot-cell-flagged-panels-${cell.id}`}
                          className='inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800'
                        >
                          <AlertTriangle
                            className='w-3 h-3 shrink-0 text-rose-600'
                            aria-hidden='true'
                          />
                          <span>
                            {nums.length > 0
                              ? t('collaboration.taskGrid.flaggedPanels', {
                                  panels: nums.join(', '),
                                })
                              : t('collaboration.taskGrid.flaggedPanelsCount', {
                                  count: cell.flaggedPanelIds?.length ?? 0,
                                })}
                          </span>
                        </div>
                      );
                    })()}

                  {canStart && !cell.isStartable && (
                    <p className='text-xs text-studio-ink-subtle flex items-center gap-1'>
                      <Lock className='w-3 h-3 text-amber-600 shrink-0' />
                      <span>{t('collaboration.taskGrid.waitingPrerequisite')}</span>
                    </p>
                  )}
                </div>

                {(canStart || canSubmit || canWithdraw) && (
                  <div className='flex items-center gap-1.5 pt-1 flex-wrap'>
                    {canStart && (
                      <button
                        type='button'
                        data-testid={`start-lot-cell-${cell.id}`}
                        disabled={!cell.isStartable || busyKey !== null}
                        onClick={() => void handleStartCell(cell)}
                        className='inline-flex items-center gap-1 rounded-lg bg-[#1C1917] hover:bg-stone-800 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
                      >
                        {busyKey === `start:${cell.id}` ? (
                          <Loader2 className='w-3 h-3 animate-spin' />
                        ) : (
                          <Play className='w-3 h-3 text-studio-accent' />
                        )}
                        <span>
                          {cell.status === 'ReworkRequired'
                            ? t('collaboration.taskGrid.startRework')
                            : t('collaboration.taskGrid.startShort')}
                        </span>
                      </button>
                    )}
                    {canSubmit && (
                      <button
                        type='button'
                        data-testid={`submit-lot-cell-${cell.id}`}
                        disabled={cell.isInputOutdated || busyKey !== null}
                        onClick={() =>
                          void handleSubmitCells([cell.id], cellScopeLabel(cell.pageNumber, t))
                        }
                        className='inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
                      >
                        {busyKey === `submit:${cell.id}` ? (
                          <Loader2 className='w-3 h-3 animate-spin' />
                        ) : (
                          <Send className='w-3 h-3' />
                        )}
                        <span>{t('collaboration.taskGrid.submitShort')}</span>
                      </button>
                    )}
                    {canWithdraw && (
                      <button
                        type='button'
                        data-testid={`withdraw-lot-cell-${cell.id}`}
                        disabled={busyKey !== null}
                        onClick={() => void handleWithdrawCell(cell)}
                        className='inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
                      >
                        {busyKey === `withdraw:${cell.id}` ? (
                          <Loader2 className='w-3 h-3 animate-spin' />
                        ) : (
                          <Undo2 className='w-3 h-3' />
                        )}
                        <span>{t('taskGridV3.withdrawBtn', 'Rút bài')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
      </div>
      <AiBackgroundQuestionsModal
        isOpen={Boolean(pendingAiBgSubmit)}
        questions={pendingAiBgSubmit?.questions ?? []}
        busy={busyKey !== null}
        onCancel={() => setPendingAiBgSubmit(null)}
        onConfirm={(answers) =>
          pendingAiBgSubmit
            ? executeSubmitCells(pendingAiBgSubmit.taskIds, pendingAiBgSubmit.scopeDesc, answers)
            : undefined
        }
      />
    </article>
  );
};

interface TaskGridReviewCardProps {
  workspaceId?: string;
  item: TaskGridReviewItemDto;
  assigneeName: string;
  reviewerName?: string | null;
  currentUserId?: string | null;
  isProducer?: boolean;
  highlighted?: boolean;
  onChanged: () => void;
  onToast?: (title: string, desc: string) => void;
}

export const TaskGridReviewCard: React.FC<TaskGridReviewCardProps> = ({
  workspaceId,
  item,
  assigneeName,
  reviewerName,
  currentUserId,
  isProducer = false,
  highlighted = false,
  onChanged,
  onToast,
}) => {
  const { t, lang } = useTranslation('pipeline');
  const dateLocale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [busy, setBusy] = useState<'approve' | 'reject' | 'release' | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [changeItems, setChangeItems] = useState<PanelCommentDraft[]>([]);
  const [reworkDue, setReworkDue] = useState(() => suggestReworkDue(new Date()));
  const [aiDeviatesFromPrev, setAiDeviatesFromPrev] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [submissions, setSubmissions] = useState<StageTaskSubmissionDto[] | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSelfSubmission = Boolean(currentUserId && item.assigneeUserId === currentUserId);
  const isLockedByOtherReviewer = Boolean(
    item.status === 'UnderReview' &&
    item.reviewerUserId &&
    (!currentUserId || item.reviewerUserId !== currentUserId),
  );
  const resolvedReviewerName =
    item.reviewerName ||
    reviewerName ||
    (item.reviewerUserId ? item.reviewerUserId.slice(0, 8) : 'Editor');
  const scope = cellScopeLabel(item.pageNumber, t);
  const metaCls = CELL_STATUS_CLS[item.status] ?? CELL_STATUS_CLS.Submitted;
  const metaLabel = t(`collaboration.taskGrid.status.${item.status}`, item.status);

  const handleApprove = async () => {
    setBusy('approve');
    setError(null);
    try {
      await assignmentService.approveStageTask(item.chapterId, item.taskId);
      onToast?.(
        t('collaboration.taskGrid.approvedCellToast'),
        `${workStageLabel(item.stageName, lang)} · ${scope}`,
      );
      onChanged();
    } catch (err: any) {
      const msg = errorMessage(err, t('collaboration.taskGrid.approveCellError'));
      setError(msg);
      onToast?.(t('collaboration.taskGrid.approveErrorTitle'), msg);
      if (err?.status === 409 || err?.response?.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  };

  const handleRequestChanges = async () => {
    if (getPanelChangeItemsIssue(changeItems)) return;
    const trimmed = comment.trim();
    setBusy('reject');
    setError(null);
    try {
      const layer = item.stageName?.toLowerCase().includes('letter') ? 'Lettering' : 'Artwork';
      await assignmentService.requestStageTaskChanges(item.chapterId, item.taskId, {
        items: buildPanelChangeItems(changeItems, layer).map((it) =>
          layer === 'Artwork' && aiDeviatesFromPrev
            ? { ...it, reason: 'AiDeviatesFromPreviousStage' as const }
            : it,
        ),
        comment: trimmed || null,
        reworkDueDate: dueInputToIso(reworkDue),
      });
      setRejectOpen(false);
      setComment('');
      setChangeItems([]);
      setAiDeviatesFromPrev(false);
      onToast?.(
        t('collaboration.taskGrid.reworkRequestedToast'),
        `${workStageLabel(item.stageName, lang)} · ${scope}`,
      );
      onChanged();
    } catch (err: any) {
      const msg = errorMessage(err, t('collaboration.taskGrid.requestChangesError'));
      setError(msg);
      onToast?.(t('collaboration.taskGrid.requestChangesErrorTitle'), msg);
      if (err?.status === 409 || err?.response?.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  };

  const handleReleaseReview = async () => {
    setBusy('release');
    setError(null);
    try {
      await assignmentService.releaseStageTaskReview(item.chapterId, item.taskId);
      onToast?.(
        t('taskGridV3.releaseReviewSuccessTitle', 'Đã nhả khoá duyệt'),
        `${workStageLabel(item.stageName, lang)} · ${scope}`,
      );
      onChanged();
    } catch (err: any) {
      const msg = errorMessage(err, t('collaboration.taskGrid.releaseReviewError'));
      setError(msg);
      onToast?.(t('collaboration.taskGrid.releaseReviewErrorTitle'), msg);
      if (err?.status === 409 || err?.response?.status === 409) onChanged();
    } finally {
      setBusy(null);
    }
  };

  const toggleHistory = async () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && submissions === null) {
      setLoadingHistory(true);
      try {
        const list = await assignmentService.getStageTaskSubmissions(item.chapterId, item.taskId);
        setSubmissions(list);
      } catch (err) {
        setError(errorMessage(err, t('collaboration.taskGrid.loadHistoryError')));
      } finally {
        setLoadingHistory(false);
      }
    }
  };

  return (
    <article
      id={`assignment-${item.taskId}`}
      data-testid={`grid-review-card-${item.taskId}`}
      className={`rounded-2xl border bg-studio-paper-pure p-4 space-y-3 shadow-xs ${
        highlighted
          ? 'border-studio-accent ring-2 ring-studio-accent/30 bg-[#FFFDF9]'
          : 'border-studio-line'
      }`}
    >
      <div className='flex flex-wrap items-start justify-between gap-2.5'>
        <div className='space-y-1'>
          <div className='inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-studio-accent-text bg-studio-accent-soft px-2.5 py-0.5 rounded-md border border-studio-accent/30'>
            <span>{item.seriesTitle}</span>
            <span>·</span>
            <span>
              {t('collaboration.taskGrid.chapterLabel', { number: item.chapterNumber })}
              {item.chapterTitle ? `: ${item.chapterTitle}` : ''}
            </span>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='px-2.5 py-0.5 rounded-lg bg-[#1C1917] text-white text-xs font-bold'>
              {workStageLabel(item.stageName, lang)}
            </span>
            <span className='px-2 py-0.5 rounded-md bg-studio-hover border border-studio-line text-xs font-semibold text-studio-ink'>
              {scope}
            </span>
            <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${metaCls}`}>
              {metaLabel}
            </span>
            {item.status === 'Submitted' &&
              Boolean(currentUserId && item.reviewerUserId === currentUserId) && (
                <span
                  data-testid={`grid-review-assigned-to-you-${item.taskId}`}
                  className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-orange-200 bg-studio-accent-soft text-xs font-semibold text-studio-accent-text'
                >
                  <User className='w-3 h-3 text-studio-accent-hover shrink-0' />
                  <span>{t('taskGridV3.assignedToYouChip', 'Được phân cho bạn')}</span>
                </span>
              )}
            {item.isInputOutdated && (
              <span
                data-testid={`grid-review-input-outdated-${item.taskId}`}
                className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-300 bg-amber-100 text-xs font-semibold text-amber-900'
              >
                <AlertTriangle className='w-3 h-3 text-amber-700 shrink-0' />
                <span>{t('taskGridV3.inputOutdatedBadge', 'Đầu vào đã đổi')}</span>
              </span>
            )}
            {item.attemptNumber != null && (
              <span className='text-xs font-mono text-studio-ink-muted'>
                {t('collaboration.taskGrid.attemptNumber', { attempt: item.attemptNumber })}
              </span>
            )}
          </div>
        </div>

        {workspaceId && item.seriesId && (
          <Link
            to={`/workspaces/${workspaceId}/series/${item.seriesId}/workspace?chapterId=${encodeURIComponent(item.chapterId)}`}
            className='h-8 px-3 rounded-xl border border-studio-line bg-studio-paper-card hover:bg-studio-paper text-studio-ink text-xs font-semibold inline-flex items-center gap-1'
          >
            <span>{t('collaboration.taskGrid.viewOnGridV3')}</span>
            <ArrowUpRight className='w-3.5 h-3.5' />
          </Link>
        )}
      </div>

      <div className='flex flex-wrap items-center gap-4 text-xs text-studio-ink-muted'>
        <span className='inline-flex items-center gap-1'>
          <User className='w-3.5 h-3.5 text-studio-accent' />
          <strong>{t('collaboration.taskGrid.submitterLabel')}</strong> {assigneeName}
        </span>
        {item.submittedAt && (
          <span className='inline-flex items-center gap-1'>
            <Calendar className='w-3.5 h-3.5 text-studio-ink-faint' />
            <strong>{t('collaboration.taskGrid.submittedAtLabel')}</strong>{' '}
            {new Intl.DateTimeFormat(undefined, {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date(item.submittedAt))}
          </span>
        )}
      </div>

      {error && (
        <div
          role='alert'
          className='p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2'
        >
          <AlertTriangle className='w-4 h-4 shrink-0 text-rose-600 mt-0.5' />
          {error.includes('\n') ? (
            <ul className='list-disc pl-4 space-y-0.5 whitespace-pre-line break-words'>
              {error
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
            </ul>
          ) : (
            <span className='whitespace-pre-line break-words'>{error}</span>
          )}
        </div>
      )}

      {isLockedByOtherReviewer && (
        <div
          data-testid={`locked-by-reviewer-${item.taskId}`}
          className='p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs flex items-center justify-between gap-2 flex-wrap'
        >
          <span className='inline-flex items-center gap-1.5 font-semibold'>
            <Lock className='w-3.5 h-3.5 text-indigo-600 shrink-0' />
            <span>
              {t('taskGridV3.underReviewBy', {
                name: resolvedReviewerName,
                defaultValue: `Đang được duyệt bởi ${resolvedReviewerName}`,
              })}
            </span>
          </span>
          {isProducer && (
            <button
              type='button'
              data-testid={`force-release-review-${item.taskId}`}
              disabled={busy !== null}
              onClick={() => void handleReleaseReview()}
              className='inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-studio-paper-pure hover:bg-indigo-100 text-indigo-900 px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50'
            >
              {busy === 'release' ? (
                <Loader2 className='w-3 h-3 animate-spin' />
              ) : (
                <Unlock className='w-3 h-3' />
              )}
              <span>{t('taskGridV3.forceReleaseReviewBtn', 'Gỡ khoá duyệt')}</span>
            </button>
          )}
        </div>
      )}

      <div className='flex flex-wrap items-center gap-2 pt-1'>
        {isSelfSubmission ? (
          <span
            data-testid={`self-review-locked-${item.taskId}`}
            className='inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900'
          >
            <Lock className='w-3.5 h-3.5 text-amber-600' />
            <span>{t('collaboration.taskGrid.selfReviewLocked')}</span>
          </span>
        ) : (
          <>
            <button
              type='button'
              data-testid={`approve-grid-task-${item.taskId}`}
              disabled={busy !== null || isLockedByOtherReviewer || Boolean(item.isInputOutdated)}
              onClick={() => void handleApprove()}
              className='inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
            >
              {busy === 'approve' ? (
                <Loader2 className='w-3.5 h-3.5 animate-spin' />
              ) : (
                <Check className='w-3.5 h-3.5' />
              )}
              <span>{t('collaboration.taskGrid.approveBtn')}</span>
            </button>
            <button
              type='button'
              data-testid={`reject-grid-task-toggle-${item.taskId}`}
              disabled={busy !== null || isLockedByOtherReviewer}
              onClick={() => setRejectOpen((v) => !v)}
              className='inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
            >
              <RotateCcw className='w-3.5 h-3.5' />
              <span>{t('collaboration.taskGrid.requestChangesBtn')}</span>
            </button>
            {item.status === 'UnderReview' &&
              Boolean(currentUserId && item.reviewerUserId === currentUserId) && (
                <button
                  type='button'
                  data-testid={`release-own-review-${item.taskId}`}
                  disabled={busy !== null}
                  onClick={() => void handleReleaseReview()}
                  className='inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50'
                >
                  {busy === 'release' ? (
                    <Loader2 className='w-3.5 h-3.5 animate-spin' />
                  ) : (
                    <Unlock className='w-3.5 h-3.5' />
                  )}
                  <span>{t('taskGridV3.releaseReviewBtn', 'Nhả khoá duyệt')}</span>
                </button>
              )}
            {isProducer &&
              item.status === 'UnderReview' &&
              item.reviewerUserId &&
              !isLockedByOtherReviewer &&
              item.reviewerUserId !== currentUserId && (
                <button
                  type='button'
                  data-testid={`force-release-review-${item.taskId}`}
                  disabled={busy !== null}
                  onClick={() => void handleReleaseReview()}
                  className='inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-studio-paper-pure hover:bg-indigo-100 text-indigo-900 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50'
                >
                  <Unlock className='w-3.5 h-3.5' />
                  <span>{t('taskGridV3.forceReleaseReviewBtn', 'Gỡ khoá duyệt')}</span>
                </button>
              )}
          </>
        )}

        <button
          type='button'
          onClick={() => void toggleHistory()}
          className='inline-flex items-center gap-1.5 rounded-xl border border-studio-line bg-studio-paper-pure hover:bg-studio-paper-warm text-studio-ink-muted px-3 py-1.5 text-xs font-semibold cursor-pointer'
        >
          <History className='w-3.5 h-3.5' />
          <span>{t('collaboration.taskGrid.historyBtn')}</span>
        </button>
      </div>

      {rejectOpen && !isSelfSubmission && (
        <div className='rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2'>
          <PanelChangeItemsPicker
            pageId={item.pageId}
            panels={item.pageId ? undefined : []}
            value={changeItems}
            onChange={setChangeItems}
            disabled={busy !== null}
            testIdPrefix={`work-card-change-items-${item.taskId}`}
          />
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('review.changeItemsPicker.summaryPlaceholder')}
            aria-label={t('review.changeItemsPicker.summaryLabel')}
            className='w-full rounded-lg border border-rose-300 bg-studio-paper-pure px-2.5 py-1.5 text-xs text-studio-ink'
          />
          <ReworkDueField
            value={reworkDue}
            onChange={setReworkDue}
            disabled={busy !== null}
            testId={`work-card-rework-due-${item.taskId}`}
          />
          {!item.stageName?.toLowerCase().includes('letter') && (
            <label className='flex cursor-pointer items-center gap-2 text-xs text-studio-ink-muted'>
              <input
                type='checkbox'
                checked={aiDeviatesFromPrev}
                onChange={(e) => setAiDeviatesFromPrev(e.target.checked)}
                data-testid={`reject-grid-task-deviates-${item.taskId}`}
                className='h-3.5 w-3.5 rounded border-studio-line text-rose-600'
              />
              <span>{t('collaboration.taskGrid.aiDeviatesLabel')}</span>
            </label>
          )}
          <div className='flex items-center justify-end gap-2'>
            <button
              type='button'
              onClick={() => {
                setRejectOpen(false);
                setComment('');
                setChangeItems([]);
                setAiDeviatesFromPrev(false);
              }}
              className='px-2.5 py-1 rounded-lg border border-studio-line bg-studio-paper-pure text-xs font-semibold text-studio-ink-muted cursor-pointer'
            >
              {t('collaboration.taskGrid.cancel')}
            </button>
            <button
              type='button'
              data-testid={`confirm-reject-grid-task-${item.taskId}`}
              disabled={busy !== null || getPanelChangeItemsIssue(changeItems) !== null}
              onClick={() => void handleRequestChanges()}
              className='inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50'
            >
              {busy === 'reject' && <Loader2 className='w-3 h-3 animate-spin' />}
              <span>{t('collaboration.taskGrid.sendChangesBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {historyOpen && (
        <div className='rounded-xl border border-studio-line-soft bg-studio-paper-card p-3 space-y-1.5 text-xs'>
          {loadingHistory ? (
            <div className='flex items-center gap-1.5 text-studio-ink-subtle'>
              <Loader2 className='w-3.5 h-3.5 animate-spin' />
              <span>{t('collaboration.taskGrid.loadingHistory')}</span>
            </div>
          ) : !submissions || submissions.length === 0 ? (
            <p className='text-studio-ink-subtle'>{t('collaboration.taskGrid.emptyHistory')}</p>
          ) : (
            submissions.map((sub) => {
              const panelCount = parseStageTaskPanelLayout(sub.panelLayoutJson).length;
              return (
                <div
                  key={sub.id}
                  className='rounded-lg border border-studio-line-soft bg-studio-paper-pure p-2 space-y-0.5'
                >
                  <div className='flex items-center justify-between gap-2 font-semibold'>
                    <span>
                      {t('collaboration.taskGrid.attemptLine', {
                        attempt: sub.attemptNumber,
                        status: sub.status,
                      })}
                    </span>
                    <span className='text-xs font-mono text-studio-ink-subtle'>
                      {t('collaboration.taskGrid.artworkCount', {
                        count: sub.artworkReferenceIds?.length ?? 0,
                      })}
                      {panelCount > 0 ? ` · ${panelCount} panel` : ''}
                    </span>
                  </div>
                  {sub.aiMarked && (
                    <div
                      data-testid={`workcard-submission-ai-mark-${sub.id}`}
                      className={`inline-flex flex-wrap items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                        sub.aiReviewedByUserId
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-violet-200 bg-violet-50 text-violet-800'
                      }`}
                    >
                      <span>
                        {sub.aiReviewedByUserId
                          ? `${t('review.scrollReview.aiMarks.submissionAiMarkedReviewed', 'Đã xác nhận dấu AI')}${sub.aiReviewedAt ? ` · ${new Date(sub.aiReviewedAt).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}`
                          : t(
                              'review.scrollReview.aiMarks.submissionAiMarkedPending',
                              'Qua kèm dấu AI · chờ xác nhận',
                            )}
                      </span>
                    </div>
                  )}
                  {sub.decisionComment && (
                    <p className='text-studio-ink-muted italic'>
                      &ldquo;{sub.decisionComment}&rdquo;
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </article>
  );
};
