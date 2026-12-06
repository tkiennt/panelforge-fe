import type { BibleDesignQueueItemDto } from '@/services/bible.service';
import { useTranslation } from '@/lib/i18n';
import { FilterChips } from '@/shared/ui/dashboard/FilterChips';

export type BibleOverviewFilter =
  'all' | 'draw' | 'redraw' | 'define' | 'review' | 'canon' | 'chapters';

export function indexBibleDesignQueue(queue: readonly BibleDesignQueueItemDto[]) {
  const byEntry = new Map<string, BibleDesignQueueItemDto[]>();
  for (const item of queue) {
    const items = byEntry.get(item.entryId);
    if (items) items.push(item);
    else byEntry.set(item.entryId, [item]);
  }
  return byEntry;
}

interface BibleOverviewQuickFiltersProps {
  filters: readonly BibleOverviewFilter[];
  value: BibleOverviewFilter;
  count: (filter: BibleOverviewFilter) => number;
  onChange: (filter: BibleOverviewFilter) => void;
}

export function BibleOverviewQuickFilters({
  filters,
  value,
  count,
  onChange,
}: BibleOverviewQuickFiltersProps) {
  const { t } = useTranslation();
  const options = filters.map((filter) => ({
    id: filter,
    label: t(`bible.view.quickFilters.${filter}`),
    count: count(filter),
  }));

  return (
    <FilterChips
      aria-label={t('bible.view.quickFilters.label')}
      value={value}
      options={options}
      onChange={(id) => {
        const filter = filters.find((option) => option === id);
        if (filter) onChange(filter);
      }}
    />
  );
}
