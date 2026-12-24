import { Button } from '@/shared/ui';

interface FilterTabsProps<T extends string> {
  label: string;
  items: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}

/** Hàng chữ chọn kỳ của danh mục; mục đang chọn có gạch chân cam. */
export function FilterTabs<T extends string>({
  label,
  items,
  value,
  onChange,
}: FilterTabsProps<T>) {
  return (
    <div className='pf-filter-tabs' role='group' aria-label={label}>
      {items.map((item) => (
        <Button
          key={item.id}
          variant='ghost'
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}
