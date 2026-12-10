import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  buildArtistDeskUrl,
  buildLettererDeskUrl,
  buildScriptEditorUrl,
  buildSeriesPath,
  buildWorkspacePath,
} from '@/app/routePaths';
import { authService } from '@/services/auth.service';
import { assignmentService, type MyTaskLotDto } from '@/services/assignment.service';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { useChapterLiveUpdates } from '@/shared/features/production-workspace/useChapterLiveUpdates';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService } from '@/services/pipeline.service';
import type { TaskGridDto } from '@/types';
import { seriesService } from '@/services/series.service';
import { filterTodos, isLettererLot, type MyTodo } from '@/shared/lib/myTodos';
import { Select } from '@/shared/ui/Field';
import { mapGridTaskStatus } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { Badge } from '@/shared/ui/Badge';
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
import { ChapterFrameStepper } from './ChapterFrameStepper';
import { stageLabel } from './ChapterStageStepper';
import { GridTab } from './GridTab';
import { PipelineTab } from './PipelineTab';
import { ReadTab } from './ReadTab';
import { isChapterLocked, resolveChapterPhase } from './chapterPhaseUtils';
import {
  CONTRIBUTOR_ROLE_CONFIG,
  contributorTabs,
  contributorTabLabelKey,
  isLetterStage,
  resolveContributorTab,
  type ContributorRole,
} from './contributorChapterConfig';
import { creativeStageRole, resolveApprovalGateStages } from './pipelineStages';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);
const CHAPTER_PICKER_PAGE_SIZE = 100;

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
  const chapterParam = searchParams.get('chapter') ?? searchParams.get('chapterId');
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
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, CHAPTER_PICKER_PAGE_SIZE),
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
  const {
    todos: allTodos,
    editionQuery: editionsQuery,
    isLoading: todosLoading,
    isError: todosError,
  } = useMyTodos(Boolean(workspaceId && seriesId));

  const firstChapters: ChapterDto[] = useMemo(() => {
    const data = chaptersQuery.data;
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return (data as { items?: ChapterDto[] }).items ?? [];
  }, [chaptersQuery.data]);
  const totalChapterPages = chaptersQuery.data?.totalPages ?? 1;
  const lookupRequestedChapter = Boolean(
    chapterParam && totalChapterPages > 1 && !firstChapters.some((ch) => ch.id === chapterParam),
  );
  // Overview links can point past the first page of the chapter picker.
  const requestedChapterQuery = useQuery({
    queryKey: ['chapters', seriesId, 'requested', chapterParam],
    enabled: lookupRequestedChapter,
    queryFn: async ({ signal }) => {
      for (let page = 2; page <= totalChapterPages; page += 1) {
        if (signal.aborted) return null;
        const { items } = await chapterService.getChaptersBySeries(
          seriesId,
          page,
          CHAPTER_PICKER_PAGE_SIZE,
        );
        const chapter = items.find((item) => item.id === chapterParam);
        if (chapter) return chapter;
      }
      return null;
    },
  });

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

  const seriesTodos = useMemo(
    () => filterTodos(allTodos, { workspaceId, seriesId }),
    [allTodos, workspaceId, seriesId],
  );
  const todoCountsByChapter = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const todo of seriesTodos) counts[todo.chapterId] = (counts[todo.chapterId] ?? 0) + 1;
    return counts;
  }, [seriesTodos]);
  const hasWorkInSeries = seriesTodos.length > 0 || myLots.length > 0 || myEditions.length > 0;

  const { activeChapters, publishedChapters } = useMemo(() => {
    const chapters = [...firstChapters];
    if (lookupRequestedChapter && requestedChapterQuery.data) {
      chapters.push(requestedChapterQuery.data);
    }
    const sorted = chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
    return {
      activeChapters: sorted.filter((ch) => resolveChapterPhase(ch.status) !== 'published'),
      publishedChapters: sorted.filter((ch) => resolveChapterPhase(ch.status) === 'published'),
    };
  }, [firstChapters, lookupRequestedChapter, requestedChapterQuery.data]);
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

  const selectedChapter =
    lookupRequestedChapter && !requestedChapterQuery.isSuccess
      ? null
      : visibleChapters.find((c) => c.id === chapterParam) ?? defaultChapter;
  useChapterLiveUpdates(selectedChapter?.id);
  const phase = selectedChapter ? resolveChapterPhase(selectedChapter.status) : 'preProduction';
  const defaultTab = config.defaultTab(phase);
  const rawTab = searchParams.get('tab');
  const activeTab = resolveContributorTab(config, rawTab) ?? defaultTab;

  const isWorkLoading = lotsQuery.isLoading || todosLoading;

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
    requestedChapterQuery.isLoading ||
    (isWorkLoading && visibleChapters.length === 0)
  ) {
    return (
      <div className={shellClass} data-testid='contributor-chapter-loading'>
        {header}
        <Skeleton className='h-28 w-full rounded-xl' />
        <Skeleton className='h-64 w-full rounded-2xl' />
      </div>
    );
  }

  const frameErrors = [
    seriesQuery,
    chaptersQuery,
    ...(lookupRequestedChapter ? [requestedChapterQuery] : []),
  ].filter((q) => q.isError);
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

  const isScriptFrozen =
    Boolean(selectedChapter.isScriptFrozen) || selectedChapter.scriptStatus === 'Frozen';

  const tabItems: SegTabItem[] = contributorTabs(config).map((id) => ({
    id,
    label: t(contributorTabLabelKey(config, id)),
  }));

  const openHistory = (pageNumber?: number | null) => {
    setHistoryPage(pageNumber ?? null);
    setHistoryOpen(true);
  };
  const showLettererEmpty =
    role === 'LETTERER' &&
    activeTab === config.mineTab &&
    !isWorkLoading &&
    !todosError &&
    !lotsQuery.isError &&
    !editionsQuery.isError &&
    !hasWorkInSeries;
  const replacesLettererEmptyState =
    showLettererEmpty &&
    (phase === 'preProduction' ||
      (phase === 'production' &&
        !taskGridQuery.isLoading &&
        !taskGridQuery.isError &&
        !meQuery.isLoading &&
        !meQuery.isError &&
        !taskGrid?.pages.length));

  return (
    <div className={shellClass} data-testid={config.testId}>
      <ChapterFrame
        seriesId={seriesId}
        chapter={selectedChapter}
        appearance='chapter'
        data-testid={config.frameTestId}
        selector={
          visibleChapters.length > 4 ? (
            <Select
              aria-label={t('production.chapterCards.selectChapterAria')}
              value={selectedChapter.id}
              className='w-full max-w-md border-studio-ink-subtle focus:border-studio-accent-text focus:ring-[color:var(--studio-focus-ring)]'
              onChange={(event) => {
                const chapter = visibleChapters.find((item) => item.id === event.target.value);
                if (chapter) selectChapter(chapter);
              }}
            >
              {visibleChapters.map((chapter) => {
                const count = todoCountsByChapter[chapter.id] ?? 0;
                const title =
                  chapter.title ||
                  t('production.chapterCards.defaultChapterTitle', {
                    number: chapter.chapterNumber,
                  });
                return (
                  <option key={chapter.id} value={chapter.id}>
                    {t('production.chapterShort')}
                    {chapter.chapterNumber} · {title}
                    {count > 0
                      ? ' · ' + t('production.lettererProduction.myWorkCount', { count })
                      : ''}
                  </option>
                );
              })}
            </Select>
          ) : (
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
          )
        }
        actions={
          visibleChapters.length <= 4 &&
          !todosLoading &&
          !todosError &&
          (todoCountsByChapter[selectedChapter.id] ?? 0) > 0 ? (
            <Badge tone='brand' data-testid='chapter-my-work-count'>
              {t('production.lettererProduction.myWorkCount', {
                count: todoCountsByChapter[selectedChapter.id],
              })}
            </Badge>
          ) : undefined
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
            <ChapterFrameStepper
              compact={activeTab !== 'pipe'}
              phase={phase}
              isScriptFrozen={isScriptFrozen}
              pipelineStages={pipelineStages}
              taskGrid={taskGrid}
              hideStage={config.hidesLetterStages ? isLetterStage : undefined}
              parallelStageIds={parallelStageIds}
            />
          )
        }
      >
        {showLettererEmpty && (
          <Alert
            tone='neutral'
            title={t('production.lettererProduction.l14Title', { series: seriesTitle })}
            action={
              <Button size='sm' variant='secondary' onClick={() => navigate(overviewUrl)}>
                {t('production.lettererProduction.backToMyWork')}
              </Button>
            }
          >
            <Button
              size='sm'
              variant='ghost'
              onClick={() => navigate(buildSeriesPath(workspaceId, seriesId, 'bible'))}
            >
              {t('production.lettererProduction.openBible')}
            </Button>
          </Alert>
        )}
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
          !replacesLettererEmptyState &&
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
              scriptTodo={
                role === 'WRITER'
                  ? seriesTodos.find(
                      (todo) => todo.kind === 'script' && todo.chapterId === selectedChapter.id,
                    )
                  : undefined
              }
              taskGrid={taskGrid}
              blockReason={
                role === 'ARTIST' && phase === 'preProduction'
                  ? 'artist.chapterSelection.blockPreProduction'
                  : role === 'ARTIST' && !isScriptFrozen
                    ? 'artist.chapterSelection.blockNotFrozen'
                    : null
              }
              showEmpty={
                !lotsQuery.isError &&
                !isWorkLoading &&
                !todosError &&
                !todoCountsByChapter[selectedChapter.id]
              }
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
            onOpenScriptDesk={
              role === 'WRITER' &&
              seriesTodos.some(
                (todo) =>
                  todo.kind === 'script' &&
                  todo.chapterId === selectedChapter.id &&
                  !todo.waitingReview,
              )
                ? () =>
                    navigate(
                      buildScriptEditorUrl(workspaceId, seriesId, {
                        chapterId: selectedChapter.id,
                        from: 'grid',
                      }),
                    )
                : undefined
            }
            taskDeskHref={(stage, page) => {
              // Creative stages such as Pencil can also require approval.
              if (phase !== 'production' || (stage.isApprovalGate && !creativeStageRole(stage))) {
                return undefined;
              }
              if (isLetterStage({ ...stage, slug: stage.slug ?? undefined })) {
                return role === 'WRITER'
                  ? undefined
                  : buildLettererDeskUrl(workspaceId, seriesId, {
                      chapterId: selectedChapter.id,
                      page,
                      from: 'grid',
                    });
              }
              return role === 'ARTIST' && isScriptFrozen
                ? buildArtistDeskUrl(workspaceId, seriesId, {
                    chapterId: selectedChapter.id,
                    stageId: stage.id,
                    page,
                    from: 'grid',
                  })
                : undefined;
            }}
            onNavigateTab={(tab) => setParams({ tab: tab === 'pre' ? 'script' : tab })}
          />
        )}

        {activeTab === 'script' && (
          <LettererScriptTab
            currentUserId={meQuery.data?.id}
            letterStageIds={role === 'LETTERER' ? letterStageIds : []}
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
  scriptTodo?: MyTodo;
  taskGrid: TaskGridDto | null;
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
  scriptTodo,
  taskGrid,
  blockReason,
  showEmpty,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const isArtist = role === 'ARTIST';
  const deskUrl = (lot?: MyTaskLotDto, page?: number | null) => {
    if (!isArtist) {
      return buildScriptEditorUrl(workspaceId, seriesId, { chapterId: chapter.id });
    }
    if (lot && isLettererLot(lot)) {
      return buildLettererDeskUrl(workspaceId, seriesId, {
        chapterId: chapter.id,
        page: page ?? undefined,
      });
    }
    return buildArtistDeskUrl(workspaceId, seriesId, {
      chapterId: chapter.id,
      page: page ?? undefined,
      stageId: lot?.pipelineStageId,
    });
  };
  const openLabel = t(
    isArtist ? 'production.author.openArtist' : 'production.contributorFrame.openWriterDesk',
  );

  const stageById = useMemo(
    () => new Map((taskGrid?.stages ?? []).map((s) => [s.id, s])),
    [taskGrid?.stages],
  );
  const stageOrder = useMemo(
    () => new Map((taskGrid?.stages ?? []).map((s, idx) => [s.id, s.stageOrder ?? idx])),
    [taskGrid?.stages],
  );
  const resolveWaitingStage = (pageId: string | null | undefined, currentStageId: string) => {
    if (!taskGrid?.tasks?.length) return null;
    const currentOrder = stageOrder.get(currentStageId) ?? 999;
    const blocking = taskGrid.tasks
      .filter(
        (task) =>
          (!pageId || task.pageId === pageId) &&
          task.pipelineStageId !== currentStageId &&
          (stageOrder.get(task.pipelineStageId) ?? 999) < currentOrder &&
          task.status !== 'Approved' &&
          task.status !== 'Cancelled',
      )
      .sort(
        (a, b) =>
          (stageOrder.get(b.pipelineStageId) ?? -1) - (stageOrder.get(a.pipelineStageId) ?? -1),
      )[0];
    const stg = blocking ? stageById.get(blocking.pipelineStageId) : undefined;
    return stg?.name ? workStageLabel(stg.name, lang) : null;
  };

  const items = lots.flatMap((lot) =>
    lot.tasks
      .filter(({ status }) => status !== 'Cancelled')
      .map((task) => ({ lot, task, phaseStatus: mapGridTaskStatus(task.status) })),
  );
  const isScriptFrozen =
    chapter.isScriptFrozen ||
    chapter.scriptStatus === 'Frozen' ||
    resolveChapterPhase(chapter.status) !== 'preProduction';
  const scriptStatusKey = isScriptFrozen
    ? 'production.author.scriptFrozen'
    : scriptTodo?.waitingReview || chapter.scriptStatus === 'InReview'
      ? 'production.author.scriptSubmitted'
      : 'production.author.scriptDraft';
  const scriptStatusTone = isScriptFrozen
    ? 'success'
    : scriptTodo?.waitingReview || chapter.scriptStatus === 'InReview'
      ? 'info'
      : 'warning';
  const scriptDueDate = scriptTodo?.dueDate ?? null;

  if (!isArtist) {
    return (
      <div className='space-y-3' data-testid='author-work-tab'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h3 className='text-sm font-bold text-studio-ink'>{t('production.author.myTasks')}</h3>
          <Button
            size='sm'
            variant='primary'
            onClick={() => navigate(deskUrl())}
            data-testid='writer-open-script-desk'
          >
            {openLabel}
          </Button>
        </div>
        <div
          className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-studio-line-soft p-3'
          data-testid='writer-script-work-item'
        >
          <div className='min-w-0 space-y-1'>
            <div className='flex flex-wrap items-center gap-2 text-sm font-semibold'>
              <span>{t('production.author.scriptTitle')}</span>
              <Badge tone={scriptStatusTone} size='sm'>
                {t(scriptStatusKey)}
              </Badge>
            </div>
            {scriptDueDate && (
              <p className='text-xs text-studio-ink-subtle'>
                {t('production.dueDate', { date: formatWorkDeadline(scriptDueDate, lang) })}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const openDeskButton = !blockReason && (
    <Button size='sm' variant='primary' onClick={() => navigate(deskUrl())}>
      {openLabel}
    </Button>
  );

  return (
    <div className='space-y-3' data-testid='author-work-tab'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h3 className='text-sm font-bold text-studio-ink'>{t('production.author.myTasks')}</h3>
        {openDeskButton}
      </div>
      {blockReason && <Alert tone='warning' title={t(blockReason)} />}
      {items.length === 0 && showEmpty && !blockReason && (
        <p className='text-sm text-studio-ink-muted'>{t('production.author.noTasks')}</p>
      )}
      {items.length > 0 && (
        <ul className='divide-y divide-studio-line-soft rounded-xl border border-studio-line-soft'>
          {items.map(({ lot, task, phaseStatus }) => {
            const isLockedCell = task.status === 'Assigned' && !task.isStartable;
            const waitingStage = isLockedCell
              ? resolveWaitingStage(task.pageId, lot.pipelineStageId)
              : null;
            const isLetterLot = isLettererLot(lot);
            return (
              <li key={task.id} className='flex flex-wrap items-center justify-between gap-3 p-3'>
                <div className='min-w-0 space-y-1'>
                  <div className='flex flex-wrap items-center gap-2 text-sm font-semibold'>
                    <span>
                      {workStageLabel(lot.stageName, lang)}
                      {task.pageNumber != null && (
                        <> · {t('production.author.page', { page: task.pageNumber })}</>
                      )}
                    </span>
                    {isLockedCell ? (
                      <Badge tone='neutral' size='sm'>
                        {waitingStage
                          ? t('production.author.waitingStage', { stage: waitingStage })
                          : t('production.author.waitingPrevStage')}
                      </Badge>
                    ) : (
                      phaseStatus && <StatusPill status={phaseStatus} />
                    )}
                  </div>
                  {lot.brief && <p className='text-sm text-studio-ink-muted'>{lot.brief}</p>}
                  {lot.dueDate && (
                    <p className='text-xs text-studio-ink-subtle'>
                      {t('production.dueDate', { date: formatWorkDeadline(lot.dueDate, lang) })}
                    </p>
                  )}
                </div>
                {!blockReason && phaseStatus !== 'done' && !isLockedCell && (
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={() => navigate(deskUrl(lot, task.pageNumber))}
                    data-testid='author-work-open-desk'
                  >
                    {t(
                      isLetterLot
                        ? task.pageNumber != null
                          ? 'production.contributorFrame.openLetterDeskAtPage'
                          : 'production.contributorFrame.openLetterDesk'
                        : 'production.contributorFrame.openDeskAtPage',
                      { page: task.pageNumber ?? '' },
                    )}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default ContributorChapterFrame;
