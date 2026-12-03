import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import type { SurfaceTone } from '@/shared/ui/Surface';
import { SegTabPanel, SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { buildChapterProductionUrl } from '@/app/routePaths';
import type { ChapterReadinessDto } from '@/services/chapter.service';
import { cn } from '@/lib/utils';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import {
  CHAPTER_TAB_OF_OVERVIEW_TAB,
  OVERVIEW_TAB_OF_PHASE,
  getAcceptanceState,
  getBibleRemaining,
  getProductionPageProgress,
  getScriptState,
  isChapterScheduledRelease,
  isDueDatePassed,
  type AcceptanceState,
  type OverviewPhaseTab,
  type ScriptState,
} from '../../lib/seriesOverview';

const TAB_ORDER: readonly OverviewPhaseTab[] = ['preprod', 'production', 'acceptance'];

const SCRIPT_TONE: Record<ScriptState, SurfaceTone> = {
  draft: 'info',
  inReview: 'warning',
  frozen: 'success',
};

const ACCEPTANCE_TONE: Record<AcceptanceState, SurfaceTone> = {
  waitingProducer: 'warning',
  approvedWaitingHandoff: 'info',
  handedOff: 'success',
};

export interface ChapterPhaseTabsProps {
  workspaceId: string;
  seriesId: string;
  /** Chương chưa phát hành, đã sắp theo số chương. */
  chapters: ProducerChapterInfo[];
  readiness: Map<string, ChapterReadinessDto | null>;
  readinessErrors: Map<string, boolean>;
  onRetryReadiness: () => void;
  now: number;
}

interface ReadinessCellProps {
  readiness: ChapterReadinessDto | null | undefined;
  failed: boolean;
  onRetry: () => void;
  children: (readiness: ChapterReadinessDto) => React.ReactNode;
}

const ReadinessCell: React.FC<ReadinessCellProps> = ({ readiness, failed, onRetry, children }) => {
  const { t } = useTranslation('production');
  if (failed) {
    return (
      <InlineRetry message={t('producerOverview.panels.preReadinessError')} onRetry={onRetry} />
    );
  }
  if (!readiness) return <span className='text-studio-ink-faint'>…</span>;
  return <>{children(readiness)}</>;
};

export const ChapterPhaseTabs: React.FC<ChapterPhaseTabsProps> = ({
  workspaceId,
  seriesId,
  chapters,
  readiness,
  readinessErrors,
  onRetryReadiness,
  now,
}) => {
  const { t } = useTranslation('production');
  const navigate = useNavigate();

  const byTab = useMemo(() => {
    const groups: Record<OverviewPhaseTab, ProducerChapterInfo[]> = {
      preprod: [],
      production: [],
      acceptance: [],
    };
    for (const c of chapters) {
      const tab = OVERVIEW_TAB_OF_PHASE[c.phase];
      if (tab) groups[tab].push(c);
    }
    return groups;
  }, [chapters]);

  // Mở sẵn tab có chương, ưu tiên Sản xuất; người dùng chọn tab nào thì giữ tab đó.
  const [picked, setPicked] = useState<OverviewPhaseTab | null>(null);
  const activeTab: OverviewPhaseTab =
    picked ??
    (['production', 'acceptance', 'preprod'] as const).find((id) => byTab[id].length > 0) ??
    'preprod';

  const tabItems: SegTabItem[] = TAB_ORDER.map((id) => ({
    id,
    label: t(`producerOverview.phaseTabs.${id}`),
    count: byTab[id].length,
    testId: `overview-tab-${id}`,
  }));

  const openReviewBoard = (chapterId: string) =>
    navigate(
      buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId,
        tab: CHAPTER_TAB_OF_OVERVIEW_TAB[activeTab],
      }),
    );

  const renderStatus = (c: ProducerChapterInfo): React.ReactNode => {
    const ready = readiness.get(c.chapter.id);
    const failed = readinessErrors.get(c.chapter.id) === true;

    if (activeTab === 'acceptance') {
      const state = getAcceptanceState(c);
      const scheduled = isChapterScheduledRelease(c.chapter, now) && c.chapter.publishedAt;
      return (
        <div className='flex flex-wrap items-center gap-1.5'>
          <Badge size='sm' tone={ACCEPTANCE_TONE[state]} dot>
            {t(`producerOverview.phaseTabs.acceptanceState.${state}`)}
          </Badge>
          {scheduled && (
            <span className='text-studio-ink-subtle dark:text-stone-400'>
              {t('producerOverview.table.waitScheduledRelease', { date: formatDate(scheduled) })}
            </span>
          )}
        </div>
      );
    }

    if (activeTab === 'preprod') {
      return (
        <ReadinessCell readiness={ready} failed={failed} onRetry={onRetryReadiness}>
          {(r) => {
            const script = getScriptState(r);
            const bibleRemaining = getBibleRemaining(r);
            return (
              <div className='flex flex-wrap items-center gap-1.5'>
                <Badge size='sm' tone={SCRIPT_TONE[script]} dot>
                  {t('producerOverview.phaseTabs.scriptLabel')}:{' '}
                  {t(`producerOverview.phaseTabs.scriptState.${script}`)}
                </Badge>
                <Badge size='sm' tone={bibleRemaining > 0 ? 'warning' : 'success'} dot>
                  {t('producerOverview.phaseTabs.bibleLabel')}:{' '}
                  {bibleRemaining > 0
                    ? t('producerOverview.phaseTabs.bibleRemaining', { count: bibleRemaining })
                    : t('producerOverview.phaseTabs.bibleReady')}
                </Badge>
              </div>
            );
          }}
        </ReadinessCell>
      );
    }

    return (
      <ReadinessCell readiness={ready} failed={failed} onRetry={onRetryReadiness}>
        {(r) => {
          const { firstStage, allDone, totalPages } = getProductionPageProgress(r);
          if (totalPages === 0) {
            return (
              <span className='text-studio-ink-subtle dark:text-stone-400'>
                {t('producerOverview.table.waitNoTasks')}
              </span>
            );
          }
          return (
            <div className='grid gap-1.5 min-w-[180px] max-w-[260px]'>
              {firstStage && (
                <ProgressLine
                  label={t('producerOverview.phaseTabs.firstStageProgress', {
                    stage: firstStage.name,
                    done: firstStage.done,
                    total: totalPages,
                  })}
                  value={firstStage.done}
                  max={totalPages}
                  tone='info'
                />
              )}
              <ProgressLine
                label={t('producerOverview.phaseTabs.allDoneProgress', {
                  done: allDone,
                  total: totalPages,
                })}
                value={allDone}
                max={totalPages}
                tone='success'
              />
            </div>
          );
        }}
      </ReadinessCell>
    );
  };

  const rows = byTab[activeTab];

  return (
    <div className='space-y-3'>
      <SegTabs
        items={tabItems}
        value={activeTab}
        onChange={(id) => setPicked(id as OverviewPhaseTab)}
        aria-label={t('producerOverview.phaseTabs.tablistAria')}
        sliding
      />
      <SegTabPanel
        value={activeTab}
        order={TAB_ORDER}
        data-testid={`overview-tabpanel-${activeTab}`}
      >
        {rows.length === 0 ? (
          <div className='text-xs text-studio-ink-subtle py-6 text-center'>
            {t(`producerOverview.phaseTabs.empty.${activeTab}`)}
          </div>
        ) : (
          <ul className='divide-y divide-studio-line-soft dark:divide-stone-800'>
            {rows.map((c) => {
              const isOverdue = isDueDatePassed(c.targetReleaseDate, now);
              return (
                <li
                  key={c.chapter.id}
                  data-testid={`overview-row-${c.chapter.id}`}
                  className='py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2'
                >
                  <div className='min-w-[160px] flex-1'>
                    <Link
                      to={buildChapterProductionUrl(workspaceId, seriesId, {
                        chapterId: c.chapter.id,
                      })}
                      className='font-semibold text-studio-ink dark:text-stone-100 hover:text-accent focus-ring rounded transition-colors'
                    >
                      Ch.{c.chapter.chapterNumber}
                      {c.chapter.title ? ` · ${c.chapter.title}` : ''}
                    </Link>
                    <div className='text-studio-ink-subtle dark:text-stone-400'>
                      {c.pageCount > 0
                        ? t('producerOverview.table.pagesUnit', { count: c.pageCount })
                        : '—'}
                      {c.targetReleaseDate && (
                        <span
                          className={cn(isOverdue && toneTokens.bad.text)}
                          title={isOverdue ? t('producerOverview.table.overdueDue') : undefined}
                        >
                          {' · '}
                          {t('producerOverview.phaseTabs.due', {
                            date: formatDate(c.targetReleaseDate),
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className='flex-[2] min-w-[200px]'>{renderStatus(c)}</div>
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={() => openReviewBoard(c.chapter.id)}
                    data-testid={`open-review-board-${c.chapter.id}`}
                  >
                    {t('producerOverview.phaseTabs.openReviewBoard')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </SegTabPanel>
    </div>
  );
};

const ProgressLine: React.FC<{
  label: string;
  value: number;
  max: number;
  tone: SurfaceTone;
}> = ({ label, value, max, tone }) => (
  <div className='grid gap-1'>
    <span className='tabular-nums text-studio-ink-muted dark:text-stone-300'>{label}</span>
    <ProgressBar value={value} max={max} tone={tone} label={label} className='h-1.5' />
  </div>
);
