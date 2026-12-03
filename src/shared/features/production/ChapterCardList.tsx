import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useEffect, useRef } from 'react';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProgressDto } from '@/services/series.service';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { resolveChapterPhase, computePhaseProgress } from './chapterPhaseUtils';

export interface ChapterCardListProps {
  activeChapters: ChapterDto[];
  publishedChapters: ChapterDto[];
  selectedChapter: ChapterDto | null;
  seriesProgressChapters?: ChapterProgressDto[];
  /** false khi chưa có số tiến độ (vd 403 với Editor): ẩn thanh tiến độ thay vì hiện 0%. */
  showProgress?: boolean;
  countsByChapter: Record<string, number>;
  onSelectChapter: (chapter: ChapterDto) => void;
  onSelectPublishedChapter: (chapterId: string) => void;
  /** Nhãn số việc của người xem trên thẻ; mặc định "Chờ bạn N". */
  formatPendingLabel?: (count: number) => string;
  /** Dòng phụ dưới thanh giai đoạn (ví dụ công đoạn hiện tại). */
  renderCardDetail?: (chapter: ChapterDto) => React.ReactNode;
}

export const ChapterCardList: React.FC<ChapterCardListProps> = ({
  activeChapters,
  publishedChapters,
  selectedChapter,
  seriesProgressChapters = [],
  showProgress = true,
  countsByChapter,
  onSelectChapter,
  onSelectPublishedChapter,
  formatPendingLabel,
  renderCardDetail,
}) => {
  const { t, lang } = useTranslation();
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Chỉ chuyển focus khi chương thật sự đổi: việc đổi có thể chờ hộp thoại giữ nháp hoặc bị huỷ
  const focusOnSelectRef = useRef(false);
  const selectedIndex = activeChapters.findIndex((c) => c.id === selectedChapter?.id);
  useEffect(() => {
    if (!focusOnSelectRef.current || selectedIndex < 0) return;
    focusOnSelectRef.current = false;
    radioRefs.current[selectedIndex]?.focus();
  }, [selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (activeChapters.length <= 1) return;
    let nextIndex = index;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextIndex = (index + 1) % activeChapters.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      nextIndex = (index - 1 + activeChapters.length) % activeChapters.length;
    }

    if (nextIndex !== index) {
      const nextChapter = activeChapters[nextIndex];
      if (nextChapter) {
        focusOnSelectRef.current = true;
        onSelectChapter(nextChapter);
      }
    }
  };

  const isCurrentChapterPublished =
    selectedChapter && resolveChapterPhase(selectedChapter.status) === 'published';

  return (
    <div
      role='radiogroup'
      aria-label={t('production.chapterCards.selectChapterAria', 'Chọn chương')}
      className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3'
    >
      {activeChapters.map((ch, idx) => {
        const isSelected = ch.id === selectedChapter?.id;
        const phase = resolveChapterPhase(ch.status);
        const progressItem = seriesProgressChapters.find((p) => p.chapterId === ch.id);
        const phaseBarValues = computePhaseProgress(phase, progressItem);
        const pendingCount = countsByChapter[ch.id] || 0;
        const defaultTitle = t(
          'production.chapterCards.defaultChapterTitle',
          { number: ch.chapterNumber },
          `Chương ${ch.chapterNumber}`,
        );
        const pageCountText = t(
          'production.chapterCards.pageCount',
          { count: ch.pagesCount || 0 },
          `${ch.pagesCount || 0} trang`,
        );
        const formattedDate = ch.targetReleaseDate
          ? formatWorkDeadline(ch.targetReleaseDate, lang)
          : '';

        return (
          <button
            key={ch.id}
            ref={(el) => {
              radioRefs.current[idx] = el;
            }}
            type='button'
            role='radio'
            aria-checked={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelectChapter(ch)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5',
              isSelected
                ? 'border-orange-500 bg-studio-accent-soft/50 dark:bg-orange-950/30 shadow-xs ring-1 ring-orange-400/50'
                : 'border-studio-line-soft/90 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 hover:border-studio-line dark:hover:border-stone-700 hover:bg-studio-paper-warm/50 dark:hover:bg-stone-800/50',
            )}
          >
            <div className='flex items-center justify-between gap-1'>
              <span
                className='font-bold text-xs text-studio-ink dark:text-stone-100 truncate'
                title={ch.title || ''}
              >
                {t('production.chapterShort', 'Ch.')}
                {ch.chapterNumber} · {ch.title || defaultTitle}
              </span>
              <PhasePill chapterStatus={ch.status} variant='short' />
            </div>

            {showProgress && (
              <div>
                <PhaseBar phases={phaseBarValues} />
              </div>
            )}

            {renderCardDetail?.(ch)}

            <div className='flex items-center justify-between text-xs text-studio-ink-subtle dark:text-stone-400'>
              <span>
                {pendingCount > 0 ? (
                  <strong className='text-amber-600 dark:text-amber-400 font-bold'>
                    {formatPendingLabel
                      ? formatPendingLabel(pendingCount)
                      : t(
                          'production.chapterCards.waitingCount',
                          { count: pendingCount },
                          `Chờ bạn ${pendingCount}`,
                        )}
                  </strong>
                ) : (
                  pageCountText
                )}
              </span>
              <span>
                {formattedDate
                  ? t(
                      'production.chapterCards.dueDate',
                      { date: formattedDate },
                      `Hạn ${formattedDate}`,
                    )
                  : '—'}
              </span>
            </div>
          </button>
        );
      })}

      {publishedChapters.length > 0 && (
        <div
          className={cn(
            'p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-all',
            isCurrentChapterPublished
              ? 'border-orange-500 bg-studio-accent-soft/50 dark:bg-orange-950/30 shadow-xs ring-1 ring-orange-400/50'
              : 'border-studio-line-soft/90 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900',
          )}
        >
          <div className='flex items-center justify-between'>
            <span className='font-bold text-xs text-studio-ink dark:text-stone-100'>
              {t('production.chapterCards.published', 'Đã phát hành')}
            </span>
            <span className='px-2 py-0.5 text-xs font-semibold rounded-full bg-studio-hover dark:bg-stone-800 text-studio-ink-muted dark:text-stone-300 border border-studio-line-soft dark:border-stone-700'>
              {publishedChapters.length}
            </span>
          </div>

          <div className='mt-1'>
            <select
              aria-label={t(
                'production.chapterCards.selectPublishedAria',
                'Chọn chương đã phát hành',
              )}
              value={isCurrentChapterPublished ? selectedChapter?.id : ''}
              onChange={(e) => onSelectPublishedChapter(e.target.value)}
              className='w-full text-xs bg-studio-paper-warm dark:bg-stone-800 border border-studio-line dark:border-stone-700 rounded-lg p-1.5 font-medium text-studio-ink dark:text-stone-200 focus:outline-hidden focus:ring-1 focus:ring-orange-500'
            >
              <option value='' disabled>
                {t('production.chapterCards.selectPrompt', 'Chọn chương…')}
              </option>
              {publishedChapters.map((ch) => {
                const defaultTitle = t(
                  'production.chapterCards.defaultChapterTitle',
                  { number: ch.chapterNumber },
                  `Chương ${ch.chapterNumber}`,
                );
                return (
                  <option key={ch.id} value={ch.id}>
                    {t('production.chapterShort', 'Ch.')}
                    {ch.chapterNumber} · {ch.title || defaultTitle}
                  </option>
                );
              })}
            </select>
          </div>

          <div className='text-xs text-studio-ink-faint dark:text-stone-500'>
            {t('production.chapterCards.archiveReference', 'Lưu trữ tham khảo')}
          </div>
        </div>
      )}
    </div>
  );
};
