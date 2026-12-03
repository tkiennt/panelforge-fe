import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import type {
  AutoAssignPlanDto,
  AutoAssignPlanLotDto,
  StageTaskLotRequest,
} from '@/services/assignment.service';
import type { WorkspaceMemberDto } from '@/services/workspace.service';

export interface EditableAutoAssignLot extends AutoAssignPlanLotDto {
  clientKey: string;
  dueDateInput: string;
  briefInput: string;
}

function formatLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isoToLocalDateInput(iso?: string | null): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return formatLocalDateInput(parsed);
}

function localDateInputToUtcIso(dateStr: string): string | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const localEndOfDay = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    23,
    59,
    59,
  );
  if (Number.isNaN(localEndOfDay.getTime())) return null;
  return localEndOfDay.toISOString();
}

/** Rút gọn dãy số trang tăng dần thành dạng "1–8, 11". */
function formatCompactPageNumbers(pageNumbers: number[]): string {
  const nums = [...new Set(pageNumbers.filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
  if (nums.length === 0) return '';
  if (nums.length === 1) return String(nums[0]);

  const ranges: string[] = [];
  let start = nums[0];
  let prev = nums[0];
  for (let i = 1; i < nums.length; i++) {
    const cur = nums[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
  return ranges.join(', ');
}

/** Gộp các lô cùng công đoạn và cùng người nhận trước khi gửi POST /task-grid/lots. */
function mergeAutoAssignLots(lots: EditableAutoAssignLot[]): StageTaskLotRequest[] {
  const merged = new Map<
    string,
    {
      pipelineStageId: string;
      assigneeUserId: string;
      taskIds: string[];
      dueDates: string[];
      briefs: string[];
    }
  >();
  for (const lot of lots) {
    if (!lot.assigneeUserId || lot.taskIds.length === 0) continue;
    const key = `${lot.pipelineStageId}::${lot.assigneeUserId}`;
    const dueIso = localDateInputToUtcIso(lot.dueDateInput);
    const briefTrimmed = lot.briefInput.trim();
    const existing = merged.get(key);
    if (existing) {
      const seen = new Set(existing.taskIds);
      for (const id of lot.taskIds) {
        if (!seen.has(id)) {
          existing.taskIds.push(id);
          seen.add(id);
        }
      }
      if (dueIso) {
        existing.dueDates.push(dueIso);
      }
      if (briefTrimmed && !existing.briefs.includes(briefTrimmed)) {
        existing.briefs.push(briefTrimmed);
      }
    } else {
      merged.set(key, {
        pipelineStageId: lot.pipelineStageId,
        assigneeUserId: lot.assigneeUserId,
        taskIds: [...lot.taskIds],
        dueDates: dueIso ? [dueIso] : [],
        briefs: briefTrimmed ? [briefTrimmed] : [],
      });
    }
  }
  return [...merged.values()].map((item) => {
    let earliestDueDate: string | null = null;
    for (const d of item.dueDates) {
      if (!earliestDueDate || Date.parse(d) < Date.parse(earliestDueDate)) {
        earliestDueDate = d;
      }
    }
    return {
      pipelineStageId: item.pipelineStageId,
      assigneeUserId: item.assigneeUserId,
      taskIds: item.taskIds,
      brief: item.briefs.length > 0 ? item.briefs.join('; ') : null,
      dueDate: earliestDueDate,
    };
  });
}

export interface AutoAssignModalProps {
  isOpen: boolean;
  plan: AutoAssignPlanDto | null;
  loading: boolean;
  submitting: boolean;
  errorMessage: string | null;
  isConflict: boolean;
  activeMembers: WorkspaceMemberDto[];
  getMemberName: (userId?: string | null) => string;
  onClose: () => void;
  onReloadPlan: () => void;
  onConfirm: (lots: StageTaskLotRequest[]) => void;
}

export const AutoAssignModal: React.FC<AutoAssignModalProps> = ({
  isOpen,
  plan,
  loading,
  submitting,
  errorMessage,
  isConflict,
  activeMembers,
  getMemberName,
  onClose,
  onReloadPlan,
  onConfirm,
}) => {
  const { t } = useTranslation('pipeline');
  const [syncedPlan, setSyncedPlan] = useState<AutoAssignPlanDto | null>(null);
  const [editableLots, setEditableLots] = useState<EditableAutoAssignLot[]>([]);

  if (plan !== syncedPlan) {
    setSyncedPlan(plan);
    setEditableLots(
      plan
        ? (plan.lots ?? []).map((lot, idx) => ({
            ...lot,
            taskIds: [...(lot.taskIds ?? [])],
            pageNumbers: [...(lot.pageNumbers ?? [])],
            clientKey: `${lot.pipelineStageId}:${lot.assigneeUserId}:${idx}`,
            dueDateInput: isoToLocalDateInput(lot.suggestedDueDate),
            briefInput: '',
          }))
        : [],
    );
  }

  const openLoadByUserId = useMemo(() => {
    const map = new Map<string, { openTaskCount: number; openWorkUnits?: number }>();
    for (const lot of plan?.lots ?? []) {
      if (lot.assigneeUserId && typeof lot.openTaskCount === 'number') {
        map.set(lot.assigneeUserId, {
          openTaskCount: lot.openTaskCount,
          openWorkUnits: typeof lot.openWorkUnits === 'number' ? lot.openWorkUnits : undefined,
        });
      }
    }
    return map;
  }, [plan]);

  const todayDateInput = formatLocalDateInput(new Date());

  const groupedStages = useMemo(() => {
    const groups = new Map<
      string,
      {
        pipelineStageId: string;
        stageName: string;
        assignedRole: string;
        lots: EditableAutoAssignLot[];
        totalCells: number;
      }
    >();
    for (const lot of editableLots) {
      const existing = groups.get(lot.pipelineStageId);
      if (existing) {
        existing.lots.push(lot);
        existing.totalCells += lot.taskIds.length;
      } else {
        groups.set(lot.pipelineStageId, {
          pipelineStageId: lot.pipelineStageId,
          stageName: lot.stageName,
          assignedRole: lot.assignedRole,
          lots: [lot],
          totalCells: lot.taskIds.length,
        });
      }
    }
    return [...groups.values()];
  }, [editableLots]);

  const mergedPayload = useMemo(() => mergeAutoAssignLots(editableLots), [editableLots]);
  const totalCells = useMemo(
    () => mergedPayload.reduce((sum, lot) => sum + lot.taskIds.length, 0),
    [mergedPayload],
  );
  const willMerge = mergedPayload.length < editableLots.length;
  const skippedStages = plan?.skipped ?? [];
  const hadInitialLots = (plan?.lots?.length ?? 0) > 0;

  const formatScopeLabel = (pageNumbers: number[]) => {
    if (!pageNumbers || pageNumbers.length === 0) {
      return t('taskGridV3.autoAssign.wholeChapter');
    }
    const compact = formatCompactPageNumbers(pageNumbers);
    if (!compact) return t('taskGridV3.autoAssign.wholeChapter');
    if (!compact.includes('–') && !compact.includes(',')) {
      return t('taskGridV3.autoAssign.singlePage', { page: compact });
    }
    return t('taskGridV3.autoAssign.pageRange', { ranges: compact });
  };

  const handleChangeAssignee = (clientKey: string, nextUserId: string) => {
    const member = activeMembers.find((m) => m.userId === nextUserId);
    const nextName = member ? member.fullName || member.email.split('@')[0] : '';
    setEditableLots((prev) =>
      prev.map((lot) =>
        lot.clientKey === clientKey
          ? { ...lot, assigneeUserId: nextUserId, assigneeName: nextName }
          : lot,
      ),
    );
  };

  const handleChangeDueDate = (clientKey: string, dueDateInput: string) => {
    setEditableLots((prev) =>
      prev.map((lot) => (lot.clientKey === clientKey ? { ...lot, dueDateInput } : lot)),
    );
  };

  const handleChangeBrief = (clientKey: string, briefInput: string) => {
    setEditableLots((prev) =>
      prev.map((lot) => (lot.clientKey === clientKey ? { ...lot, briefInput } : lot)),
    );
  };

  const handleRemoveLot = (clientKey: string) => {
    setEditableLots((prev) => prev.filter((lot) => lot.clientKey !== clientKey));
  };

  // ASG-09: mọi lô giao phải có hạn
  const missingDueCount = editableLots.filter(
    (lot) => lot.assigneeUserId && lot.taskIds.length > 0 && !lot.dueDateInput,
  ).length;
  const canConfirm = !loading && !submitting && mergedPayload.length > 0 && missingDueCount === 0;

  return (
    <Modal
      isOpen={isOpen}
      size='lg'
      dismissible={!submitting}
      title={t('taskGridV3.autoAssign.title')}
      description={t('taskGridV3.autoAssign.description')}
      closeLabel={t('taskGridV3.autoAssign.closeLabel')}
      onClose={onClose}
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-2'>
          <div className='text-xs text-studio-ink-muted'>
            {mergedPayload.length > 0 && (
              <span>
                {t('taskGridV3.autoAssign.summary', {
                  taskCount: totalCells,
                  lotCount: mergedPayload.length,
                })}
                {willMerge && (
                  <span className='ml-1 text-studio-ink-subtle'>
                    {t('taskGridV3.autoAssign.mergedNotice')}
                  </span>
                )}
              </span>
            )}
            {missingDueCount > 0 && (
              <span
                role='alert'
                data-testid='auto-assign-missing-due'
                className='ml-2 text-rose-700'
              >
                {t('taskGridV3.autoAssign.missingDue', { count: missingDueCount })}
              </span>
            )}
          </div>
          <div className='flex items-center gap-2'>
            <button
              type='button'
              disabled={submitting}
              onClick={onClose}
              className='rounded-lg border border-studio-line bg-studio-paper-pure hover:bg-studio-paper-warm px-3 py-1.5 text-xs font-semibold text-studio-ink-muted disabled:opacity-50 cursor-pointer'
            >
              {t('taskGridV3.autoAssign.cancelBtn')}
            </button>
            <button
              type='button'
              data-testid='auto-assign-confirm-btn'
              disabled={!canConfirm}
              onClick={() => onConfirm(mergedPayload)}
              className='inline-flex items-center gap-1.5 rounded-lg bg-[#171717] hover:bg-black text-white px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer'
            >
              {submitting && <Loader2 className='h-3.5 w-3.5 animate-spin' />}
              <span>
                {submitting
                  ? t('taskGridV3.autoAssign.confirmingBtn')
                  : totalCells > 0
                    ? t('taskGridV3.autoAssign.confirmBtn', { count: totalCells })
                    : t('taskGridV3.autoAssign.confirmBtnEmpty')}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <div className='space-y-4'>
        {errorMessage && (
          <div
            role='alert'
            data-testid='auto-assign-error'
            className='rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-2'
          >
            <div className='flex items-start gap-2'>
              <AlertCircle className='h-4 w-4 shrink-0 text-rose-600 mt-0.5' />
              <div className='space-y-1 min-w-0'>
                <div className='font-medium whitespace-pre-line break-words'>{errorMessage}</div>
                {isConflict && (
                  <div className='text-rose-700'>{t('taskGridV3.autoAssign.conflictHint')}</div>
                )}
              </div>
            </div>
            {(isConflict || !plan) && (
              <div>
                <button
                  type='button'
                  data-testid='auto-assign-reload-btn'
                  disabled={loading || submitting}
                  onClick={onReloadPlan}
                  className='inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-studio-paper-pure hover:bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-900 disabled:opacity-50 cursor-pointer'
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                  <span>{t('taskGridV3.autoAssign.reloadPlanBtn')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div className='py-10 text-center text-xs text-studio-ink-subtle'>
            <Loader2 className='h-5 w-5 animate-spin mx-auto mb-2 text-studio-accent' />
            <span>{t('taskGridV3.autoAssign.loading')}</span>
          </div>
        ) : plan ? (
          <>
            {groupedStages.length === 0 ? (
              <div
                data-testid='auto-assign-empty'
                className='rounded-xl border border-dashed border-studio-line bg-studio-paper-warm p-6 text-center space-y-2 text-xs text-studio-ink-muted'
              >
                <div>
                  {hadInitialLots
                    ? t('taskGridV3.autoAssign.emptyAllRemoved')
                    : t('taskGridV3.autoAssign.emptyNoUnassigned')}
                </div>
                {hadInitialLots && (
                  <button
                    type='button'
                    data-testid='auto-assign-reload-empty-btn'
                    disabled={loading || submitting}
                    onClick={onReloadPlan}
                    className='inline-flex items-center gap-1.5 rounded-lg border border-studio-line bg-studio-paper-pure hover:bg-studio-hover px-3 py-1.5 text-xs font-semibold text-studio-ink cursor-pointer'
                  >
                    <RefreshCw className='h-3 w-3' />
                    <span>{t('taskGridV3.autoAssign.reloadPlanBtn')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className='space-y-3'>
                {groupedStages.map((group) => (
                  <section
                    key={group.pipelineStageId}
                    data-testid={`auto-assign-stage-${group.pipelineStageId}`}
                    className='rounded-xl border border-studio-line-soft bg-studio-paper-pure overflow-hidden'
                  >
                    <div className='flex items-center justify-between gap-2 border-b border-studio-line-soft bg-studio-paper-warm px-3.5 py-2'>
                      <div className='flex items-center gap-2'>
                        <span className='text-xs font-bold text-studio-ink'>{group.stageName}</span>
                        {group.assignedRole && (
                          <span className='rounded bg-studio-track/80 px-1.5 py-0.5 text-xs font-mono text-studio-ink-muted'>
                            {group.assignedRole}
                          </span>
                        )}
                      </div>
                      <span className='text-xs font-mono font-semibold text-studio-ink-muted'>
                        {t('taskGridV3.autoAssign.cellCount', { count: group.totalCells })}
                      </span>
                    </div>

                    <div className='divide-y divide-studio-line-soft'>
                      {group.lots.map((lot) => {
                        const scopeLabel = formatScopeLabel(lot.pageNumbers);
                        const roleUpper = lot.assignedRole
                          ? String(lot.assignedRole).trim().toUpperCase()
                          : '';
                        // A6/BR-31: Artist được nhận Letter
                        const allowedRoles =
                          roleUpper === 'LETTERER' ? ['LETTERER', 'ARTIST'] : [roleUpper];
                        const eligible = roleUpper
                          ? activeMembers.filter((m) =>
                              allowedRoles.includes(
                                String(m.role || '')
                                  .trim()
                                  .toUpperCase(),
                              ),
                            )
                          : activeMembers;
                        const hasCurrentInEligible = eligible.some(
                          (m) => m.userId === lot.assigneeUserId,
                        );
                        const fallbackLabel =
                          lot.assigneeName?.trim() || getMemberName(lot.assigneeUserId);
                        const openLoad = openLoadByUserId.get(lot.assigneeUserId);
                        const isDueDateInPast = Boolean(
                          lot.dueDateInput && lot.dueDateInput < todayDateInput,
                        );
                        const dueInputId = `auto-assign-due-${lot.clientKey}`;
                        const briefInputId = `auto-assign-brief-${lot.clientKey}`;

                        return (
                          <div
                            key={lot.clientKey}
                            data-testid={`auto-assign-lot-${lot.clientKey}`}
                            className='space-y-2 px-3.5 py-2.5 text-xs'
                          >
                            <div className='flex flex-wrap items-center justify-between gap-2.5'>
                              <div className='min-w-0 flex-1 space-y-1'>
                                <div className='flex flex-wrap items-center gap-2'>
                                  <span className='font-semibold text-studio-ink'>
                                    {scopeLabel}
                                  </span>
                                  <span className='rounded bg-studio-hover border border-studio-line-soft px-1.5 py-0.5 text-xs font-mono font-semibold text-studio-ink-muted'>
                                    {t('taskGridV3.autoAssign.cellCount', {
                                      count: lot.taskIds.length,
                                    })}
                                  </span>
                                  {typeof lot.workUnits === 'number' && (
                                    <span className='rounded bg-studio-accent-soft border border-orange-200 px-1.5 py-0.5 text-xs font-mono font-semibold text-orange-800'>
                                      {t('taskGridV3.autoAssign.workUnits', {
                                        count: lot.workUnits,
                                      })}
                                    </span>
                                  )}
                                  {openLoad !== undefined && (
                                    <span className='text-xs text-studio-ink-subtle'>
                                      {openLoad.openWorkUnits !== undefined
                                        ? t('taskGridV3.autoAssign.openLoadWithUnits', {
                                            tasks: openLoad.openTaskCount,
                                            units: openLoad.openWorkUnits,
                                          })
                                        : t('taskGridV3.autoAssign.openTaskCount', {
                                            count: openLoad.openTaskCount,
                                          })}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className='flex items-center gap-2'>
                                <select
                                  aria-label={t('taskGridV3.autoAssign.assigneeSelectLabel', {
                                    stage: lot.stageName,
                                    scope: scopeLabel,
                                  })}
                                  value={lot.assigneeUserId}
                                  disabled={submitting}
                                  onChange={(e) =>
                                    handleChangeAssignee(lot.clientKey, e.target.value)
                                  }
                                  className='rounded-lg border border-studio-line bg-studio-paper-pure px-2.5 py-1 text-xs text-studio-ink min-w-[160px] disabled:opacity-50'
                                >
                                  {!hasCurrentInEligible && lot.assigneeUserId && (
                                    <option value={lot.assigneeUserId}>{fallbackLabel}</option>
                                  )}
                                  {eligible.map((m) => (
                                    <option key={m.userId} value={m.userId}>
                                      {m.fullName || m.email.split('@')[0]}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type='button'
                                  disabled={submitting}
                                  aria-label={t('taskGridV3.autoAssign.removeLotLabel', {
                                    stage: lot.stageName,
                                    scope: scopeLabel,
                                  })}
                                  onClick={() => handleRemoveLot(lot.clientKey)}
                                  className='inline-flex items-center gap-1 rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 px-2 py-1 text-xs font-medium text-studio-ink-muted disabled:opacity-50 cursor-pointer'
                                >
                                  <Trash2 className='h-3 w-3' />
                                  <span>{t('taskGridV3.autoAssign.removeLotBtn')}</span>
                                </button>
                              </div>
                            </div>

                            <div className='grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5'>
                              <div className='space-y-1'>
                                <label
                                  htmlFor={dueInputId}
                                  className='block text-xs font-medium text-studio-ink-muted'
                                >
                                  {t('taskGridV3.autoAssign.dueDateLabel')}
                                </label>
                                <input
                                  id={dueInputId}
                                  type='date'
                                  aria-label={t('taskGridV3.autoAssign.dueDateAriaLabel', {
                                    stage: lot.stageName,
                                    scope: scopeLabel,
                                  })}
                                  value={lot.dueDateInput}
                                  disabled={submitting}
                                  onChange={(e) =>
                                    handleChangeDueDate(lot.clientKey, e.target.value)
                                  }
                                  className={`w-full rounded-lg border bg-studio-paper-pure px-2.5 py-1 text-xs text-studio-ink disabled:opacity-50 ${
                                    isDueDateInPast ? 'border-amber-400' : 'border-studio-line'
                                  }`}
                                />
                                {isDueDateInPast && (
                                  <div
                                    data-testid={`auto-assign-past-due-${lot.clientKey}`}
                                    className='flex items-center gap-1 text-xs text-amber-700'
                                  >
                                    <AlertTriangle className='h-3 w-3 shrink-0' />
                                    <span>{t('taskGridV3.autoAssign.pastDueWarning')}</span>
                                  </div>
                                )}
                              </div>

                              <div className='space-y-1'>
                                <label
                                  htmlFor={briefInputId}
                                  className='block text-xs font-medium text-studio-ink-muted'
                                >
                                  {t('taskGridV3.autoAssign.briefLabel')}
                                </label>
                                <input
                                  id={briefInputId}
                                  type='text'
                                  aria-label={t('taskGridV3.autoAssign.briefAriaLabel', {
                                    stage: lot.stageName,
                                    scope: scopeLabel,
                                  })}
                                  value={lot.briefInput}
                                  disabled={submitting}
                                  onChange={(e) => handleChangeBrief(lot.clientKey, e.target.value)}
                                  placeholder={t('taskGridV3.autoAssign.briefPlaceholder')}
                                  className='w-full rounded-lg border border-studio-line bg-studio-paper-pure px-2.5 py-1 text-xs text-studio-ink disabled:opacity-50'
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {skippedStages.length > 0 && (
              <section
                data-testid='auto-assign-skipped'
                className='rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1.5 text-xs'
              >
                <div className='flex items-center gap-1.5 font-bold text-amber-900'>
                  <AlertTriangle className='h-3.5 w-3.5 text-amber-600 shrink-0' />
                  <span>
                    {t('taskGridV3.autoAssign.skippedTitle', { count: skippedStages.length })}
                  </span>
                </div>
                <ul className='space-y-1 text-amber-900'>
                  {skippedStages.map((s) => (
                    <li
                      key={s.pipelineStageId}
                      className='flex flex-wrap items-baseline justify-between gap-2 rounded bg-studio-paper-pure/70 border border-amber-200/70 px-2.5 py-1.5'
                    >
                      <span className='font-semibold'>
                        {s.stageName}{' '}
                        <span className='font-mono font-normal text-amber-800'>
                          ({t('taskGridV3.autoAssign.cellCount', { count: s.taskCount })})
                        </span>
                      </span>
                      <span className='text-amber-800'>{s.reason}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : null}
      </div>
    </Modal>
  );
};
