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
import type { ChapterDto } from '@/services/chapter.service';
import { fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { pipelineService } from '@/services/pipeline.service';
import type { TaskGridDto } from '@/types';
import { seriesService } from '@/services/series.service';
import { filterTodos, isLettererLot, type MyTodo } from '@/shared/lib/myTodos';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { formatPageRanges, mapGridTaskStatus } from '@/shared/lib/taskGridSelection';
import { formatWorkDeadline, workStageLabel } from '@/shared/lib/workDisplay';
import { cn } from '@/lib/utils';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { PageHeader } from '@/shared/ui/Surface';
import { type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { resolveLetterStageIds } from '@/roles/letterer/lib/letterPageState';
import { LettererLetterTab } from '@/roles/letterer/views/production/LettererLetterTab';
import { LettererLocTab } from '@/roles/letterer/views/production/LettererLocTab';
import { LettererScriptTab } from '@/roles/letterer/views/production/LettererScriptTab';
import TaskBoard from '@/shared/features/task-board/TaskBoard';
import { ChapterSwitcher } from './ChapterSwitcher';
import { ChapterCardList } from './ChapterCardList';
import { ChapterFrame } from './ChapterFrame';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import { canViewProvenanceReport } from '@/shared/features/provenance/provenanceRules';
import { stageLabel } from './ChapterStageStepper';
import { ReadTab } from './ReadTab';
import { ReadOnlyBanner } from './ReadOnlyBanner';
import { useWriteAccess } from './useWriteAccess';
import { resolveChapterPhase } from './chapterPhaseUtils';
import {
  CONTRIBUTOR_ROLE_CONFIG,
  contributorTabs,
  contributorTabLabelKey,
  isLetterStage,
  resolveContributorTab,
  type ContributorRole,
} from './contributorChapterConfig';
import { Pressable } from '@/shared/ui/Pressable';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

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
    queryFn: () => fetchAllChapters(seriesId),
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
    const sorted = [...(chaptersQuery.data ?? [])].sort(
      (a, b) => a.chapterNumber - b.chapterNumber,
    );
    return {
      activeChapters: sorted.filter((ch) => resolveChapterPhase(ch.status) !== 'published'),
      publishedChapters: sorted.filter((ch) => resolveChapterPhase(ch.status) === 'published'),
    };
  }, [chaptersQuery.data]);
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

  const selectedChapter = visibleChapters.find((c) => c.id === chapterParam) ?? defaultChapter;
  useChapterLiveUpdates(selectedChapter?.id);
  const phase = selectedChapter ? resolveChapterPhase(selectedChapter.status) : 'preProduction';
  const defaultTab = config.defaultTab(phase);
  const rawTab = searchParams.get('tab');
  const activeTab = resolveContributorTab(config, rawTab) ?? defaultTab;

  const isWorkLoading = lotsQuery.isLoading || todosLoading;
  const chapterIdForAccess = selectedChapter?.id;
  // Writer ghi theo khe Script của Series; thành viên Studio vào xem nhưng không giữ Script thì vẫn chỉ xem (SWS-D16).
  const writerNoSlot =
    role === 'WRITER' &&
    Boolean(seriesQuery.data) &&
    seriesQuery.data?.currentUserRole !== 'PRODUCER' &&
    !seriesQuery.data?.currentUserWorkTypes?.includes('Script');
  const { readOnly } = useWriteAccess({
    scopeKey: chapterIdForAccess,
    noWork:
      writerNoSlot ||
      ((role === 'ARTIST' || role === 'LETTERER') &&
        Boolean(chapterIdForAccess) &&
        !isWorkLoading &&
        !todosError &&
        !lotsQuery.isError &&
        !todoCountsByChapter[chapterIdForAccess ?? ''] &&
        !myLots.some((lot) => lot.chapterId === chapterIdForAccess) &&
        !myEditions.some((ed) => ed.chapterId === chapterIdForAccess)),
  });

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
  const letterStageIds = useMemo(
    () => resolveLetterStageIds(pipelineStages, taskGrid?.stages),
    [pipelineStages, taskGrid?.stages],
  );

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
      description={seriesTitle || undefined}
    />
  );
  const shellClass = 'space-y-5 px-7 pb-10 pt-5 max-md:p-4';

  if (
    seriesQuery.isLoading ||
    chaptersQuery.isLoading ||
    (isWorkLoading && visibleChapters.length === 0)
  ) {
    return (
      <div className={shellClass} data-testid='contributor-chapter-loading'>
        {header}
        <Skeleton className='h-28 w-full rounded-none' />
        <Skeleton className='h-64 w-full rounded-none' />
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
  const canViewHistory = canViewProvenanceReport(role);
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
            <ChapterSwitcher
              chapters={visibleChapters}
              selectedId={selectedChapter.id}
              countsByChapter={todoCountsByChapter}
              onSelect={selectChapter}
            />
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
                  if (progressQuery.isLoading)
                    return <Skeleton className='h-3 w-24 rounded-none' />;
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
          visibleChapters.length === 1 &&
          !todosLoading &&
          !todosError &&
          (todoCountsByChapter[selectedChapter.id] ?? 0) > 0 ? (
            <span
              data-testid='chapter-my-work-count'
              className='inline-flex items-center gap-1.5 text-xs font-semibold text-studio-accent-text'
            >
              <span className='size-2 bg-studio-accent' aria-hidden='true' />
              {t('production.lettererProduction.myWorkCount', {
                count: todoCountsByChapter[selectedChapter.id],
              })}
            </span>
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
        viewerRole={role}
        renderHistory={
          canViewHistory
            ? ({ isOpen, onClose }) => (
                <ChapterHistoryDrawer
                  isOpen={isOpen}
                  onClose={onClose}
                  seriesId={seriesId}
                  chapterId={selectedChapter.id}
                  chapterNumber={selectedChapter.chapterNumber}
                  chapterTitle={selectedChapter.title}
                  initialPageNumber={historyPage}
                  viewerRole={role}
                />
              )
            : false
        }
      >
        {readOnly && !showLettererEmpty && <ReadOnlyBanner />}
        {showLettererEmpty && (
          <Alert
            tone='neutral'
            title={t('production.lettererProduction.l14Title', { series: seriesTitle })}
            action={
              <Button size='sm' variant='secondary' onClick={() => navigate('/my-work')}>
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
          <Skeleton className='h-40 w-full rounded-none' data-testid='contributor-tab-loading' />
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

        {activeTab === 'board' && (
          <TaskBoard
            scope='series'
            viewerRole={role}
            lockedChapter={selectedChapter}
            currentUserId={meQuery.data?.id}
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

        {activeTab === 'read' && (
          <ReadTab
            chapterInfo={{ chapter: selectedChapter, phase }}
            seriesId={seriesId}
            role='viewer'
            contributorRole={role}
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
            onOpenHistory={canViewHistory ? openHistory : undefined}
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
  const openLabel = t(isArtist ? 'production.author.openArtist' : 'production.author.openWriter');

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

  const [doneOpen, setDoneOpen] = useState(false);
  useEffect(() => {
    setDoneOpen(false);
  }, [chapter.id]);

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
  // Đã gửi duyệt hoặc đã khoá thì chỉ còn xem, không mời viết tiếp.
  const isScriptDraft = scriptStatusKey === 'production.author.scriptDraft';
  const scriptDueDate = scriptTodo?.dueDate ?? null;

  if (!isArtist) {
    return (
      <div className='border border-studio-ink bg-studio-paper-pure' data-testid='author-work-tab'>
        <h3 className='sr-only'>{t('production.author.myTasks')}</h3>
        <div
          className='flex min-h-15 flex-wrap items-center justify-between gap-3 px-5 py-3'
          data-testid='writer-script-work-item'
        >
          <div className='min-w-0 space-y-0.5'>
            <p className='text-sm font-bold text-studio-ink'>
              {t('production.author.scriptTitle')}
            </p>
            <p className='text-xs text-studio-ink-muted'>
              {t(scriptStatusKey)}
              {scriptDueDate && (
                <>
                  {' · '}
                  {t('production.dueDate', { date: formatWorkDeadline(scriptDueDate, lang) })}
                </>
              )}
            </p>
          </div>
          <Button
            size='sm'
            variant={isScriptDraft ? 'primary' : 'secondary'}
            className='min-h-10 rounded-none'
            onClick={() => navigate(deskUrl())}
            data-testid='writer-open-script-desk'
          >
            {isScriptDraft
              ? openLabel
              : t('workspace.contributorSeries.chapters.actions.viewScript')}
          </Button>
        </div>
      </div>
    );
  }

  const enriched = items.map(({ lot, task, phaseStatus }) => {
    const isLockedCell = task.status === 'Assigned' && !task.isStartable;
    const waitingStage = isLockedCell
      ? resolveWaitingStage(task.pageId, lot.pipelineStageId)
      : null;
    return {
      lot,
      task,
      phaseStatus,
      isLockedCell,
      waitingStage,
      isLetterLot: isLettererLot(lot),
    };
  });

  const openItems = enriched.filter((entry) => entry.phaseStatus !== 'done');
  const doneItems = enriched.filter((entry) => entry.phaseStatus === 'done');

  const uniqueBriefs = [
    ...new Set(lots.map((l) => (l.brief ?? '').trim()).filter((b) => Boolean(b))),
  ];
  const sharedBrief = uniqueBriefs.length === 1 ? uniqueBriefs[0] : null;

  const statusRank = (entry: (typeof openItems)[number]) => {
    if (entry.isLockedCell) return 4;
    if (entry.phaseStatus === 'fix') return 0;
    if (entry.phaseStatus === 'doing') return 1;
    if (entry.phaseStatus === 'review') return 3;
    return 2;
  };

  const openGroupsMap = new Map<
    string,
    {
      key: string;
      lot: MyTaskLotDto;
      isLetterLot: boolean;
      phaseStatus: ReturnType<typeof mapGridTaskStatus>;
      isLockedCell: boolean;
      waitingStage: string | null;
      rank: number;
      order: number;
      pages: number[];
      brief: string | null;
    }
  >();
  for (const entry of openItems) {
    const dueKey = entry.lot.dueDate ?? '';
    const key = [
      entry.lot.pipelineStageId,
      entry.lot.stageName,
      entry.isLetterLot ? '1' : '0',
      entry.phaseStatus ?? '',
      entry.isLockedCell ? '1' : '0',
      entry.waitingStage ?? '',
      dueKey,
    ].join('|');
    const existing = openGroupsMap.get(key);
    if (existing) {
      if (entry.task.pageNumber != null && !existing.pages.includes(entry.task.pageNumber)) {
        existing.pages.push(entry.task.pageNumber);
      }
    } else {
      openGroupsMap.set(key, {
        key,
        lot: entry.lot,
        isLetterLot: entry.isLetterLot,
        phaseStatus: entry.phaseStatus,
        isLockedCell: entry.isLockedCell,
        waitingStage: entry.waitingStage,
        rank: statusRank(entry),
        order: stageOrder.get(entry.lot.pipelineStageId) ?? 999,
        pages: entry.task.pageNumber != null ? [entry.task.pageNumber] : [],
        brief: !sharedBrief && entry.lot.brief?.trim() ? entry.lot.brief.trim() : null,
      });
    }
  }
  const openGroups = [...openGroupsMap.values()]
    .map((g) => ({ ...g, pages: [...g.pages].sort((a, b) => a - b) }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.order - b.order ||
        (a.pages[0] ?? Number.MAX_SAFE_INTEGER) - (b.pages[0] ?? Number.MAX_SAFE_INTEGER),
    );

  const doneGroupsMap = new Map<
    string,
    { key: string; stageName: string; order: number; pages: number[]; count: number }
  >();
  for (const entry of doneItems) {
    const key = `${entry.lot.pipelineStageId}|${entry.lot.stageName}`;
    const existing = doneGroupsMap.get(key);
    if (existing) {
      existing.count += 1;
      if (entry.task.pageNumber != null && !existing.pages.includes(entry.task.pageNumber)) {
        existing.pages.push(entry.task.pageNumber);
      }
    } else {
      doneGroupsMap.set(key, {
        key,
        stageName: entry.lot.stageName,
        order: stageOrder.get(entry.lot.pipelineStageId) ?? 999,
        pages: entry.task.pageNumber != null ? [entry.task.pageNumber] : [],
        count: 1,
      });
    }
  }
  const doneGroups = [...doneGroupsMap.values()]
    .map((g) => ({ ...g, pages: [...g.pages].sort((a, b) => a - b) }))
    .sort((a, b) => a.order - b.order);

  const isDoableNow = (group: (typeof openGroups)[number]) =>
    !group.isLockedCell &&
    (group.phaseStatus === 'fix' || group.phaseStatus === 'doing' || group.phaseStatus === 'todo');
  const firstActionableKey = !blockReason ? (openGroups.find(isDoableNow)?.key ?? null) : null;
  const hasRowAction = !blockReason && openGroups.some((g) => !g.isLockedCell);

  const formatPagesLabel = (pages: number[]) => {
    if (pages.length === 0) return '';
    if (pages.length === 1) return t('production.author.page', { page: pages[0] });
    return t('production.author.pagesRange', { range: formatPageRanges(pages, '') });
  };

  const statusMeta = (group: (typeof openGroups)[number]) => {
    if (group.isLockedCell) {
      return {
        dot: 'bg-studio-line-strong',
        text: 'text-studio-ink-muted',
        label: group.waitingStage
          ? t('production.author.waitingStage', { stage: group.waitingStage })
          : t('production.author.waitingPrevStage'),
      };
    }
    if (group.phaseStatus === 'fix') {
      return {
        dot: 'bg-studio-danger',
        text: 'font-semibold text-studio-danger',
        label: t('production.author.statusRework'),
      };
    }
    if (group.phaseStatus === 'doing') {
      return {
        dot: 'bg-studio-accent',
        text: 'text-studio-ink',
        label: t('production.author.statusDoing'),
      };
    }
    if (group.phaseStatus === 'review') {
      return {
        dot: 'bg-studio-line-strong',
        text: 'text-studio-ink-muted',
        label: t('production.author.statusReview'),
      };
    }
    return {
      dot: 'bg-studio-accent',
      text: 'text-studio-ink',
      label: t('production.author.statusReady'),
    };
  };

  const openDeskButton = !blockReason && !hasRowAction && (
    <Button
      size='sm'
      variant='secondary'
      className='min-h-10 rounded-none'
      onClick={() => navigate(deskUrl())}
    >
      {openLabel}
    </Button>
  );

  return (
    <div className='border border-studio-ink bg-studio-paper-pure' data-testid='author-work-tab'>
      <div className='flex min-h-13 flex-wrap items-center justify-between gap-3 border-b border-studio-line-soft px-5 py-2.5'>
        <div className='min-w-0'>
          <h3 className='text-sm font-bold text-studio-ink'>{t('production.author.myTasks')}</h3>
          {sharedBrief && <p className='text-xs text-studio-ink-muted'>{sharedBrief}</p>}
        </div>
        {openDeskButton}
      </div>
      {blockReason && (
        <Alert tone='warning' title={t(blockReason)} className='rounded-none border-0' />
      )}
      {items.length === 0 && showEmpty && !blockReason && (
        <p className='px-5 py-4 text-sm text-studio-ink-muted'>{t('production.author.noTasks')}</p>
      )}
      {openGroups.length > 0 && (
        <ul className='divide-y divide-studio-line-soft'>
          {openGroups.map((group) => {
            const meta = statusMeta(group);
            const firstPage = group.pages[0] ?? null;
            const singlePage = group.pages.length === 1;
            const pagesText = formatPagesLabel(group.pages);
            const isPrimary = group.key === firstActionableKey;
            const actionLabel = group.isLetterLot
              ? singlePage
                ? t('production.contributorFrame.openLetterDeskAtPage', { page: firstPage ?? '' })
                : t('production.contributorFrame.openLetterDesk')
              : singlePage
                ? t('production.contributorFrame.openDeskAtPage', { page: firstPage ?? '' })
                : t('production.author.openArtist');
            return (
              <li
                key={group.key}
                className='flex min-h-15 flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-studio-hover'
              >
                <div className='min-w-0 space-y-1'>
                  <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm'>
                    <span className='font-semibold text-studio-ink'>
                      {workStageLabel(group.lot.stageName, lang)}
                      {pagesText && <> · {pagesText}</>}
                    </span>
                    <span className={cn('inline-flex items-center gap-1.5 text-xs', meta.text)}>
                      <span className={cn('size-2 shrink-0', meta.dot)} aria-hidden='true' />
                      {meta.label}
                    </span>
                  </div>
                  {(group.brief || group.lot.dueDate) && (
                    <p className='text-xs text-studio-ink-muted'>
                      {[
                        group.brief,
                        group.lot.dueDate &&
                          t('production.dueDate', {
                            date: formatWorkDeadline(group.lot.dueDate, lang),
                          }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                {!blockReason &&
                  !group.isLockedCell &&
                  (isDoableNow(group) ? (
                    <Button
                      size='sm'
                      variant={isPrimary ? 'primary' : 'secondary'}
                      className='min-h-10 rounded-none'
                      onClick={() => navigate(deskUrl(group.lot, firstPage))}
                      data-testid='author-work-open-desk'
                    >
                      {actionLabel}
                    </Button>
                  ) : (
                    <Pressable
                      type='button'
                      onClick={() => navigate(deskUrl(group.lot, firstPage))}
                      data-testid='author-work-open-desk'
                      className='focus-ring inline-flex min-h-10 cursor-pointer items-center gap-1 whitespace-nowrap px-1 text-xs font-semibold text-studio-ink hover:underline'
                    >
                      {actionLabel}
                      <ArrowRight className='size-3.5 text-studio-ink-muted' aria-hidden='true' />
                    </Pressable>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      {doneItems.length > 0 && (
        <div className={cn(openGroups.length > 0 && 'border-t border-studio-line-soft')}>
          <Pressable
            type='button'
            aria-expanded={doneOpen}
            onClick={() => setDoneOpen((v) => !v)}
            data-testid='author-work-done-toggle'
            className='focus-ring flex min-h-11 w-full cursor-pointer items-center gap-2 px-5 py-2 text-left text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink'
          >
            <ChevronRight
              className={cn('size-4 shrink-0 transition-transform', doneOpen && 'rotate-90')}
              aria-hidden='true'
            />
            <span className='size-2 shrink-0 bg-studio-ink' aria-hidden='true' />
            <span>{t('production.author.doneGroup')}</span>
            <span className='font-normal tabular-nums'>
              {t('production.author.pagesCount', { count: doneItems.length })}
            </span>
          </Pressable>
          {doneOpen && (
            <ul className='divide-y divide-studio-line-soft border-t border-studio-line-soft'>
              {doneGroups.map((group) => {
                const pagesText = formatPagesLabel(group.pages);
                return (
                  <li
                    key={group.key}
                    className='flex min-h-11 flex-wrap items-center justify-between gap-2 px-5 py-2 text-sm text-studio-ink-muted'
                  >
                    <span>
                      <span className='font-medium text-studio-ink'>
                        {workStageLabel(group.stageName, lang)}
                      </span>
                      {pagesText && <> · {pagesText}</>}
                    </span>
                    <span className='inline-flex items-center gap-1.5 text-xs'>
                      <span className='size-2 shrink-0 bg-studio-ink' aria-hidden='true' />
                      {t('production.author.statusDone')}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default ContributorChapterFrame;
