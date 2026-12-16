import { workStageLabel } from '@/shared/lib/workDisplay';
import { taskGridQueryKey as defaultTaskGridQueryKey } from '@/shared/lib/chapterQueryKeys';
import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { GitBranch, ArrowRight, ChevronRight, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { StageLegend } from '@/shared/ui/dashboard/StageLegend';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { buildPipelineSummary, type PipelineStageSummary } from './pipelineSummary';
import { StageMiniBar } from './StageMiniBar';

const cellBase =
  'rounded-[10px] p-2.5 border transition-colors select-none flex flex-col justify-between gap-1.5';
const cellFlex = 'flex-1 min-w-0 max-xl:min-w-[140px]';
const cellAccent =
  'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)] bg-studio-accent-soft/20 dark:bg-orange-950/10';
const cellIdle =
  'border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900';
const countChip = 'px-1.5 py-0.5 rounded text-xs font-medium border';

export interface PipelineChapterInfo {
  chapter: ChapterDto;
  phase: ChapterProductionPhase;
  locked?: boolean;
}

export interface PipelineTabProps {
  chapterInfo: PipelineChapterInfo;
  onNavigateTab: (tab: string, stageId?: string) => void;
  /** Hides the producer sign-off and hand-off buttons; the cell shows the waiting state instead. */
  readOnly?: boolean;
  /** Shares the task-grid cache with the host view. */
  taskGridQueryKey?: readonly unknown[];
  /** Stage cells open the grid tab filtered to that stage; off for roles without a grid tab. */
  stageNavigation?: boolean;
  /** Stages running in parallel after the layout gate (shown with "∥" instead of an arrow). */
  parallelStageIds?: readonly string[];
  /** Stage after which the layout gate sits; omitted = first stage, null = no gate. */
  gateStageId?: string | null;
  /** Series pipeline stages already loaded by the host view; skips the component's own fetch. */
  pipelineStages?: PipelineTabStagesSource;
}

export interface PipelineTabStagesSource {
  stages: PipelineStageDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

export const PipelineTab: React.FC<PipelineTabProps> = ({
  chapterInfo,
  onNavigateTab,
  readOnly = false,
  taskGridQueryKey,
  stageNavigation = true,
  parallelStageIds = [],
  gateStageId,
  pipelineStages: providedStages,
}) => {
  const { t, lang } = useTranslation('production');
  const { chapter, phase, locked = false } = chapterInfo;
  const isPreProduction = phase === 'preProduction';

  const {
    data: taskGrid,
    isPending: isPendingGrid,
    isError: isErrorGrid,
    refetch: refetchGrid,
  } = useQuery({
    queryKey: taskGridQueryKey ?? defaultTaskGridQueryKey(chapter.id),
    queryFn: () => assignmentService.getTaskGrid(chapter.id),
    enabled: Boolean(chapter.id) && !isPreProduction,
  });

  const stagesQuery = useQuery({
    queryKey: ['series', chapter.seriesId, 'pipelineStages', 'strict'],
    queryFn: () => pipelineService.fetchPipelineStages(chapter.seriesId),
    enabled: Boolean(chapter.seriesId) && !isPreProduction && !providedStages,
  });
  const providedStageList = providedStages?.stages;
  const pipelineStages = useMemo(
    () => providedStageList ?? stagesQuery.data ?? [],
    [providedStageList, stagesQuery.data],
  );
  const isPendingStages = providedStages ? providedStages.isLoading : stagesQuery.isPending;
  const isErrorStages = providedStages ? providedStages.isError : stagesQuery.isError;
  const refetchStages = providedStages ? providedStages.onRetry : () => void stagesQuery.refetch();

  const stages = useMemo(() => {
    return taskGrid?.stages?.length ? taskGrid.stages : pipelineStages;
  }, [taskGrid?.stages, pipelineStages]);

  const summary = useMemo(() => {
    return buildPipelineSummary(taskGrid, stages, phase, locked, gateStageId);
  }, [taskGrid, stages, phase, locked, gateStageId]);

  const totalPages = summary.totalPages || chapter.pagesCount || 0;

  if (isPreProduction) {
    return (
      <div className='p-8 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-studio-paper-pure text-center'>
        <GitBranch className='w-10 h-10 mx-auto mb-3 text-studio-ink-faint dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-studio-ink dark:text-stone-200 mb-1'>
          {t(
            'production.pipelineTab.notStartedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa bắt đầu sản xuất.',
          )}
        </h3>
        <p className='text-xs text-studio-ink-subtle dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.pipelineTab.notStartedDesc',
            'Chương cần hoàn thành các điều kiện ở Tiền sản xuất trước khi chuyển vào dây chuyền sản xuất.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-studio-ink-muted dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>
            {readOnly
              ? t('production.pipelineTab.viewScript')
              : t('production.pipelineTab.viewPreBtn', 'Xem tiền sản xuất')}
          </span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  const renderStageCell = (stage: PipelineStageSummary) => {
    const { done, review, doing, fix, todo, total } = stage;
    const openGrid = () => onNavigateTab('grid', stage.id);
    const interactiveProps = stageNavigation
      ? {
          role: 'button',
          tabIndex: 0,
          onClick: openGrid,
          onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openGrid();
            }
          },
        }
      : {};

    return (
      <div
        key={stage.id}
        {...interactiveProps}
        data-testid={`pipeline-stage-${stage.id}`}
        className={cn(
          cellBase,
          cellFlex,
          stageNavigation && 'cursor-pointer focus-ring',
          stage.hasAccentBorder
            ? cellAccent
            : cn(cellIdle, stageNavigation && 'hover:border-stone-400 dark:hover:border-stone-600'),
        )}
      >
        <span className='font-bold text-xs text-studio-ink dark:text-stone-100 truncate'>
          {workStageLabel(stage.name, lang)}
        </span>
        {parallelStageIds.includes(stage.id) && (
          <span className='text-xs text-studio-ink-subtle dark:text-stone-400 truncate'>
            {t('production.pipelineTab.parallelSub')}
          </span>
        )}
        <StageMiniBar stages={{ done, review, doing, fix, todo }} />
        <div className='flex flex-wrap items-center gap-1 text-xs text-studio-ink-muted dark:text-stone-300'>
          <span className='mr-auto whitespace-nowrap'>
            <strong className='font-semibold text-studio-ink dark:text-stone-100 tabular-nums'>
              {done}/{total}
            </strong>{' '}
            {t('production.pipelineTab.doneLabel')}
          </span>
          {fix > 0 && (
            <span className={cn(countChip, toneTokens.bad.chip)}>
              {fix} {t('production.pipelineTab.fixLabel')}
            </span>
          )}
          {review > 0 && (
            <span className={cn(countChip, toneTokens.warn.chip)}>
              {review} {t('production.pipelineTab.reviewLabel')}
            </span>
          )}
        </div>
      </div>
    );
  };

  const arrow = (
    <ChevronRight
      className='size-3.5 shrink-0 self-center text-studio-ink-faint dark:text-stone-600'
      aria-hidden='true'
    />
  );

  const separator = (stageId: string) =>
    parallelStageIds.includes(stageId) ? (
      <span
        className='shrink-0 self-center text-sm font-bold text-blue-600 dark:text-blue-400'
        title={t('production.pipelineTab.parallelArrowTitle')}
      >
        ∥
      </span>
    ) : (
      arrow
    );

  const renderBody = () => {
    if (isErrorGrid) {
      return (
        <InlineRetry
          message={t('production.pipelineTab.gridError')}
          onRetry={() => void refetchGrid()}
        />
      );
    }
    if (!taskGrid?.stages?.length && isErrorStages) {
      return (
        <InlineRetry message={t('production.pipelineTab.stagesError')} onRetry={refetchStages} />
      );
    }
    if (isPendingGrid || (!taskGrid?.stages?.length && isPendingStages)) {
      return (
        <div className='flex gap-2' aria-busy='true'>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className='h-[76px] flex-1' />
          ))}
        </div>
      );
    }

    if (summary.allStages.length === 0) {
      return (
        <p className='py-6 text-center text-xs text-studio-ink-subtle dark:text-stone-400'>
          {t('production.pipelineTab.noStages')}
        </p>
      );
    }

    const gate = summary.layoutGate;
    const nextStageName = workStageLabel(summary.stagesAfterGate[0]?.name ?? '', lang);
    const gateLabel = [
      t('production.pipelineTab.layoutGate'),
      nextStageName ? t('production.pipelineTab.gateBefore', { stage: nextStageName }) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const finalReview = summary.finalReview;
    const signOff = summary.producerSignOff;

    return (
      <div className='flex items-stretch gap-1.5 pt-1 max-xl:overflow-x-auto max-xl:pb-2'>
        {summary.stagesBeforeGate.map((st, idx) => (
          <React.Fragment key={st.id}>
            {idx > 0 && separator(st.id)}
            {renderStageCell(st)}
          </React.Fragment>
        ))}

        {gate && (
          <>
            {arrow}
            <div
              role='img'
              aria-label={`${gateLabel}: ${gate.approvedCount}/${gate.total}`}
              title={gateLabel}
              data-testid='pipeline-layout-gate'
              className={cn(
                cellBase,
                'w-[76px] shrink-0 items-center text-center border-dashed',
                gate.hasAccentBorder
                  ? cellAccent
                  : 'border-studio-line dark:border-stone-700 bg-studio-paper-pure dark:bg-stone-900',
              )}
            >
              <ShieldCheck
                className={cn(
                  'size-4',
                  gate.waitingReviewCount > 0 ? toneTokens.warn.text : toneTokens.ok.text,
                )}
                aria-hidden='true'
              />
              <strong className='text-xs font-semibold text-studio-ink dark:text-stone-100 tabular-nums'>
                {gate.approvedCount}/{gate.total}
              </strong>
              {gate.waitingReviewCount > 0 && (
                <span className={cn(countChip, toneTokens.warn.chip)}>
                  {gate.waitingReviewCount} {t('production.pipelineTab.reviewLabel')}
                </span>
              )}
            </div>
          </>
        )}

        {summary.stagesAfterGate.map((st) => (
          <React.Fragment key={st.id}>
            {separator(st.id)}
            {renderStageCell(st)}
          </React.Fragment>
        ))}

        {arrow}
        <div
          data-testid='pipeline-final-review'
          className={cn(cellBase, cellFlex, finalReview.hasAccentBorder ? cellAccent : cellIdle)}
        >
          <span
            className='font-bold text-xs text-studio-ink dark:text-stone-100 truncate'
            title={t('production.pipelineTab.finalReviewSub')}
          >
            {t('production.pipelineTab.finalGate')}
          </span>
          <StageMiniBar
            stages={{
              done: finalReview.approvedCount,
              todo: Math.max(0, finalReview.total - finalReview.approvedCount),
            }}
          />
          <span className='text-xs text-studio-ink-muted dark:text-stone-300 whitespace-nowrap'>
            <strong className='font-semibold text-studio-ink dark:text-stone-100 tabular-nums'>
              {finalReview.approvedCount}/{finalReview.total}
            </strong>{' '}
            {t('production.pipelineTab.approvedLabel')}
          </span>
        </div>

        {arrow}
        <div
          data-testid='pipeline-signoff'
          className={cn(cellBase, cellFlex, signOff.hasAccentBorder ? cellAccent : cellIdle)}
        >
          <span
            className='font-bold text-xs text-studio-ink dark:text-stone-100 truncate'
            title={t('production.pipelineTab.producerSignOffSub')}
          >
            {t('production.pipelineTab.producerSignOff')}
          </span>
          {signOff.state === 'handed_off' ? (
            <span
              className={cn(
                'self-start px-2 py-0.5 rounded-full text-xs font-medium border',
                toneTokens.ok.chip,
              )}
            >
              {t('production.pipelineTab.handedOff')}
            </span>
          ) : readOnly && signOff.state !== 'not_ready' ? (
            <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
              {signOff.state === 'signed_off'
                ? t('production.pipelineTab.waitHandOff')
                : t('production.pipelineTab.waitProducer')}
            </span>
          ) : signOff.state === 'signed_off' || signOff.state === 'pending_signoff' ? (
            <button
              type='button'
              onClick={() => onNavigateTab('postproduction')}
              className='self-start px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs cursor-pointer shadow-sm transition-colors focus-ring'
            >
              {signOff.state === 'signed_off'
                ? t('production.pipelineTab.handOffBtn')
                : t('production.pipelineTab.signOffBtn')}
            </button>
          ) : (
            <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
              {t('production.pipelineTab.waitingReviewComplete')}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      <Panel
        title={
          readOnly
            ? t('production.pipelineTab.title', { pages: totalPages })
            : t('production.pipelineTab.panelTitle')
        }
        note={
          isPendingGrid
            ? undefined
            : readOnly
              ? stageNavigation
                ? t('production.pipelineTab.clickStageHint')
                : undefined
              : t('production.pipelineTab.panelNote', { count: totalPages })
        }
      >
        {renderBody()}
        <StageLegend className='mt-3 pt-3' />
      </Panel>
    </div>
  );
};
