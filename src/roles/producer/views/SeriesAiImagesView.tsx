import React from 'react';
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
import { chapterService } from '@/services/chapter.service';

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

  const chaptersQuery = useQuery({
    queryKey: ['ai-studio', 'chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: !!seriesId && aiOn,
  });
  const chapters = [...(chaptersQuery.data?.items ?? [])].sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );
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

          <AiImageUsagePanel scope='series' seriesId={seriesId} />

          <Card>
            <CardHeader title={t('features.aiStudio.producer.chapters')} />
            <CardBody>
              {chaptersQuery.isLoading ? (
                <Skeleton className='h-24 w-full' />
              ) : chapters.length === 0 ? (
                <p className='text-xs text-studio-ink-muted'>
                  {t('features.aiStudio.editor.noChapters')}
                </p>
              ) : (
                <ul className='divide-y divide-studio-line-soft' data-testid='ai-images-chapters'>
                  {chapters.map((c) => (
                    <li key={c.id} className='flex items-center justify-between gap-3 py-2 text-xs'>
                      <span className='text-studio-ink'>
                        <span className='font-semibold'>
                          {t('features.aiStudio.editor.chapterOption', { num: c.chapterNumber })}
                        </span>
                        {c.title ? ` · ${c.title}` : ''}
                      </span>
                      <span className='text-studio-ink-muted'>
                        {t('features.aiStudio.producer.pagesCount', { count: c.pagesCount })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
};

export default SeriesAiImagesView;
