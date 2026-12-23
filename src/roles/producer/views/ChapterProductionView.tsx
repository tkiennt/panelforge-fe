import React, { useState, useMemo, useEffect, useCallback, useSyncExternalStore } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storyService } from '@/services/story.service';
import { useCreateChapterInArcs } from '@/shared/features/script-list/useCreateChapterInArcs';
import { useTranslation } from '@/lib/i18n';
import { Plus, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { formatDate } from '@/shared/ui/dashboard/format';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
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
import { ChapterRail } from '@/shared/features/production/ChapterRail';
import { ChapterFrame } from '@/shared/features/production/ChapterFrame';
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

export interface ChapterProductionViewProps {
  onShowToast?: (title: string, desc: string) => void;
  currentUserId?: string;
  currentUserRole?: string | null;
}

const RAIL_OPEN_KEY = 'pf.chapterProduction.railOpen';
/** Từ lg (danh sách chương thành cột bên trái) đến dưới 1600px: mở danh sách thì cột công đoạn < ~150px. */
const MID_SCREEN_QUERY = '(min-width: 64rem) and (max-width: 99.999rem)';
const subscribeMidScreen = (onChange: () => void) => {
  const query = window.matchMedia(MID_SCREEN_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const isMidScreen = () => window.matchMedia(MID_SCREEN_QUERY).matches;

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
  const urlStage = searchParams.get('stage');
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
  const [railPref, setRailPref] = useState(() => localStorage.getItem(RAIL_OPEN_KEY) !== 'false');
  const [gridRailOpen, setGridRailOpen] = useState(false);
  const midScreen = useSyncExternalStore(subscribeMidScreen, isMidScreen);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [historyDrawerPage, setHistoryDrawerPage] = useState<number | null>(null);
  const [renderTime] = useState(() => Date.now());

  // Queries
  const {
    data: chaptersData,
    refetch: refetchChapters,
    isLoading: isLoadingChapters,
    isError: isErrorChapters,
  } = useQuery({
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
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
  const rawChapters: ChapterDto[] = useMemo(() => {
    if (!chaptersData) return [];
    if (Array.isArray(chaptersData)) return chaptersData;
    return chaptersData.items || [];
  }, [chaptersData]);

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

  // Bảng việc cần đủ chỗ cho 6-7 cột công đoạn: màn 1024-1599px đóng danh sách chương ở tab Phân
  // công; mở lại chỉ trong phiên, không ghi đè lựa chọn đã lưu cho màn rộng và các tab khác.
  const gridAutoCollapse = midScreen && activeTab === 'grid';
  const railOpen = gridAutoCollapse ? gridRailOpen : railPref;
  const toggleRail = () => {
    if (gridAutoCollapse) {
      setGridRailOpen((open) => !open);
      return;
    }
    setRailPref((open) => {
      localStorage.setItem(RAIL_OPEN_KEY, String(!open));
      return !open;
    });
  };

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
      const url = buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: selectedChapter?.chapter.id,
        tab: nextTabId as ProductionTab,
        page: urlPage || undefined,
        lang: urlLang || undefined,
        stage: stageId || (nextTabId === 'grid' ? stageId : urlStage) || undefined,
      });
      navigate(url);
    },
    [workspaceId, seriesId, selectedChapter, urlPage, urlLang, urlStage, navigate],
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

  // Same phase rule as the series overview: only truly published chapters go to the select.
  const { unpublishedChapters, publishedChapters } = useMemo(() => {
    const byNumberDesc = (a: ProducerChapterInfo, b: ProducerChapterInfo) =>
      b.chapter.chapterNumber - a.chapter.chapterNumber;
    const normalized = normalizeOverviewChapters(chaptersList, new Date(renderTime));
    return {
      unpublishedChapters: normalized
        .filter((c) => c.phase !== 'published' && !isChapterArchived(c.chapter))
        .sort(byNumberDesc),
      publishedChapters: normalized
        .filter((c) => c.phase === 'published' || isChapterArchived(c.chapter))
        .sort(byNumberDesc),
    };
  }, [chaptersList, renderTime]);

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

  const seriesTitle =
    seriesDetail?.title || t('production.chapterProduction.defaultSeriesTitle', 'Series');

  // Next chapter number for modal
  const nextChapterNumber = useMemo(() => {
    if (rawChapters.length === 0) return 1;
    return Math.max(...rawChapters.map((c) => c.chapterNumber)) + 1;
  }, [rawChapters]);

  // Empty state when series has no chapters
  if (!isLoadingChapters && !isErrorChapters && rawChapters.length === 0) {
    return (
      <div className='p-6 max-w-7xl mx-auto space-y-6'>
        <PageHeader
          title={t('production.chapterProduction.title', 'Sản xuất chương')}
          description={t(
            'production.chapterProduction.subtitle',
            { series: seriesTitle },
            '{series} · kịch bản, phân công, đọc chương, hậu kỳ và bản dịch của từng chương',
          )}
          actions={
            <button
              type='button'
              onClick={() => setCreateChapterOpen(true)}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft hover:bg-studio-hover text-studio-ink-muted text-xs font-semibold cursor-pointer transition-colors'
            >
              <Plus className='w-3.5 h-3.5' />
              <span>{t('production.chapterProduction.newChapterBtn', '+ Chương mới')}</span>
            </button>
          }
        />

        <div className='py-12'>
          <EmptyState
            title={t('production.chapterProduction.emptySeriesTitle', 'Series chưa có chương nào.')}
            description={t(
              'production.chapterProduction.emptySeriesDesc',
              'Bắt đầu bằng cách tạo chương đầu tiên để thiết lập kịch bản và quy trình sản xuất.',
            )}
            action={
              <button
                type='button'
                onClick={() => setCreateChapterOpen(true)}
                className='inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-studio-action text-studio-accent-ink hover:bg-studio-action-hover text-xs font-semibold cursor-pointer transition-colors shadow-sm'
              >
                <Plus className='w-4 h-4' />
                <span>{t('production.chapterProduction.newChapterBtn', '+ Chương mới')}</span>
              </button>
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

  // Stepper logic
  const currentPhase = selectedChapter?.phase || 'preProduction';

  const chapterRail = isErrorChapters ? (
    <InlineRetry
      message={t('production.chapterProduction.loadChaptersFailed')}
      onRetry={() => void refetchChapters()}
    />
  ) : isLoadingChapters ? (
    <div className='flex flex-col gap-2' aria-busy='true'>
      <Skeleton className='h-10 w-full rounded-lg' />
      <Skeleton className='h-10 w-full rounded-lg' />
      <Skeleton className='h-10 w-full rounded-lg' />
    </div>
  ) : (
    <ChapterRail
      inProgress={unpublishedChapters}
      published={publishedChapters}
      selectedId={selectedChapter?.chapter.id}
      now={renderTime}
      onSelectInProgress={handleSelectCard}
      onSelectPublished={handleSelectPublished}
      open={railOpen}
      className='max-lg:max-h-64 max-lg:overflow-y-auto'
    />
  );

  return (
    <div className='space-y-4 p-6'>
      {/* 1. Page Header */}
      <PageHeader
        title={t('production.chapterProduction.title', 'Sản xuất chương')}
        description={t(
          'production.chapterProduction.subtitle',
          { series: seriesTitle },
          '{series} · kịch bản, phân công, đọc chương, hậu kỳ và bản dịch của từng chương',
        )}
        actions={
          <button
            type='button'
            onClick={() => setCreateChapterOpen(true)}
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft hover:bg-studio-hover text-studio-ink-muted text-xs font-semibold cursor-pointer transition-colors'
          >
            <Plus className='w-3.5 h-3.5' />
            <span>{t('production.chapterProduction.newChapterBtn', '+ Chương mới')}</span>
          </button>
        }
      />

      {/* ChapterFrame đặt danh sách chương thành cột trượt mở/đóng bên trái. */}
      {selectedChapter ? (
        <ChapterFrame
          seriesId={seriesId}
          chapter={selectedChapter.chapter}
          phase={selectedChapter.phase}
          rail={{ id: 'chapter-rail-panel', open: railOpen, content: chapterRail }}
          tabs={tabItems}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          headerLeading={
            <button
              type='button'
              onClick={toggleRail}
              aria-expanded={railOpen}
              aria-controls='chapter-rail-panel'
              aria-label={t(
                railOpen
                  ? 'production.chapterProduction.hideChapters'
                  : 'production.chapterProduction.showChapters',
              )}
              title={t(
                railOpen
                  ? 'production.chapterProduction.hideChapters'
                  : 'production.chapterProduction.showChapters',
              )}
              data-testid='chapter-rail-toggle'
              className='focus-ring inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover'
            >
              {railOpen ? (
                <PanelLeftClose className='size-4' aria-hidden='true' />
              ) : (
                <PanelLeftOpen className='size-4' aria-hidden='true' />
              )}
            </button>
          }
          meta={
            <>
              {selectedChapter.pageCount} {t('production.chapterProduction.pagesCount', 'trang')}
              {selectedChapter.phase === 'published'
                ? ` · ${t('production.chapterProduction.releaseDateLabel', 'Phát hành')} ${formatDate(
                    selectedChapter.targetReleaseDate || selectedChapter.chapter.publishedAt || '',
                  )}`
                : selectedChapter.targetReleaseDate &&
                  ` · ${t('production.chapterProduction.dueDateShort', 'Hạn')} ${formatDate(selectedChapter.targetReleaseDate)}`}
            </>
          }
          stepper={
            <ChapterFrameStepper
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
                columnActions={{
                  translate: (
                    <button
                      type='button'
                      onClick={() => handleTabChange('translations')}
                      data-testid='open-translations-tab'
                      className='inline-flex h-7 items-center gap-1 rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink-muted hover:border-studio-accent-border hover:text-studio-accent-text cursor-pointer'
                    >
                      {t('production.productionTabs.translations', 'Bản dịch')}
                    </button>
                  ),
                }}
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
      ) : (
        <div className='max-w-xs'>{chapterRail}</div>
      )}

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
