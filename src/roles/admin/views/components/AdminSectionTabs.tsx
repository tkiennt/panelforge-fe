import React from 'react';
import { Tabs } from '@/shared/ui';

export interface AdminSectionTabsProps {
  group: string;
  items: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}

// Plan 27 §4a: màn trong cùng nhóm Admin hiện thành tab ở đầu vùng nội dung, dính khi cuộn.
export const AdminSectionTabs: React.FC<AdminSectionTabsProps> = ({
  group,
  items,
  value,
  onChange,
}) => (
  <div
    data-testid='admin-section-tabs'
    className='sticky top-0 z-20 -mt-4 bg-studio-paper-pure md:-mt-5'
  >
    <Tabs
      idPrefix='admin'
      aria-label={group}
      value={value}
      onChange={onChange}
      items={items}
      className='flex-wrap gap-x-4 border-studio-ink'
    />
  </div>
);
