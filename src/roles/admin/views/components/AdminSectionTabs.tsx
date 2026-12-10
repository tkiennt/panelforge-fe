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
    className='sticky top-0 z-20 -mx-4 -mt-6 mb-2 flex items-end gap-5 border-b border-admin-line bg-admin-bg px-4 pt-2 md:-mx-8 md:-mt-8 md:px-8 md:pt-3'
  >
    <span className='hidden shrink-0 pb-2.5 text-xs font-semibold uppercase tracking-wider text-admin-muted md:block'>
      {group}
    </span>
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
