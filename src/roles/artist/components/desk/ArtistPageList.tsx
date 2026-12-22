import React, { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge, SearchInput, StatusBadge } from '@/shared/ui';
import { Pressable } from '@/shared/ui/Pressable';

export interface ArtistPageListItem {
  id: string;
  pageNumber: number;
  /** Trạng thái ô việc của trang ở công đoạn đang xem; bỏ trống khi trang chưa có ô. */
  status?: string;
  /** Đang có thay đổi chưa lưu. */
  isDirty?: boolean;
  /** Số khung khác kịch bản: đang có / cần có. */
  panelMismatch?: { actual: number; expected: number };
  hasVisionDeviation?: boolean;
}

interface ArtistPageListProps {
  pages: ArtistPageListItem[];
  selectedPageId: string;
  onSelectPage: (pageId: string) => void;
}

const HANDED_IN = new Set(['Submitted', 'UnderReview', 'Approved']);
/** Dưới số này nhìn một lượt là thấy, không cần ô tìm. */
const SEARCH_MIN_PAGES = 13;

/** Danh sách trang của chương: số trang, trạng thái ô việc và cảnh báo của từng trang. */
export const ArtistPageList: React.FC<ArtistPageListProps> = ({
  pages,
  selectedPageId,
  onSelectPage,
}) => {
  const { t } = useTranslation('artist');
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const digits = query.replace(/\D/g, '');
    return digits ? pages.filter((page) => String(page.pageNumber).includes(digits)) : pages;
  }, [pages, query]);
  const handedIn = pages.filter((page) => page.status && HANDED_IN.has(page.status)).length;

  return (
    <div data-testid='canva-drawer-pages' className='flex h-full flex-col overflow-hidden'>
      <div className='shrink-0 space-y-2 px-5 pt-4 pb-3'>
        <div className='flex items-baseline justify-between gap-2 whitespace-nowrap'>
          <h2 className='text-xs font-semibold tracking-wide text-studio-ink-muted uppercase'>
            {t('pageList.title')}
          </h2>
          <span
            className='font-mono text-xs text-studio-ink-subtle'
            data-testid='page-list-handed-in'
          >
            {t('pageList.handedIn', { done: handedIn, total: pages.length })}
          </span>
        </div>
        {pages.length >= SEARCH_MIN_PAGES && (
          <SearchInput
            size='sm'
            inputMode='numeric'
            clearLabel={t('common.actions.clear')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery('')}
            placeholder={t('pageList.searchPlaceholder')}
            aria-label={t('pageList.searchPlaceholder')}
            data-testid='canva-input-search-pages'
          />
        )}
      </div>
      <ul
        data-testid='canva-pages-container'
        className='custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-3'
      >
        {visible.map((page) => {
          const isSelected = page.id === selectedPageId;
          return (
            <li key={page.id}>
              <Pressable
                data-testid={`canva-page-card-${page.pageNumber}`}
                aria-current={isSelected ? 'page' : undefined}
                onClick={() => onSelectPage(page.id)}
                className={cn(
                  'w-full rounded-md border-l-2 px-2 py-2 text-left transition-colors',
                  isSelected
                    ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                    : 'border-transparent text-studio-ink hover:bg-studio-hover',
                )}
              >
                <span className='flex min-h-6 items-center justify-between gap-2'>
                  <span className='font-mono text-xs font-medium'>
                    {t('canvaSidebar.pageLabel', { page: page.pageNumber })}
                  </span>
                  {page.status && (
                    <StatusBadge
                      kind='assignment'
                      status={page.status}
                      size='sm'
                      showIcon={false}
                      data-testid={`page-list-status-${page.pageNumber}`}
                    />
                  )}
                </span>
                {(page.isDirty || page.panelMismatch || page.hasVisionDeviation) && (
                  <span className='mt-1 flex flex-wrap gap-1'>
                    {page.isDirty && (
                      <Badge tone='warning' size='sm'>
                        {t('pageList.unsaved')}
                      </Badge>
                    )}
                    {page.panelMismatch && (
                      <Badge
                        tone='warning'
                        size='sm'
                        data-testid={`panel-mismatch-badge-${page.pageNumber}`}
                      >
                        {t('pageList.panelMismatch', page.panelMismatch)}
                      </Badge>
                    )}
                    {page.hasVisionDeviation && (
                      <Badge
                        tone='warning'
                        size='sm'
                        data-testid={`sidebar-vision-badge-${page.pageNumber}`}
                      >
                        {t('visualConsistency.badgeLabel')}
                      </Badge>
                    )}
                  </span>
                )}
              </Pressable>
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className='px-2 py-6 text-center text-xs text-studio-ink-subtle'>
            {t('pageList.noMatch')}
          </li>
        )}
      </ul>
    </div>
  );
};
