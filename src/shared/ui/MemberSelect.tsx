import { forwardRef, useMemo } from 'react';
import { Combobox } from './Combobox';

export interface MemberOption {
  userId: string;
  fullName: string;
  /** Nhãn vai trò đã dịch, hiện dưới tên và cũng được tìm theo. */
  role?: string;
  /** Không chọn được (hiện mờ); `role` nên nói lý do. */
  disabled?: boolean;
}

export interface MemberSelectProps {
  members: MemberOption[];
  value: string;
  /** `''` khi bỏ chọn. */
  onChange: (userId: string) => void;
  /** Chữ gợi ý khi chưa chọn (đã dịch). */
  placeholder: string;
  /** Khi đang tải danh sách: hiện chữ này thay cho `placeholder`. */
  loadingLabel?: string;
  loading?: boolean;
  size?: 'sm' | 'md';
  id?: string;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

/** Ô chọn một thành viên: gõ tên hoặc vai trò để lọc (`Combobox`). */
export const MemberSelect = forwardRef<HTMLInputElement, MemberSelectProps>(function MemberSelect(
  { members, placeholder, loadingLabel, loading = false, ...props },
  ref,
) {
  const options = useMemo(
    () =>
      members.map((m) => ({
        value: m.userId,
        label: m.fullName,
        description: m.role,
        disabled: m.disabled,
      })),
    [members],
  );
  return (
    <Combobox
      ref={ref}
      options={options}
      placeholder={loading && loadingLabel ? loadingLabel : placeholder}
      {...props}
    />
  );
});
