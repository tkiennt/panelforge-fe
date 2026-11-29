import React from 'react';
import { MapPin, Package, User } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { BibleEntryDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Badge } from '@/shared/ui';

export interface ScrollBiblePanelProps {
  entries: BibleEntryDto[];
  pageNumber: number | null;
  loading?: boolean;
}

const normalizeCategoryKey = (category: BibleEntryDto['category']): string => {
  const raw = String(category);
  if (raw === '0') return 'Character';
  if (raw === '1') return 'Location';
  if (raw === '2') return 'Prop';
  return raw;
};

const CategoryIcon: React.FC<{ categoryKey: string }> = ({ categoryKey }) => {
  if (categoryKey === 'Location') {
    return <MapPin className='h-4 w-4 text-stone-500' aria-hidden='true' />;
  }
  if (categoryKey === 'Prop') {
    return <Package className='h-4 w-4 text-stone-500' aria-hidden='true' />;
  }
  return <User className='h-4 w-4 text-stone-500' aria-hidden='true' />;
};

/**
 * Tab 'Series Bible' ở cột phải màn duyệt theo chương (TASK-394 B):
 * Hiển thị nhân vật / bối cảnh / đạo cụ xuất hiện ở trang đang xem
 * (nguồn GET /api/series/{seriesId}/bible/at-chapter/{chapterNumber}, lọc theo kịch bản trang).
 */
export const ScrollBiblePanel: React.FC<ScrollBiblePanelProps> = ({
  entries,
  pageNumber,
  loading = false,
}) => {
  const { t } = useTranslation('review');

  if (loading) {
    return (
      <p className='rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500'>
        {t('scrollReview.bible.loading')}
      </p>
    );
  }

  if (entries.length === 0) {
    return (
      <p
        data-testid='scroll-bible-empty'
        className='rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500'
      >
        {pageNumber != null
          ? t('scrollReview.bible.emptyPage', { number: pageNumber })
          : t('scrollReview.bible.emptyNoPage')}
      </p>
    );
  }

  return (
    <ul data-testid='scroll-bible-list' className='space-y-3'>
      {entries.map((entry) => {
        const categoryKey = normalizeCategoryKey(entry.category);
        const imageUrl =
          entry.effectiveRevision?.conceptImageUrl ||
          entry.effectiveRevision?.referenceImageUrl ||
          entry.referenceImageUrl ||
          null;
        const notes = entry.effectiveRevision?.artistNotes || entry.artistNotes || null;
        const stageName = entry.effectiveRevision?.stageName || null;

        return (
          <li
            key={entry.id}
            data-testid={`scroll-bible-entry-${entry.id}`}
            className='overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs'
          >
            <div className='flex gap-3 p-3'>
              <div className='flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-[#FAF9F5]'>
                {imageUrl ? (
                  <AuthenticatedImage
                    src={imageUrl}
                    alt={entry.name}
                    className='h-full w-full object-cover'
                  />
                ) : (
                  <CategoryIcon categoryKey={categoryKey} />
                )}
              </div>
              <div className='min-w-0 flex-1 space-y-1'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <h3 className='truncate text-sm font-bold text-stone-900'>{entry.name}</h3>
                  <Badge tone='neutral'>
                    {t(`bibleReview.category.${categoryKey}`, categoryKey)}
                  </Badge>
                </div>
                {stageName && <p className='text-xs font-medium text-accent-dark'>{stageName}</p>}
                {entry.description && (
                  <p className='line-clamp-3 text-xs leading-relaxed text-stone-600'>
                    {entry.description}
                  </p>
                )}
                {notes && (
                  <p className='rounded-md bg-[#FAF9F5] px-2 py-1 text-xs text-stone-700'>
                    <strong className='text-stone-900'>
                      {t('scrollReview.bible.artistNotesLabel')}
                    </strong>{' '}
                    {notes}
                  </p>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
