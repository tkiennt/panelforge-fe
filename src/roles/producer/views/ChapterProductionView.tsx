import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { Plus, History } from 'lucide-react';
import { PageHeader } from '@/shared/ui/Surface';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { formatDate } from '@/shared/ui/dashboard/format';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { buildChapterProductionUrl, type ProductionTab } from '@/app/routePaths';
import {
  computeProducerChaptersList,
  resolveProductionSelection,
  type ProducerChapterInfo,
} from '../lib/chapterProduction';
import { CreateChapterModal } from '../modals/CreateChapterModal';
import { PreProductionTab } from './chapter-production/PreProductionTab';
import { ScriptTab } from './chapter-production/ScriptTab';
import { PipelineTab } from './chapter-production/PipelineTab';
import { GridTab } from './chapter-production/GridTab';
import { ReadTab } from './chapter-production/ReadTab';
import { PostProductionTab } from './chapter-production/PostProductionTab';
import { LanguagesTab } from './chapter-production/LanguagesTab';

export interface ChapterProductionViewProps {
  onShowToast?: (title: string, desc: string) => void;
  currentUserId?: string;
  currentUserRole?: string | null;
}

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

  // Modal states
  const [createChapterOpen, setCreateChapterOpen] = useState(false);
  const [provenanceOpen, setProvenanceOpen] = useState(false);

  // Queries
  const {
    data: chaptersData,
    refetch: refetchChapters,
    isLoading: isLoadingChapters,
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

  const { data: seriesDetail } = useQuery({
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
    (nextTabId: string) => {
      const url = buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: selectedChapter?.chapter.id,
        tab: nextTabId as ProductionTab,
        page: urlPage || undefined,
        lang: urlLang || undefined,
        stage: urlStage || undefined,
      });
      navigate(url);
    },
    [workspaceId, seriesId, selectedChapter, urlPage, urlLang, urlStage, navigate],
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

  // Group chapters
  const unpublishedChapters = useMemo(() => {
    return chaptersList
      .filter((c) => c.phase !== 'published')
      .sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber);
  }, [chaptersList]);

  const publishedChapters = useMemo(() => {
    return chaptersList
      .filter((c) => c.phase === 'published')
      .sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber);
  }, [chaptersList]);

  // Tab definitions
  const tabItems: SegTabItem[] = useMemo(
    () => [
      { id: 'pre', label: t('production.productionTabs.pre', 'Tiền sản xuất') },
      { id: 'script', label: t('production.productionTabs.script', 'Kịch bản') },
      { id: 'pipeline', label: t('production.productionTabs.pipeline', 'Pipeline') },
      { id: 'grid', label: t('production.productionTabs.grid', 'Lưới công đoạn') },
      { id: 'read', label: t('production.productionTabs.read', 'Đọc chương') },
      { id: 'postproduction', label: t('production.productionTabs.postproduction', 'Hậu kỳ') },
      { id: 'languages', label: t('production.productionTabs.languages', 'Đa ngôn ngữ') },
    ],
    [t],
  );

  // Stages text for Production stage
  const productionStagesText = useMemo(() => {
    if (pipelineStages.length > 0) {
      return [...pipelineStages]
        .sort((a, b) => a.stageOrder - b.stageOrder)
        .map((s) => s.name)
        .join(' → ');
    }
    return 'Phác thảo → Đi nét → Tô màu → Chữ';
  }, [pipelineStages]);

  const seriesTitle =
    seriesDetail?.title || t('production.chapterProduction.defaultSeriesTitle', 'Series');

  // Next chapter number for modal
  const nextChapterNumber = useMemo(() => {
    if (rawChapters.length === 0) return 1;
    return Math.max(...rawChapters.map((c) => c.chapterNumber)) + 1;
  }, [rawChapters]);

  // Empty state when series has no chapters
  if (!isLoadingChapters && rawChapters.length === 0) {
    return (
      <div className='p-6 max-w-7xl mx-auto space-y-6'>
        <PageHeader
          title={t('production.chapterProduction.title', 'Sản xuất chương')}
          description={t(
            'production.chapterProduction.subtitle',
            { series: seriesTitle },
            '{series} · chọn chương để xem tiền sản xuất, pipeline, lưới công đoạn hoặc đọc chương',
          )}
          actions={
            <button
              type='button'
              onClick={() => setCreateChapterOpen(true)}
              className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-semibold cursor-pointer transition-colors'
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
                className='inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer transition-colors shadow-sm'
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
          seriesId={seriesId}
          suggestedChapterNumber={1}
          onCreated={handleChapterCreated}
          onShowToast={onShowToast}
        />
      </div>
    );
  }

  // Stepper logic
  const currentPhase = selectedChapter?.phase || 'preProduction';
  const isPublishedChapter = currentPhase === 'published';
  const phaseStepIndex =
    currentPhase === 'preProduction' ? 0 : currentPhase === 'production' ? 1 : 2;

  return (
    <div className='p-6 max-w-7xl mx-auto space-y-4'>
      {/* 1. Page Header */}
      <PageHeader
        title={t('production.chapterProduction.title', 'Sản xuất chương')}
        description={t(
          'production.chapterProduction.subtitle',
          { series: seriesTitle },
          '{series} · chọn chương để xem tiền sản xuất, pipeline, lưới công đoạn hoặc đọc chương',
        )}
        actions={
          <button
            type='button'
            onClick={() => setCreateChapterOpen(true)}
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-semibold cursor-pointer transition-colors'
          >
            <Plus className='w-3.5 h-3.5' />
            <span>{t('production.chapterProduction.newChapterBtn', '+ Chương mới')}</span>
          </button>
        }
      />

      {/* 2. Chapter Cards Row */}
      <div
        role='radiogroup'
        aria-label={t('production.chapterProduction.chooseChapterAria', 'Chọn chương')}
        className='grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2.5 mb-3.5'
      >
        {/* Unpublished chapter cards */}
        {unpublishedChapters.map((item) => {
          const isSelected = selectedChapter?.chapter.id === item.chapter.id;
          return (
            <div
              key={item.chapter.id}
              role='radio'
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => handleSelectCard(item.chapter.id)}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  handleSelectCard(item.chapter.id);
                }
              }}
              className={`rounded-[10px] p-[10px_12px] border transition-colors cursor-pointer select-none text-left flex flex-col justify-between ${
                isSelected
                  ? 'border-[#F97316] bg-orange-50/50 dark:bg-orange-950/20 ring-1 ring-[#F97316]'
                  : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
              }`}
            >
              {/* Row 1: Title & PhasePill */}
              <div className='flex items-center justify-between gap-1.5 mb-1'>
                <span className='text-[13px] font-semibold text-stone-900 dark:text-stone-100 truncate min-w-0'>
                  Ch.{item.chapter.chapterNumber} ·{' '}
                  {item.chapter.title || t('production.chapterProduction.untitled', 'Chưa đặt tên')}
                </span>
                <PhasePill phase={item.phase} variant='short' />
              </div>

              {/* Row 2: PhaseBar */}
              <div className='my-2'>
                <PhaseBar phases={item.prog} />
              </div>

              {/* Row 3: Page count & Date */}
              <div className='flex items-center justify-between text-xs text-stone-500 dark:text-stone-400'>
                <span>
                  {item.pageCount} {t('production.chapterProduction.pagesCount', 'trang')}
                </span>
                <span>
                  {item.targetReleaseDate
                    ? `${t('production.chapterProduction.dueDateShort', 'Hạn')} ${formatDate(item.targetReleaseDate)}`
                    : '—'}
                </span>
              </div>
            </div>
          );
        })}

        {/* Published card with select */}
        {publishedChapters.length > 0 && (
          <div
            className={`rounded-[10px] p-[10px_12px] border transition-colors flex flex-col justify-between ${
              selectedChapter?.phase === 'published'
                ? 'border-[#F97316] bg-orange-50/50 dark:bg-orange-950/20 ring-1 ring-[#F97316]'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800'
            }`}
          >
            <div className='flex items-center justify-between mb-2'>
              <span className='font-semibold text-xs text-stone-900 dark:text-stone-100'>
                {t('production.chapterProduction.publishedCardTitle', 'Đã phát hành')}
              </span>
              <span className='px-1.5 py-0.5 rounded text-[11px] font-medium bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'>
                {publishedChapters.length}
              </span>
            </div>

            <div>
              <select
                aria-label={t(
                  'production.chapterProduction.selectPublishedAria',
                  'Chọn chương đã phát hành',
                )}
                value={selectedChapter?.phase === 'published' ? selectedChapter.chapter.id : ''}
                onChange={(e) => handleSelectPublished(e.target.value)}
                className='w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-xs focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer'
              >
                <option value='' disabled>
                  {t('production.chapterProduction.selectPublishedPlaceholder', 'Chọn chương…')}
                </option>
                {publishedChapters.map((pub) => (
                  <option key={pub.chapter.id} value={pub.chapter.id}>
                    Ch.{pub.chapter.chapterNumber} ·{' '}
                    {pub.chapter.title ||
                      t('production.chapterProduction.untitled', 'Chưa đặt tên')}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* 3. Chapter Panel */}
      {selectedChapter && (
        <Panel className='p-4 min-w-0'>
          {/* Header row */}
          <div className='flex flex-wrap items-center gap-3 mb-3'>
            <div className='flex items-center gap-2.5 min-w-0'>
              <h2 className='text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100 truncate'>
                Ch.{selectedChapter.chapter.chapterNumber} ·{' '}
                {selectedChapter.chapter.title ||
                  t('production.chapterProduction.untitled', 'Chưa đặt tên')}
              </h2>
              <PhasePill phase={selectedChapter.phase} variant='full' dot={true} />
              <span className='text-xs text-stone-500 dark:text-stone-400'>
                {selectedChapter.pageCount} {t('production.chapterProduction.pagesCount', 'trang')}{' '}
                ·{' '}
                {selectedChapter.phase === 'published'
                  ? `${t('production.chapterProduction.releaseDateLabel', 'Phát hành')} ${formatDate(
                      selectedChapter.targetReleaseDate ||
                        selectedChapter.chapter.publishedAt ||
                        '',
                    )}`
                  : `${t('production.chapterProduction.dueDateShort', 'Hạn')} ${formatDate(selectedChapter.targetReleaseDate || '')}`}
              </span>
            </div>

            <div className='flex-1' />

            <div className='flex items-center gap-2'>
              <button
                type='button'
                onClick={() => setProvenanceOpen(true)}
                className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
              >
                <History className='w-3.5 h-3.5 text-stone-500' />
                <span>{t('production.chapterProduction.historyBtn', 'Lịch sử')}</span>
              </button>

              <SegTabs
                items={tabItems}
                value={activeTab}
                onChange={handleTabChange}
                aria-label={t('production.chapterProduction.tabsAria', 'Chọn tab sản xuất')}
              />
            </div>
          </div>

          {/* Thanh 3 giai đoạn (Stage Stepper Bar) */}
          <div className='grid grid-cols-3 border border-stone-200 dark:border-stone-800 rounded-[10px] overflow-hidden mb-3.5 bg-stone-50/50 dark:bg-stone-900/50 divide-x divide-stone-200 dark:divide-stone-800'>
            {/* Bước 1: Tiền sản xuất */}
            <div
              className={`p-2.5 sm:p-3 flex items-center gap-2.5 transition-colors ${
                !isPublishedChapter && phaseStepIndex === 0
                  ? 'bg-orange-50/80 dark:bg-orange-950/30 border-y sm:border border-[#F97316] text-[#F97316]'
                  : isPublishedChapter || phaseStepIndex > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-400 dark:text-stone-500'
              }`}
            >
              <span
                className={`size-5.5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  !isPublishedChapter && phaseStepIndex === 0
                    ? 'bg-[#F97316] text-white'
                    : isPublishedChapter || phaseStepIndex > 0
                      ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500'
                }`}
              >
                {isPublishedChapter || phaseStepIndex > 0 ? '✓' : '1'}
              </span>
              <div className='min-w-0'>
                <p className='font-semibold text-xs truncate leading-tight'>
                  {t('production.productionStepper.pre', 'Tiền sản xuất')}
                </p>
                <p className='text-[11px] text-stone-500 dark:text-stone-400 truncate max-[900px]:hidden mt-0.5'>
                  {t('production.productionStepper.preSub', 'Kịch bản · Bible · phân công')}
                </p>
              </div>
            </div>

            {/* Bước 2: Sản xuất */}
            <div
              className={`p-2.5 sm:p-3 flex items-center gap-2.5 transition-colors ${
                !isPublishedChapter && phaseStepIndex === 1
                  ? 'bg-orange-50/80 dark:bg-orange-950/30 border-y sm:border border-[#F97316] text-[#F97316]'
                  : isPublishedChapter || phaseStepIndex > 1
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-400 dark:text-stone-500'
              }`}
            >
              <span
                className={`size-5.5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  !isPublishedChapter && phaseStepIndex === 1
                    ? 'bg-[#F97316] text-white'
                    : isPublishedChapter || phaseStepIndex > 1
                      ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500'
                }`}
              >
                {isPublishedChapter || phaseStepIndex > 1 ? '✓' : '2'}
              </span>
              <div className='min-w-0'>
                <p className='font-semibold text-xs truncate leading-tight'>
                  {t('production.productionStepper.in', 'Sản xuất')}
                </p>
                <p className='text-[11px] text-stone-500 dark:text-stone-400 truncate max-[900px]:hidden mt-0.5'>
                  {productionStagesText}
                </p>
              </div>
            </div>

            {/* Bước 3: Hậu kỳ */}
            <div
              className={`p-2.5 sm:p-3 flex items-center gap-2.5 transition-colors ${
                !isPublishedChapter && phaseStepIndex === 2
                  ? 'bg-orange-50/80 dark:bg-orange-950/30 border-y sm:border border-[#F97316] text-[#F97316]'
                  : isPublishedChapter
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-400 dark:text-stone-500'
              }`}
            >
              <span
                className={`size-5.5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  !isPublishedChapter && phaseStepIndex === 2
                    ? 'bg-[#F97316] text-white'
                    : isPublishedChapter
                      ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                      : 'bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500'
                }`}
              >
                {isPublishedChapter ? '✓' : '3'}
              </span>
              <div className='min-w-0'>
                <p className='font-semibold text-xs truncate leading-tight'>
                  {t('production.productionStepper.post', 'Hậu kỳ')}
                </p>
                <p className='text-[11px] text-stone-500 dark:text-stone-400 truncate max-[900px]:hidden mt-0.5'>
                  {t('production.productionStepper.postSub', 'Chốt · bàn giao · bản dịch')}
                </p>
              </div>
            </div>
          </div>

          {/* Tab content */}
          <div className='mt-3.5'>
            {activeTab === 'pre' && (
              <PreProductionTab chapterInfo={selectedChapter} onNavigateTab={handleTabChange} />
            )}
            {activeTab === 'script' && (
              <ScriptTab chapterInfo={selectedChapter} onNavigateTab={handleTabChange} />
            )}
            {activeTab === 'pipeline' && (
              <PipelineTab chapterInfo={selectedChapter} onNavigateTab={handleTabChange} />
            )}
            {activeTab === 'grid' && (
              <GridTab
                chapterInfo={selectedChapter}
                workspaceId={workspaceId}
                seriesId={seriesId}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
                onNavigateTab={handleTabChange}
                onShowToast={onShowToast}
              />
            )}
            {activeTab === 'read' && (
              <ReadTab
                chapterInfo={selectedChapter}
                currentPage={urlPage ? parseInt(urlPage, 10) || 1 : 1}
                onNavigateTab={handleTabChange}
              />
            )}
            {activeTab === 'postproduction' && (
              <PostProductionTab chapterInfo={selectedChapter} onNavigateTab={handleTabChange} />
            )}
            {activeTab === 'languages' && (
              <LanguagesTab
                chapterInfo={selectedChapter}
                workspaceId={workspaceId}
                seriesId={seriesId}
                originalLanguage={seriesDetail?.originalLanguage || 'vi'}
                releaseLanguages={seriesDetail?.releaseLanguages || []}
                selectedLang={urlLang}
                onSelectLang={(lang) => {
                  const url = buildChapterProductionUrl(workspaceId, seriesId, {
                    chapterId: selectedChapter.chapter.id,
                    tab: 'languages',
                    lang: lang || undefined,
                  });
                  navigate(url);
                }}
                onNavigateTab={handleTabChange}
                onShowToast={onShowToast}
              />
            )}
          </div>
        </Panel>
      )}

      {/* Create Chapter Modal */}
      <CreateChapterModal
        isOpen={createChapterOpen}
        onClose={() => setCreateChapterOpen(false)}
        seriesId={seriesId}
        suggestedChapterNumber={nextChapterNumber}
        onCreated={handleChapterCreated}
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
