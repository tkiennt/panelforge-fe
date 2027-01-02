import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Spinner, useEscapeKey, useFocusTrap } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import type { PageDto } from '@/services/page.service';
import { renderLetteredPage } from './letteredPage';
import { isVerticalScroll, pageStepForKey, toReadingDirection } from './readingDirection';

interface ChapterReadingModeProps {
  chapterId: string;
  seriesId: string;
  readingDirection: unknown;
  readerLayout?: unknown;
  pages: PageDto[];
  initialPageId?: string;
  onClose: () => void;
  /** Bấm vào trang khi đang đọc: quay về chế độ duyệt đúng trang đó. */
  onReviewPage: (pageId: string) => void;
}

/** UIQ-11p: Studio roles đọc chương liền mạch như truyện thật theo hướng đọc của series. */
export const ChapterReadingMode: React.FC<ChapterReadingModeProps> = ({
  chapterId,
  seriesId,
  readingDirection,
  readerLayout,
  pages,
  initialPageId,
  onClose,
  onReviewPage,
}) => {
  const { t } = useTranslation('review');
  const direction = toReadingDirection(readingDirection);
  const vertical = isVerticalScroll(readerLayout);
  const ordered = useMemo(() => [...pages].sort((a, b) => a.pageNumber - b.pageNumber), [pages]);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      ordered.findIndex((p) => p.id === initialPageId),
    ),
  );
  // pageId → dataUrl ('' = trang chưa có bản vẽ); chưa có key = đang tải
  const [images, setImages] = useState<Record<string, string>>({});
  const requested = useRef(new Set<string>());
  const dialogRef = useRef<HTMLDivElement>(null);

  const loadPage = useCallback(
    async (page: PageDto) => {
      if (requested.current.has(page.id)) return;
      requested.current.add(page.id);
      let dataUrl = '';
      try {
        dataUrl = await renderLetteredPage(chapterId, seriesId, page.id);
      } finally {
        setImages((prev) => ({ ...prev, [page.id]: dataUrl }));
      }
    },
    [chapterId, seriesId],
  );

  // Dọc: tải lần lượt cả chương; lật trang: tải trang đang xem và trang kế.
  useEffect(() => {
    if (vertical) {
      void (async () => {
        for (const page of ordered) await loadPage(page);
      })();
    } else {
      ordered.slice(index, index + 2).forEach((p) => void loadPage(p));
    }
  }, [vertical, index, ordered, loadPage]);

  useEscapeKey(true, onClose);
  // Giữ khung đọc tối toàn màn hình (Modal có nền giấy và tiêu đề riêng), chỉ thêm bẫy focus.
  useFocusTrap(dialogRef, true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = vertical ? 0 : pageStepForKey(e.key, direction);
      if (step !== 0) setIndex((i) => Math.min(ordered.length - 1, Math.max(0, i + step)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [direction, vertical, ordered.length]);

  const renderPage = (page: PageDto) => {
    const src = images[page.id];
    return (
      <button
        key={page.id}
        type='button'
        onClick={() => onReviewPage(page.id)}
        title={t('readerView.readingModeOpenReview')}
        data-testid={`reading-page-${page.pageNumber}`}
        className='pf-paper-light block w-full max-w-3xl mx-auto bg-studio-paper-pure shadow-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-studio-accent'
      >
        {src === undefined ? (
          <div className='flex aspect-[2/3] items-center justify-center text-studio-ink-faint'>
            <Spinner size='md' tone='current' label={t('readerView.readingModeLoading')} />
          </div>
        ) : src ? (
          <img
            src={src}
            alt={t('readerView.pageIndicator', { current: page.pageNumber, total: ordered.length })}
            className='block w-full'
          />
        ) : (
          <div className='flex aspect-[2/3] items-center justify-center border border-dashed border-studio-line text-sm text-studio-ink-subtle'>
            {t('readerView.readingModeEmptyPage', { page: page.pageNumber })}
          </div>
        )}
      </button>
    );
  };

  const current = ordered[index];
  const canBack = index > 0;
  const canForward = index < ordered.length - 1;
  // Nút bên trái là "trang sau" khi đọc phải sang trái
  const leftStep = direction === 'RightToLeft' ? 1 : -1;

  return (
    <div
      ref={dialogRef}
      className='fixed inset-x-0 inset-y-0 z-50 flex flex-col bg-black/95'
      role='dialog'
      aria-modal='true'
      aria-label={t('readerView.readingModeTitle')}
      data-testid='chapter-reading-mode'
    >
      <div className='flex items-center justify-between gap-3 px-4 py-2 text-studio-paper-pure'>
        <span className='text-xs font-semibold'>
          {t('readerView.readingModeTitle')}
          {!vertical && current
            ? ` · ${t('readerView.pageIndicator', { current: index + 1, total: ordered.length })}`
            : ''}
        </span>
        <button
          type='button'
          onClick={onClose}
          className='inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-studio-paper-pure/10 cursor-pointer'
        >
          <X className='h-4 w-4' aria-hidden='true' />
          {t('readerView.readingModeClose')}
        </button>
      </div>

      {vertical ? (
        <div className='flex-1 overflow-y-auto custom-scrollbar' data-testid='reading-vertical'>
          {ordered.map(renderPage)}
        </div>
      ) : (
        <div className='flex flex-1 items-center justify-center gap-3 overflow-hidden px-3 pb-3'>
          <button
            type='button'
            onClick={() => setIndex((i) => i + leftStep)}
            disabled={leftStep === 1 ? !canForward : !canBack}
            aria-label={
              leftStep === 1 ? t('readerView.readingModeNext') : t('readerView.readingModePrev')
            }
            data-testid='reading-left'
            className='rounded-full p-2 text-studio-paper-pure hover:bg-studio-paper-pure/10 disabled:opacity-30 cursor-pointer'
          >
            <ChevronLeft className='h-6 w-6' aria-hidden='true' />
          </button>
          <div className='h-full max-h-full flex-1 overflow-y-auto custom-scrollbar'>
            {current && renderPage(current)}
          </div>
          <button
            type='button'
            onClick={() => setIndex((i) => i - leftStep)}
            disabled={leftStep === 1 ? !canBack : !canForward}
            aria-label={
              leftStep === 1 ? t('readerView.readingModePrev') : t('readerView.readingModeNext')
            }
            data-testid='reading-right'
            className='rounded-full p-2 text-studio-paper-pure hover:bg-studio-paper-pure/10 disabled:opacity-30 cursor-pointer'
          >
            <ChevronRight className='h-6 w-6' aria-hidden='true' />
          </button>
        </div>
      )}
    </div>
  );
};
