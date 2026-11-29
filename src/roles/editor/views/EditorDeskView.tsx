import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileText,
  Layers,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import type { TaskGridDto, TaskGridReviewItemDto, WorkspaceRole } from '@/types';
import {
  buildChapterScrollReviewUrl,
  buildEditorDashboardUrl,
  buildScriptReviewUrl,
  buildSeriesPath,
} from '@/app/routePaths';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  CountChip,
  EmptyState,
  PageHeader,
  ProgressBar,
  Skeleton,
  StatusBadge,
} from '@/shared/ui';
import {
  buildStageChapterCards,
  formatWaitDuration,
  resolveApprovalGateStages,
  type ScrollStageInfo,
} from './scroll-review/scrollReviewUtils';

export interface EditorDeskViewProps {
  currentUserId?: string | null;
  workspaceRole?: WorkspaceRole | null;
  onShowToast?: (title: string, desc: string) => void;
}

/**
 * Bàn duyệt Editor (TASK-387):
 * - Lối vào duyệt kịch bản (Gate 1) và thiết kế Bible chờ duyệt ở đầu trang.
 * - Các tab cổng duyệt sinh động từ stage `isApprovalGate && isEnabled` của Series (mặc định: Duyệt Pencil & Duyệt Letter (cuối)).
 * - Trong mỗi tab: danh sách thẻ CHƯƠNG (chờ duyệt, đã duyệt/tổng, bài chờ lâu nhất); bấm chương mở màn cuộn dọc lọc đúng công đoạn.
 */
export const EditorDeskView: React.FC<EditorDeskViewProps> = () => {
  const { t, lang } = useTranslation('review');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    workspaceId = '',
    seriesId = '',
    chapterId: routeChapterId,
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId?: string;
  }>();

  const paramChapterId = searchParams.get('chapterId') || routeChapterId || undefined;
  const paramStageId = searchParams.get('stageId') || undefined;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seriesInfo, setSeriesInfo] = useState<SeriesDetailDto | null>(null);
  const [chaptersList, setChaptersList] = useState<ChapterDto[]>([]);
  const [pipelineStages, setPipelineStages] = useState<PipelineStageDto[]>([]);
  const [queueItems, setQueueItems] = useState<TaskGridReviewItemDto[]>([]);
  const [gridsByChapter, setGridsByChapter] = useState<Map<string, TaskGridDto>>(() => new Map());
  const [pendingBibleConcepts, setPendingBibleConcepts] = useState(0);
  const [scriptsInReview, setScriptsInReview] = useState<ChapterDto[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const loadData = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setError(null);
    try {
      let queueFailed = false;
      let chaptersFailed = false;

      const [queueRes, chapterPage, pipelineRes, series, bible] = await Promise.all([
        workspaceId && typeof assignmentService.getTaskGridReviewQueue === 'function'
          ? assignmentService.getTaskGridReviewQueue(workspaceId, { seriesId }).catch((err) => {
              console.error('Task grid review queue failed:', err);
              queueFailed = true;
              return [] as TaskGridReviewItemDto[];
            })
          : Promise.resolve([] as TaskGridReviewItemDto[]),
        chapterService.getChaptersBySeries(seriesId, 1, 100).catch((err) => {
          console.error('Chapters load failed:', err);
          chaptersFailed = true;
          return null;
        }),
        typeof pipelineService.getSeriesPipeline === 'function'
          ? pipelineService.getSeriesPipeline(seriesId).catch(() => null)
          : Promise.resolve(null),
        seriesService.getSeriesById(seriesId).catch(() => null),
        bibleService.getSeriesBible(seriesId).catch(() => null),
      ]);

      if (queueFailed && chaptersFailed) {
        setError(t('desk.errors.loadQueue'));
        return;
      }

      const chapters = chapterPage?.items ?? [];
      setChaptersList(chapters);
      setQueueItems(queueRes ?? []);
      setPipelineStages(pipelineRes?.stages ?? []);
      if (series) setSeriesInfo(series);

      setScriptsInReview(
        chapters
          .filter((c) => c.scriptStatus === 'InReview')
          .sort((a, b) => a.chapterNumber - b.chapterNumber),
      );
      setPendingBibleConcepts(
        (bible?.entries ?? []).filter((e) => {
          const r = e.pendingReviewRevision ?? e.effectiveRevision;
          return (
            !!r && !r.isLocked && (r.reviewStatus === 'ConceptSubmitted' || r.reviewStatus === 2)
          );
        }).length,
      );

      // Nạp lưới V3 cho các chương đang sản xuất / có bài chờ để tính chính xác đã duyệt / tổng theo từng cổng
      const queueChapterIds = new Set((queueRes ?? []).map((q) => q.chapterId));
      const chaptersToFetchGrid = chapters
        .filter(
          (c) =>
            queueChapterIds.has(c.id) ||
            String(c.status) === 'InProduction' ||
            String(c.status) === 'ChapterApproved' ||
            String(c.status) === 'HandedOffAndPublished',
        )
        .slice(0, 30);

      const missingQueueIds = [...queueChapterIds].filter(
        (id) => !chaptersToFetchGrid.some((c) => c.id === id),
      );
      const gridTargetIds = [...chaptersToFetchGrid.map((c) => c.id), ...missingQueueIds];

      if (gridTargetIds.length > 0 && typeof assignmentService.getTaskGrid === 'function') {
        const gridEntries = await Promise.all(
          gridTargetIds.map(async (cid) => {
            const grid = await assignmentService.getTaskGrid(cid).catch(() => null);
            return [cid, grid] as const;
          }),
        );
        const nextMap = new Map<string, TaskGridDto>();
        for (const [cid, grid] of gridEntries) {
          if (grid) nextMap.set(cid, grid);
        }
        setGridsByChapter(nextMap);
      } else {
        setGridsByChapter(new Map());
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('desk.errors.loadQueue');
      setError(msg || t('desk.errors.loadQueue'));
    } finally {
      setLoading(false);
    }
  }, [seriesId, workspaceId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Danh sách tab cổng duyệt động (isApprovalGate=true & isEnabled)
  const gateStages: ScrollStageInfo[] = useMemo(
    () => resolveApprovalGateStages(pipelineStages, [...gridsByChapter.values()]),
    [pipelineStages, gridsByChapter],
  );

  // Đếm tổng ô chờ duyệt của từng tab cổng
  const pendingCountByStage = useMemo(() => {
    const map = new Map<string, number>();
    for (const stg of gateStages) {
      const cards = buildStageChapterCards(chaptersList, gridsByChapter, queueItems, stg.id);
      const total = cards.reduce((sum, c) => sum + c.pendingCount, 0);
      map.set(stg.id, total);
    }
    return map;
  }, [gateStages, chaptersList, gridsByChapter, queueItems]);

  const activeStage: ScrollStageInfo | null = useMemo(() => {
    if (gateStages.length === 0) return null;
    if (paramStageId) {
      const match = gateStages.find((s) => s.id === paramStageId);
      if (match) return match;
    }
    const firstWithPending = gateStages.find((s) => (pendingCountByStage.get(s.id) ?? 0) > 0);
    return firstWithPending ?? gateStages[0];
  }, [gateStages, paramStageId, pendingCountByStage]);

  const handleSelectStage = (stageId: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('stageId', stageId);
      return next;
    });
  };

  const handleClearChapterFilter = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('chapterId');
      return next;
    });
  };

  const stageCards = useMemo(() => {
    if (!activeStage) return [];
    let list = buildStageChapterCards(chaptersList, gridsByChapter, queueItems, activeStage.id);
    if (paramChapterId) {
      list = list.filter((c) => c.chapterId === paramChapterId);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (c) =>
          (c.chapterTitle ?? '').toLowerCase().includes(q) || String(c.chapterNumber).includes(q),
      );
    }
    return list;
  }, [activeStage, chaptersList, gridsByChapter, queueItems, paramChapterId, searchQuery]);

  const filteredChapterNumber = useMemo(() => {
    if (!paramChapterId) return null;
    return chaptersList.find((c) => c.id === paramChapterId)?.chapterNumber ?? null;
  }, [paramChapterId, chaptersList]);

  const dateTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [lang],
  );

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
  };

  const getTabLabel = (stage: ScrollStageInfo, index: number) => {
    const isFinalGate = gateStages.length >= 2 && index === gateStages.length - 1;
    return isFinalGate
      ? t('scrollReview.gateTab.finalLabel', { stage: stage.name })
      : t('scrollReview.gateTab.label', { stage: stage.name });
  };

  return (
    <div className='flex min-h-full flex-col bg-[#FAF9F5] font-sans text-stone-900'>
      {/* Header Bàn duyệt */}
      <div className='border-b border-head-line bg-white px-4 pb-3 pt-4 sm:px-6 lg:px-8'>
        <div className='mx-auto max-w-7xl'>
          <PageHeader
            icon={<ShieldCheck className='h-5 w-5 text-accent-dark' aria-hidden='true' />}
            eyebrow={seriesInfo?.title || t('desk.defaultSeriesTitle')}
            title={t('desk.title')}
            description={t('desk.subtitle')}
            actions={
              <div className='flex flex-wrap items-center gap-2 self-start sm:self-auto'>
                <Link
                  to={buildEditorDashboardUrl(workspaceId, seriesId)}
                  className='inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900'
                >
                  <span>{t('desk.seriesOverview')}</span>
                </Link>
                <button
                  type='button'
                  data-testid='editor-desk-scripts-btn'
                  onClick={() => navigate(buildSeriesPath(workspaceId, seriesId, 'script'))}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900'
                >
                  <FileText className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                  <span>{t('desk.scriptsReview', { count: scriptsInReview.length })}</span>
                </button>
                <button
                  type='button'
                  onClick={() =>
                    navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'))
                  }
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900'
                >
                  <Palette className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
                  <span>{t('desk.bibleReview', { count: pendingBibleConcepts })}</span>
                </button>
                <button
                  type='button'
                  onClick={() => void loadData()}
                  disabled={loading}
                  title={t('desk.refreshQueueTitle')}
                  className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50'
                >
                  <RotateCcw
                    className={`h-3.5 w-3.5 text-accent-dark ${loading ? 'animate-spin' : ''}`}
                    aria-hidden='true'
                  />
                  <span>{t('desk.refresh')}</span>
                </button>
              </div>
            }
          />
        </div>
      </div>

      <main className='mx-auto w-full max-w-7xl flex-1 space-y-5 p-4 sm:p-6 lg:p-8'>
        {/* Mục 7: Giữ lối vào duyệt kịch bản (Gate 1) và Thiết kế Bible chờ duyệt ở đầu trang */}
        {!loading && !error && (scriptsInReview.length > 0 || pendingBibleConcepts > 0) && (
          <section className='space-y-3'>
            {scriptsInReview.length > 0 && (
              <div
                data-testid='scripts-in-review'
                className='rounded-xl border border-amber-200 bg-white p-3.5 shadow-xs'
              >
                <div className='mb-2 flex items-center gap-2'>
                  <FileText className='h-4 w-4 text-amber-700' aria-hidden='true' />
                  <h2 className='text-xs font-bold uppercase tracking-wide text-stone-800'>
                    {t('scrollReview.desk.gate1Label')}
                  </h2>
                  <CountChip>{scriptsInReview.length}</CountChip>
                </div>
                <ul className='flex flex-wrap gap-2'>
                  {scriptsInReview
                    .filter((c) => !paramChapterId || c.id === paramChapterId)
                    .map((c) => (
                      <li
                        key={c.id}
                        className='inline-flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5'
                      >
                        <div className='min-w-0'>
                          <span className='text-xs font-semibold text-stone-900'>
                            {t('scriptReview.header.title', { number: c.chapterNumber })}
                            {c.title ? `: ${c.title}` : ''}
                          </span>
                          {c.scriptSubmittedAt && (
                            <span className='ml-2 text-xs text-stone-500'>
                              {formatDate(c.scriptSubmittedAt)}
                            </span>
                          )}
                        </div>
                        <button
                          type='button'
                          onClick={() =>
                            navigate(buildScriptReviewUrl(workspaceId, seriesId, c.id))
                          }
                          className='cursor-pointer rounded-full bg-[#EA580C] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#C2410C]'
                        >
                          {t('scriptReview.desk.openComments')}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {pendingBibleConcepts > 0 && (
              <div
                data-testid='concept-bible-pending-row'
                className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-white px-4 py-3 shadow-xs'
              >
                <div className='flex items-center gap-2.5'>
                  <Palette className='h-4 w-4 shrink-0 text-accent-dark' aria-hidden='true' />
                  <span className='text-sm font-semibold text-stone-900'>
                    {t('desk.conceptBiblePending', { count: pendingBibleConcepts })}
                  </span>
                </div>
                <button
                  type='button'
                  onClick={() =>
                    navigate(buildSeriesPath(workspaceId, seriesId, 'bible?tab=review'))
                  }
                  className='cursor-pointer rounded-full border border-stone-300 bg-white px-3.5 py-1 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100'
                >
                  {t('desk.viewBible')}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Mục 1: Các tab cổng duyệt động (isApprovalGate=true & isEnabled) + lọc tìm chương */}
        <div className='flex flex-col justify-between gap-3 rounded-xl border border-stone-200/80 bg-white p-2.5 shadow-xs md:flex-row md:items-center'>
          <div
            role='tablist'
            aria-label={t('scrollReview.gateTab.tablistAria')}
            className='flex items-center gap-1 overflow-x-auto rounded-lg border border-stone-200 bg-stone-100 p-1'
          >
            {gateStages.map((stage, idx) => {
              const isSelected = activeStage?.id === stage.id;
              const pending = pendingCountByStage.get(stage.id) ?? 0;
              return (
                <button
                  key={stage.id}
                  type='button'
                  role='tab'
                  data-testid={`editor-gate-tab-${stage.slug || stage.id}`}
                  aria-selected={isSelected}
                  onClick={() => handleSelectStage(stage.id)}
                  className={`inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    isSelected
                      ? 'bg-white font-bold text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <span>{getTabLabel(stage, idx)}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-xs font-bold ${
                      pending > 0 ? 'bg-amber-100 text-amber-900' : 'bg-stone-200/80 text-stone-600'
                    }`}
                  >
                    {pending}
                  </span>
                </button>
              );
            })}
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            {paramChapterId && (
              <span
                data-testid='editor-chapter-filter-chip'
                className='inline-flex shrink-0 items-center gap-1 rounded-full bg-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-800'
              >
                <span>
                  {filteredChapterNumber != null
                    ? t('desk.chapterFilterChip', { number: filteredChapterNumber })
                    : t('desk.chapterFilterChipGeneric')}
                </span>
                <button
                  type='button'
                  onClick={handleClearChapterFilter}
                  aria-label={t('desk.clearChapterFilter')}
                  className='inline-flex cursor-pointer items-center justify-center rounded-full p-0.5 hover:bg-stone-300 hover:text-stone-950'
                >
                  <X className='h-3 w-3' aria-hidden='true' />
                </button>
              </span>
            )}

            <div className='relative flex-1 md:w-64'>
              <Search
                className='absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500'
                aria-hidden='true'
              />
              <input
                type='text'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('desk.searchPlaceholder')}
                className='w-full rounded-lg border border-stone-200 bg-stone-100 py-1.5 pl-9 pr-3 text-xs text-stone-900 placeholder-stone-500 focus:border-orange-500 focus:outline-none'
              />
            </div>
          </div>
        </div>

        {/* Lỗi tải dữ liệu */}
        {error && (
          <Alert
            tone='danger'
            action={
              <button
                type='button'
                onClick={() => void loadData()}
                className='cursor-pointer rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50'
              >
                {t('desk.retry')}
              </button>
            }
          >
            {error}
          </Alert>
        )}

        {/* Trạng thái đang tải */}
        {loading && (
          <div className='grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3' aria-busy='true'>
            {[0, 1, 2].map((idx) => (
              <Skeleton key={idx} className='h-56 rounded-xl' />
            ))}
          </div>
        )}

        {/* Mục 2: Danh sách thẻ CHƯƠNG theo tab cổng duyệt đang chọn */}
        {!loading && !error && gateStages.length === 0 && (
          <EmptyState
            icon={<Layers className='h-6 w-6' aria-hidden='true' />}
            title={t('scrollReview.desk.noGateStages')}
          />
        )}

        {!loading && !error && activeStage && stageCards.length === 0 && (
          <EmptyState
            icon={<BookOpen className='h-6 w-6' aria-hidden='true' />}
            title={t('scrollReview.desk.emptyAllTitle')}
          />
        )}

        {!loading && !error && activeStage && stageCards.length > 0 && (
          <div
            data-testid='editor-chapter-cards'
            className='grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3'
          >
            {stageCards.map((card) => {
              const waitDuration = formatWaitDuration(
                card.oldestSubmittedAt,
                lang === 'en' ? 'en' : 'vi',
              );
              const scrollUrl = buildChapterScrollReviewUrl(
                workspaceId,
                seriesId,
                card.chapterId,
                activeStage.id,
              );

              return (
                <Card
                  key={card.chapterId}
                  tone={card.pendingCount > 0 ? 'warning' : 'neutral'}
                  data-testid={`editor-chapter-card-${card.chapterId}`}
                  className='flex h-full flex-col justify-between transition-shadow hover:shadow-md'
                >
                  <div>
                    <CardHeader
                      icon={<Layers className='h-4 w-4' aria-hidden='true' />}
                      title={t('scriptReview.header.title', { number: card.chapterNumber })}
                      subtitle={card.chapterTitle || undefined}
                      actions={
                        <div className='flex items-center gap-1.5'>
                          {card.chapterStatus && (
                            <StatusBadge kind='chapter' status={card.chapterStatus} />
                          )}
                          {card.pendingCount > 0 && <CountChip>{card.pendingCount}</CountChip>}
                        </div>
                      }
                    />
                    <CardBody className='space-y-3'>
                      {/* Số trang chờ duyệt & đang sửa tại công đoạn của tab */}
                      <div className='flex flex-wrap items-center gap-2'>
                        {card.pendingCount > 0 ? (
                          <Badge tone='warning'>
                            {t('scrollReview.desk.pendingAtStage', { count: card.pendingCount })}
                          </Badge>
                        ) : (
                          <Badge tone='neutral'>{t('scrollReview.desk.noPending')}</Badge>
                        )}
                        {card.reworkCount > 0 && (
                          <Badge tone='danger'>
                            {t('scrollReview.desk.reworkCount', { count: card.reworkCount })}
                          </Badge>
                        )}
                      </div>

                      {/* Tiến độ đã duyệt / tổng trang của công đoạn này */}
                      <div className='space-y-1.5'>
                        <div className='flex items-center justify-between text-xs'>
                          <span className='font-medium text-stone-600'>
                            {t('scrollReview.desk.approvedProgress', {
                              approved: card.approvedCount,
                              total: card.totalPages,
                            })}
                          </span>
                          <span className='font-mono text-xs font-semibold text-stone-700'>
                            {card.approvedCount}/{card.totalPages}
                          </span>
                        </div>
                        <ProgressBar
                          label={t('scrollReview.desk.approvedProgress', {
                            approved: card.approvedCount,
                            total: card.totalPages,
                          })}
                          value={card.approvedCount}
                          max={card.totalPages}
                          tone={
                            card.totalPages > 0 && card.approvedCount >= card.totalPages
                              ? 'success'
                              : 'brand'
                          }
                        />
                      </div>

                      {/* Bài chờ lâu nhất ở công đoạn của tab */}
                      {waitDuration && (
                        <div className='flex items-start gap-2 rounded-lg border border-stone-200/80 bg-[#FAF9F5] px-3 py-2 text-xs text-stone-700'>
                          <Clock
                            className='mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700'
                            aria-hidden='true'
                          />
                          <div className='min-w-0'>
                            <p className='font-semibold text-stone-900'>
                              {t('scrollReview.desk.oldestWaiting', { duration: waitDuration })}
                            </p>
                            <p className='truncate text-xs text-stone-500'>
                              {card.oldestPageNumber != null
                                ? `${t('scrollReview.desk.oldestPage', { page: card.oldestPageNumber })} · `
                                : ''}
                              {formatDate(card.oldestSubmittedAt)}
                            </p>
                          </div>
                        </div>
                      )}
                    </CardBody>
                  </div>

                  <div className='flex items-center justify-between border-t border-stone-100 px-4 py-3'>
                    <span className='text-xs font-semibold text-stone-600'>{activeStage.name}</span>
                    <Link
                      to={scrollUrl}
                      data-testid={`open-chapter-scroll-${card.chapterId}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.98] ${
                        card.pendingCount > 0
                          ? 'bg-[#EA580C] text-white hover:bg-[#C2410C]'
                          : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <span>{t('scrollReview.desk.openScroll')}</span>
                      <ArrowRight className='h-3.5 w-3.5' aria-hidden='true' />
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
