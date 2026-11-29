import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Layers,
  RotateCcw,
  ScrollText,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import type { TaskGridReviewItemDto } from '@/types';
import { buildChapterScrollReviewUrl, buildEditorDeskUrl } from '@/app/routePaths';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CountChip,
  EmptyState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '@/shared/ui';
import {
  formatWaitDuration,
  groupReviewQueueByChapter,
  type ChapterReviewGroup,
} from './scrollReviewUtils';

export interface EditorScrollDeskViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

/**
 * Bản thử (TASK-385 Ý 1): Bàn duyệt xếp theo chương cho Editor.
 * Hiển thị số trang chờ duyệt theo từng công đoạn + bài chờ lâu nhất; bấm chương mở màn cuộn dọc.
 */
export const EditorScrollDeskView: React.FC<EditorScrollDeskViewProps> = () => {
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const { t, lang } = useTranslation('review');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seriesInfo, setSeriesInfo] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [queueItems, setQueueItems] = useState<TaskGridReviewItemDto[]>([]);
  const [pipelineStages, setPipelineStages] = useState<PipelineStageDto[]>([]);
  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');

  const load = useCallback(async () => {
    if (!workspaceId || !seriesId) return;
    setLoading(true);
    setError(null);
    try {
      const [chaptersPage, queue, series, pipeline] = await Promise.all([
        chapterService.getChaptersBySeries(seriesId, 1, 100),
        assignmentService.getTaskGridReviewQueue(workspaceId, { seriesId }),
        seriesService.getSeriesById(seriesId).catch(() => null),
        pipelineService.getSeriesPipeline(seriesId).catch(() => null),
      ]);
      setChapters(chaptersPage?.items ?? []);
      setQueueItems(queue ?? []);
      setSeriesInfo(series);
      setPipelineStages(pipeline?.stages ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('scrollReview.desk.loadError');
      setError(msg || t('scrollReview.desk.loadError'));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, seriesId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const allGroups = useMemo(
    () => groupReviewQueueByChapter(chapters, queueItems, pipelineStages),
    [chapters, queueItems, pipelineStages],
  );

  const pendingGroups = useMemo(() => allGroups.filter((g) => g.pendingCount > 0), [allGroups]);

  // Tự chuyển sang tab 'all' nếu chưa có chương nào có bài chờ khi vừa mở
  const effectiveFilter =
    filterMode === 'pending' && pendingGroups.length === 0 && !loading ? 'all' : filterMode;
  const visibleGroups: ChapterReviewGroup[] =
    effectiveFilter === 'pending' ? pendingGroups : allGroups;

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [lang],
  );

  return (
    <div className='flex min-h-full flex-col bg-[#FAF9F5] font-sans text-stone-900'>
      <div className='border-b border-head-line bg-white px-4 pb-3 pt-4 sm:px-6 lg:px-8'>
        <div className='mx-auto max-w-7xl'>
          <PageHeader
            icon={<ScrollText className='h-5 w-5 text-accent-dark' aria-hidden='true' />}
            eyebrow={
              <span className='inline-flex items-center gap-2'>
                <span>{seriesInfo?.title || t('scrollReview.desk.eyebrow')}</span>
                <Badge tone='brand'>{t('scrollReview.prototypeBadge')}</Badge>
              </span>
            }
            title={t('scrollReview.desk.title')}
            description={t('scrollReview.desk.subtitle')}
            actions={
              <div className='flex flex-wrap items-center gap-2'>
                <Link
                  to={buildEditorDeskUrl(workspaceId, seriesId)}
                  className='inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900'
                >
                  <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
                  <span>{t('scrollReview.desk.backToClassic')}</span>
                </Link>
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => void load()}
                  disabled={loading}
                >
                  <RotateCcw
                    className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                    aria-hidden='true'
                  />
                  <span>{t('scrollReview.desk.refresh')}</span>
                </Button>
              </div>
            }
          />
        </div>
      </div>

      <main className='mx-auto w-full max-w-7xl flex-1 space-y-5 p-4 sm:p-6 lg:p-8'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div
            role='tablist'
            aria-label={t('scrollReview.desk.title')}
            className='inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 p-1'
          >
            <button
              type='button'
              role='tab'
              aria-selected={effectiveFilter === 'pending'}
              onClick={() => setFilterMode('pending')}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveFilter === 'pending'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t('scrollReview.desk.filterPending', { count: pendingGroups.length })}
            </button>
            <button
              type='button'
              role='tab'
              aria-selected={effectiveFilter === 'all'}
              onClick={() => setFilterMode('all')}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveFilter === 'all'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t('scrollReview.desk.filterAll', { count: allGroups.length })}
            </button>
          </div>
        </div>

        {error && (
          <Alert
            tone='danger'
            action={
              <Button variant='secondary' size='sm' onClick={() => void load()}>
                {t('scrollReview.inspector.retry')}
              </Button>
            }
          >
            {error}
          </Alert>
        )}

        {loading ? (
          <div className='grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3' aria-busy='true'>
            {[0, 1, 2].map((idx) => (
              <Skeleton key={idx} className='h-52 rounded-xl' />
            ))}
          </div>
        ) : visibleGroups.length === 0 ? (
          <EmptyState
            icon={<BookOpen className='h-6 w-6' aria-hidden='true' />}
            title={
              effectiveFilter === 'pending'
                ? t('scrollReview.desk.emptyPendingTitle')
                : t('scrollReview.desk.emptyAllTitle')
            }
            action={
              effectiveFilter === 'pending' && allGroups.length > 0 ? (
                <Button variant='primary' size='sm' onClick={() => setFilterMode('all')}>
                  {t('scrollReview.desk.emptyPendingAction')}
                </Button>
              ) : (
                <Link
                  to={buildEditorDeskUrl(workspaceId, seriesId)}
                  className='inline-flex items-center gap-1.5 rounded-full bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C]'
                >
                  {t('scrollReview.desk.emptyAllAction')}
                </Link>
              )
            }
          />
        ) : (
          <div className='grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3'>
            {visibleGroups.map((group) => {
              const waitDuration = formatWaitDuration(
                group.oldestSubmittedAt,
                lang === 'en' ? 'en' : 'vi',
              );
              const targetUrl = buildChapterScrollReviewUrl(workspaceId, seriesId, group.chapterId);

              return (
                <Card
                  key={group.chapterId}
                  tone={group.pendingCount > 0 ? 'warning' : 'neutral'}
                  className='flex h-full flex-col justify-between transition-shadow hover:shadow-md'
                >
                  <div>
                    <CardHeader
                      icon={<Layers className='h-4 w-4' aria-hidden='true' />}
                      title={t('scriptReview.header.title', { number: group.chapterNumber })}
                      subtitle={group.chapterTitle || undefined}
                      actions={
                        <div className='flex items-center gap-1.5'>
                          {group.chapterStatus && (
                            <StatusBadge kind='chapter' status={group.chapterStatus} />
                          )}
                          {group.pendingCount > 0 && <CountChip>{group.pendingCount}</CountChip>}
                        </div>
                      }
                    />
                    <CardBody className='space-y-3'>
                      {group.stageCounts.length > 0 ? (
                        <div className='flex flex-wrap gap-1.5'>
                          {group.stageCounts.map((stg) => (
                            <span
                              key={stg.stageId}
                              className='inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900'
                            >
                              <span>{stg.stageName}</span>
                              <span className='font-mono'>{stg.count}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className='text-xs text-stone-500'>{t('scrollReview.desk.noPending')}</p>
                      )}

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
                              {group.oldestPageNumber != null
                                ? t('scrollReview.desk.oldestMeta', {
                                    stage: group.oldestStageName ?? '',
                                    page: group.oldestPageNumber,
                                  })
                                : t('scrollReview.desk.oldestMetaChapter', {
                                    stage: group.oldestStageName ?? '',
                                  })}
                              {group.oldestSubmittedAt
                                ? ` · ${dateFormatter.format(new Date(group.oldestSubmittedAt))}`
                                : ''}
                            </p>
                          </div>
                        </div>
                      )}
                    </CardBody>
                  </div>

                  <div className='flex items-center justify-between border-t border-stone-100 px-4 py-3'>
                    <span className='text-xs font-medium text-stone-600'>
                      {group.pendingCount > 0
                        ? t('scrollReview.desk.pendingPages', { count: group.pendingCount })
                        : t('scrollReview.desk.noPending')}
                    </span>
                    <Link
                      to={targetUrl}
                      data-testid={`open-scroll-chapter-${group.chapterId}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.98] ${
                        group.pendingCount > 0
                          ? 'bg-[#EA580C] text-white hover:bg-[#C2410C]'
                          : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <span>{t('scrollReview.desk.openChapter')}</span>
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
