import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import '@/styles/modules/lucian/lucian-440.css';

export interface DashboardEmptyStateProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Nút tạo mục đầu tiên; bấm thì trang giấy rơi vào thư mục rồi gọi `onAction`. */
  actionLabel?: React.ReactNode;
  onAction?: () => void;
  actionIcon?: React.ReactNode;
  className?: string;
  testId?: string;
  actionTestId?: string;
}

/** Lucian #440: first-run empty state with a gently floating folder. */
export const DashboardEmptyState: React.FC<DashboardEmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  actionIcon = <Plus aria-hidden='true' />,
  className,
  testId = 'dashboard-empty-state',
  actionTestId,
}) => {
  // Bumped per click so the drop animation replays (the illustration is re-keyed).
  const [drops, setDrops] = useState(0);

  return (
    <EmptyState
      className={cn('u440', className)}
      data-done={drops > 0}
      data-testid={testId}
      title={title}
      description={description}
      illustration={
        <svg
          key={drops}
          className='u440-il h-[132px] w-[176px]'
          viewBox='0 0 160 120'
          aria-hidden='true'
        >
          <ellipse className='sh' cx='80' cy='116' rx='50' ry='5' />
          <g className='fol'>
            <path
              className='bk'
              d='M28 34a8 8 0 0 1 8-8h22a6 6 0 0 1 4.6 2.2l4.6 5.8H124a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H36a8 8 0 0 1-8-8z'
            />
            <g className='doc'>
              <rect className='p' x='50' y='24' width='60' height='58' rx='6' />
              <rect className='hd' x='57' y='31' width='20' height='5' rx='2.5' />
              <rect className='ln' x='57' y='42' width='44' height='3.5' rx='1.75' />
              <rect className='ln' x='57' y='50' width='36' height='3.5' rx='1.75' />
            </g>
            <path
              className='fr'
              d='M22 56a8 8 0 0 1 8-8h100a8 8 0 0 1 8 8.6l-4.4 44a8 8 0 0 1-8 7.4H34.4a8 8 0 0 1-8-7.4z'
            />
            <path
              className='fh'
              d='M30 48h100a8 8 0 0 1 8 8.6l-.3 3H22.1l-.1-3.6A8 8 0 0 1 30 48z'
            />
          </g>
        </svg>
      }
      action={
        actionLabel ? (
          <Button
            variant='primary'
            className='u440-go'
            leadingIcon={actionIcon}
            data-testid={actionTestId}
            onClick={() => {
              setDrops((n) => n + 1);
              onAction?.();
            }}
          >
            {actionLabel}
          </Button>
        ) : undefined
      }
    />
  );
};
