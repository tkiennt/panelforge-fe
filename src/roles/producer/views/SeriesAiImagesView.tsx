import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Settings2, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { buildChapterProductionUrl, buildSeriesPath } from '@/app/routePaths';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@/shared/ui';
import { seriesService } from '@/services/series.service';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import { AiPageReviewPanel } from '@/roles/producer/components/AiPageReviewPanel';

/**
 * Q45 / Plan 19 – màn "AI sinh ảnh" của Producer: danh sách chương và hàng duyệt trang. Hạn mức & chi phí xem ở
 * Cài đặt Series. Bật/tắt AI vẫn ở Cài đặt Series; Producer không sinh ảnh (Editor sinh, Producer duyệt – BR-06).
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
  const reviewChapter = chapters.find((c) => c.chapterId === reviewChapterId);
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
      className='inline-flex items-center gap-1.5 text-xs font-semibold text-studio-accent-text hover:underline'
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
        actions={
          <div className='flex flex-wrap items-center gap-3'>
            {aiOn && (
              <div className='flex items-center gap-2'>
                <Badge tone='ai' size='sm' data-testid='ai-images-status'>
                  {series?.aiImageLevel === 'SuggestOnly'
                    ? t('features.aiStudio.switch.legacySuggestShort')
                    : t('features.aiStudio.switch.on')}
                </Badge>
                {series?.aiImageModel && (
                  <span className='text-xs font-mono text-studio-ink-muted'>
                    {series.aiImageModel}
                  </span>
                )}
              </div>
            )}
            {settingsLink}
          </div>
        }
      />

      {aiOn && series?.aiImageDisabledByAdmin && (
        <p
          role='status'
          data-testid='ai-images-admin-off'
          className='rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900'
        >
          {t('features.aiStudio.switch.adminOff')}
        </p>
      )}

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
                <DataTable
                  density='compact'
                  data-testid='ai-images-chapters'
                  className='[&_td]:align-middle'
                >
                  <thead className='text-studio-ink-muted'>
                    <tr>
                      <th>{t('features.aiStudio.producer.colChapter')}</th>
                      <th>{t('features.aiStudio.producer.colScript')}</th>
                      <th>{t('features.aiStudio.producer.colPanels')}</th>
                      <th>{t('features.aiStudio.producer.colAwaiting')}</th>
                      <th>{t('features.aiStudio.producer.colReturned')}</th>
                      <th>{t('features.aiStudio.producer.colApproved')}</th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-studio-line-soft'>
                    {chapters.map((c) => (
                      <tr
                        key={c.chapterId}
                        aria-current={c.chapterId === reviewChapterId ? 'true' : undefined}
                        onClick={() => setPickedChapterId(c.chapterId)}
                        className='cursor-pointer aria-[current=true]:bg-studio-accent-soft'
                      >
                        <td>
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
                        <td>
                          <div className='flex flex-wrap items-center gap-2'>
                            <span className='text-xs text-studio-ink-muted'>
                              {t(`features.aiStudio.script.status.${c.scriptStatus ?? 'Draft'}`)}
                            </span>
                            {c.status === 'PreProduction' && (
                              <Link
                                to={buildChapterProductionUrl(workspaceId, seriesId, {
                                  chapterId: c.chapterId,
                                  tab: 'pre',
                                })}
                                onClick={(e) => e.stopPropagation()}
                                className='text-xs font-semibold text-studio-accent-text hover:underline'
                                data-testid={`ai-progress-start-production-${c.chapterId}`}
                              >
                                {t('features.aiStudio.producer.startProduction')}
                              </Link>
                            )}
                          </div>
                        </td>
                        <td className='font-mono'>
                          {c.panelsChosen}/{c.panelsTotal}
                        </td>
                        <td className='font-mono text-amber-700 dark:text-amber-300'>
                          {c.pagesAwaitingReview}
                        </td>
                        <td className='font-mono text-rose-700 dark:text-rose-300'>
                          {c.pagesChangesRequested}
                        </td>
                        <td className='font-mono text-emerald-700 dark:text-emerald-300'>
                          {c.pagesApproved}/{c.pagesTotal}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </CardBody>
          </Card>

          {reviewChapterId && (
            <Card>
              <CardHeader
                title={t('features.aiStudio.review.titleChapter', {
                  num: reviewChapter?.chapterNumber ?? '',
                })}
              />
              <CardBody>
                <AiPageReviewPanel
                  key={reviewChapterId}
                  seriesId={seriesId}
                  chapterId={reviewChapterId}
                  chapterStarted={reviewChapter ? reviewChapter.status !== 'PreProduction' : true}
                />
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default SeriesAiImagesView;
