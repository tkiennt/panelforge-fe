import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useEffect, useRef } from 'react';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProgressDto } from '@/services/series.service';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { CountChip } from '@/shared/ui/CountChip';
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
      className='flex gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory md:grid md:grid-cols-3 lg:grid-cols-4 md:gap-3 md:overflow-visible md:pb-0'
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
              'flex cursor-pointer flex-col justify-between gap-2.5 border border-t-4 bg-studio-paper-pure px-4 pb-3 pt-2.5 text-left transition-colors motion-reduce:transition-none max-md:w-60 max-md:shrink-0 max-md:snap-start',
              isSelected
                ? 'border-studio-ink border-t-studio-accent'
                : 'border-studio-line-soft hover:border-studio-ink',
            )}
          >
            <div className='flex items-center justify-between gap-1'>
              <span className='font-bold text-xs text-studio-ink truncate' title={ch.title || ''}>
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

            <div className='flex items-center justify-between text-xs text-studio-ink-subtle'>
              <span>
                {pendingCount > 0 ? (
                  <strong className='font-bold text-studio-accent-text'>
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
                  : null}
              </span>
            </div>
          </button>
        );
      })}

      {publishedChapters.length > 0 && (
        <div
          className={cn(
            'flex flex-col justify-between gap-2.5 border border-t-4 bg-studio-paper-pure px-4 pb-3 pt-2.5 max-md:w-60 max-md:shrink-0 max-md:snap-start',
            isCurrentChapterPublished
              ? 'border-studio-ink border-t-studio-accent'
              : 'border-studio-line-soft',
          )}
        >
          <div className='flex items-center justify-between'>
            <span className='font-bold text-xs text-studio-ink'>
              {t('production.chapterCards.published', 'Đã phát hành')}
            </span>
            <CountChip>{publishedChapters.length}</CountChip>
          </div>

          <div className='mt-1'>
            <select
              aria-label={t(
                'production.chapterCards.selectPublishedAria',
                'Chọn chương đã phát hành',
              )}
              value={isCurrentChapterPublished ? selectedChapter?.id : ''}
              onChange={(e) => onSelectPublishedChapter(e.target.value)}
              className='w-full text-xs bg-studio-paper-pure border border-studio-line p-1.5 font-medium text-studio-ink focus:outline-hidden focus:ring-1 focus:ring-studio-accent'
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

          <div className='text-xs text-studio-ink-subtle'>
            {t('production.chapterCards.archiveReference', 'Lưu trữ tham khảo')}
          </div>
        </div>
      )}
    </div>
  );
};
