import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { Select } from './Field';

export interface MemberOption {
  userId: string;
  fullName: string;
  /** Nhãn vai trò đã dịch, hiện sau tên (vd "Mai Anh — Letterer"). */
  role?: string;
}

export interface MemberSelectProps extends Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  'onChange' | 'value' | 'size'
> {
  members: MemberOption[];
  value: string;
  onChange: (userId: string) => void;
  /** Dòng đầu khi chưa chọn (đã dịch). */
  placeholder: string;
  /** Khi đang tải danh sách: hiện chữ này ở dòng đầu thay cho `placeholder`. */
  loadingLabel?: string;
  loading?: boolean;
  size?: 'sm' | 'md';
}

/** Ô chọn một thành viên trên `Select` chuẩn (giữ `<select>` gốc để bàn phím và trình đọc màn hình hoạt động sẵn). */
export const MemberSelect = forwardRef<HTMLSelectElement, MemberSelectProps>(function MemberSelect(
  {
    members,
    value,
    onChange,
    placeholder,
    loadingLabel,
    loading = false,
    size = 'md',
    className,
    ...props
  },
  ref,
) {
  return (
    <Select
      ref={ref}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(size === 'sm' ? 'min-h-8 py-1 text-xs' : undefined, className)}
      {...props}
    >
      <option value=''>{loading && loadingLabel ? loadingLabel : placeholder}</option>
      {members.map((member) => (
        <option key={member.userId} value={member.userId}>
          {member.role ? `${member.fullName} — ${member.role}` : member.fullName}
        </option>
      ))}
    </Select>
  );
});
