import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { authService } from '@/services/auth.service';
import { buildSeriesPath, buildWorkspacePath } from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { formatDate } from '@/shared/ui/dashboard/format';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import {
  ChapterStageStepper,
  buildChapterStageSteps,
  stageLabel,
  type StepperStage,
} from '@/shared/features/production/ChapterStageStepper';
import { ChapterCardList } from '@/shared/features/production/ChapterCardList';
import { ChapterHistoryDrawer } from '@/shared/features/production/ChapterHistoryDrawer';
import { PipelineTab } from '@/shared/features/production/PipelineTab';
import {
  isChapterLocked,
  resolveChapterPhase,
} from '@/shared/features/production/chapterPhaseUtils';
import { resolveApprovalGateStages } from '@/shared/features/production/pipelineStages';
import { resolveLetterStageIds } from '@/roles/letterer/lib/letterPageState';
import { isLettererLot, useLettererTodos } from '@/roles/letterer/hooks/useLettererTodos';
import { LettererLetterTab } from './LettererLetterTab';
import { LettererLocTab } from './LettererLocTab';
import { LettererScriptTab } from './LettererScriptTab';

export type LettererProductionTab = 'letter' | 'loc' | 'script' | 'pipe';

const VALID_TABS: readonly LettererProductionTab[] = ['letter', 'loc', 'script', 'pipe'];

const isValidTab = (v: string | null): v is LettererProductionTab =>
  Boolean(v && (VALID_TABS as readonly string[]).includes(v));

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

/** L04 · Sản xuất chương của Letterer: thẻ chương, stepper công đoạn, 4 tab, lịch sử (L13), L14. */
export const LettererChapterProductionView: React.FC = () => {
  const { t } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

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
  const lotsQuery = useQuery({
    queryKey: ['letterer-series-lots', workspaceId, seriesId],
    queryFn: () =>
      assignmentService.getMyTaskLots(workspaceId, { seriesId, includeCompleted: true }),
    enabled: Boolean(workspaceId && seriesId),
    staleTime: 30 * 1000,
  });
  const editionsQuery = useQuery({
    queryKey: ['letterer-edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    staleTime: 30 * 1000,
  });
  const todos = useLettererTodos(workspaceId);

  const chapters: ChapterDto[] = useMemo(() => {
    const data = chaptersQuery.data;
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return (data as { items?: ChapterDto[] }).items ?? [];
  }, [chaptersQuery.data]);

  const myLots = useMemo(
    () => (lotsQuery.data ?? []).filter((lot) => lot.seriesId === seriesId && isLettererLot(lot)),
    [lotsQuery.data, seriesId],
  );
  const myEditions = useMemo(
    () => (editionsQuery.data ?? []).filter((ed) => ed.seriesId === seriesId),
    [editionsQuery.data, seriesId],
  );

  const todoCountsByChapter = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const todo of todos.todos) {
      if (todo.seriesId !== seriesId) continue;
      counts[todo.chapterId] = (counts[todo.chapterId] ?? 0) + 1;
    }
    return counts;
  }, [todos.todos, seriesId]);

  const { activeChapters, publishedChapters } = useMemo(() => {
    const sorted = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    const active: ChapterDto[] = [];
    const published: ChapterDto[] = [];
    for (const ch of sorted) {
      const phase = resolveChapterPhase(ch.status);
      // Hiện mọi chương của series để Letterer bấm chuyển chương; việc được giao vẫn đếm riêng.
      if (phase === 'published') published.push(ch);
      else active.push(ch);
    }
    return { activeChapters: active, publishedChapters: published };
  }, [chapters]);

  const visibleChapters = useMemo(
    () => [...activeChapters, ...publishedChapters],
    [activeChapters, publishedChapters],
  );

  const defaultChapter = useMemo(() => {
    const withWork = activeChapters.find(
      (c) => resolveChapterPhase(c.status) === 'production' && (todoCountsByChapter[c.id] ?? 0) > 0,
    );
    if (withWork) return withWork;
    const draftEdition = myEditions.find((ed) => ed.status === 'Draft');
    const withDraft = draftEdition
      ? visibleChapters.find((c) => c.id === draftEdition.chapterId)
      : undefined;
    return withDraft ?? visibleChapters[0] ?? null;
  }, [activeChapters, visibleChapters, myEditions, todoCountsByChapter]);

  const chapterParam = searchParams.get('chapter');
  const selectedChapter = useMemo(
    () => visibleChapters.find((c) => c.id === chapterParam) ?? defaultChapter,
    [visibleChapters, chapterParam, defaultChapter],
  );
  const phase = selectedChapter ? resolveChapterPhase(selectedChapter.status) : 'preProduction';
  const defaultTab: LettererProductionTab = phase === 'production' ? 'letter' : 'loc';
  const rawTab = searchParams.get('tab');
  const activeTab: LettererProductionTab = isValidTab(rawTab) ? rawTab : defaultTab;

  useEffect(() => {
    if (!selectedChapter) return;
    const needChapter = searchParams.get('chapter') !== selectedChapter.id;
    const needTab = !isValidTab(searchParams.get('tab'));
    if (!needChapter && !needTab) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (needChapter) next.set('chapter', selectedChapter.id);
        if (needTab) next.set('tab', defaultTab);
        return next;
      },
      { replace: true },
    );
  }, [selectedChapter, defaultTab, searchParams, setSearchParams]);

  const taskGridQuery = useQuery({
    queryKey: ['task-grid', selectedChapter?.id],
    queryFn: () => assignmentService.getTaskGrid(selectedChapter?.id ?? ''),
    enabled: Boolean(selectedChapter?.id) && phase !== 'preProduction',
  });
  const taskGrid = taskGridQuery.data ?? null;
  const pipelineStages = useMemo(() => pipelineQuery.data?.stages ?? [], [pipelineQuery.data]);

  const gateStageId = useMemo(() => {
    if (pipelineStages.length === 0) return null;
    return resolveApprovalGateStages(pipelineStages, [taskGrid])[0]?.id ?? null;
  }, [pipelineStages, taskGrid]);

  const letterStageIds = useMemo(
    () => resolveLetterStageIds(pipelineStages, taskGrid?.stages),
    [pipelineStages, taskGrid?.stages],
  );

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
      .sort((a, b) => a.stageOrder - b.stageOrder)
      .map((s) => ({ id: s.id, name: s.name, isParallel: letterStageIds.includes(s.id) }));
  }, [taskGrid?.stages, pipelineStages, letterStageIds]);

  const progressByChapter = useMemo(
    () => new Map((progressQuery.data?.chapters ?? []).map((c) => [c.chapterId, c])),
    [progressQuery.data],
  );

  const setParams = (patch: Record<string, string>, replace = false) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) next.set(k, v);
        return next;
      },
      { replace },
    );

  const selectChapter = (ch: ChapterDto) => {
    const chPhase = resolveChapterPhase(ch.status);
    setParams({ chapter: ch.id, page: '1', tab: chPhase === 'production' ? 'letter' : 'loc' });
  };

  const seriesTitle = seriesQuery.data?.title ?? '';
  const overviewUrl = buildWorkspacePath(workspaceId, 'overview');
  const bibleUrl = buildSeriesPath(workspaceId, seriesId, 'bible');
  const hasWorkInSeries = todos.todos.some((todo) => todo.seriesId === seriesId);

  const isFrameLoading = seriesQuery.isLoading || chaptersQuery.isLoading;
  const isWorkLoading = lotsQuery.isLoading || editionsQuery.isLoading;
  const frameErrors = [
    { failed: seriesQuery.isError, error: seriesQuery.error, retry: seriesQuery.refetch },
    { failed: chaptersQuery.isError, error: chaptersQuery.error, retry: chaptersQuery.refetch },
  ].filter((e) => e.failed);
  const sourceErrors = [
    { failed: lotsQuery.isError, error: lotsQuery.error, retry: lotsQuery.refetch },
    { failed: editionsQuery.isError, error: editionsQuery.error, retry: editionsQuery.refetch },
  ].filter((e) => e.failed);

  const renderSourceError = (
    failed: boolean,
    error: unknown,
    retry: () => unknown,
    title: string,
    testId: string,
  ) =>
    failed ? (
      <Alert
        tone='danger'
        title={title}
        data-testid={testId}
        action={
          <Button size='sm' variant='secondary' onClick={() => void retry()}>
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      >
        {errorText(error)}
      </Alert>
    ) : null;

  const header = (
    <PageHeader
      title={t('production.title', 'Sản xuất chương')}
      description={
        seriesTitle
          ? t(
              'production.lettererProduction.subtitle',
              { series: seriesTitle },
              `${seriesTitle} · đặt bóng thoại ngay khi bố cục được duyệt · dịch bản đa ngôn ngữ`,
            )
          : undefined
      }
    />
  );

  if (isFrameLoading || (isWorkLoading && visibleChapters.length === 0)) {
    return (
      <div
        className='space-y-4 px-7 pb-10 pt-5 max-md:p-4'
        data-testid='letterer-production-loading'
      >
        {header}
        <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
        </div>
        <Skeleton className='h-64 w-full rounded-2xl' />
      </div>
    );
  }

  const blockingErrors =
    frameErrors.length > 0
      ? frameErrors
      : chapters.length > 0 && visibleChapters.length === 0
        ? sourceErrors
        : [];

  if (blockingErrors.length > 0) {
    return (
      <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4' data-testid='letterer-production-error'>
        {header}
        <Alert
          tone='danger'
          title={t('production.errorLoadingTitle', 'Không thể tải thông tin sản xuất')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => blockingErrors.forEach((e) => void e.retry())}
            >
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        >
          {errorText(blockingErrors[0].error) ??
            t('production.errorLoadingDesc', 'Đã có lỗi xảy ra khi nạp danh sách chương.')}
        </Alert>
      </div>
    );
  }

  if (visibleChapters.length === 0) {
    return (
      <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4'>
        {header}
        <EmptyState
          title={t(
            'production.lettererProduction.noWorkInSeries',
            'Bạn chưa có việc trong series này.',
          )}
          action={
            <div className='flex flex-wrap justify-center gap-2'>
              <Button size='sm' variant='secondary' onClick={() => navigate(bibleUrl)}>
                {t('production.lettererProduction.openBible', 'Series Bible')}
              </Button>
              <Button size='sm' variant='primary' onClick={() => navigate(overviewUrl)}>
                {t('production.lettererProduction.backToMyWork', 'Về Việc của tôi')}
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const inProductionChapter = [...chapters]
    .sort((a, b) => a.chapterNumber - b.chapterNumber)
    .find((c) => resolveChapterPhase(c.status) === 'production');

  const pendingCount = selectedChapter ? (todoCountsByChapter[selectedChapter.id] ?? 0) : 0;
  const tabItems: SegTabItem[] = [
    { id: 'letter', label: t('production.lettererProduction.tabs.letter', 'Đặt chữ') },
    { id: 'loc', label: t('production.lettererProduction.tabs.loc', 'Bản dịch') },
    { id: 'script', label: t('production.lettererProduction.tabs.script', 'Kịch bản') },
    { id: 'pipe', label: t('production.lettererProduction.tabs.pipe', 'Tiến độ chương') },
  ];

  return (
    <div className='space-y-5 px-7 pb-10 pt-5 max-md:p-4' data-testid='letterer-chapter-production'>
      {header}

      {!todos.isLoading && !todos.isError && !hasWorkInSeries && (
        <div
          role='status'
          className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-l-4 border-stone-200/80 border-l-stone-400 bg-white p-4'
        >
          <div className='min-w-0 space-y-1 text-xs text-stone-600'>
            <p className='text-sm font-bold text-stone-900'>
              {t(
                'production.lettererProduction.l14Title',
                { series: seriesTitle },
                `Chưa có việc của bạn trong ${seriesTitle}`,
              )}
            </p>
            <p>
              {inProductionChapter
                ? t(
                    'production.lettererProduction.l14ChapterAt',
                    {
                      n: inProductionChapter.chapterNumber,
                      stage: stageLabel(
                        'production',
                        progressByChapter.get(inProductionChapter.id)?.stages,
                        t,
                      ),
                    },
                    `Ch.${inProductionChapter.chapterNumber} đang ở công đoạn hiện tại`,
                  )
                : t('production.lettererProduction.l14NoActive', 'Chưa có chương đang làm.')}
            </p>
            <p>
              {t(
                'production.lettererProduction.l14Hint',
                'Khi được giao việc, việc sẽ hiện ở “Việc của tôi”. Bạn vẫn xem lại được chương đã làm, kịch bản và Series Bible.',
              )}
            </p>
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
          t('production.lettererProduction.myWorkCount', { count }, `Việc của bạn: ${count}`)
        }
        renderCardDetail={(ch) => {
          const chPhase = resolveChapterPhase(ch.status);
          if (progressQuery.isLoading) return <Skeleton className='h-3 w-24 rounded' />;
          if (progressQuery.isError && chPhase === 'production') return null;
          return (
            <div className='truncate text-xs text-stone-500'>
              {t('production.lettererProduction.currentStage', 'Đang:')}{' '}
              <strong className='font-semibold text-stone-800'>
                {(ch.id === selectedChapter?.id && chPhase === 'production' && taskGrid
                  ? buildChapterStageSteps(
                      {
                        phase: chPhase,
                        isScriptFrozen: true,
                        stages: stepperStages,
                        gateStageId,
                        tasks: taskGrid.tasks ?? [],
                      },
                      t,
                    ).find((step) => step.state === 'current')?.label
                  : undefined) ?? stageLabel(chPhase, progressByChapter.get(ch.id)?.stages, t)}
              </strong>
            </div>
          );
        }}
      />

      {selectedChapter && (
        <section className='min-w-0 space-y-4 rounded-2xl border border-stone-200/80 bg-white p-4 shadow-xs sm:p-5'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex min-w-0 flex-wrap items-center gap-2.5'>
              <h2 className='text-lg font-bold text-stone-900'>
                Ch.{selectedChapter.chapterNumber} ·{' '}
                {selectedChapter.title ||
                  t(
                    'production.chapterCards.defaultChapterTitle',
                    { number: selectedChapter.chapterNumber },
                    `Chương ${selectedChapter.chapterNumber}`,
                  )}
              </h2>
              <PhasePill chapterStatus={selectedChapter.status} />
              <span className='text-xs text-stone-500'>
                {t(
                  'production.totalPages',
                  { count: selectedChapter.pagesCount ?? 0 },
                  `${selectedChapter.pagesCount ?? 0} trang`,
                )}
                {selectedChapter.targetReleaseDate &&
                  ` · ${t(
                    'production.dueDate',
                    { date: formatDate(selectedChapter.targetReleaseDate) },
                    `Hạn ${formatDate(selectedChapter.targetReleaseDate)}`,
                  )}`}
              </span>
            </div>
            {visibleChapters.length === 1 && pendingCount > 0 && (
              <span className='rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-800'>
                {t('production.lettererProduction.myWorkCount', { count: pendingCount })}
              </span>
            )}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3'>
            <SegTabs
              items={tabItems}
              value={activeTab}
              onChange={(id) => setParams({ tab: id })}
              aria-label={t('production.segTabsAria', 'Phân đoạn sản xuất chương')}
            />
            <Button
              variant='secondary'
              size='sm'
              leadingIcon={<History className='size-4' aria-hidden='true' />}
              onClick={() => setIsHistoryOpen(true)}
            >
              {t('production.historyButton', 'Lịch sử')}
            </Button>
          </div>

          {activeTab !== 'pipe' && (
            <details className='group rounded-lg border border-stone-200 bg-stone-50/70'>
              <summary className='flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-stone-700 focus-visible:outline-2 focus-visible:outline-orange-500 [&::-webkit-details-marker]:hidden'>
                <ChevronDown
                  className='size-4 transition-transform group-open:rotate-180'
                  aria-hidden='true'
                />
                {t('production.stageStepper.aria', 'Công đoạn của chương')}
              </summary>
              <div className='px-3 pb-2'>
                {pipelineQuery.isLoading ||
                (phase !== 'preProduction' && taskGridQuery.isLoading) ? (
                  <Skeleton className='h-14 w-full rounded-lg' />
                ) : pipelineQuery.isError || taskGridQuery.isError ? (
                  <Alert
                    tone='danger'
                    title={
                      pipelineQuery.isError
                        ? t('production.pipelineTab.stagesError', 'Không tải được pipeline')
                        : t('production.pipelineTab.gridError', 'Không tải được lưới công đoạn')
                    }
                    action={
                      <Button
                        size='sm'
                        variant='secondary'
                        onClick={() =>
                          void (pipelineQuery.isError
                            ? pipelineQuery.refetch()
                            : taskGridQuery.refetch())
                        }
                      >
                        {t('production.retry', 'Thử lại')}
                      </Button>
                    }
                  />
                ) : (
                  <ChapterStageStepper
                    className='flex-wrap'
                    phase={phase}
                    isScriptFrozen={
                      Boolean(selectedChapter.isScriptFrozen) ||
                      selectedChapter.scriptStatus === 'Frozen'
                    }
                    stages={stepperStages}
                    gateStageId={gateStageId}
                    tasks={taskGrid?.tasks ?? []}
                  />
                )}
              </div>
            </details>
          )}

          <div className='space-y-3 pt-1'>
            {activeTab === 'letter' &&
              renderSourceError(
                lotsQuery.isError,
                lotsQuery.error,
                lotsQuery.refetch,
                t('production.lettererProduction.lotsError', 'Không tải được lô việc đặt chữ'),
                'letterer-lots-error',
              )}
            {activeTab === 'loc' &&
              renderSourceError(
                editionsQuery.isError,
                editionsQuery.error,
                editionsQuery.refetch,
                t(
                  'production.lettererProduction.editionsError',
                  'Không tải được bản dịch được giao',
                ),
                'letterer-editions-error',
              )}
            {((activeTab === 'letter' && lotsQuery.isLoading) ||
              (activeTab === 'loc' && editionsQuery.isLoading)) && (
              <Skeleton className='h-40 w-full rounded-xl' data-testid='letterer-tab-loading' />
            )}
            {activeTab === 'letter' && !lotsQuery.isLoading && (
              <LettererLetterTab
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
            )}
            {activeTab === 'loc' && !editionsQuery.isLoading && (
              <LettererLocTab
                chapter={selectedChapter}
                workspaceId={workspaceId}
                seriesId={seriesId}
                myEditionTasks={myEditions.filter((ed) => ed.chapterId === selectedChapter.id)}
              />
            )}
            {activeTab === 'script' && (
              <LettererScriptTab
                chapter={selectedChapter}
                phase={phase}
                workspaceId={workspaceId}
                seriesId={seriesId}
                taskGrid={taskGrid}
              />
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
                parallelStageIds={letterStageIds}
                gateStageId={gateStageId}
                pipelineStages={{
                  stages: pipelineStages,
                  isLoading: pipelineQuery.isLoading,
                  isError: pipelineQuery.isError,
                  onRetry: () => void pipelineQuery.refetch(),
                }}
              />
            )}
          </div>
        </section>
      )}

      {selectedChapter && (
        <ChapterHistoryDrawer
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          seriesId={seriesId}
          chapterId={selectedChapter.id}
          chapterNumber={selectedChapter.chapterNumber}
          chapterTitle={selectedChapter.title}
        />
      )}
    </div>
  );
};

export default LettererChapterProductionView;
