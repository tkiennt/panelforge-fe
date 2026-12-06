import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Settings2, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { buildSeriesPath } from '@/app/routePaths';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@/shared/ui';
import { AiImageUsagePanel } from '@/shared/features/ai-agents/AiImageUsagePanel';
import { seriesService } from '@/services/series.service';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import { AiPageReviewPanel } from '@/roles/producer/components/AiPageReviewPanel';
import { cn } from '@/lib/utils';

/**
 * Q45 / Plan 19 – màn "AI sinh ảnh" của Producer: trạng thái AI của Series, model đang ghim, số liệu dùng ảnh
 * và danh sách chương. Bật/tắt AI vẫn ở Cài đặt Series; Producer không sinh ảnh (Editor sinh, Producer duyệt – BR-06).
 */
export const SeriesAiImagesView: React.FC = () => {
  const { t } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();

  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: !!seriesId,
  });
  const series = seriesQuery.data;
  const aiOn = series?.aiImageLevel != null && series.aiImageLevel !== 'Off';

  const progressQuery = useQuery({
    queryKey: ['ai-progress', seriesId],
    queryFn: () => aiImageDraftsService.getSeriesAiProgress(seriesId),
    enabled: !!seriesId && aiOn,
  });
  const chapters = progressQuery.data ?? [];
  const [pickedChapterId, setPickedChapterId] = useState<string | null>(null);
  // Mặc định mở chương đầu tiên còn trang chờ duyệt
  const reviewChapterId =
    pickedChapterId ??
    chapters.find((c) => c.pagesAwaitingReview > 0)?.chapterId ??
    chapters[0]?.chapterId ??
    null;
  const settingsHref = buildSeriesPath(workspaceId, seriesId, 'settings');

  if (seriesQuery.isLoading) {
    return (
      <div className='flex flex-col gap-4 p-6'>
        <Skeleton className='h-12 w-1/3' />
        <Skeleton className='h-64 w-full' />
      </div>
    );
  }

  const settingsLink = (
    <Link
      to={settingsHref}
      className='inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:underline'
      data-testid='ai-images-settings-link'
    >
      <Settings2 className='h-3.5 w-3.5' aria-hidden='true' />
      {t('features.aiStudio.producer.openSettings')}
    </Link>
  );

  return (
    <div className='flex flex-col gap-4 p-6' data-testid='producer-ai-images'>
      <PageHeader
        icon={<Sparkles className='h-4 w-4 text-violet-600' aria-hidden='true' />}
        eyebrow={series?.title}
        title={t('features.aiStudio.producer.title')}
        description={t('features.aiStudio.producer.description')}
        actions={settingsLink}
      />

      {!aiOn ? (
        <EmptyState
          data-testid='ai-images-off'
          icon={<Sparkles className='h-6 w-6' aria-hidden='true' />}
          title={t('features.aiStudio.producer.offTitle')}
          description={t('features.aiStudio.producer.offDescription')}
          action={settingsLink}
        />
      ) : (
        <>
          <Card>
            <CardBody className='flex flex-wrap items-center gap-x-6 gap-y-2'>
              <span className='flex items-center gap-2 text-xs text-studio-ink-muted'>
                {t('features.aiStudio.producer.status')}
                <Badge tone='ai' size='sm' data-testid='ai-images-status'>
                  {series?.aiImageLevel === 'SuggestOnly'
                    ? t('features.aiStudio.switch.legacySuggestShort')
                    : t('features.aiStudio.switch.on')}
                </Badge>
              </span>
              <span className='text-xs text-studio-ink-muted'>
                {t('features.aiStudio.producer.model')}{' '}
                <strong className='font-mono text-studio-ink'>
                  {series?.aiImageModel ?? t('features.aiStudio.producer.modelUnpinned')}
                </strong>
              </span>
            </CardBody>
          </Card>

          <Alert tone='info' title={t('features.aiStudio.producer.flowTitle')}>
            {t('features.aiStudio.producer.flowBody')}
          </Alert>

          <Card>
            <CardHeader
              title={t('features.aiStudio.producer.chapters')}
              subtitle={t('features.aiStudio.producer.chaptersHint')}
            />
            <CardBody>
              {progressQuery.isLoading ? (
                <Skeleton className='h-24 w-full' />
              ) : chapters.length === 0 ? (
                <p className='text-xs text-studio-ink-muted'>
                  {t('features.aiStudio.editor.noChapters')}
                </p>
              ) : (
                <table className='w-full text-left text-xs' data-testid='ai-images-chapters'>
                  <thead className='text-studio-ink-muted'>
                    <tr>
                      <th className='py-1.5 font-semibold'>
                        {t('features.aiStudio.producer.colChapter')}
                      </th>
                      <th className='py-1.5 font-semibold'>
                        {t('features.aiStudio.producer.colPanels')}
                      </th>
                      <th className='py-1.5 font-semibold'>
                        {t('features.aiStudio.producer.colAwaiting')}
                      </th>
                      <th className='py-1.5 font-semibold'>
                        {t('features.aiStudio.producer.colReturned')}
                      </th>
                      <th className='py-1.5 font-semibold'>
                        {t('features.aiStudio.producer.colApproved')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft'>
                    {chapters.map((c) => (
                      <tr
                        key={c.chapterId}
                        className={cn(
                          c.chapterId === reviewChapterId && 'bg-violet-50 dark:bg-violet-950/40',
                        )}
                      >
                        <td className='py-2'>
                          <button
                            type='button'
                            onClick={() => setPickedChapterId(c.chapterId)}
                            aria-pressed={c.chapterId === reviewChapterId}
                            className='text-left font-semibold text-studio-ink hover:underline'
                            data-testid={`ai-progress-chapter-${c.chapterId}`}
                          >
                            {t('features.aiStudio.editor.chapterOption', { num: c.chapterNumber })}
                            {c.title ? ` · ${c.title}` : ''}
                          </button>
                          {c.submissionState && c.submissionState !== 'Editing' && (
                            <Badge
                              tone={c.submissionState === 'Returned' ? 'danger' : 'warning'}
                              size='sm'
                              className='ml-2'
                            >
                              {t(`features.aiStudio.submission.state.${c.submissionState}`)}
                            </Badge>
                          )}
                        </td>
                        <td className='py-2 text-studio-ink'>
                          {c.panelsChosen}/{c.panelsTotal}
                        </td>
                        <td className='py-2 text-amber-700 dark:text-amber-300'>
                          {c.pagesAwaitingReview}
                        </td>
                        <td className='py-2 text-rose-700 dark:text-rose-300'>
                          {c.pagesChangesRequested}
                        </td>
                        <td className='py-2 text-emerald-700 dark:text-emerald-300'>
                          {c.pagesApproved}/{c.pagesTotal}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>

          {reviewChapterId && (
            <Card>
              <CardHeader title={t('features.aiStudio.review.title')} />
              <CardBody>
                <AiPageReviewPanel
                  key={reviewChapterId}
                  seriesId={seriesId}
                  chapterId={reviewChapterId}
                />
              </CardBody>
            </Card>
          )}

          <AiImageUsagePanel scope='series' seriesId={seriesId} />
        </>
      )}
    </div>
  );
};

export default SeriesAiImagesView;
