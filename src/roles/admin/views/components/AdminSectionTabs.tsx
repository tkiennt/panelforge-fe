import React from 'react';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard';

export interface AdminSectionTabsProps {
  group: string;
  items: SegTabItem[];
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
    className='sticky top-0 z-20 -mx-4 -mt-6 mb-2 flex items-end border-b border-studio-line bg-studio-paper px-4 pt-2 md:-mx-8 md:-mt-8 md:px-8 md:pt-3'
  >
    <SegTabs
      aria-label={group}
      appearance='underline'
      value={value}
      onChange={onChange}
      items={items}
      className='min-w-0 flex-1 border-b-0'
    />
  </div>
);
