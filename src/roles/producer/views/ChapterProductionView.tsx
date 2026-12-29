import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storyService } from '@/services/story.service';
import { useCreateChapterInArcs } from '@/shared/features/script-list/useCreateChapterInArcs';
import { useTranslation } from '@/lib/i18n';
import { MoreVertical } from 'lucide-react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { Popover } from '@/shared/ui/Popover';
import { type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { formatDate } from '@/shared/ui/dashboard/format';
import type { ChapterDto } from '@/services/chapter.service';
import { allChaptersQueryKey, fetchAllChapters } from '@/shared/lib/fetchAllChapters';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pageService } from '@/services/page.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { buildChapterProductionUrl, type ProductionTab } from '@/app/routePaths';
import {
  computeProducerChaptersList,
  resolveProductionSelection,
  type ProducerChapterInfo,
} from '../lib/chapterProduction';
import { isChapterArchived, normalizeOverviewChapters } from '../lib/seriesOverview';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { ChapterFrame } from '@/shared/features/production/ChapterFrame';
import { ChapterSwitcher } from '@/shared/features/production/ChapterSwitcher';
import { isDueDatePassed } from '@/shared/features/production/dueDate';
import { TaskBoard } from '@/shared/features/task-board/TaskBoard';
import { ChapterBibleWorkCards } from '@/shared/features/task-board/ChapterBibleWorkCards';
import { GridTab } from './chapter-production/GridTab';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { ChapterFrameStepper } from '@/shared/features/production/ChapterFrameStepper';
import { PreProductionTab } from './chapter-production/PreProductionTab';
import { ScriptTab } from './chapter-production/ScriptTab';
import { ReadTab } from './chapter-production/ReadTab';
import { PageNotesSection } from '@/shared/features/page-comments/PageNotesSection';
import { ChapterHistoryDrawer } from './chapter-production/ChapterHistoryDrawer';
import { PostProductionTab } from './chapter-production/PostProductionTab';
import { LanguagesTab } from './chapter-production/LanguagesTab';
import { isAiImageSeries } from '@/shared/features/ai-agents/aiImageFeature';
import { useChapterLiveUpdates } from '@/shared/features/production-workspace/useChapterLiveUpdates';

export interface ChapterProductionViewProps {
  onShowToast?: (title: string, desc: string) => void;
  currentUserId?: string;
  currentUserRole?: string | null;
}

const MENU_ITEM =
  'focus-ring flex min-h-10 w-full cursor-pointer items-center px-3.5 text-left text-sm text-studio-ink hover:bg-studio-hover';

export const ChapterProductionView: React.FC<ChapterProductionViewProps> = ({
  onShowToast,
  currentUserId,
  currentUserRole,
}) => {
  const { t } = useTranslation('production');
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // URL state
  const urlChapterId = searchParams.get('chapter');
  const urlTab = searchParams.get('tab');
  const urlPage = searchParams.get('page');
  const urlLang = searchParams.get('lang');
  // Link thông báo mang `pageId`; màn này điều hướng theo số trang nên đổi sang `page` khi đã tải trang.
  const urlPageId = searchParams.get('pageId');

  // Modal states
  const [createChapterOpen, setCreateChapterOpen] = useState(false);
  const createChapterInArcs = useCreateChapterInArcs();
  const { data: storyOutline } = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: createChapterOpen && Boolean(seriesId),
  });
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [historyDrawerPage, setHistoryDrawerPage] = useState<number | null>(null);
  const [renderTime] = useState(() => Date.now());
  const historyMenuRef = useRef<HTMLButtonElement>(null);
  const newChapterMenuRef = useRef<HTMLButtonElement>(null);

  // Queries
  const {
    data: chaptersData,
    refetch: refetchChapters,
    isLoading: isLoadingChapters,
    isError: isErrorChapters,
  } = useQuery({
    queryKey: allChaptersQueryKey(seriesId),
    queryFn: () => fetchAllChapters(seriesId),
    enabled: Boolean(seriesId),
  });

  const { data: seriesProgress } = useQuery({
    queryKey: ['series', seriesId, 'progress'],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });

  const { data: reviewStats } = useQuery({
    queryKey: ['series', seriesId, 'reviewStats'],
    queryFn: () => assignmentService.getSeriesReviewStats(seriesId),
    enabled: Boolean(seriesId),
  });

  const { data: pipelineStages = [] } = useQuery({
    queryKey: ['series', seriesId, 'pipelineStages'],
    queryFn: () => pipelineService.getPipelineStages(seriesId),
    enabled: Boolean(seriesId),
  });

  const {
    data: seriesDetail,
    isLoading: isSeriesLoading,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['series', seriesId, 'detail'],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // Extract raw chapters
  const rawChapters: ChapterDto[] = useMemo(() => chaptersData ?? [], [chaptersData]);

  // Compute Producer Chapter info list
  const chaptersList: ProducerChapterInfo[] = useMemo(() => {
    return computeProducerChaptersList(
      rawChapters,
      seriesProgress?.chapters,
      reviewStats?.chapters,
    );
  }, [rawChapters, seriesProgress, reviewStats]);

  // Resolve selection
  const selection = useMemo(() => {
    return resolveProductionSelection({
      chapters: chaptersList,
      selectedChapterId: urlChapterId,
      currentTab: urlTab,
      action: 'initial',
    });
  }, [chaptersList, urlChapterId, urlTab]);

  const selectedChapter = selection.chapter;
  const activeTab: ProductionTab = selection.tab;
  useChapterLiveUpdates(selectedChapter?.chapter.id);

  // Bước công đoạn của khung chương dùng lưới việc của chương như ba vai sáng tác (CTR-11).
  const { data: stepperTaskGrid = null } = useQuery({
    queryKey: ['task-grid', selectedChapter?.chapter.id],
    queryFn: () => assignmentService.getTaskGrid(selectedChapter!.chapter.id),
    enabled: Boolean(selectedChapter?.chapter.id) && selectedChapter?.phase !== 'preProduction',
  });

  // Chương đang sản xuất mà chưa có ô nào (chương AI cũ): Producer tạo lưới thì mới giao việc được.
  const missingGridChapterId =
    selectedChapter?.phase === 'production' &&
    stepperTaskGrid &&
    stepperTaskGrid.pages.length > 0 &&
    stepperTaskGrid.tasks.every((task) => task.status === 'Cancelled')
      ? selectedChapter.chapter.id
      : null;
  const queryClient = useQueryClient();
  const generateGrid = useMutation({
    mutationFn: (chapterId: string) => assignmentService.generateTaskGrid(chapterId),
    onSuccess: (_, chapterId) =>
      Promise.all(
        [
          ['task-grid', chapterId],
          ['series', seriesId],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });

  const { data: pagesForPageId } = useQuery({
    queryKey: ['chapters', selectedChapter?.chapter.id, 'pages', 'strict'],
    queryFn: () => pageService.fetchPagesByChapter(selectedChapter!.chapter.id),
    enabled: Boolean(urlPageId && selectedChapter?.chapter.id),
  });

  useEffect(() => {
    if (!urlPageId || !pagesForPageId) return;
    const pageNumber = pagesForPageId.find((p) => p.id === urlPageId)?.pageNumber;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('pageId');
        if (pageNumber) next.set('page', String(pageNumber));
        return next;
      },
      { replace: true },
    );
  }, [urlPageId, pagesForPageId, setSearchParams]);

  // Sync URL when chapter or tab needs synchronization
  useEffect(() => {
    if (!seriesId || chaptersList.length === 0) return;

    const needsChapterSync = !urlChapterId && selectedChapter?.chapter.id;
    const needsTabSync = !urlTab && activeTab;

    if (needsChapterSync || needsTabSync) {
      const nextParams = new URLSearchParams(searchParams);
      if (needsChapterSync && selectedChapter) {
        nextParams.set('chapter', selectedChapter.chapter.id);
      }
      if (needsTabSync && activeTab) {
        nextParams.set('tab', activeTab);
      }
      navigate(`?${nextParams.toString()}`, { replace: true });
    }
  }, [
    seriesId,
    chaptersList.length,
    urlChapterId,
    urlTab,
    selectedChapter,
    activeTab,
    searchParams,
    navigate,
  ]);

  // Handler: Click unpublished chapter card
  const handleSelectCard = useCallback(
    (chapterId: string) => {
      const next = resolveProductionSelection({
        chapters: chaptersList,
        selectedChapterId: selectedChapter?.chapter.id,
        currentTab: activeTab,
        action: 'select-card',
        targetChapterId: chapterId,
      });

      if (!next.chapter) return;

      const url = buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: next.chapter.chapter.id,
        tab: next.tab,
        // Khi đổi chương: bỏ page, stage
      });
      navigate(url);
    },
    [chaptersList, selectedChapter, activeTab, workspaceId, seriesId, navigate],
  );

  // Handler: Select published chapter from select dropdown
  const handleSelectPublished = useCallback(
    (chapterId: string) => {
      if (!chapterId) return;

      const next = resolveProductionSelection({
        chapters: chaptersList,
        selectedChapterId: selectedChapter?.chapter.id,
        currentTab: activeTab,
        action: 'select-published',
        targetChapterId: chapterId,
      });

      if (!next.chapter) return;

      const url = buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: next.chapter.chapter.id,
        tab: next.tab,
      });
      navigate(url);
    },
    [chaptersList, selectedChapter, activeTab, workspaceId, seriesId, navigate],
  );

  // Handler: Switch tab
  const handleTabChange = useCallback(
    (nextTabId: string, stageId?: string) => {
      if (nextTabId === activeTab && !stageId) return;
      const url = buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: selectedChapter?.chapter.id,
        tab: nextTabId as ProductionTab,
        page: urlPage || undefined,
        lang: urlLang || undefined,
        stage: nextTabId === 'grid' ? stageId || undefined : undefined,
      });
      navigate(url);
    },
    [activeTab, workspaceId, seriesId, selectedChapter, urlPage, urlLang, navigate],
  );

  const handleOpenPage = useCallback(
    (page?: number) =>
      navigate(
        buildChapterProductionUrl(workspaceId, seriesId, {
          chapterId: selectedChapter?.chapter.id,
          tab: 'read',
          page,
        }),
      ),
    [workspaceId, seriesId, selectedChapter, navigate],
  );

  // Page number handling on URL: Only parse positive integer >= 1
  const parsedUrlPage = useMemo(() => {
    if (!urlPage) return 1;
    const p = parseInt(urlPage, 10);
    return !Number.isNaN(p) && p >= 1 ? p : 1;
  }, [urlPage]);

  const handlePageChange = useCallback(
    (page: number, options?: { replace?: boolean }) => {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('page', String(page));
      navigate(`?${nextParams.toString()}`, { replace: options?.replace ?? false });
    },
    [searchParams, navigate],
  );
  // Handler: Created new chapter
  const handleChapterCreated = useCallback(
    async (created: ChapterDto) => {
      await refetchChapters();
      const url = buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: created.id,
        tab: 'pre',
      });
      navigate(url);
    },
    [workspaceId, seriesId, refetchChapters, navigate],
  );

  // Thứ tự tăng dần theo số chương để nút ‹ / › lùi/tiến đúng số chương.
  const switcherData = useMemo(() => {
    const normalized = normalizeOverviewChapters(chaptersList, new Date(renderTime));
    const ordered = [...normalized].sort(
      (a, b) => a.chapter.chapterNumber - b.chapter.chapterNumber,
    );
    const phaseById = new Map<string, ProducerChapterInfo['phase']>();
    const publishedIds = new Set<string>();
    for (const item of ordered) {
      phaseById.set(item.chapter.id, item.phase);
      if (item.phase === 'published' || isChapterArchived(item.chapter)) {
        publishedIds.add(item.chapter.id);
      }
    }
    return {
      chapters: ordered.map((item) => item.chapter),
      phaseById,
      publishedIds,
    };
  }, [chaptersList, renderTime]);

  const handleSelectChapter = useCallback(
    (chapter: ChapterDto) => {
      if (switcherData.publishedIds.has(chapter.id)) {
        handleSelectPublished(chapter.id);
      } else {
        handleSelectCard(chapter.id);
      }
    },
    [switcherData.publishedIds, handleSelectPublished, handleSelectCard],
  );

  // Tab definitions
  const tabItems: SegTabItem[] = useMemo(
    () => [
      { id: 'pre', label: t('production.productionTabs.pre', 'Tiền sản xuất') },
      { id: 'script', label: t('production.productionTabs.script', 'Kịch bản') },
      { id: 'grid', label: t('production.productionTabs.grid', 'Phân công') },
      { id: 'read', label: t('production.productionTabs.read', 'Đọc chương') },
      { id: 'translations', label: t('production.productionTabs.translations', 'Bản dịch') },
      { id: 'postproduction', label: t('production.productionTabs.postproduction', 'Bàn giao') },
    ],
    [t],
  );

  const pageTitle = t('production.chapterProduction.title', 'Sản xuất chương');

  // Next chapter number for modal
  const nextChapterNumber = useMemo(() => {
    if (rawChapters.length === 0) return 1;
    return Math.max(...rawChapters.map((c) => c.chapterNumber)) + 1;
  }, [rawChapters]);

  const pageShellClass = 'min-w-0 space-y-4 px-4 pb-20 pt-3.5 md:px-7 md:pt-[1.125rem]';

  if (isLoadingChapters) {
    return (
      <div className={pageShellClass} aria-busy='true'>
        <h1 className='sr-only'>{pageTitle}</h1>
        <div className='space-y-3.5'>
          <div className='flex items-center gap-2'>
            <Skeleton className='size-10 rounded-none' />
            <Skeleton className='h-10 w-64 max-w-full rounded-none' />
            <Skeleton className='size-10 rounded-none' />
            <Skeleton className='ml-auto size-10 rounded-none' />
          </div>
          <Skeleton className='h-10 w-full rounded-none' />
          <Skeleton className='h-[2.875rem] w-full rounded-none' />
        </div>
      </div>
    );
  }

  if (isErrorChapters) {
    return (
      <div className={pageShellClass}>
        <h1 className='sr-only'>{pageTitle}</h1>
        <InlineRetry
          block
          message={t('production.chapterProduction.loadChaptersFailed')}
          onRetry={() => void refetchChapters()}
        />
      </div>
    );
  }

  // Empty state when series has no chapters
  if (rawChapters.length === 0) {
    return (
      <div className={pageShellClass}>
        <h1 className='sr-only'>{pageTitle}</h1>
        <div className='py-12'>
          <EmptyState
            title={t('production.chapterProduction.emptySeriesTitle', 'Series chưa có chương nào.')}
            description={t(
              'production.chapterProduction.emptySeriesDesc',
              'Bắt đầu bằng cách tạo chương đầu tiên để thiết lập kịch bản và quy trình sản xuất.',
            )}
            action={
              <Button variant='primary' size='sm' onClick={() => setCreateChapterOpen(true)}>
                {t('production.chapterHead.newChapter', 'Chương mới')}
              </Button>
            }
          />
        </div>

        <CreateChapterModal
          isOpen={createChapterOpen}
          onClose={() => setCreateChapterOpen(false)}
          nextChapterNumber={1}
          arcs={storyOutline?.arcs}
          onCreateChapter={async (data, arcIds) =>
            handleChapterCreated(await createChapterInArcs(seriesId, data, arcIds))
          }
          onShowToast={onShowToast}
        />
      </div>
    );
  }

  if (!selectedChapter) return null;

  // Stepper logic
  const currentPhase = selectedChapter.phase;

  const datePart = (() => {
    if (selectedChapter.phase === 'published') {
      const releaseDate = selectedChapter.targetReleaseDate || selectedChapter.chapter.publishedAt;
      return releaseDate ? t('production.publishedDate', { date: formatDate(releaseDate) }) : null;
    }
    if (selectedChapter.targetReleaseDate) {
      const dueText = t('production.dueDate', {
        date: formatDate(selectedChapter.targetReleaseDate),
      });
      const overdue = isDueDatePassed(selectedChapter.targetReleaseDate, renderTime);
      if (overdue) {
        const overdueLabel = t('production.producerOverview.table.overdueDue');
        return (
          <span className='font-semibold text-studio-danger' title={overdueLabel}>
            {dueText}
            <span className='sr-only'> ({overdueLabel})</span>
          </span>
        );
      }
      return dueText;
    }
    return t('production.chapterHead.noDue', 'Chưa có hạn');
  })();

  const metaContent = (
    <>
      {t('production.totalPages', { count: selectedChapter.pageCount })}
      {datePart && <> · {datePart}</>}
    </>
  );

  const moreMenu = (
    <Popover
      placement='bottom-end'
      role='menu'
      aria-label={t('production.chapterHead.more', 'Thêm thao tác')}
      className='w-48 rounded-none border border-studio-ink bg-studio-paper-pure p-0 shadow-none'
      data-testid='chapter-head-menu'
      initialFocusRef={historyMenuRef}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          (e.target === historyMenuRef.current
            ? newChapterMenuRef
            : historyMenuRef
          ).current?.focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          historyMenuRef.current?.focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          newChapterMenuRef.current?.focus();
        }
      }}
      trigger={(props, { open }) => (
        <button
          {...props}
          type='button'
          className='focus-ring grid size-10 shrink-0 cursor-pointer place-items-center rounded-none border border-studio-ink bg-studio-paper-pure text-studio-ink transition-colors hover:bg-studio-hover'
          aria-label={t('production.chapterHead.more', 'Thêm thao tác')}
          aria-haspopup='menu'
          aria-expanded={open}
          data-testid='chapter-head-more'
        >
          <MoreVertical className='size-4' aria-hidden='true' />
        </button>
      )}
    >
      {({ close }) => (
        <>
          <button
            ref={historyMenuRef}
            type='button'
            role='menuitem'
            className={MENU_ITEM}
            data-testid='chapter-frame-history'
            onClick={() => {
              close();
              setHistoryDrawerPage(null);
              setHistoryDrawerOpen(true);
            }}
          >
            {t('production.chapterHead.history', 'Lịch sử chương')}
          </button>
          <button
            ref={newChapterMenuRef}
            type='button'
            role='menuitem'
            className={MENU_ITEM}
            data-testid='chapter-head-new-chapter'
            onClick={() => {
              close();
              setCreateChapterOpen(true);
            }}
          >
            {t('production.chapterHead.newChapter', 'Chương mới')}
          </button>
        </>
      )}
    </Popover>
  );

  return (
    <div className={pageShellClass}>
      <h1 className='sr-only'>{pageTitle}</h1>

      <ChapterFrame
        appearance='head'
        seriesId={seriesId}
        chapter={selectedChapter.chapter}
        phase={selectedChapter.phase}
        tabs={tabItems}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        meta={metaContent}
        selector={
          <ChapterSwitcher
            variant='flat'
            chapters={switcherData.chapters}
            selectedId={selectedChapter.chapter.id}
            getPhase={(chapter) => switcherData.phaseById.get(chapter.id) ?? 'preProduction'}
            onSelect={handleSelectChapter}
          />
        }
        actions={moreMenu}
        stepper={
          <ChapterFrameStepper
            variant='menu'
            phase={currentPhase}
            isScriptFrozen={
              Boolean(selectedChapter.chapter.isScriptFrozen) ||
              selectedChapter.chapter.scriptStatus === 'Frozen'
            }
            pipelineStages={pipelineStages}
            taskGrid={stepperTaskGrid}
          />
        }
        historyOpen={historyDrawerOpen}
        onHistoryOpenChange={(open) => {
          if (open) setHistoryDrawerPage(null);
          setHistoryDrawerOpen(open);
        }}
        renderHistory={({ isOpen, onClose }) => (
          <ChapterHistoryDrawer
            isOpen={isOpen}
            onClose={onClose}
            seriesId={seriesId}
            chapterId={selectedChapter.chapter.id}
            chapterNumber={selectedChapter.chapter.chapterNumber}
            chapterTitle={selectedChapter.chapter.title}
            initialPageNumber={historyDrawerPage}
            onOpenFullProvenance={() => setProvenanceOpen(true)}
          />
        )}
      >
        {activeTab === 'pre' && (
          <PreProductionTab
            chapterInfo={selectedChapter}
            workspaceId={workspaceId}
            seriesId={seriesId}
            onNavigateTab={handleTabChange}
            onShowToast={onShowToast}
          />
        )}
        {activeTab === 'script' && (
          <ScriptTab
            currentUserId={currentUserId}
            chapterInfo={selectedChapter}
            workspaceId={workspaceId}
            seriesId={seriesId}
            onNavigateTab={handleTabChange}
          />
        )}
        {activeTab === 'grid' && missingGridChapterId && (
          <Alert
            tone='warning'
            title={t('production.gridTab.missingGridTitle')}
            data-testid='missing-task-grid'
            action={
              <Button
                size='sm'
                loading={generateGrid.isPending}
                disabled={generateGrid.isPending}
                onClick={() => generateGrid.mutate(missingGridChapterId)}
                data-testid='generate-task-grid'
              >
                {t('production.gridTab.generateGridBtn')}
              </Button>
            }
          >
            {generateGrid.isError && generateGrid.variables === missingGridChapterId
              ? generateGrid.error.message
              : t('production.gridTab.missingGridDesc')}
          </Alert>
        )}
        {activeTab === 'grid' && selectedChapter.phase === 'preProduction' && (
          <ChapterBibleWorkCards chapter={selectedChapter.chapter} />
        )}
        {activeTab === 'grid' &&
          (selectedChapter.phase === 'preProduction' ? (
            <GridTab
              chapterInfo={selectedChapter}
              workspaceId={workspaceId}
              seriesId={seriesId || selectedChapter.chapter.seriesId}
              taskGridQueryKey={['task-grid', selectedChapter.chapter.id]}
              onNavigateTab={handleTabChange}
            />
          ) : (
            <TaskBoard
              scope='series'
              viewerRole={currentUserRole}
              lockedChapter={selectedChapter.chapter}
              chapterWork
            />
          ))}
        {activeTab === 'read' && (
          <ReadTab
            chapterInfo={selectedChapter}
            seriesId={seriesId}
            currentPage={parsedUrlPage}
            defaultViewMode={!urlPage && selectedChapter.pageCount > 1 ? 'chapter' : 'page'}
            onSelectPage={handlePageChange}
            onNavigateTab={handleTabChange}
            onOpenHistory={(pageNum) => {
              setHistoryDrawerPage(pageNum ?? null);
              setHistoryDrawerOpen(true);
            }}
            onShowToast={onShowToast}
            renderPageNotes={(ctx) => (
              // Producer dự phòng cho Editor (Q27): đóng / mở lại / chuyển góp ý thành yêu cầu sửa
              <PageNotesSection
                {...ctx}
                canManage
                canRework={selectedChapter.phase === 'production'}
              />
            )}
          />
        )}
        {activeTab === 'postproduction' && (
          <PostProductionTab
            chapterInfo={selectedChapter}
            seriesId={seriesId}
            onNavigateTab={handleTabChange}
            onOpenPage={handleOpenPage}
            onShowToast={onShowToast}
          />
        )}
        {activeTab === 'translations' && (
          <LanguagesTab
            chapterInfo={selectedChapter}
            workspaceId={workspaceId}
            seriesId={seriesId}
            originalLanguage={seriesDetail?.originalLanguage || 'vi'}
            aiSeries={isAiImageSeries(seriesDetail?.aiImageLevel)}
            isSeriesLoading={isSeriesLoading}
            isSeriesError={isSeriesError}
            onRetrySeries={() => void refetchSeries()}
            selectedLang={urlLang}
            onSelectLang={(lang) => {
              const url = buildChapterProductionUrl(workspaceId, seriesId, {
                chapterId: selectedChapter.chapter.id,
                tab: 'translations',
                lang: lang || undefined,
              });
              navigate(url);
            }}
            onNavigateTab={handleTabChange}
            onShowToast={onShowToast}
          />
        )}
      </ChapterFrame>

      {/* Create Chapter Modal */}
      <CreateChapterModal
        isOpen={createChapterOpen}
        onClose={() => setCreateChapterOpen(false)}
        nextChapterNumber={nextChapterNumber}
        arcs={storyOutline?.arcs}
        onCreateChapter={async (data, arcIds) =>
          handleChapterCreated(await createChapterInArcs(seriesId, data, arcIds))
        }
        onShowToast={onShowToast}
      />

      {/* Provenance Modal */}
      {provenanceOpen && selectedChapter && (
        <ChapterProvenanceModal
          seriesId={seriesId}
          chapterId={selectedChapter.chapter.id}
          chapterNumber={selectedChapter.chapter.chapterNumber}
          chapterTitle={selectedChapter.chapter.title}
          viewerRole='Producer'
          onClose={() => setProvenanceOpen(false)}
        />
      )}
    </div>
  );
};
