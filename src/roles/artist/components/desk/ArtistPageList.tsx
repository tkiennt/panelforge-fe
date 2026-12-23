import React, { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge, SearchInput, StatusBadge } from '@/shared/ui';
import { Pressable } from '@/shared/ui/Pressable';
import { PageLayoutThumb, type PageLayoutThumbProps } from '@/shared/components/PageLayoutThumb';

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
  thumb?: Omit<PageLayoutThumbProps, 'className'>;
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
    <nav
      aria-label={t('pageList.title')}
      data-testid='canva-drawer-pages'
      className='flex h-full w-[200px] shrink-0 flex-col overflow-hidden border-r border-studio-line-soft bg-studio-paper-pure'
    >
      <div className='shrink-0 space-y-2 px-4 pt-3 pb-3'>
        <div className='flex items-baseline justify-between gap-2 whitespace-nowrap'>
          <h2 className='text-xs font-semibold text-studio-ink'>
            {t('pageList.titleCount', { count: pages.length })}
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
        className='custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3'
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
                  'flex w-full items-start gap-2.5 rounded-lg border p-2 text-left text-xs transition-colors',
                  isSelected
                    ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                    : 'border-studio-line-card bg-studio-paper-pure text-studio-ink hover:bg-studio-hover',
                )}
              >
                <PageLayoutThumb panels={[]} {...page.thumb} />
                <span className='flex min-w-0 flex-1 flex-col items-start gap-1'>
                  <span className='font-medium'>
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
                  {(page.isDirty || page.panelMismatch || page.hasVisionDeviation) && (
                    <span className='flex flex-wrap gap-1'>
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
                </span>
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
    </nav>
  );
};
