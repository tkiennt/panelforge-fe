import React, { forwardRef, useMemo } from 'react';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  controlClass,
  itemClass,
  listPopupClass,
  positionerClass,
  skipComposingEnter,
  useLayerContainer,
} from './floating';

export interface ComboboxOption {
  value: string;
  label: string;
  /** Dòng phụ dưới nhãn (vai trò, email…); cũng được tìm theo. */
  description?: string;
  disabled?: boolean;
}

export interface ComboboxProps {
  value: string;
  /** `''` khi người dùng xoá lựa chọn. */
  onChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  /** Chữ khi không mục nào khớp; mặc định lấy từ i18n. */
  emptyLabel?: string;
  /** Gắn vào ô nhập, để `<label htmlFor>` trỏ tới. */
  id?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

// Bỏ dấu để gõ "mai anh" vẫn ra "Mái Anh".
const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Ô chọn một giá trị có ô gõ để lọc; mũi tên đi qua mục, Enter chọn, Esc đóng. */
export const Combobox = forwardRef<HTMLInputElement, ComboboxProps>(function Combobox(
  {
    value,
    onChange,
    options,
    placeholder,
    emptyLabel,
    id,
    disabled,
    size = 'md',
    className,
    'aria-label': ariaLabel,
    'data-testid': testId,
  },
  ref,
) {
  const { t } = useTranslation();
  const [anchorRef, container] = useLayerContainer();
  const items = useMemo(
    () =>
      BaseCombobox.createItems(options, {
        getValue: (o) => o.value,
        getLabel: (o) => o.label,
      }),
    [options],
  );
  const selected = options.some((o) => o.value === value) ? value : null;

  return (
    <BaseCombobox.Root
      items={items}
      value={selected}
      onValueChange={(next) => onChange((next as string | null) ?? '')}
      filter={(option: ComboboxOption, query) =>
        fold(`${option.label} ${option.description ?? ''}`).includes(fold(query.trim()))
      }
      disabled={disabled}
    >
      <BaseCombobox.InputGroup
        ref={anchorRef}
        className={cn(
          controlClass,
          'pr-1 focus-within:border-studio-accent focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-studio-focus-ring',
          size === 'sm' ? 'min-h-8 text-xs' : 'min-h-9 text-sm',
          className,
        )}
      >
        <BaseCombobox.Input
          ref={ref}
          id={id}
          aria-label={ariaLabel}
          data-testid={testId}
          placeholder={placeholder}
          onKeyDown={skipComposingEnter}
          className='h-full min-w-0 flex-1 bg-transparent py-1 outline-hidden placeholder:text-studio-ink-faint disabled:cursor-not-allowed'
        />
        <BaseCombobox.Clear
          aria-label={t('common.combobox.clear')}
          className='flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-studio-ink-subtle hover:text-studio-ink focus-ring'
        >
          <X aria-hidden='true' className='size-4' />
        </BaseCombobox.Clear>
        <BaseCombobox.Trigger
          aria-label={t('common.combobox.toggle')}
          className='flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-studio-ink-subtle focus-ring data-disabled:cursor-not-allowed'
        >
          <ChevronDown aria-hidden='true' className='size-4' />
        </BaseCombobox.Trigger>
      </BaseCombobox.InputGroup>
      <BaseCombobox.Portal container={container}>
        <BaseCombobox.Positioner sideOffset={4} collisionPadding={8} className={positionerClass}>
          <BaseCombobox.Popup className={cn(listPopupClass, 'w-(--anchor-width) min-w-48')}>
            <BaseCombobox.Empty className='px-2.5 py-2 text-xs text-studio-ink-subtle empty:hidden'>
              {emptyLabel ?? t('common.combobox.noMatch')}
            </BaseCombobox.Empty>
            <BaseCombobox.List>
              {(option: ComboboxOption) => (
                <BaseCombobox.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={itemClass}
                >
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate'>{option.label}</span>
                    {option.description && (
                      <span className='block truncate text-xs text-studio-ink-subtle'>
                        {option.description}
                      </span>
                    )}
                  </span>
                  <BaseCombobox.ItemIndicator className='shrink-0 text-studio-accent'>
                    <Check aria-hidden='true' className='size-4' />
                  </BaseCombobox.ItemIndicator>
                </BaseCombobox.Item>
              )}
            </BaseCombobox.List>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  );
});
