import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService, type ChapterProgressDto } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import { useEditorQueue } from '@/roles/editor/hooks/useEditorQueue';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Drawer } from '@/shared/ui/Drawer';
import { PageHistoryPanel } from '@/shared/features/provenance/PageHistoryPanel';
import { chapterStatusToPhase, type ProductionPhaseKey } from '@/shared/ui/dashboard/statusTokens';
import { resolvePageReviewStatus } from './pageReviewStatus';
import { buildEditorOverviewUrl, buildScriptReviewUrl, buildTaskReviewUrl } from '@/app/routePaths';
import { cn } from '@/lib/utils';

const THREE_PHASES = [
  { name: 'Tiền sản xuất', subtitle: 'Bạn duyệt kịch bản · Bible' },
  { name: 'Sản xuất', subtitle: 'Bạn duyệt bố cục → trang cuối' },
  { name: 'Hậu kỳ', subtitle: 'Producer chốt · bản dịch' },
];

const PANEL_LAYOUTS = [
  { x: 10, y: 10, w: 280, h: 120, b: [200, 30] },
  { x: 10, y: 140, w: 135, h: 130, b: [30, 160] },
  { x: 155, y: 140, w: 135, h: 130 },
  { x: 10, y: 280, w: 180, h: 130, b: [30, 300] },
  { x: 200, y: 280, w: 90, h: 130 },
];

function resolveChapterPhase(status?: string | null): ProductionPhaseKey {
  if (status === 'Published' || status === 'HandedOffAndPublished') return 'published';
  if (status === 'ChapterApproved') return 'postProduction';
  if (status === 'InProduction') return 'production';
  return chapterStatusToPhase(status);
}

function formatDueDate(isoString?: string | null): string {
  if (!isoString) return '--/--';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}`;
  } catch {
    return isoString;
  }
}

function computePhaseProgress(
  phase: ProductionPhaseKey,
  progressItem?: ChapterProgressDto,
): [number, number, number] {
  if (phase === 'published') {
    return [100, 100, 100];
  }
  if (phase === 'postProduction') {
    return [
      100,
      100,
      progressItem ? Math.min(100, Math.max(20, progressItem.percentComplete)) : 80,
    ];
  }
  if (phase === 'production') {
    const pct = progressItem ? Math.min(100, Math.max(10, progressItem.percentComplete)) : 40;
    return [100, pct, 0];
  }
  const pct = progressItem ? Math.min(100, Math.max(10, progressItem.percentComplete)) : 30;
  return [pct, 0, 0];
}

export const EditorChapterProductionView: React.FC = () => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const [searchParams, setSearchParams] = useSearchParams();

  // State Drawer lịch sử chương và lịch sử trang
  const [isChapterHistoryOpen, setIsChapterHistoryOpen] = useState(false);
  const [isPageHistoryOpen, setIsPageHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [reviewFilterView, setReviewFilterView] = useState<'all' | 'art' | 'prev'>('all');

  // Lấy dữ liệu series
  const { data: series } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });

  // Lấy danh sách chapters của series
  const { data: chaptersData, isLoading: isChaptersLoading } = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });

  const chapters: ChapterDto[] = useMemo(() => {
    if (!chaptersData) return [];
    if (Array.isArray(chaptersData)) return chaptersData;
    return (chaptersData as any).items || [];
  }, [chaptersData]);

  // Lấy tiến độ của series
  const { data: seriesProgress } = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });

  // Lấy số lượng mục chờ theo chapter từ editor queue
  const { countsByChapter } = useEditorQueue(workspaceId);

  // Phân chia chương chưa phát hành và đã phát hành
  const { activeChapters, publishedChapters } = useMemo(() => {
    const sorted = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    const act: ChapterDto[] = [];
    const rel: ChapterDto[] = [];
    for (const ch of sorted) {
      if (resolveChapterPhase(ch.status) === 'published') {
        rel.push(ch);
      } else {
        act.push(ch);
      }
    }
    return { activeChapters: act, publishedChapters: rel };
  }, [chapters]);

  // Phân giải chương đang chọn từ searchParams hoặc mặc định
  const chapterQueryParam = searchParams.get('chapter');
  const selectedChapter = useMemo(() => {
    if (chapterQueryParam) {
      const match = chapters.find(
        (c) => c.id === chapterQueryParam || String(c.chapterNumber) === chapterQueryParam,
      );
      if (match) return match;
    }
    // Mặc định: chương sản xuất đầu tiên, hoặc chương active đầu tiên, hoặc chương đầu tiên
    return (
      activeChapters.find((c) => resolveChapterPhase(c.status) === 'production') ||
      activeChapters[0] ||
      publishedChapters[0] ||
      chapters[0] ||
      null
    );
  }, [chapters, chapterQueryParam, activeChapters, publishedChapters]);

  // Giai đoạn của chương đang chọn
  const currentChapterPhase: ProductionPhaseKey = useMemo(() => {
    if (!selectedChapter) return 'preProduction';
    return resolveChapterPhase(selectedChapter.status);
  }, [selectedChapter]);

  const isCurrentChapterPublished = currentChapterPhase === 'published';

  // Tab mặc định theo giai đoạn
  const defaultTab = useMemo(() => {
    return currentChapterPhase === 'preProduction' ? 'script' : 'review';
  }, [currentChapterPhase]);

  const activeTab = searchParams.get('tab') || defaultTab;
  const activePage = Math.max(1, parseInt(searchParams.get('page') || '1', 10));

  // Lấy TaskGrid của chương đang chọn
  const { data: taskGrid } = useQuery({
    queryKey: ['task-grid', selectedChapter?.id],
    queryFn: () => (selectedChapter ? assignmentService.getTaskGrid(selectedChapter.id) : null),
    enabled: Boolean(selectedChapter?.id),
  });

  const totalPages = selectedChapter?.pagesCount || taskGrid?.pages?.length || 24;
  const currentPage = Math.min(activePage, totalPages);

  // Chuyển chọn chương
  const handleSelectChapter = (ch: ChapterDto) => {
    const ph = resolveChapterPhase(ch.status);
    const isRel = ph === 'published';
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('chapter', ch.id);
      next.set('page', '1');
      const curTab = next.get('tab') || (ph === 'preProduction' ? 'script' : 'review');
      if (isRel && curTab === 'script') {
        next.set('tab', 'review');
      } else {
        next.set('tab', curTab);
      }
      return next;
    });
  };

  // Chọn chương đã phát hành từ dropdown
  const handleSelectPublished = (chapterId: string) => {
    const ch = publishedChapters.find(
      (c) => c.id === chapterId || String(c.chapterNumber) === chapterId,
    );
    if (!ch) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('chapter', ch.id);
      next.set('page', '1');
      const curTab = next.get('tab') || 'review';
      if (curTab === 'script') {
        next.set('tab', 'review');
      }
      return next;
    });
  };

  const handleTabChange = (tabId: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tabId);
      return next;
    });
  };

  const handlePageChange = (p: number) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('page', String(p));
      return next;
    });
  };

  const tabItems: SegTabItem[] = [
    { id: 'script', label: 'Kịch bản' },
    { id: 'pipeline', label: 'Pipeline' },
    { id: 'review', label: 'Duyệt trang' },
    { id: 'translations', label: 'Bản dịch' },
  ];

  // Tính trạng thái từng trang trong dải số trang
  const pagesStatusList = useMemo(() => {
    return Array.from({ length: totalPages }, (_, idx) => {
      const pageNum = idx + 1;
      const tasks =
        taskGrid?.tasks?.filter((t) => {
          const pg = taskGrid.pages?.find((p) => p.id === t.pageId);
          return pg ? pg.pageNumber === pageNum : false;
        }) || [];

      return resolvePageReviewStatus({
        pageNumber: pageNum,
        tasks,
        chapterPhase: currentChapterPhase,
      });
    });
  }, [totalPages, taskGrid, currentChapterPhase]);

  const currentPageStatus = pagesStatusList[currentPage - 1] || {
    status: 'todo',
    isGate1Review: false,
    label: 'Chưa làm',
    tooltip: `Trang ${currentPage} · Chưa làm`,
    dotColorClass: 'bg-stone-300',
    chipClass: 'bg-stone-50 text-stone-600 border-stone-200',
  };

  // Tìm trang chờ duyệt tiếp theo (nếu có)
  const nextReviewPage = useMemo(() => {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1).find((pNum) => {
      if (pNum === currentPage) return false;
      const st = pagesStatusList[pNum - 1];
      return st?.status === 'review';
    });
  }, [totalPages, currentPage, pagesStatusList]);

  // Tiến độ 3 giai đoạn của chương hiện tại
  const stepIdx = useMemo(() => {
    if (currentChapterPhase === 'preProduction') return 0;
    if (currentChapterPhase === 'production') return 1;
    if (currentChapterPhase === 'postProduction') return 2;
    return 3;
  }, [currentChapterPhase]);

  const seriesTitle = series?.title || 'Series';

  if (isChaptersLoading) {
    return (
      <div className='p-6 text-stone-500 font-sans text-sm'>
        Đang tải thông tin sản xuất chương...
      </div>
    );
  }

  if (chapters.length === 0) {
    return (
      <div className='p-6'>
        <div className='rounded-xl border border-stone-200 bg-white p-8 text-center text-stone-500'>
          Series chưa có chương nào.
        </div>
      </div>
    );
  }

  return (
    <div className='min-h-0 flex-1 bg-[#FAF9F5] font-sans text-stone-900 p-6 space-y-5 overflow-y-auto'>
      {/* 1. Page Header */}
      <header>
        <h1 className='text-xl font-bold font-serif tracking-tight text-stone-900'>
          Sản xuất chương
        </h1>
        <p className='text-xs text-stone-500 mt-0.5'>
          {seriesTitle} · chọn chương để duyệt kịch bản, trang hoặc bản dịch
        </p>
      </header>

      {/* 2. Hàng thẻ chương (role="radiogroup") */}
      <div
        role='radiogroup'
        aria-label='Chọn chương'
        className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3'
      >
        {activeChapters.map((ch) => {
          const isSelected = ch.id === selectedChapter?.id;
          const phase = resolveChapterPhase(ch.status);
          const progressItem = seriesProgress?.chapters?.find((p) => p.chapterId === ch.id);
          const phaseBarValues = computePhaseProgress(phase, progressItem);
          const pendingCount = countsByChapter[ch.id] || 0;

          return (
            <button
              key={ch.id}
              type='button'
              role='radio'
              aria-checked={isSelected}
              onClick={() => handleSelectChapter(ch)}
              className={cn(
                'text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5',
                isSelected
                  ? 'border-orange-500 bg-orange-50/50 shadow-xs ring-1 ring-orange-400/50'
                  : 'border-stone-200/90 bg-white hover:border-stone-300 hover:bg-stone-50/50',
              )}
            >
              <div className='flex items-center justify-between gap-1'>
                <span className='font-bold text-xs text-stone-900 truncate' title={ch.title || ''}>
                  Ch.{ch.chapterNumber} · {ch.title || `Chương ${ch.chapterNumber}`}
                </span>
                <PhasePill chapterStatus={ch.status} variant='short' />
              </div>

              <div>
                <PhaseBar phases={phaseBarValues} />
              </div>

              <div className='flex items-center justify-between text-xs text-stone-500'>
                <span>
                  {pendingCount > 0 ? (
                    <strong className='text-amber-600 font-bold'>Chờ bạn {pendingCount}</strong>
                  ) : (
                    `${ch.pagesCount || 24} trang`
                  )}
                </span>
                <span>Hạn {formatDueDate(ch.targetReleaseDate)}</span>
              </div>
            </button>
          );
        })}

        {/* Thẻ "Đã phát hành" có select */}
        {publishedChapters.length > 0 && (
          <div
            className={cn(
              'p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-all',
              isCurrentChapterPublished
                ? 'border-orange-500 bg-orange-50/50 shadow-xs ring-1 ring-orange-400/50'
                : 'border-stone-200/90 bg-white',
            )}
          >
            <div className='flex items-center justify-between'>
              <span className='font-bold text-xs text-stone-900'>Đã phát hành</span>
              <span className='px-2 py-0.5 text-xs font-semibold rounded-full bg-stone-100 text-stone-600 border border-stone-200'>
                {publishedChapters.length}
              </span>
            </div>

            <div className='mt-1'>
              <select
                aria-label='Chọn chương đã phát hành'
                value={isCurrentChapterPublished ? selectedChapter?.id : ''}
                onChange={(e) => handleSelectPublished(e.target.value)}
                className='w-full text-xs bg-stone-50 border border-stone-300 rounded-lg p-1.5 font-medium text-stone-800 focus:outline-none focus:ring-1 focus:ring-orange-500'
              >
                <option value='' disabled>
                  Chọn chương…
                </option>
                {publishedChapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    Ch.{ch.chapterNumber} · {ch.title || `Chương ${ch.chapterNumber}`}
                  </option>
                ))}
              </select>
            </div>

            <div className='text-xs text-stone-400'>Lưu trữ tham khảo</div>
          </div>
        )}
      </div>

      {/* 3. Panel chương */}
      {selectedChapter && (
        <div className='bg-white rounded-2xl border border-stone-200/90 p-5 shadow-xs space-y-4'>
          {/* Hàng thông tin chương + Nút lịch sử + Tabs */}
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex flex-wrap items-center gap-2.5'>
              <h2 className='text-base font-bold text-stone-900'>
                Ch.{selectedChapter.chapterNumber} ·{' '}
                {selectedChapter.title || `Chương ${selectedChapter.chapterNumber}`}
              </h2>
              <PhasePill chapterStatus={selectedChapter.status} />
              <span className='text-xs text-stone-500'>
                {selectedChapter.pagesCount || 24} trang ·{' '}
                {isCurrentChapterPublished
                  ? `Phát hành ${formatDueDate(selectedChapter.publishedAt)}`
                  : `Hạn ${formatDueDate(selectedChapter.targetReleaseDate)}`}
              </span>
            </div>

            <div className='flex items-center gap-3'>
              <button
                type='button'
                onClick={() => setIsChapterHistoryOpen(true)}
                className='px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 transition-colors'
              >
                Lịch sử
              </button>

              <SegTabs
                items={tabItems}
                value={activeTab}
                onChange={handleTabChange}
                aria-label='Phân đoạn sản xuất chương'
              />
            </div>
          </div>

          {/* Thanh 3 giai đoạn */}
          <div className='grid grid-cols-1 md:grid-cols-3 gap-3 p-3 bg-stone-50/70 rounded-xl border border-stone-200/80'>
            {THREE_PHASES.map((p, i) => {
              const isDone = stepIdx > i || stepIdx === 3;
              const isCurrent = stepIdx === i && stepIdx < 3;
              return (
                <div
                  key={p.name}
                  className={cn(
                    'flex items-center gap-2.5 p-2 rounded-lg border transition-all',
                    isCurrent
                      ? 'bg-white border-orange-500 shadow-xs'
                      : isDone
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-stone-100/40 border-transparent opacity-60',
                  )}
                >
                  <span
                    className={cn(
                      'size-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                      isDone
                        ? 'bg-emerald-500 text-white'
                        : isCurrent
                          ? 'bg-orange-500 text-white'
                          : 'bg-stone-200 text-stone-500',
                    )}
                  >
                    {isDone ? '✓' : i + 1}
                  </span>
                  <div className='min-w-0'>
                    <div className='text-xs font-bold text-stone-900'>{p.name}</div>
                    <div className='text-[11px] text-stone-500 truncate'>{p.subtitle}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4. Nội dung tab */}
          <div className='pt-2'>
            {activeTab === 'script' && (
              <EmptyState
                title='Kịch bản chương'
                description='Duyệt kịch bản và Series Bible của chương này.'
                action={
                  <Link
                    to={buildScriptReviewUrl(workspaceId, seriesId, selectedChapter.id)}
                    className='btn-cta-primary px-4 py-2 text-xs font-semibold rounded-lg'
                  >
                    Mở kịch bản
                  </Link>
                }
              />
            )}

            {activeTab === 'pipeline' && (
              <EmptyState
                title='Pipeline sản xuất'
                description='Theo dõi tiến độ các công đoạn phác thảo, đi nét, tô màu và chữ của chương.'
                action={
                  <Link
                    to={buildEditorOverviewUrl(workspaceId)}
                    className='px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700'
                  >
                    Xem tổng quan tiến độ
                  </Link>
                }
              />
            )}

            {activeTab === 'translations' && (
              <EmptyState
                title='Bản dịch chương'
                description='Duyệt bản dịch đa ngôn ngữ cho các bóng thoại trong chương.'
              />
            )}

            {activeTab === 'review' && (
              <div className='space-y-4'>
                {/* Dải số trang (pstrip) */}
                <div
                  className='flex items-center gap-1.5 overflow-x-auto pb-2 pstrip'
                  role='region'
                  aria-label='Dải số trang'
                >
                  {pagesStatusList.map((stInfo, idx) => {
                    const pNum = idx + 1;
                    const isSelected = pNum === currentPage;
                    return (
                      <button
                        key={pNum}
                        type='button'
                        onClick={() => handlePageChange(pNum)}
                        aria-label={`Trang ${pNum} ${stInfo.label}`}
                        title={stInfo.tooltip}
                        className={cn(
                          'flex flex-col items-center justify-between size-9 rounded-lg border text-xs font-bold shrink-0 transition-all cursor-pointer p-1',
                          isSelected
                            ? 'border-orange-500 bg-white ring-2 ring-orange-200/60 text-stone-900 shadow-xs'
                            : 'border-stone-200 bg-stone-50/60 hover:bg-white text-stone-600',
                        )}
                      >
                        <span>{pNum}</span>
                        <span
                          className={cn('h-1 w-full rounded-full', stInfo.dotColorClass)}
                          aria-hidden='true'
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Hàng điều hướng */}
                <div className='flex flex-wrap items-center justify-between gap-2.5 pt-1'>
                  <div className='flex items-center gap-2'>
                    <button
                      type='button'
                      disabled={currentPage <= 1}
                      onClick={() => handlePageChange(currentPage - 1)}
                      className='px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 disabled:opacity-40 disabled:cursor-not-allowed'
                    >
                      ‹ Trang trước
                    </button>
                    <span className='text-xs font-bold text-stone-900'>Trang {currentPage}</span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-xs font-medium border',
                        currentPageStatus.chipClass,
                      )}
                    >
                      {currentPageStatus.label}
                    </span>
                    <button
                      type='button'
                      disabled={currentPage >= totalPages}
                      onClick={() => handlePageChange(currentPage + 1)}
                      className='px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 disabled:opacity-40 disabled:cursor-not-allowed'
                    >
                      Trang sau ›
                    </button>
                  </div>

                  {nextReviewPage && (
                    <button
                      type='button'
                      onClick={() => handlePageChange(nextReviewPage)}
                      className='px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 transition-colors'
                    >
                      Trang chờ duyệt tiếp: Tr.{nextReviewPage} ›
                    </button>
                  )}
                </div>

                {/* Lưới 2 cột E10 */}
                <div className='grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 items-start'>
                  {/* Cột trái: Artwork + Panels + Details Kịch bản */}
                  <div className='bg-[#FAF9F5] border border-stone-200/90 rounded-xl p-4 space-y-4'>
                    <div className='flex items-center justify-between'>
                      <FilterChips
                        options={[
                          { id: 'all', label: 'Tranh + chữ' },
                          { id: 'art', label: 'Chỉ tranh' },
                          { id: 'prev', label: 'So với phác thảo' },
                        ]}
                        value={reviewFilterView}
                        onChange={(val) => setReviewFilterView(val as any)}
                        aria-label='Chế độ xem trang'
                      />
                    </div>

                    {/* Khung tranh / SVG Panel */}
                    <div className='flex justify-center p-2'>
                      <svg
                        viewBox='0 0 300 420'
                        className='w-full h-auto max-w-[400px] border border-stone-200 rounded-lg bg-white shadow-xs'
                        role='group'
                        aria-label={`Trang ${currentPage}`}
                      >
                        <rect width='300' height='420' fill='#ffffff' stroke='#e7e5e4' />
                        {PANEL_LAYOUTS.map((q, idx) => {
                          const panelNum = idx + 1;
                          return (
                            <g key={panelNum}>
                              <rect
                                x={q.x}
                                y={q.y}
                                width={q.w}
                                height={q.h}
                                fill={reviewFilterView === 'prev' ? '#f5f3ff' : '#fafaf9'}
                                stroke='#44403c'
                                strokeWidth='2'
                              />
                              <path
                                d={`M${q.x + 10} ${q.y + q.h - 12} q${q.w / 3} -${q.h / 2} ${q.w / 2} -${q.h / 4} t${q.w / 3} -${q.h / 5}`}
                                fill='none'
                                stroke='#a8a29e'
                                strokeWidth='1.5'
                                opacity='0.6'
                              />
                              {q.b && reviewFilterView === 'all' && (
                                <g>
                                  <ellipse
                                    cx={q.b[0] + 30}
                                    cy={q.b[1] + 14}
                                    rx='34'
                                    ry='16'
                                    fill='#ffffff'
                                    stroke='#44403c'
                                    strokeWidth='1'
                                  />
                                  <text
                                    x={q.b[0] + 30}
                                    y={q.b[1] + 18}
                                    textAnchor='middle'
                                    fontSize='10'
                                    fill='#1c1917'
                                  >
                                    …
                                  </text>
                                </g>
                              )}
                              <circle cx={q.x + 16} cy={q.y + 16} r='10' fill='#1c1917' />
                              <text
                                x={q.x + 16}
                                y={q.y + 20}
                                textAnchor='middle'
                                fontSize='12'
                                fontWeight='700'
                                fill='#ffffff'
                              >
                                {panelNum}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    {/* Kịch bản trang N */}
                    <details className='mt-3 pt-3 border-t border-stone-200 text-xs'>
                      <summary className='font-semibold text-stone-700 cursor-pointer hover:text-stone-900'>
                        Kịch bản trang {currentPage}
                      </summary>
                      <div className='mt-2 space-y-1.5 pl-2 text-stone-600'>
                        <div className='flex gap-2'>
                          <span className='text-stone-400 font-mono'>K1</span>
                          <span className='italic'>Toàn cảnh khu phố cổ trong đêm mưa gió.</span>
                        </div>
                        <div className='flex gap-2'>
                          <span className='text-stone-400 font-mono'>K2</span>
                          <span>
                            <strong className='text-stone-900'>Kai:</strong> Chúng ta không còn
                            nhiều thời gian nữa!
                          </span>
                        </div>
                        <div className='flex gap-2'>
                          <span className='text-stone-400 font-mono'>K3</span>
                          <span>
                            <strong className='text-stone-900'>Linh:</strong> Em hiểu rồi, đi thôi!
                          </span>
                        </div>
                      </div>
                    </details>
                  </div>

                  {/* Cột phải: Panel yêu cầu sửa (chỉ xem) */}
                  <div className='bg-white border border-stone-200/90 rounded-xl p-4 sticky top-4 space-y-3.5 shadow-xs'>
                    <div className='flex items-center justify-between pb-2.5 border-b border-stone-200'>
                      <h3 className='text-sm font-bold text-stone-900 flex items-center gap-1.5'>
                        <span>Yêu cầu sửa</span>
                        <small className='text-xs font-normal text-stone-500'>· 0 đang mở</small>
                      </h3>
                    </div>

                    {currentPageStatus.isGate1Review && currentChapterPhase === 'production' && (
                      <div className='p-2.5 rounded-lg border-l-4 border-l-orange-500 bg-orange-50/50 border border-orange-200 text-xs'>
                        <b className='text-orange-900'>Duyệt bố cục (phác thảo)</b>
                        <p className='text-orange-800 text-[11px] mt-1'>
                          Phác thảo quyết định bố cục khung. Đi nét, Tô màu, Chữ của trang này chỉ
                          bắt đầu sau khi bạn duyệt.
                        </p>
                      </div>
                    )}

                    {/* Danh sách CR lịch sử của trang (chỉ xem) */}
                    <div className='text-xs text-stone-500 py-1'>
                      Không có yêu cầu sửa cho trang này.
                    </div>

                    {/* Dòng trạng thái E10 */}
                    <div className='pt-2 border-t border-stone-200 text-xs text-stone-500'>
                      {currentChapterPhase === 'postProduction' ? (
                        <p>Chương đã qua duyệt — chờ Producer chốt.</p>
                      ) : isCurrentChapterPublished ? (
                        <p>Chương đã phát hành — chỉ xem.</p>
                      ) : (
                        <p>Chế độ xem lại — chỉ xem.</p>
                      )}
                    </div>

                    {/* Nút Lịch sử trang N */}
                    <button
                      type='button'
                      onClick={() => setIsPageHistoryOpen(true)}
                      className='w-full px-3 py-2 text-xs font-semibold rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 transition-colors'
                    >
                      Lịch sử trang {currentPage}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drawer Lịch sử chương */}
      {selectedChapter && (
        <Drawer
          isOpen={isChapterHistoryOpen}
          onClose={() => setIsChapterHistoryOpen(false)}
          title={`Lịch sử · Ch.${selectedChapter.chapterNumber}`}
          closeLabel='Đóng'
          size='lg'
        >
          <div className='space-y-4'>
            <div className='text-xs text-stone-500'>
              {selectedChapter.title
                ? `Chương ${selectedChapter.chapterNumber} · ${selectedChapter.title}`
                : `Chương ${selectedChapter.chapterNumber}`}
            </div>

            <FilterChips
              options={[
                { id: 'all', label: 'Tất cả' },
                { id: 'cr', label: 'Yêu cầu sửa' },
                { id: 'submit', label: 'Nộp' },
                { id: 'approve', label: 'Duyệt' },
                { id: 'assign', label: 'Phân công' },
                { id: 'phase', label: 'Giai đoạn' },
                { id: 'ai', label: 'AI' },
                { id: 'translation', label: 'Bản dịch' },
              ]}
              value={historyFilter}
              onChange={(val) => setHistoryFilter(val)}
              aria-label='Lọc sự kiện lịch sử'
            />

            <div className='space-y-2.5 pt-2'>
              <div className='flex items-start gap-3 p-3 rounded-lg border border-stone-200 bg-stone-50/50 text-xs'>
                <span className='size-2 rounded-full bg-emerald-500 mt-1.5 shrink-0' />
                <div className='flex-1 min-w-0'>
                  <div className='flex items-center justify-between font-semibold text-stone-900'>
                    <span>Khởi tạo chương</span>
                    <span className='text-stone-400 font-normal'>Hệ thống</span>
                  </div>
                  <p className='text-stone-500 mt-0.5'>
                    Tạo bản ghi chương Ch.{selectedChapter.chapterNumber}
                  </p>
                </div>
              </div>
            </div>

            <div className='pt-4 border-t border-stone-200 text-[11px] text-stone-400 italic'>
              Lịch sử chỉ ghi thêm — không sửa hay xoá được.
            </div>
          </div>
        </Drawer>
      )}

      {/* Drawer Lịch sử trang N */}
      {selectedChapter && (
        <Drawer
          isOpen={isPageHistoryOpen}
          onClose={() => setIsPageHistoryOpen(false)}
          title={`Lịch sử trang ${currentPage}`}
          closeLabel='Đóng'
          size='lg'
        >
          <PageHistoryPanel chapterId={selectedChapter.id} viewerRole='EDITOR' />
        </Drawer>
      )}
    </div>
  );
};

export default EditorChapterProductionView;
