import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  buildArtistDeskUrl,
  buildScriptEditorUrl,
  buildSeriesPath,
  buildWorkspacePath,
} from '@/app/routePaths';
import { authService } from '@/services/auth.service';
import { assignmentService, type MyTaskLotDto } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import { seriesService } from '@/services/series.service';
import { todosFromEditions, todosFromLots } from '@/shared/lib/myTodos';
import { mapGridTaskStatus } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { PageHeader } from '@/shared/ui/Surface';
import { type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { StatusPill } from '@/shared/ui/dashboard/StatusPill';
import { resolveLetterStageIds } from '@/roles/letterer/lib/letterPageState';
import { LettererLetterTab } from '@/roles/letterer/views/production/LettererLetterTab';
import { LettererLocTab } from '@/roles/letterer/views/production/LettererLocTab';
import { LettererScriptTab } from '@/roles/letterer/views/production/LettererScriptTab';
import { ChapterCardList } from './ChapterCardList';
import { ChapterFrame } from './ChapterFrame';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { ChapterStageStepper, stageLabel, type StepperStage } from './ChapterStageStepper';
import { GridTab } from './GridTab';
import { PipelineTab } from './PipelineTab';
import { ReadTab } from './ReadTab';
import { isChapterLocked, resolveChapterPhase } from './chapterPhaseUtils';
import {
  CONTRIBUTOR_ROLE_CONFIG,
  contributorTabs,
  isLetterStage,
  resolveContributorTab,
  type ContributorChapterTab,
  type ContributorRole,
} from './contributorChapterConfig';
import { resolveApprovalGateStages } from './pipelineStages';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

const TAB_LABEL_KEYS: Record<Exclude<ContributorChapterTab, 'work' | 'letter'>, string> = {
  loc: 'production.lettererProduction.tabs.loc',
  grid: 'production.contributorFrame.tabs.grid',
  script: 'production.lettererProduction.tabs.script',
  pipe: 'production.lettererProduction.tabs.pipe',
  read: 'production.contributorFrame.tabs.read',
};

export interface ContributorChapterFrameProps {
  role: ContributorRole;
}

/**
 * CTR-05 (plan 17 §3.5): Cấp 4 "Khung chương" chung cho Writer, Artist, Letterer.
 * Khác biệt giữa vai nằm ở `CONTRIBUTOR_ROLE_CONFIG`: tab Việc của tôi, tab Bản dịch, lọc công đoạn.
 */
export const ContributorChapterFrame: React.FC<ContributorChapterFrameProps> = ({ role }) => {
  const config = CONTRIBUTOR_ROLE_CONFIG[role];
  const { t, lang } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyPage, setHistoryPage] = useState<number | null>(null);

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });
  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const chaptersQuery = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });
  const progressQuery = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });
  const pipelineQuery = useQuery({
    queryKey: ['series-pipeline', seriesId],
    queryFn: () => pipelineService.getSeriesPipeline(seriesId),
    enabled: Boolean(seriesId),
  });
  // Giữ khoá cache cũ của Letterer: thao tác ô ở tab Đặt chữ làm mới theo khoá này.
  const lotsQuery = useQuery({
    queryKey: [
      role === 'LETTERER' ? 'letterer-series-lots' : 'author-series-lots',
      workspaceId,
      seriesId,
    ],
    queryFn: () =>
      assignmentService.getMyTaskLots(workspaceId, { seriesId, includeCompleted: true }),
    enabled: Boolean(workspaceId && seriesId),
    staleTime: 30 * 1000,
  });
  const editionsQuery = useQuery({
    queryKey: ['letterer-edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    enabled: config.hasTranslations,
    staleTime: 30 * 1000,
  });

  const chapters: ChapterDto[] = useMemo(() => {
    const data = chaptersQuery.data;
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return (data as { items?: ChapterDto[] }).items ?? [];
  }, [chaptersQuery.data]);

  const myLots: MyTaskLotDto[] = useMemo(
    () => (lotsQuery.data ?? []).filter((lot) => lot.seriesId === seriesId && config.ownsLot(lot)),
    [lotsQuery.data, seriesId, config],
  );
  const myEditions = useMemo(
    () =>
      config.hasTranslations
        ? (editionsQuery.data ?? []).filter((ed) => ed.seriesId === seriesId)
        : [],
    [config.hasTranslations, editionsQuery.data, seriesId],
  );

  // CTR-02: đếm việc theo chương từ cùng mô hình "việc của tôi" với Cấp 1–3.
  const todoCountsByChapter = useMemo(() => {
    const counts: Record<string, number> = {};
    const todos = [
      ...todosFromLots(workspaceId, '', myLots),
      ...todosFromEditions(myEditions).filter((todo) => todo.edition?.status === 'Draft'),
    ];
    for (const todo of todos) counts[todo.chapterId] = (counts[todo.chapterId] ?? 0) + 1;
    return counts;
  }, [workspaceId, myLots, myEditions]);
  const hasWorkInSeries = myLots.length > 0 || myEditions.length > 0;

  const { activeChapters, publishedChapters } = useMemo(() => {
    const sorted = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    return {
      activeChapters: sorted.filter((ch) => resolveChapterPhase(ch.status) !== 'published'),
      publishedChapters: sorted.filter((ch) => resolveChapterPhase(ch.status) === 'published'),
    };
  }, [chapters]);
  const visibleChapters = useMemo(
    () => [...activeChapters, ...publishedChapters],
    [activeChapters, publishedChapters],
  );

  const defaultChapter = useMemo(() => {
    const withWork = activeChapters.find((c) => (todoCountsByChapter[c.id] ?? 0) > 0);
    if (withWork) return withWork;
    const draftEdition = myEditions.find((ed) => ed.status === 'Draft');
    const withDraft = draftEdition
      ? visibleChapters.find((c) => c.id === draftEdition.chapterId)
      : undefined;
    return withDraft ?? activeChapters[0] ?? visibleChapters[0] ?? null;
  }, [activeChapters, visibleChapters, myEditions, todoCountsByChapter]);

  const chapterParam = searchParams.get('chapter') ?? searchParams.get('chapterId');
  const selectedChapter = useMemo(
    () => visibleChapters.find((c) => c.id === chapterParam) ?? defaultChapter,
    [visibleChapters, chapterParam, defaultChapter],
  );
  const phase = selectedChapter ? resolveChapterPhase(selectedChapter.status) : 'preProduction';
  const defaultTab = config.defaultTab(phase);
  const rawTab = searchParams.get('tab');
  const activeTab = resolveContributorTab(config, rawTab) ?? defaultTab;

  const isWorkLoading = lotsQuery.isLoading || (config.hasTranslations && editionsQuery.isLoading);

  useEffect(() => {
    if (!selectedChapter || isWorkLoading) return;
    const needChapter =
      searchParams.get('chapter') !== selectedChapter.id || searchParams.has('chapterId');
    const needTab = rawTab !== activeTab;
    if (!needChapter && !needTab) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('chapterId');
        next.set('chapter', selectedChapter.id);
        next.set('tab', activeTab);
        return next;
      },
      { replace: true },
    );
  }, [selectedChapter, isWorkLoading, searchParams, rawTab, activeTab, setSearchParams]);

  const taskGridQuery = useQuery({
    queryKey: ['task-grid', selectedChapter?.id],
    queryFn: () => assignmentService.getTaskGrid(selectedChapter?.id ?? ''),
    enabled: Boolean(selectedChapter?.id) && phase !== 'preProduction',
  });
  const taskGrid = taskGridQuery.data ?? null;

  const pipelineStages = useMemo(
    () =>
      (pipelineQuery.data?.stages ?? []).filter(
        (stage) => !config.hidesLetterStages || !isLetterStage(stage),
      ),
    [pipelineQuery.data, config.hidesLetterStages],
  );
  const gateStageId = useMemo(
    () =>
      pipelineStages.length === 0
        ? null
        : (resolveApprovalGateStages(pipelineStages, [taskGrid])[0]?.id ?? null),
    [pipelineStages, taskGrid],
  );
  const letterStageIds = useMemo(
    () => resolveLetterStageIds(pipelineStages, taskGrid?.stages),
    [pipelineStages, taskGrid?.stages],
  );
  const parallelStageIds = config.marksLetterStagesParallel ? letterStageIds : undefined;

  const stepperStages: StepperStage[] = useMemo(() => {
    const gridStages = taskGrid?.stages;
    const source =
      gridStages && gridStages.length > 0
        ? gridStages.filter((s) => s.isEnabled !== false)
        : pipelineStages.filter(
            (s) =>
              s.isEnabled !== false &&
              !s.isTerminal &&
              String(s.allowedRole ?? '').toLowerCase() !== 'writer',
          );
    return [...source]
      .filter((s) => !config.hidesLetterStages || !isLetterStage(s))
      .sort((a, b) => a.stageOrder - b.stageOrder)
      .map((s) => ({
        id: s.id,
        name: s.name,
        isParallel: parallelStageIds?.includes(s.id) ?? false,
      }));
  }, [taskGrid?.stages, pipelineStages, config.hidesLetterStages, parallelStageIds]);

  const progressByChapter = useMemo(
    () => new Map((progressQuery.data?.chapters ?? []).map((c) => [c.chapterId, c])),
    [progressQuery.data],
  );

  const setParams = (patch: Record<string, string>) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) next.set(k, v);
      return next;
    });
  const selectChapter = (ch: ChapterDto) =>
    setParams({
      chapter: ch.id,
      page: '1',
      tab: config.defaultTab(resolveChapterPhase(ch.status)),
    });

  const seriesTitle = seriesQuery.data?.title ?? '';
  const overviewUrl = buildWorkspacePath(workspaceId, 'overview');
  const bibleUrl = buildSeriesPath(workspaceId, seriesId, 'bible');

  const retryButton = (onRetry: () => unknown) => (
    <Button size='sm' variant='secondary' onClick={() => void onRetry()}>
      {t('production.retry', 'Thử lại')}
    </Button>
  );

  const header = (
    <PageHeader
      title={t('production.title', 'Sản xuất chương')}
      description={
        role === 'LETTERER' && seriesTitle
          ? t('production.lettererProduction.subtitle', { series: seriesTitle })
          : seriesTitle || undefined
      }
    />
  );
  const shellClass = 'space-y-5 px-7 pb-10 pt-5 max-md:p-4';

  if (
    seriesQuery.isLoading ||
    chaptersQuery.isLoading ||
    (isWorkLoading && chapters.length === 0)
  ) {
    return (
      <div className={shellClass} data-testid='contributor-chapter-loading'>
        {header}
        <Skeleton className='h-28 w-full rounded-xl' />
        <Skeleton className='h-64 w-full rounded-2xl' />
      </div>
    );
  }

  const frameErrors = [seriesQuery, chaptersQuery].filter((q) => q.isError);
  if (frameErrors.length > 0) {
    return (
      <div className={shellClass} data-testid='contributor-chapter-error'>
        {header}
        <Alert
          tone='danger'
          title={t('production.errorLoadingTitle', 'Không thể tải thông tin sản xuất')}
          action={retryButton(() => frameErrors.forEach((q) => void q.refetch()))}
        >
          {errorText(frameErrors[0].error) ?? t('production.errorLoadingDesc')}
        </Alert>
      </div>
    );
  }

  if (!selectedChapter) {
    return (
      <div className={shellClass}>
        {header}
        <EmptyState
          title={t('production.emptySeriesTitle')}
          description={t('production.emptySeriesDesc')}
        />
      </div>
    );
  }

  const inProductionChapter = activeChapters.find(
    (c) => resolveChapterPhase(c.status) === 'production',
  );
  const isScriptFrozen =
    Boolean(selectedChapter.isScriptFrozen) || selectedChapter.scriptStatus === 'Frozen';

  const tabItems: SegTabItem[] = contributorTabs(config).map((id) => ({
    id,
    label: t(
      id === config.mineTab
        ? config.mineLabelKey
        : TAB_LABEL_KEYS[id as keyof typeof TAB_LABEL_KEYS],
    ),
  }));

  const openHistory = (pageNumber?: number | null) => {
    setHistoryPage(pageNumber ?? null);
    setHistoryOpen(true);
  };

  return (
    <div className={shellClass} data-testid={config.testId}>
      {header}

      {!isWorkLoading && !lotsQuery.isError && !editionsQuery.isError && !hasWorkInSeries && (
        <div
          role='status'
          className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-l-4 border-studio-line-soft/80 border-l-stone-400 bg-studio-paper-pure p-4'
        >
          <div className='min-w-0 space-y-1 text-xs text-studio-ink-muted'>
            <p className='text-sm font-bold text-studio-ink'>
              {t('production.lettererProduction.l14Title', { series: seriesTitle })}
            </p>
            <p>
              {inProductionChapter
                ? t('production.lettererProduction.l14ChapterAt', {
                    n: inProductionChapter.chapterNumber,
                    stage: stageLabel(
                      'production',
                      progressByChapter.get(inProductionChapter.id)?.stages,
                      t,
                      false,
                      lang,
                    ),
                  })
                : t('production.lettererProduction.l14NoActive')}
            </p>
            <p>{t('production.lettererProduction.l14Hint')}</p>
          </div>
          <div className='flex shrink-0 gap-2'>
            <Button size='sm' variant='secondary' onClick={() => navigate(bibleUrl)}>
              {t('production.lettererProduction.openBible', 'Series Bible')}
            </Button>
            <Button size='sm' variant='primary' onClick={() => navigate(overviewUrl)}>
              {t('production.lettererProduction.backToMyWork', 'Về Việc của tôi')}
            </Button>
          </div>
        </div>
      )}

      <ChapterFrame
        seriesId={seriesId}
        chapter={selectedChapter}
        data-testid={config.frameTestId}
        selector={
          visibleChapters.length > 1 && (
            <ChapterCardList
              activeChapters={activeChapters}
              publishedChapters={publishedChapters}
              selectedChapter={selectedChapter}
              seriesProgressChapters={progressQuery.data?.chapters}
              countsByChapter={todoCountsByChapter}
              onSelectChapter={selectChapter}
              onSelectPublishedChapter={(id) => {
                const ch = publishedChapters.find((c) => c.id === id);
                if (ch) selectChapter(ch);
              }}
              formatPendingLabel={(count) =>
                t('production.lettererProduction.myWorkCount', { count })
              }
              renderCardDetail={(ch) => {
                const chPhase = resolveChapterPhase(ch.status);
                if (progressQuery.isLoading) return <Skeleton className='h-3 w-24 rounded' />;
                if (progressQuery.isError && chPhase === 'production') return null;
                const stages = progressByChapter
                  .get(ch.id)
                  ?.stages?.filter((stage) => !config.hidesLetterStages || !isLetterStage(stage));
                return (
                  <div className='truncate text-xs text-studio-ink-subtle'>
                    {t('production.lettererProduction.currentStage', 'Đang:')}{' '}
                    <strong className='font-semibold text-studio-ink'>
                      {stageLabel(chPhase, stages, t, true, lang)}
                    </strong>
                  </div>
                );
              }}
            />
          )
        }
        tabs={tabItems}
        activeTab={activeTab}
        onTabChange={(id) => setParams({ tab: id })}
        tabsPlacement='below'
        historyOpen={historyOpen}
        onHistoryOpenChange={(open) => {
          if (open) setHistoryPage(null);
          setHistoryOpen(open);
        }}
        renderHistory={({ isOpen, onClose }) => (
          <ChapterHistoryDrawer
            isOpen={isOpen}
            onClose={onClose}
            seriesId={seriesId}
            chapterId={selectedChapter.id}
            chapterNumber={selectedChapter.chapterNumber}
            chapterTitle={selectedChapter.title}
            initialPageNumber={historyPage}
          />
        )}
        stepper={
          pipelineQuery.isLoading || (phase !== 'preProduction' && taskGridQuery.isLoading) ? (
            <Skeleton className='h-14 w-full rounded-lg' />
          ) : pipelineQuery.isError || taskGridQuery.isError ? (
            <Alert
              tone='danger'
              title={t(
                pipelineQuery.isError
                  ? 'production.pipelineTab.stagesError'
                  : 'production.pipelineTab.gridError',
              )}
              action={retryButton(
                pipelineQuery.isError ? pipelineQuery.refetch : taskGridQuery.refetch,
              )}
            />
          ) : (
            <ChapterStageStepper
              className='flex-wrap overflow-x-visible'
              phase={phase}
              isScriptFrozen={isScriptFrozen}
              stages={stepperStages}
              gateStageId={gateStageId}
              tasks={taskGrid?.tasks ?? []}
            />
          )
        }
      >
        {activeTab === config.mineTab && lotsQuery.isError && (
          <Alert
            tone='danger'
            title={t(
              role === 'LETTERER'
                ? 'production.lettererProduction.lotsError'
                : 'production.author.workLoadError',
            )}
            data-testid='contributor-lots-error'
            action={retryButton(lotsQuery.refetch)}
          >
            {errorText(lotsQuery.error)}
          </Alert>
        )}
        {activeTab === 'loc' && editionsQuery.isError && (
          <Alert
            tone='danger'
            title={t('production.lettererProduction.editionsError')}
            data-testid='letterer-editions-error'
            action={retryButton(editionsQuery.refetch)}
          >
            {errorText(editionsQuery.error)}
          </Alert>
        )}
        {((activeTab === config.mineTab && lotsQuery.isLoading) ||
          (activeTab === 'loc' && editionsQuery.isLoading)) && (
          <Skeleton className='h-40 w-full rounded-xl' data-testid='contributor-tab-loading' />
        )}

        {activeTab === config.mineTab &&
          !lotsQuery.isLoading &&
          (role === 'LETTERER' ? (
            <LettererLetterTab
              lastOpenedPage={Number(searchParams.get('page')) || undefined}
              chapter={selectedChapter}
              phase={phase}
              workspaceId={workspaceId}
              seriesId={seriesId}
              currentUserId={meQuery.data?.id}
              isMeLoading={meQuery.isLoading}
              isMeError={meQuery.isError}
              onRetryMe={() => void meQuery.refetch()}
              taskGrid={taskGrid}
              isTaskGridLoading={taskGridQuery.isLoading}
              taskGridError={taskGridQuery.isError ? taskGridQuery.error : null}
              onRetryTaskGrid={() => void taskGridQuery.refetch()}
              letterStageIds={letterStageIds}
              onOpenLocTab={() => setParams({ tab: 'loc' })}
              backUrl={overviewUrl}
            />
          ) : (
            <AuthorWorkTab
              role={role}
              workspaceId={workspaceId}
              seriesId={seriesId}
              chapter={selectedChapter}
              lots={myLots.filter((lot) => lot.chapterId === selectedChapter.id)}
              blockReason={
                role === 'ARTIST' && phase === 'preProduction'
                  ? 'artist.chapterSelection.blockPreProduction'
                  : role === 'ARTIST' && !isScriptFrozen
                    ? 'artist.chapterSelection.blockNotFrozen'
                    : null
              }
              showEmpty={!lotsQuery.isError}
            />
          ))}

        {activeTab === 'loc' && !editionsQuery.isLoading && (
          <LettererLocTab
            chapter={selectedChapter}
            workspaceId={workspaceId}
            seriesId={seriesId}
            myEditionTasks={myEditions.filter((ed) => ed.chapterId === selectedChapter.id)}
          />
        )}

        {activeTab === 'grid' && (
          <GridTab
            chapterInfo={{ chapter: selectedChapter, phase }}
            workspaceId={workspaceId}
            seriesId={seriesId}
            taskGridQueryKey={['task-grid', selectedChapter.id]}
            highlightUserId={meQuery.data?.id}
            onNavigateTab={(tab) => setParams({ tab: tab === 'pre' ? 'script' : tab })}
          />
        )}

        {activeTab === 'script' && (
          <>
            {role === 'WRITER' && (
              <div className='flex justify-end'>
                <Button
                  size='sm'
                  variant='primary'
                  onClick={() =>
                    navigate(
                      buildScriptEditorUrl(workspaceId, seriesId, {
                        chapterId: selectedChapter.id,
                      }),
                    )
                  }
                >
                  {t('production.author.openWriter')}
                </Button>
              </div>
            )}
            <LettererScriptTab
              currentUserId={meQuery.data?.id}
              letterStageIds={role === 'LETTERER' ? letterStageIds : []}
              chapter={selectedChapter}
              phase={phase}
              workspaceId={workspaceId}
              seriesId={seriesId}
              taskGrid={taskGrid}
            />
          </>
        )}

        {activeTab === 'pipe' && (
          <PipelineTab
            chapterInfo={{
              chapter: selectedChapter,
              phase,
              locked: isChapterLocked(selectedChapter.status),
            }}
            onNavigateTab={(tab) => {
              if (tab === 'pre') setParams({ tab: 'script' });
            }}
            readOnly
            stageNavigation={false}
            taskGridQueryKey={['task-grid', selectedChapter.id]}
            parallelStageIds={parallelStageIds}
            gateStageId={gateStageId}
            pipelineStages={{
              stages: pipelineStages,
              isLoading: pipelineQuery.isLoading,
              isError: pipelineQuery.isError,
              onRetry: () => void pipelineQuery.refetch(),
            }}
          />
        )}

        {activeTab === 'read' && (
          <ReadTab
            chapterInfo={{ chapter: selectedChapter, phase }}
            seriesId={seriesId}
            role='viewer'
            currentPage={Number(searchParams.get('page')) || 1}
            onSelectPage={(page, options) =>
              setSearchParams(
                (prev) => {
                  const next = new URLSearchParams(prev);
                  next.set('page', String(page));
                  return next;
                },
                { replace: options?.replace },
              )
            }
            onNavigateTab={(tab) => setParams({ tab: tab === 'pre' ? 'script' : tab })}
            onOpenHistory={openHistory}
          />
        )}
      </ChapterFrame>
    </div>
  );
};

interface AuthorWorkTabProps {
  role: 'WRITER' | 'ARTIST';
  workspaceId: string;
  seriesId: string;
  chapter: ChapterDto;
  lots: MyTaskLotDto[];
  /** Khoá i18n lý do chưa mở được bàn vẽ (chương Tiền SX, kịch bản chưa khoá). */
  blockReason: string | null;
  showEmpty: boolean;
}

/** Tab "Việc của tôi" của Writer và Artist: chỉ ô của mình, mỗi dòng mở bàn làm việc đúng trang. */
const AuthorWorkTab: React.FC<AuthorWorkTabProps> = ({
  role,
  workspaceId,
  seriesId,
  chapter,
  lots,
  blockReason,
  showEmpty,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const isArtist = role === 'ARTIST';
  const deskUrl = (lot?: MyTaskLotDto, page?: number | null) =>
    isArtist
      ? buildArtistDeskUrl(workspaceId, seriesId, {
          chapterId: chapter.id,
          page: page ?? undefined,
          stageId: lot?.pipelineStageId,
        })
      : buildScriptEditorUrl(workspaceId, seriesId, { chapterId: chapter.id });
  const openLabel = t(isArtist ? 'production.author.openArtist' : 'production.author.openWriter');

  const items = lots.flatMap((lot) =>
    lot.tasks
      .filter(({ status }) => status !== 'Cancelled')
      .map((task) => ({ lot, task, phaseStatus: mapGridTaskStatus(task.status) })),
  );

  return (
    <div className='space-y-3' data-testid='author-work-tab'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h3 className='text-sm font-bold text-studio-ink'>{t('production.author.myTasks')}</h3>
        {!blockReason && (
          <Button size='sm' variant='primary' onClick={() => navigate(deskUrl())}>
            {openLabel}
          </Button>
        )}
      </div>
      {blockReason && <Alert tone='warning' title={t(blockReason)} />}
      {items.length === 0 && showEmpty && (
        <p className='text-sm text-studio-ink-muted'>{t('production.author.noTasks')}</p>
      )}
      {items.length > 0 && (
        <ul className='divide-y divide-studio-line-soft rounded-xl border border-studio-line-soft'>
          {items.map(({ lot, task, phaseStatus }) => (
            <li key={task.id} className='flex flex-wrap items-center justify-between gap-3 p-3'>
              <div className='min-w-0 space-y-1'>
                <div className='flex flex-wrap items-center gap-2 text-sm font-semibold'>
                  <span>
                    {workStageLabel(lot.stageName, lang)}
                    {task.pageNumber != null && (
                      <> · {t('production.author.page', { page: task.pageNumber })}</>
                    )}
                  </span>
                  {phaseStatus && <StatusPill status={phaseStatus} />}
                </div>
                {lot.brief && <p className='text-sm text-studio-ink-muted'>{lot.brief}</p>}
                {lot.dueDate && (
                  <p className='text-xs text-studio-ink-subtle'>
                    {t('production.dueDate', { date: formatWorkDeadline(lot.dueDate, lang) })}
                  </p>
                )}
              </div>
              {!blockReason && phaseStatus !== 'done' && (
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => navigate(deskUrl(lot, task.pageNumber))}
                  data-testid='author-work-open-desk'
                >
                  {t(
                    isArtist
                      ? 'production.contributorFrame.openDeskAtPage'
                      : 'production.contributorFrame.openWriterDesk',
                    { page: task.pageNumber ?? '' },
                  )}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ContributorChapterFrame;
