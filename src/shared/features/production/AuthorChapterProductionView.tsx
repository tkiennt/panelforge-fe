import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { PageHeader } from '@/shared/ui/Surface';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { useTranslation } from '@/lib/i18n';
import { buildArtistDeskUrl, buildScriptEditorUrl } from '@/app/routePaths';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesService } from '@/services/series.service';
import { stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
import { ChapterCardList } from './ChapterCardList';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { ChapterStageStepper, stageLabel } from './ChapterStageStepper';
import { PipelineTab } from './PipelineTab';
import { isChapterLocked, resolveChapterPhase } from './chapterPhaseUtils';
import { mapGridTaskStatus } from '@/shared/lib/taskGridSelection';
import { resolveApprovalGateStages } from './pipelineStages';

type AuthorRole = 'WRITER' | 'ARTIST';

const isLetterStage = (stage: { name: string; slug?: string; allowedRole?: string | null }) =>
  stage.allowedRole?.toUpperCase() === 'LETTERER' ||
  stageKindOf(stage.slug ?? '') === 'letter' ||
  stageKindOf(stage.name) === 'letter';

export function AuthorChapterProductionView({ role }: { role: AuthorRole }) {
  const { t, lang } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [showAll, setShowAll] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const isArtist = role === 'ARTIST';

  const series = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
  });
  const chapters = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
  });
  const progress = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
  });
  const pipeline = useQuery({
    queryKey: ['series-pipeline', seriesId],
    queryFn: () => pipelineService.getSeriesPipeline(seriesId),
  });
  const lots = useQuery({
    queryKey: ['author-series-lots', workspaceId, seriesId],
    queryFn: () =>
      assignmentService.getMyTaskLots(workspaceId, { seriesId, includeCompleted: true }),
  });
  const legacyAssignments = useQuery({
    queryKey: ['author-series-assignments', workspaceId, seriesId],
    queryFn: () => assignmentService.getMyWorkspaceAssignments(workspaceId, { seriesId }),
  });

  const belongsToRole = (item: {
    seriesId: string;
    assignedRole: string;
    stageName?: string | null;
  }) =>
    item.seriesId === seriesId &&
    item.assignedRole?.toUpperCase() === role &&
    (!isArtist || stageKindOf(item.stageName ?? '') !== 'letter');
  const myLots = (lots.data ?? []).filter(belongsToRole);
  const myAssignments = (legacyAssignments.data ?? []).filter(belongsToRole);
  const assignedChapters = new Set([...myLots, ...myAssignments].map((item) => item.chapterId));
  const counts: Record<string, number> = {};
  for (const lot of myLots) {
    counts[lot.chapterId] =
      (counts[lot.chapterId] ?? 0) +
      lot.tasks.filter(({ status }) =>
        ['Assigned', 'InProgress', 'ReworkRequired'].includes(status),
      ).length;
  }
  const gridChapters = new Set(myLots.map(({ chapterId }) => chapterId));
  for (const assignment of myAssignments) {
    if (
      !gridChapters.has(assignment.chapterId) &&
      ['Assigned', 'InProgress', 'ReworkRequired'].includes(String(assignment.status))
    ) {
      counts[assignment.chapterId] = (counts[assignment.chapterId] ?? 0) + 1;
    }
  }

  const chapterParam = params.get('chapter') ?? params.get('chapterId');
  const chapterData = chapters.data;
  const allChapters = [
    ...(Array.isArray(chapterData) ? chapterData : (chapterData?.items ?? [])),
  ].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const isWorkLoading = lots.isLoading || legacyAssignments.isLoading;
  const showAllChapters =
    showAll ||
    (chapterParam !== null &&
      !assignedChapters.has(chapterParam) &&
      allChapters.some((chapter) => chapter.id === chapterParam));
  const visible =
    showAllChapters || assignedChapters.size === 0
      ? allChapters
      : allChapters.filter((chapter) => assignedChapters.has(chapter.id));
  const active = visible.filter((chapter) => resolveChapterPhase(chapter.status) !== 'published');
  const published = visible.filter(
    (chapter) => resolveChapterPhase(chapter.status) === 'published',
  );
  const selected =
    visible.find((chapter) => chapter.id === chapterParam) ??
    active.find((chapter) => counts[chapter.id] > 0) ??
    active[0] ??
    published[0] ??
    null;
  const chapterId = selected?.id;
  const phase = resolveChapterPhase(selected?.status);
  const tab = params.get('tab') === 'pipe' ? 'pipe' : 'work';

  useEffect(() => {
    if (
      !chapterId ||
      isWorkLoading ||
      (params.get('chapter') === chapterId && params.get('tab') === tab)
    )
      return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete('chapterId');
        next.set('chapter', chapterId);
        next.set('tab', tab);
        return next;
      },
      { replace: true },
    );
  }, [chapterId, isWorkLoading, params, setParams, tab]);

  const grid = useQuery({
    queryKey: ['task-grid', chapterId],
    queryFn: () => assignmentService.getTaskGrid(chapterId!),
    enabled: Boolean(chapterId && !isWorkLoading && phase !== 'preProduction'),
  });
  const visibleStages = (pipeline.data?.stages ?? []).filter(
    (stage) => !isArtist || !isLetterStage(stage),
  );
  const stepperStages = (grid.data?.stages?.length ? grid.data.stages : visibleStages)
    .filter((stage) => stage.isEnabled !== false && (!isArtist || !isLetterStage(stage)))
    .filter(
      (stage) =>
        !('isTerminal' in stage && stage.isTerminal) &&
        stage.allowedRole?.toUpperCase() !== 'WRITER',
    )
    .sort((a, b) => a.stageOrder - b.stageOrder)
    .map(({ id, name }) => ({ id, name }));
  const gateId = resolveApprovalGateStages(visibleStages, [grid.data ?? null])[0]?.id ?? null;

  const selectChapter = (id: string) => {
    setParams({ chapter: id, tab: 'work' });
  };
  const selectTab = (id: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('tab', id);
      return next;
    });
  };

  const header = <PageHeader title={t('production.title')} description={series.data?.title} />;
  const retry = (action: () => unknown) => (
    <Button size='sm' variant='secondary' onClick={() => void action()}>
      {t('production.retry')}
    </Button>
  );
  const isScriptFrozen = selected?.isScriptFrozen || selected?.scriptStatus === 'Frozen';
  const artistBlocked = isArtist && (phase === 'preProduction' || !isScriptFrozen);
  const openLabel = t(isArtist ? 'production.author.openArtist' : 'production.author.openWriter');
  const workLabel = t(isArtist ? 'production.author.artwork' : 'production.stageStepper.script');
  const deskUrl = isArtist
    ? buildArtistDeskUrl(workspaceId, seriesId, { chapterId })
    : buildScriptEditorUrl(workspaceId, seriesId, { chapterId });

  const chapterLots = myLots.filter((lot) => lot.chapterId === chapterId);
  const workItems = chapterLots.length
    ? chapterLots.flatMap((lot) =>
        lot.tasks
          .filter(({ status }) => status !== 'Cancelled')
          .map((task) => ({
            id: task.id,
            title: lot.stageName,
            brief: lot.brief,
            phaseStatus: mapGridTaskStatus(task.status),
            due: lot.dueDate,
            scope:
              task.pageNumber != null
                ? t('production.author.page', { page: task.pageNumber })
                : null,
          })),
      )
    : myAssignments
        .filter((assignment) => assignment.chapterId === chapterId)
        .map((assignment) => ({
          id: assignment.id,
          title: assignment.stageName || workLabel,
          brief: assignment.brief,
          phaseStatus:
            typeof assignment.status === 'string' && assignment.status !== 'Blocked'
              ? mapGridTaskStatus(assignment.status)
              : null,
          due: assignment.dueDate,
          scope: assignment.scopeLabel,
        }));

  return (
    <div className='space-y-5 px-7 pb-10 pt-5 max-md:p-4' data-testid='author-chapter-production'>
      {header}
      {chapters.isLoading || isWorkLoading ? (
        <Skeleton className='h-36 w-full rounded-xl' />
      ) : chapters.isError ? (
        <Alert
          tone='danger'
          title={t('production.errorLoadingTitle')}
          action={retry(chapters.refetch)}
        />
      ) : !selected ? (
        <EmptyState
          title={t('production.emptySeriesTitle')}
          description={t('production.emptySeriesDesc')}
        />
      ) : (
        <>
          {lots.isError && (
            <Alert
              tone='danger'
              title={t('production.author.workLoadError')}
              action={retry(lots.refetch)}
            />
          )}
          {assignedChapters.size > 0 && allChapters.length > assignedChapters.size && (
            <div className='flex justify-end'>
              <Button
                variant='secondary'
                size='sm'
                onClick={() => {
                  if (showAllChapters && chapterId && !assignedChapters.has(chapterId)) {
                    const firstAssigned = allChapters.find((chapter) =>
                      assignedChapters.has(chapter.id),
                    );
                    if (firstAssigned) selectChapter(firstAssigned.id);
                  }
                  setShowAll(!showAllChapters);
                }}
              >
                {t(
                  showAllChapters
                    ? 'production.author.assignedChapters'
                    : 'production.author.allChapters',
                )}
              </Button>
            </div>
          )}
          <ChapterCardList
            activeChapters={active}
            publishedChapters={published}
            selectedChapter={selected}
            seriesProgressChapters={progress.data?.chapters}
            countsByChapter={counts}
            onSelectChapter={(chapter) => selectChapter(chapter.id)}
            onSelectPublishedChapter={selectChapter}
            renderCardDetail={(chapter) => (
              <p className='truncate text-xs text-stone-500'>
                {stageLabel(
                  resolveChapterPhase(chapter.status),
                  progress.data?.chapters
                    ?.find((item) => item.chapterId === chapter.id)
                    ?.stages?.filter((stage) => !isArtist || !isLetterStage(stage)),
                  t,
                  false,
                  lang,
                )}
              </p>
            )}
          />
          <section className='space-y-4 rounded-2xl border border-stone-200/80 bg-white p-4 shadow-xs sm:p-5'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <div className='flex flex-wrap items-center gap-2.5'>
                <h2 className='text-base font-bold text-stone-900'>
                  {t('production.chapterCards.defaultChapterTitle', {
                    number: selected.chapterNumber,
                  })}
                  {selected.title && <> · {selected.title}</>}
                </h2>
                <PhasePill chapterStatus={selected.status} />
                <span className='text-xs text-stone-500'>
                  {t('production.totalPages', { count: selected.pagesCount ?? 0 })}
                </span>
              </div>
              <div className='flex flex-wrap items-center gap-3'>
                <Button variant='secondary' size='sm' onClick={() => setShowHistory(true)}>
                  {t('production.historyButton')}
                </Button>
                <SegTabs
                  sliding
                  items={[
                    { id: 'work', label: workLabel },
                    { id: 'pipe', label: t('production.pipelineTabTitle') },
                  ]}
                  value={tab}
                  onChange={selectTab}
                  aria-label={t('production.segTabsAria')}
                />
              </div>
            </div>
            {pipeline.isLoading || grid.isLoading ? (
              <Skeleton className='h-14 w-full rounded-lg' />
            ) : tab === 'work' && (pipeline.isError || grid.isError) ? (
              <Alert
                tone='danger'
                title={t(
                  pipeline.isError
                    ? 'production.pipelineTab.stagesError'
                    : 'production.pipelineTab.gridError',
                )}
                action={retry(pipeline.isError ? pipeline.refetch : grid.refetch)}
              />
            ) : (
              !pipeline.isError &&
              !grid.isError && (
                <ChapterStageStepper
                  phase={phase}
                  isScriptFrozen={Boolean(isScriptFrozen)}
                  stages={stepperStages}
                  gateStageId={gateId}
                  tasks={grid.data?.tasks ?? []}
                />
              )
            )}
            {tab === 'pipe' ? (
              <PipelineTab
                chapterInfo={{
                  chapter: selected,
                  phase,
                  locked: isChapterLocked(selected.status),
                }}
                onNavigateTab={(target) => {
                  if (target === 'pre')
                    navigate(buildScriptEditorUrl(workspaceId, seriesId, { chapterId }));
                }}
                readOnly
                stageNavigation={false}
                taskGridQueryKey={['task-grid', chapterId]}
                gateStageId={gateId}
                pipelineStages={{
                  stages: visibleStages,
                  isLoading: pipeline.isLoading,
                  isError: pipeline.isError,
                  onRetry: () => void pipeline.refetch(),
                }}
              />
            ) : (
              <>
                <div className='flex flex-wrap items-center justify-between gap-3'>
                  <h3 className='text-sm font-bold text-stone-900'>
                    {t('production.author.myTasks')}
                  </h3>
                  {!artistBlocked && (
                    <Button size='sm' variant='primary' onClick={() => navigate(deskUrl)}>
                      {openLabel}
                    </Button>
                  )}
                </div>
                {artistBlocked && (
                  <Alert
                    tone='warning'
                    title={t(
                      phase === 'preProduction'
                        ? 'artist.chapterSelection.blockPreProduction'
                        : 'artist.chapterSelection.blockNotFrozen',
                    )}
                  />
                )}
                {workItems.length === 0 && !lots.isError && (
                  <p className='text-sm text-stone-600'>{t('production.author.noTasks')}</p>
                )}
                {workItems.length > 0 && (
                  <ul className='divide-y divide-stone-200 rounded-xl border border-stone-200'>
                    {workItems.map((item) => (
                      <li
                        key={item.id}
                        className='flex flex-wrap items-center justify-between gap-3 p-3'
                      >
                        <div className='min-w-0 space-y-1'>
                          <div className='flex flex-wrap items-center gap-2 text-sm font-semibold'>
                            <span>
                              {workStageLabel(item.title, lang)}
                              {item.scope && <> · {item.scope}</>}
                            </span>
                            {item.phaseStatus && <StatusPill status={item.phaseStatus} />}
                          </div>
                          {item.brief && <p className='text-sm text-stone-600'>{item.brief}</p>}
                          {item.due && (
                            <p className='text-xs text-stone-500'>
                              {t('production.dueDate', { date: formatWorkDeadline(item.due, lang) })}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
          <ChapterHistoryDrawer
            isOpen={showHistory}
            onClose={() => setShowHistory(false)}
            seriesId={seriesId}
            chapterId={selected.id}
            chapterNumber={selected.chapterNumber}
            chapterTitle={selected.title}
          />
        </>
      )}
    </div>
  );
}
