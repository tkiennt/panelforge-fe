import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import {
  MOCK_PAGE_COUNT,
  mockPageImage,
  type LandingChapter,
  type LandingSeries,
} from './landingSeries';

interface SamplePreviewReaderProps {
  series: LandingSeries;
  chapter: LandingChapter;
  /** Chương kế tiếp (đọc thử được hoặc khóa); null khi là chương cuối. */
  nextChapter: LandingChapter | null;
  onOpenChapter: (chapter: LandingChapter) => void;
  onClose: () => void;
}

/** Trình đọc cho truyện mẫu (chưa có BE); truyện thật dùng ChapterReaderModal qua useLandingGate. */
export const SamplePreviewReader: React.FC<SamplePreviewReaderProps> = ({
  series,
  chapter,
  nextChapter,
  onOpenChapter,
  onClose,
}) => {
  const { t } = useTranslation('landingReader');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [chapter.id]);

  const atEnd = page >= MOCK_PAGE_COUNT;
  // Manga đọc phải sang trái: phím mũi tên trái là trang sau.
  const rtl = series.format === 'manga';

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const forward = (e.key === 'ArrowRight') !== rtl;
    setPage((p) => Math.min(MOCK_PAGE_COUNT, Math.max(1, p + (forward ? 1 : -1))));
  };

  return (
    <Modal
      isOpen
      size='lg'
      title={t('reader.sampleTitle', { title: series.title, number: chapter.number })}
      description={t('reader.sampleNote')}
      closeLabel={t('reader.close')}
      onClose={onClose}
      onKeyDown={onKeyDown}
      footer={
        <div className='flex w-full items-center justify-between gap-3'>
          <button
            type='button'
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className='inline-flex min-h-9 items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 text-sm font-semibold text-studio-ink hover:bg-studio-paper-warm disabled:opacity-40'
          >
            <ChevronLeft className='w-4 h-4' aria-hidden='true' />
            {t('reader.prev')}
          </button>
          <span className='font-mono text-xs text-studio-ink-subtle'>
            {t('reader.page', { current: page, total: MOCK_PAGE_COUNT })}
          </span>
          {atEnd && nextChapter ? (
            <button
              type='button'
              onClick={() => onOpenChapter(nextChapter)}
              className='inline-flex min-h-9 items-center gap-1 rounded-full bg-studio-accent px-4 text-sm font-semibold text-studio-accent-ink hover:bg-studio-accent-hover'
            >
              {t('reader.nextChapter')}
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </button>
          ) : (
            <button
              type='button'
              onClick={() => setPage((p) => Math.min(MOCK_PAGE_COUNT, p + 1))}
              disabled={atEnd}
              className='inline-flex min-h-9 items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 text-sm font-semibold text-studio-ink hover:bg-studio-paper-warm disabled:opacity-40'
            >
              {t('reader.next')}
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </button>
          )}
        </div>
      }
    >
      <div className='flex justify-center bg-studio-paper p-3'>
        <img
          src={mockPageImage(series, chapter.number, page)}
          alt={t('reader.pageAlt', { page, title: series.title })}
          width={600}
          height={776}
          className='h-auto max-h-[70vh] w-auto max-w-full rounded-sm border border-studio-line-soft bg-studio-paper-pure shadow-sm'
        />
      </div>
    </Modal>
  );
};
