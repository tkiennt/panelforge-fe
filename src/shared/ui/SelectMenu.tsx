import React from 'react';
import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  controlClass,
  itemClass,
  listPopupClass,
  positionerClass,
  useLayerContainer,
} from './floating';

export interface SelectMenuOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectMenuProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  /** Hiện khi `value` không khớp lựa chọn nào. */
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

/**
 * Ô chọn một giá trị có popup tự vẽ, dùng khi `<Select>` gốc của Field không đủ (cần chữ dài, nhãn phụ).
 * Bàn phím theo listbox: mũi tên, Home/End, gõ chữ để nhảy, Enter/Space chọn, Esc đóng.
 */
export function SelectMenu({
  value,
  onChange,
  options,
  placeholder,
  id,
  disabled,
  size = 'md',
  className,
  'aria-label': ariaLabel,
  'data-testid': testId,
}: SelectMenuProps) {
  const [anchorRef, container] = useLayerContainer();
  const selected = options.some((o) => o.value === value) ? value : null;
  return (
    <BaseSelect.Root
      items={options}
      value={selected}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
      disabled={disabled}
      modal={false}
    >
      <BaseSelect.Trigger
        ref={anchorRef}
        id={id}
        aria-label={ariaLabel}
        data-testid={testId}
        className={cn(
          controlClass,
          'cursor-pointer data-popup-open:border-studio-accent',
          size === 'sm' ? 'min-h-8 py-1 text-xs' : 'min-h-9 py-2 text-sm',
          className,
        )}
      >
        <BaseSelect.Value
          placeholder={placeholder}
          // '' là một lựa chọn thật (vd "Mặc định theo chương"), nên chỉ tô chữ gợi ý khi value không khớp mục nào.
          className={cn('min-w-0 flex-1 truncate', selected === null && 'text-studio-ink-faint')}
        />
        <BaseSelect.Icon className='shrink-0 text-studio-ink-subtle'>
          <ChevronDown aria-hidden='true' className='size-4' />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal container={container}>
        <BaseSelect.Positioner
          sideOffset={4}
          collisionPadding={8}
          alignItemWithTrigger={false}
          className={positionerClass}
        >
          <BaseSelect.Popup className={cn(listPopupClass, 'min-w-(--anchor-width)')}>
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value || '__empty__'}
                  value={option.value}
                  disabled={option.disabled}
                  className={itemClass}
                >
                  <span className='min-w-0 flex-1'>
                    <BaseSelect.ItemText className='block truncate'>
                      {option.label}
                    </BaseSelect.ItemText>
                    {option.description && (
                      <span className='block text-xs text-studio-ink-subtle'>
                        {option.description}
                      </span>
                    )}
                  </span>
                  <BaseSelect.ItemIndicator className='shrink-0 text-studio-accent'>
                    <Check aria-hidden='true' className='size-4' />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
