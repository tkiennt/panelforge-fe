import React from 'react';
import { Select } from '@/shared/ui/Field';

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

export const PanelSelect: React.FC<PanelSelectProps> = ({ ariaLabel, value, options, onChange }) => {
  const current = options.find((o) => o.value === value) ?? options[0];
  if (!current) return null;
  return (
    <div className='space-y-1'>
      <Select
        aria-label={ariaLabel}
        value={current.value}
        onChange={(e) => onChange(e.target.value)}
        className='min-h-8 py-1.5 text-xs'
      >
        {options.map((opt) => (
          <option key={opt.value || '__default__'} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </Select>
      {current.sublabel && (
        <p className='line-clamp-2 text-xs text-studio-ink-subtle' title={current.sublabel}>
          {current.sublabel}
        </p>
      )}
    </div>
  );
};
