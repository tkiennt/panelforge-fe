import React from 'react';
import { SelectMenu } from '@/shared/ui/SelectMenu';

export interface PanelSelectOption {
  value: string;
  label: string;
  /** Shown under the select for the chosen option (e.g. the panel's direction). */
  sublabel?: string;
}

export interface PanelSelectProps {
  ariaLabel: string;
  value: string;
  options: PanelSelectOption[];
  onChange: (value: string) => void;
}

export const PanelSelect: React.FC<PanelSelectProps> = ({
  ariaLabel,
  value,
  options,
  onChange,
}) => {
  const current = options.find((o) => o.value === value) ?? options[0];
  if (!current) return null;
  return (
    <div className='space-y-1'>
      <SelectMenu
        aria-label={ariaLabel}
        value={current.value}
        onChange={onChange}
        options={options}
        size='sm'
      />
      {current.sublabel && (
        <p className='line-clamp-2 text-xs text-studio-ink-subtle' title={current.sublabel}>
          {current.sublabel}
        </p>
      )}
    </div>
  );
};
