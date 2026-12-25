import type { ReactNode } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { BibleDesignQueueItemDto } from '@/services/bible.service';
import type { BibleCategoryKey } from '@/shared/features/production/bibleCategory';
import { Alert, Button, SearchInput, Select, Tabs } from '@/shared/ui';
import { overviewStatusOrder, type OverviewStatus } from './BibleOverviewStatuses';

export const BIBLE_CATEGORIES = ['char', 'loc', 'prop', 'term', 'style', 'plot'] as const;
export type BibleCategoryFilter = BibleCategoryKey | 'all';

export const readBibleCategory = (value: string | null): BibleCategoryFilter =>
  BIBLE_CATEGORIES.find((key) => key === value) ?? 'all';

export const readBibleStatus = (value: string | null): OverviewStatus | null =>
  overviewStatusOrder.find((status) => status === value) ?? null;

interface BibleOverviewToolbarProps {
  category: BibleCategoryFilter;
  onCategoryChange: (category: BibleCategoryFilter) => void;
  /** Số mục và số mục đang chờ xử lý của từng loại. */
  counts: Record<BibleCategoryKey, { total: number; pending: number }>;
  /** Trạng thái của mọi mục trong series; số trong ô chọn không đổi theo loại hay từ khoá. */
  entryStatuses: ReadonlyMap<string, readonly OverviewStatus[]>;
  status: OverviewStatus | null;
  onStatusChange: (status: OverviewStatus | null) => void;
  search: string;
  onSearchChange: (search: string) => void;
  /** Lọc nhanh theo việc của vai. */
  children?: ReactNode;
}

export function BibleOverviewToolbar({
  category,
  onCategoryChange,
  counts,
  entryStatuses,
  status,
  onStatusChange,
  search,
  onSearchChange,
  children,
}: BibleOverviewToolbarProps) {
  const { t } = useTranslation();
  const statusCounts = new Map<OverviewStatus, number>();
  for (const list of entryStatuses.values()) {
    for (const item of list) statusCounts.set(item, (statusCounts.get(item) ?? 0) + 1);
  }
  const all = Object.values(counts).reduce(
    (sum, item) => ({ total: sum.total + item.total, pending: sum.pending + item.pending }),
    { total: 0, pending: 0 },
  );
  const tab = (id: BibleCategoryFilter, label: string, { total, pending }: typeof all) => ({
    id,
    label: (
      <span className='inline-flex items-center gap-1.5'>
        <span>{`${label} (${total})`}</span>
        {pending > 0 && (
          <span className='text-xs font-normal text-studio-accent-text'>
            · {t('production.producer.bible.pendingBadge', { count: pending })}
          </span>
        )}
      </span>
    ),
  });

  return (
    <div className='space-y-3'>
      <Tabs
        aria-label={t('production.scriptBible.categories')}
        value={category}
        onChange={(id) => onCategoryChange(readBibleCategory(id))}
        items={[
          tab('all', t('bible.view.quickFilters.all'), { ...all, pending: 0 }),
          // Loại chưa có mục nào thì không chiếm chỗ trên thanh.
          ...BIBLE_CATEGORIES.filter((key) => counts[key].total > 0 || key === category).map(
            (key) => tab(key, t(`production.scriptBible.category.${key}`), counts[key]),
          ),
        ]}
      />
      <div className='flex flex-wrap items-center gap-2'>
        <SearchInput
          className='w-full sm:w-72 [&_input]:h-10 [&_input]:rounded-none'
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          onClear={() => onSearchChange('')}
          clearLabel={t('production.seriesBible.clearSearch')}
          placeholder={t('production.seriesBible.searchPlaceholder')}
          aria-label={t('production.seriesBible.searchPlaceholder')}
        />
        <Select
          className='h-10 w-full rounded-none sm:w-52'
          aria-label={t('bible.view.overviewStatuses.filter')}
          data-testid='bible-overview-status'
          value={status ?? ''}
          onChange={(event) => onStatusChange(readBibleStatus(event.target.value))}
        >
          <option value=''>{t('bible.view.overviewStatuses.all')}</option>
          {overviewStatusOrder
            .filter((item) => (statusCounts.get(item) ?? 0) > 0 || item === status)
            .map((item) => (
              <option key={item} value={item}>
                {`${t(`bible.view.overviewStatuses.${item}`)} (${statusCounts.get(item) ?? 0})`}
              </option>
            ))}
        </Select>
        {children}
      </div>
    </div>
  );
}

/** Mục chưa khoá Canon mà có chương đang cần: chặn bắt đầu sản xuất nên báo ngay trên danh sách. */
export function BibleWaitingNotice({
  queue,
  onShow,
}: {
  queue: readonly BibleDesignQueueItemDto[];
  /** Bỏ trống khi danh sách đã lọc đúng các mục này. */
  onShow?: () => void;
}) {
  const { t } = useTranslation();
  const waiting = queue.filter((item) => item.waitingChapterNumbers?.length);
  if (!waiting.length) return null;
  const names = [...new Set(waiting.map((item) => item.name))];
  const chapters = [...new Set(waiting.flatMap((item) => item.waitingChapterNumbers ?? []))].sort(
    (a, b) => a - b,
  );
  return (
    <Alert
      tone='warning'
      data-testid='bible-waiting-notice'
      action={
        onShow && (
          <Button size='sm' onClick={onShow}>
            {t('bible.view.waiting.show')}
          </Button>
        )
      }
    >
      {t('bible.view.waiting.message', {
        count: names.length,
        names: names.length > 3 ? `${names.slice(0, 3).join(', ')}…` : names.join(', '),
        chapters: chapters.join(', '),
      })}
    </Alert>
  );
}
