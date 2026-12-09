import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, Plus, RotateCcw, Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { workRoleLabel } from '@/shared/lib/workDisplay';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { SeriesMemberDto } from '@/services/series.service';
import type { ProductionStageAssignmentRequest } from '@/services/chapter.service';
import { canHoldStageRole } from '@/shared/features/pipeline-board/productionBoard.utils';
import {
  buildGroups,
  gate1StageRole,
  rangeIssue,
  splitEven,
  suggestDueDates,
  toStageAssignments,
  unassignedPages,
  type PlanRange,
  type RangeIssue,
  type SplitGroup,
  type SplitMode,
} from '@/shared/lib/gate1SplitPlan';

const MODES: SplitMode[] = ['byPage', 'byStage', 'combined'];

export interface Gate1Workload {
  open: number;
  overdue: number;
}

/** Trạng thái chia việc Gate 1 (ASG-09); modal giữ để gửi, planner chỉ hiển thị. */
export const useGate1SplitPlan = (
  stages: PipelineStageDto[],
  pageNumbers: number[],
  members: SeriesMemberDto[],
  releaseDate?: string | null,
  /** ASG-10: mode mặc định của Series. */
  seriesDefaultMode?: SplitMode,
) => {
  const [mode, setModeState] = useState<SplitMode>('byPage');
  const [saveAsSeriesDefault, setSaveAsSeriesDefault] = useState(false);
  const [groups, setGroups] = useState<SplitGroup[]>([]);
  const [dueDates, setDueDates] = useState<Record<string, string>>({});
  const [firstStageOnly, setFirstStageOnly] = useState(false);

  const groupStages = useCallback(
    (g: Pick<SplitGroup, 'stageIds'>) => stages.filter((s) => g.stageIds.includes(s.id)),
    [stages],
  );

  const candidatesFor = useCallback(
    (g: Pick<SplitGroup, 'stageIds'>) => {
      const roles = groupStages(g).map((s) => gate1StageRole(s));
      const eligible = members.filter((m) => roles.every((r) => canHoldStageRole(r, m.seriesRole)));
      // A6: Letterer đứng trước ở công đoạn Letter, Artist vẫn chọn được.
      return roles.includes('LETTERER')
        ? [...eligible].sort(
            (a, b) =>
              Number(String(b.seriesRole).toUpperCase() === 'LETTERER') -
              Number(String(a.seriesRole).toUpperCase() === 'LETTERER'),
          )
        : eligible;
    },
    [groupStages, members],
  );

  const reset = useCallback(
    (nextMode: SplitMode) => {
      setGroups(
        buildGroups(nextMode, stages).map((g) => {
          const isLetter = groupStages(g).every((s) => gate1StageRole(s) === 'LETTERER');
          const letterers = isLetter
            ? members
                .filter((m) => String(m.seriesRole).toUpperCase() === 'LETTERER')
                .map((m) => m.userId)
            : [];
          const people = nextMode === 'byStage' ? letterers.slice(0, 1) : letterers;
          return { ...g, people, ranges: splitEven(pageNumbers, people) };
        }),
      );
    },
    [stages, members, pageNumbers, groupStages],
  );

  useEffect(() => {
    reset(mode);
    // Đổi dữ liệu nạp thì dựng lại kế hoạch; đổi mode đi qua setMode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reset]);

  // Chạy sau effect dựng kế hoạch ở trên nên mode mặc định của Series thắng.
  useEffect(() => {
    if (!seriesDefaultMode) return;
    setModeState(seriesDefaultMode);
    reset(seriesDefaultMode);
  }, [seriesDefaultMode, reset]);

  useEffect(() => {
    setDueDates(suggestDueDates(stages, new Date(), releaseDate));
  }, [stages, releaseDate]);

  const setMode = (next: SplitMode) => {
    setModeState(next);
    reset(next);
  };

  const togglePerson = (key: string, userId: string) =>
    setGroups((prev) =>
      prev.map((g) => {
        if (g.key !== key) return g;
        const people =
          mode === 'byStage'
            ? g.people[0] === userId
              ? []
              : [userId]
            : g.people.includes(userId)
              ? g.people.filter((p) => p !== userId)
              : [...g.people, userId];
        return { ...g, people, ranges: splitEven(pageNumbers, people) };
      }),
    );

  const setRange = (key: string, index: number, patch: Partial<PlanRange>) =>
    setGroups((prev) =>
      prev.map((g) =>
        g.key === key
          ? { ...g, ranges: g.ranges.map((r, i) => (i === index ? { ...r, ...patch } : r)) }
          : g,
      ),
    );

  const resplit = (key: string) =>
    setGroups((prev) =>
      prev.map((g) => (g.key === key ? { ...g, ranges: splitEven(pageNumbers, g.people) } : g)),
    );

  const issues = useMemo(
    () =>
      new Map(
        groups.flatMap((g) => {
          const issue = rangeIssue(pageNumbers, g.ranges);
          return issue ? [[g.key, issue] as const] : [];
        }),
      ),
    [groups, pageNumbers],
  );

  const assignments: ProductionStageAssignmentRequest[] = useMemo(
    () => toStageAssignments(groups, dueDates),
    [groups, dueDates],
  );

  const missingDue = stages.filter(
    (s) => assignments.some((a) => a.pipelineStageId === s.id) && !dueDates[s.id],
  );

  // BE từ chối khi công đoạn Artist đầu không có dải nào, bật hay tắt "Chỉ giao công đoạn đầu" cũng vậy.
  const firstStage = stages.find((s) => gate1StageRole(s) === 'ARTIST');
  const firstStageMissing =
    firstStage && !assignments.some((a) => a.pipelineStageId === firstStage.id)
      ? firstStage
      : undefined;

  return {
    mode,
    setMode,
    groups,
    dueDates,
    setDueDate: (stageId: string, value: string) =>
      setDueDates((prev) => ({ ...prev, [stageId]: value })),
    firstStageOnly,
    setFirstStageOnly,
    seriesDefaultMode,
    saveAsSeriesDefault: saveAsSeriesDefault && mode !== seriesDefaultMode,
    setSaveAsSeriesDefault,
    togglePerson,
    setRange,
    resplit,
    candidatesFor,
    groupStages,
    issues,
    assignments,
    missingDue,
    firstStage,
    firstStageMissing,
    // A5 chỉ cảnh báo trang trống, nhưng công đoạn đầu phải có người để chương chạy được.
    // ASG-09: mọi lô ở Gate 1 (kể cả phần kế hoạch R1 giao sau) phải có hạn.
    isValid: issues.size === 0 && missingDue.length === 0 && !firstStageMissing,
  };
};

export type Gate1SplitPlan = ReturnType<typeof useGate1SplitPlan>;

interface Gate1SplitPlannerProps {
  plan: Gate1SplitPlan;
  stages: PipelineStageDto[];
  pageNumbers: number[];
  members: SeriesMemberDto[];
  workload: Map<string, Gate1Workload>;
  /** Q45: chương AI bắt đầu được khi chưa giao ai. */
  canStartEmpty?: boolean;
}

export const Gate1SplitPlanner: React.FC<Gate1SplitPlannerProps> = ({
  plan,
  stages,
  pageNumbers,
  members,
  workload,
  canStartEmpty = false,
}) => {
  const { t, lang } = useTranslation('production');
  const k = (key: string) => `seriesChaptersModal.startProductionModal.split.${key}`;
  const nameOf = (userId: string) => {
    const m = members.find((x) => x.userId === userId);
    return m?.fullName || m?.email?.split('@')[0] || userId;
  };
  const isSkipped = (stageId: string) => plan.firstStageOnly && stageId !== plan.firstStage?.id;
  const blocked = !!plan.firstStageMissing && !(canStartEmpty && plan.assignments.length === 0);

  const issueText = (issue: RangeIssue) =>
    issue.kind === 'overlap'
      ? t('seriesChaptersModal.startProductionModal.conflictOverlap', {
          from1: issue.a.pageFrom,
          to1: issue.a.pageTo,
          from2: issue.b.pageFrom,
          to2: issue.b.pageTo,
        })
      : issue.kind === 'order'
        ? t('seriesChaptersModal.startProductionModal.conflictFromGreaterTo')
        : t('seriesChaptersModal.startProductionModal.conflictOutsideRange');

  const holderOf = (stageId: string, page: number) => {
    const group = plan.groups.find((g) => g.stageIds.includes(stageId));
    return group?.ranges.find((r) => r.assigneeId && r.pageFrom <= page && page <= r.pageTo)
      ?.assigneeId;
  };

  const summary = useMemo(() => {
    const byPerson = new Map<string, { cells: number; pages: Set<number> }>();
    for (const a of plan.assignments) {
      const entry = byPerson.get(a.assigneeId) ?? { cells: 0, pages: new Set<number>() };
      for (let n = a.pageFrom; n <= a.pageTo; n++) entry.pages.add(n);
      entry.cells += a.pageTo - a.pageFrom + 1;
      byPerson.set(a.assigneeId, entry);
    }
    return [...byPerson.entries()];
  }, [plan.assignments]);

  const missing = plan.groups
    .filter((g) => g.stageIds.some((id) => !isSkipped(id)))
    .map((g) => ({ g, pages: unassignedPages(pageNumbers, g.ranges) }))
    .filter((x) => x.pages.length > 0);

  if (stages.length === 0) {
    return (
      <div
        role='alert'
        data-testid='gate1-no-stages'
        className='rounded-xl border border-rose-200 bg-rose-50 p-3 flex items-center gap-2 text-rose-800 text-xs font-medium'
      >
        <AlertCircle className='w-4 h-4 text-rose-600 shrink-0' />
        {t(k('noStages'))}
      </div>
    );
  }

  return (
    <div
      className='rounded-xl border border-studio-line-soft bg-studio-paper-pure p-3.5 space-y-3 shadow-2xs'
      data-testid='gate1-split-planner'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <Users className='w-4 h-4 text-studio-accent' />
          <span className='font-bold text-xs text-studio-ink'>{t(k('title'))}</span>
        </div>
        <div
          className='flex items-center gap-1 p-0.5 bg-studio-hover rounded-lg border border-studio-line-soft'
          role='group'
        >
          {MODES.map((m) => (
            <button
              key={m}
              type='button'
              aria-pressed={plan.mode === m}
              onClick={() => plan.setMode(m)}
              data-testid={`gate1-mode-${m}`}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent ${
                plan.mode === m
                  ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                  : 'text-studio-ink-subtle hover:text-studio-ink-muted'
              }`}
            >
              {t(k(`mode.${m}`))}
            </button>
          ))}
        </div>
      </div>
      <p className='text-xs text-studio-ink-subtle'>{t(k(`modeHint.${plan.mode}`))}</p>

      {blocked && plan.firstStageMissing && (
        <div
          role='alert'
          data-testid='gate1-first-stage-missing'
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2'
        >
          <AlertCircle className='w-4 h-4 text-rose-600 shrink-0' />
          <span>{t(k('firstStageMissing'), { stage: plan.firstStageMissing.name })}</span>
        </div>
      )}

      {plan.missingDue.length > 0 && (
        <div
          role='alert'
          data-testid='gate1-missing-due'
          className='p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2'
        >
          <AlertCircle className='w-4 h-4 text-rose-600 shrink-0' />
          <span>{t(k('missingDue'), { stages: plan.missingDue.map((s) => s.name).join(', ') })}</span>
        </div>
      )}

      {plan.groups.map((g) => {
        const groupStages = plan.groupStages(g);
        const skipped = groupStages.every((s) => isSkipped(s.id));
        const issue = plan.issues.get(g.key);
        const needsFirstStagePerson =
          blocked && groupStages.some((s) => s.id === plan.firstStage?.id) && g.people.length === 0;
        return (
          <div
            key={g.key}
            data-testid={`gate1-group-${g.key}`}
            className={`rounded-lg border p-3 space-y-2.5 ${
              needsFirstStagePerson
                ? 'border-amber-300 bg-amber-50/40'
                : 'border-studio-line-soft bg-studio-paper-warm'
            } ${skipped ? 'opacity-60' : ''}`}
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span className='text-xs font-bold text-studio-ink'>
                {groupStages.map((s) => s.name).join(' · ')}
              </span>
              {skipped ? (
                <span className='text-xs text-studio-ink-subtle'>{t(k('autoLater'))}</span>
              ) : needsFirstStagePerson ? (
                <span className='text-[11px] font-semibold text-amber-800'>
                  {t(k('requiredBadge'), 'Bắt buộc')}
                </span>
              ) : null}
            </div>

            <div className='flex flex-wrap gap-1.5'>
              {plan.candidatesFor(g).map((m) => {
                const load = workload.get(m.userId);
                const picked = g.people.includes(m.userId);
                return (
                  <button
                    key={m.userId}
                    type='button'
                    aria-pressed={picked}
                    onClick={() => plan.togglePerson(g.key, m.userId)}
                    data-testid={`gate1-person-${g.key}-${m.userId}`}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent ${
                      picked
                        ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text font-semibold'
                        : 'border-studio-line bg-studio-paper-pure text-studio-ink-muted hover:border-studio-accent/60 hover:text-studio-ink'
                    }`}
                  >
                    {picked ? (
                      <Check className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
                    ) : (
                      <Plus className='w-3.5 h-3.5 shrink-0 text-studio-ink-subtle' aria-hidden='true' />
                    )}
                    <span>
                      {t(k('personChip'), {
                        name: nameOf(m.userId),
                        role: workRoleLabel(m.seriesRole ?? '', lang),
                        open: load?.open ?? 0,
                      })}
                    </span>
                  </button>
                );
              })}
              {plan.candidatesFor(g).length === 0 && (
                <span className='text-xs text-studio-ink-subtle'>{t(k('noCandidates'))}</span>
              )}
            </div>

            {g.ranges.length > 0 && (
              <div className='space-y-1.5'>
                {g.ranges.map((r, index) => (
                  <div
                    key={`${r.assigneeId}-${index}`}
                    className='flex flex-wrap items-center gap-2 text-xs'
                  >
                    <span className='min-w-28 font-medium text-studio-ink'>
                      {nameOf(r.assigneeId)}
                    </span>
                    <label className='flex items-center gap-1 text-studio-ink-subtle'>
                      {t('seriesChaptersModal.startProductionModal.fromPage')}
                      <input
                        type='number'
                        value={r.pageFrom}
                        onChange={(e) =>
                          plan.setRange(g.key, index, { pageFrom: Number(e.target.value) })
                        }
                        data-testid={`gate1-range-${g.key}-${index}-from`}
                        className='w-14 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-center font-mono font-bold text-studio-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                      />
                    </label>
                    <label className='flex items-center gap-1 text-studio-ink-subtle'>
                      {t('seriesChaptersModal.startProductionModal.toPage')}
                      <input
                        type='number'
                        value={r.pageTo}
                        onChange={(e) =>
                          plan.setRange(g.key, index, { pageTo: Number(e.target.value) })
                        }
                        data-testid={`gate1-range-${g.key}-${index}-to`}
                        className='w-14 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-center font-mono font-bold text-studio-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                      />
                    </label>
                    <span className='text-studio-ink-subtle'>
                      {t(k('pageCount'), { count: r.pageTo - r.pageFrom + 1 })}
                    </span>
                  </div>
                ))}
                {g.people.length > 1 && (
                  <button
                    type='button'
                    onClick={() => plan.resplit(g.key)}
                    className='inline-flex items-center gap-1 text-xs font-bold text-studio-accent-hover hover:text-studio-accent-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent rounded'
                  >
                    <RotateCcw className='w-3.5 h-3.5' aria-hidden='true' />
                    {t(k('resplit'))}
                  </button>
                )}
              </div>
            )}

            {issue && (
              <div
                role='alert'
                data-testid={`gate1-range-issue-${g.key}`}
                className='p-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center gap-2'
              >
                <AlertCircle className='w-4 h-4 text-rose-600 shrink-0' />
                {issueText(issue)}
              </div>
            )}

            <div className='grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-0.5'>
              {groupStages.map((s) => (
                <label
                  key={s.id}
                  className='flex flex-col gap-1 text-xs text-studio-ink-muted'
                >
                  <span className='font-medium'>{t(k('dueDate'), { stage: s.name })}</span>
                  <input
                    type='date'
                    value={plan.dueDates[s.id] ?? ''}
                    onChange={(e) => plan.setDueDate(s.id, e.target.value)}
                    data-testid={`gate1-due-${s.id}`}
                    className='w-full rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2.5 py-1.5 text-xs text-studio-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent'
                  />
                </label>
              ))}
            </div>
          </div>
        );
      })}

      <div className='pt-2.5 border-t border-studio-line-soft space-y-1.5'>
        <label className='inline-flex items-center gap-2 cursor-pointer font-semibold text-xs text-studio-ink'>
          <input
            type='checkbox'
            checked={plan.firstStageOnly}
            onChange={(e) => plan.setFirstStageOnly(e.target.checked)}
            data-testid='gate1-first-stage-only-checkbox'
            className='rounded border-studio-line accent-[#F97316] cursor-pointer'
          />
          {t('seriesChaptersModal.startProductionModal.firstStageOnlyLabel')}
        </label>
        <p
          className='text-xs text-studio-ink-subtle pl-6 leading-snug'
          data-testid='gate1-first-stage-only-hint'
        >
          {t('seriesChaptersModal.startProductionModal.firstStageOnlyHint', {
            stage: plan.firstStage?.name ?? '',
          })}
        </p>
        {plan.mode !== plan.seriesDefaultMode && (
          <>
            <label className='inline-flex items-center gap-2 cursor-pointer font-semibold text-xs text-studio-ink pt-1'>
              <input
                type='checkbox'
                checked={plan.saveAsSeriesDefault}
                onChange={(e) => plan.setSaveAsSeriesDefault(e.target.checked)}
                data-testid='gate1-save-default-mode'
                className='rounded border-studio-line accent-[#F97316] cursor-pointer'
              />
              {t(k('saveAsSeriesDefault'), { mode: t(k(`mode.${plan.mode}`)) })}
            </label>
            <p className='text-xs text-studio-ink-subtle pl-6 leading-snug'>
              {t(k('saveDefaultHint'))}
            </p>
          </>
        )}
      </div>

      {missing.length > 0 && (
        <div
          role='status'
          data-testid='gate1-unassigned-warning'
          className='rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 flex gap-2'
        >
          <AlertTriangle className='w-4 h-4 text-amber-600 shrink-0' />
          <div className='space-y-0.5'>
            <p className='font-semibold'>
              {t(k(blocked ? 'unassignedTitleBlocked' : 'unassignedTitle'))}
            </p>
            {missing.map(({ g, pages }) => (
              <p key={g.key}>
                {t(k('unassignedLine'), {
                  stage: plan
                    .groupStages(g)
                    .map((s) => s.name)
                    .join(' · '),
                  pages: pages.join(', '),
                })}
              </p>
            ))}
          </div>
        </div>
      )}

      {pageNumbers.length > 0 && (
        <div className='space-y-2'>
          <p className='text-xs font-bold text-studio-ink'>{t(k('previewTitle'))}</p>
          <div className='max-h-56 overflow-auto rounded-lg border border-studio-line-soft'>
            <table className='w-full text-xs' data-testid='gate1-preview'>
              <thead className='sticky top-0 bg-studio-paper-warm text-studio-ink-muted'>
                <tr>
                  <th scope='col' className='px-2 py-1.5 text-left font-semibold'>
                    {t(k('pageColumn'))}
                  </th>
                  {stages.map((s) => (
                    <th key={s.id} scope='col' className='px-2 py-1.5 text-left font-semibold'>
                      {s.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageNumbers.map((n) => (
                  <tr key={n} className='border-t border-studio-line-soft'>
                    <th
                      scope='row'
                      className='px-2 py-1 text-left font-mono font-bold text-studio-ink-muted'
                    >
                      {n}
                    </th>
                    {stages.map((s) => {
                      const holder = holderOf(s.id, n);
                      return (
                        <td
                          key={s.id}
                          className={`px-2 py-1 ${
                            isSkipped(s.id)
                              ? 'text-studio-ink-faint'
                              : holder
                                ? 'text-studio-ink'
                                : 'text-amber-700'
                          }`}
                        >
                          {holder
                            ? nameOf(holder)
                            : isSkipped(s.id)
                              ? t(k('autoLater'))
                              : t(k('noOne'))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {summary.length > 0 && (
            <ul
              className='flex flex-wrap gap-x-4 gap-y-1 text-xs text-studio-ink-muted'
              data-testid='gate1-person-summary'
            >
              {summary.map(([userId, s]) => (
                <li key={userId}>
                  {t(k('personSummary'), {
                    name: nameOf(userId),
                    pages: s.pages.size,
                    cells: s.cells,
                    open: workload.get(userId)?.open ?? 0,
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
