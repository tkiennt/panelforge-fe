import React from 'react';
import { Play } from 'lucide-react';
import type { PublicSeriesDto } from '@/services/catalog.service';
import type { ReadingProgressDto } from '@/services/readerLibrary.service';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';

interface ContinueReadingRowProps {
  history: ReadingProgressDto[];
  seriesById: Map<string, PublicSeriesDto>;
  onContinue: (progress: ReadingProgressDto) => void;
}

const MAX_ITEMS = 4;

/** "Đọc tiếp": dải gọn gàng các chương đang đọc dở (không tạo khoảng trống thừa khi chỉ có 1-2 truyện). */
export const ContinueReadingRow: React.FC<ContinueReadingRowProps> = ({
  history,
  seriesById,
  onContinue,
}) => {
  const { t } = useTranslation();
  const items = [...history]
    .sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt))
    .filter((h) => seriesById.has(h.seriesId))
    .slice(0, MAX_ITEMS);
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby='continue-reading-title'
      className='flex flex-col gap-3 rounded-xl border border-studio-line-soft bg-studio-paper-card p-3.5 shadow-xs sm:flex-row sm:items-center sm:gap-4'
    >
      <h2
        id='continue-reading-title'
        className='shrink-0 font-serif text-base font-bold text-studio-ink sm:border-r sm:border-studio-line-soft sm:pr-4'
      >
        {t('workspace.reader.catalog.continueReading')}
      </h2>
      <ul className='flex min-w-0 flex-1 flex-wrap gap-2.5'>
        {items.map((h) => {
          const series = seriesById.get(h.seriesId)!;
          const total = Math.max(1, h.totalPages);
          const percent = Math.min(100, Math.round((h.lastPageNumber / total) * 100));
          return (
            <li key={h.seriesId} className='min-w-0 flex-1 basis-56 max-w-sm'>
              <button
                type='button'
                onClick={() => onContinue(h)}
                className='group flex w-full items-center gap-2.5 rounded-lg border border-studio-line-soft bg-studio-paper-warm p-2 text-left transition-colors hover:border-studio-accent-border active:translate-y-px focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2 disabled:opacity-45'
              >
                <SeriesCover
                  title={series.title}
                  coverUrl={series.coverUrl}
                  className='w-10 shrink-0'
                />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-xs font-semibold text-studio-ink'>
                    {series.title}
                  </span>
                  <span className='mt-0.5 block text-xs text-studio-ink-muted'>
                    {t('workspace.reader.catalog.continueProgress', {
                      chapter: h.chapterNumber,
                      page: h.lastPageNumber,
                      total,
                    })}
                  </span>
                  <span
                    className='mt-1.5 block h-1 overflow-hidden rounded-full bg-studio-paper'
                    role='progressbar'
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                    aria-label={series.title}
                  >
                    <span
                      className='block h-full rounded-full bg-studio-accent'
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                </span>
                <span className='grid size-7 shrink-0 place-items-center rounded-full bg-studio-accent-soft text-studio-accent-hover transition-colors group-hover:bg-studio-accent group-hover:text-paper-canvas'>
                  <Play className='w-3 h-3' aria-hidden='true' />
                  <span className='sr-only'>{t('workspace.reader.catalog.continueAction')}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
