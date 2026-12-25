import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { getStatusTone } from '@/shared/lib/statusTone';
import { SearchInput } from '@/shared/ui';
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
  const strip = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = strip.current;
    if (!list) return;
    const reveal = () => {
      const selected = list.querySelector<HTMLElement>('[aria-current="page"]');
      if (!selected || list.scrollWidth <= list.clientWidth) return;
      const item = selected.getBoundingClientRect();
      const frame = list.getBoundingClientRect();
      if (item.left < frame.left || item.right > frame.right)
        list.scrollLeft += item.left - frame.left - (frame.width - item.width) / 2;
    };
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [selectedPageId, query]);
  const visible = useMemo(() => {
    const digits = query.replace(/\D/g, '');
    return digits ? pages.filter((page) => String(page.pageNumber).includes(digits)) : pages;
  }, [pages, query]);
  const handedIn = pages.filter((page) => page.status && HANDED_IN.has(page.status)).length;

  return (
    <nav
      aria-label={t('pageList.title')}
      data-testid='canva-drawer-pages'
      className='flex lg:h-full lg:w-[190px] shrink-0 flex-col overflow-hidden border-b lg:border-r border-studio-line-soft bg-studio-paper-pure'
    >
      <div className='shrink-0 lg:space-y-2 px-3 lg:py-3'>
        <div className='hidden lg:flex items-baseline justify-between gap-2 whitespace-nowrap'>
          <h2 className='text-xs font-semibold text-studio-ink'>
            {pages.length ? t('pageList.titleCount', { count: pages.length }) : t('pageList.title')}
          </h2>
          {handedIn > 0 && (
            <span
              className='font-mono text-xs text-studio-ink-subtle'
              data-testid='page-list-handed-in'
            >
              {t('pageList.handedIn', { done: handedIn, total: pages.length })}
            </span>
          )}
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
        ref={strip}
        data-testid='canva-pages-container'
        className='custom-scrollbar flex overflow-x-auto lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:divide-y lg:divide-studio-line-soft'
      >
        {visible.map((page) => {
          const isSelected = page.id === selectedPageId;
          return (
            <li key={page.id} className='shrink-0 max-lg:min-w-32'>
              <Pressable
                data-testid={`canva-page-card-${page.pageNumber}`}
                aria-current={isSelected ? 'page' : undefined}
                onClick={() => onSelectPage(page.id)}
                className={cn(
                  'focus-ring flex w-full items-center gap-2.5 border-l-4 px-3 py-2 text-left text-xs transition-colors',
                  isSelected
                    ? 'border-studio-accent text-studio-ink bg-studio-hover'
                    : 'border-transparent bg-studio-paper-pure text-studio-ink hover:bg-studio-hover',
                )}
              >
                <PageLayoutThumb panels={[]} {...page.thumb} />
                <span className='flex min-w-0 flex-1 flex-col items-start gap-1'>
                  <span className='font-medium'>
                    {t('canvaSidebar.pageLabel', { page: page.pageNumber })}
                  </span>
                  {page.status && (
                    <span
                      className='flex items-center gap-1.5 text-studio-ink-muted'
                      data-testid={`page-list-status-${page.pageNumber}`}
                    >
                      <span
                        aria-hidden='true'
                        className={cn(
                          'size-2 shrink-0',
                          page.status === 'Approved'
                            ? 'bg-studio-ink'
                            : page.status === 'ReworkRequired'
                              ? 'bg-studio-danger'
                              : ['Assigned', 'InProgress'].includes(page.status)
                                ? 'bg-studio-accent'
                                : 'bg-studio-ink-subtle',
                        )}
                      />
                      {t(`common.${getStatusTone('assignment', page.status).labelKey}`)}
                    </span>
                  )}
                  {(page.isDirty || page.panelMismatch || page.hasVisionDeviation) && (
                    <span className='flex flex-wrap gap-1'>
                      {page.isDirty && (
                        <span className='text-studio-ink-muted'>{t('pageList.unsaved')}</span>
                      )}
                      {page.panelMismatch && (
                        <span
                          className='text-studio-ink-muted'
                          data-testid={`panel-mismatch-badge-${page.pageNumber}`}
                        >
                          {t('pageList.panelMismatch', page.panelMismatch)}
                        </span>
                      )}
                      {page.hasVisionDeviation && (
                        <span
                          className='text-studio-ink-muted'
                          data-testid={`sidebar-vision-badge-${page.pageNumber}`}
                        >
                          {t('visualConsistency.badgeLabel')}
                        </span>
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
