import React, { useEffect } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Card, CardBody, CardHeader } from '@/shared/ui';
import { useChapterPagesLoader } from '@/shared/features/series-reader/useChapterPagesLoader';

export interface HandoffPagesStripProps {
  chapterId: string;
  onOpenPage?: (pageId: string) => void;
}

/** Danh sách trang của chương kèm ảnh thu nhỏ (bản vẽ mới nhất) ở màn Kiểm duyệt & Bàn giao. */
export const HandoffPagesStrip: React.FC<HandoffPagesStripProps> = ({ chapterId, onOpenPage }) => {
  const { t } = useTranslation('production');
  const { chapterDataMap, loadChapter } = useChapterPagesLoader();

  useEffect(() => {
    void loadChapter(chapterId);
  }, [chapterId, loadChapter]);

  const data = chapterDataMap[chapterId];
  const loading = !data || data.status === 'idle' || data.status === 'loading';
  const pages = data?.pages ?? [];
  const missing = pages.filter((p) => !p.imageUrl).length;

  return (
    <Card data-testid='handoff-pages-strip'>
      <CardHeader
        title={t('producer.exportView.pagesTitle', { count: pages.length })}
        subtitle={
          !loading && missing > 0
            ? t('producer.exportView.pagesMissingArt', { count: missing })
            : undefined
        }
      />
      <CardBody>
        {loading ? (
          <div className='flex items-center gap-2 text-xs text-studio-ink-subtle'>
            <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
            <span>{t('producer.exportView.pagesLoading')}</span>
          </div>
        ) : data?.status === 'error' ? (
          <p className='text-xs text-rose-700'>{data.error}</p>
        ) : pages.length === 0 ? (
          <p className='text-xs text-studio-ink-subtle'>{t('producer.exportView.pagesEmpty')}</p>
        ) : (
          <ol className='flex gap-3 overflow-x-auto pb-1'>
            {pages.map(({ page, imageUrl, currentStageName }) => (
              <li key={page.id} className='w-24 shrink-0'>
                <button
                  type='button'
                  onClick={() => onOpenPage?.(page.id)}
                  disabled={!onOpenPage}
                  aria-label={t('producer.exportView.pageOpenAria', { number: page.pageNumber })}
                  className='block w-full overflow-hidden rounded-md border border-studio-line-soft bg-studio-paper-warm enabled:cursor-pointer enabled:hover:border-stone-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent'
                  style={{ aspectRatio: `${page.widthPx || 1200} / ${page.heightPx || 1800}` }}
                >
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt=''
                      width={page.widthPx || 1200}
                      height={page.heightPx || 1800}
                      loading='lazy'
                      className='h-full w-full object-cover'
                    />
                  ) : (
                    <span className='flex h-full w-full items-center justify-center text-studio-ink-faint'>
                      <ImageOff className='h-4 w-4' aria-hidden='true' />
                    </span>
                  )}
                </button>
                <div className='mt-1 text-xs font-semibold text-studio-ink'>
                  {t('producer.exportView.pageLabel', { number: page.pageNumber })}
                </div>
                {currentStageName && (
                  <div className='truncate text-xs text-studio-ink-subtle'>{currentStageName}</div>
                )}
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
};
