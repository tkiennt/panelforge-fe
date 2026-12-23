import React from 'react';
import { AvatarInitials } from '@/shared/ui/dashboard';

export const crewListClass =
  'divide-y divide-studio-line overflow-hidden rounded-xl border border-studio-line bg-studio-raised';

export interface CrewRowProps extends React.LiHTMLAttributes<HTMLLIElement> {
  id: string;
  name: string;
  detail?: string;
  avatarUrl?: string | null;
  /** Nhãn nhỏ cạnh tên, ví dụ "Bạn". */
  tag?: string;
}

/** Một người trong Ê-kíp Series (mock 02): bên trái là tên và email, bên phải là vai hoặc thao tác. */
export const CrewRow: React.FC<CrewRowProps> = ({
  id,
  name,
  detail,
  avatarUrl,
  tag,
  children,
  ...props
}) => (
  <li className='flex flex-wrap items-center gap-3 px-4 py-3' {...props}>
    <AvatarInitials id={id} name={name} src={avatarUrl ?? undefined} size={32} aria-hidden='true' />
    <div className='min-w-40 flex-1'>
      <div className='flex items-baseline gap-2'>
        <span className='truncate text-sm font-semibold text-studio-ink'>{name}</span>
        {tag && <span className='shrink-0 text-xs text-studio-ink-subtle'>{tag}</span>}
      </div>
      {detail && (
        <div className='truncate text-xs text-studio-ink-subtle' title={detail}>
          {detail}
        </div>
      )}
    </div>
    <div className='ml-auto flex shrink-0 items-center gap-2'>{children}</div>
  </li>
);
