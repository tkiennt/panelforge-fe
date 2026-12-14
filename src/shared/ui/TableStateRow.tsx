import React from 'react';
import { AlertCircle, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SkeletonBone } from './dashboard/Skeleton';
import { DashboardEmptyState } from './dashboard/DashboardEmptyState';

const SKELETON_ROWS = [
  ['w-40', 'w-24', 'w-16', 'w-28'],
  ['w-32', 'w-20', 'w-24', 'w-16'],
  ['w-44', 'w-28', 'w-14', 'w-24'],
  ['w-36', 'w-16', 'w-20', 'w-20'],
];

export interface TableStateRowProps {
  colSpan: number;
  kind: 'loading' | 'empty' | 'no-results' | 'error';
  message: string;
  hint?: string;
  action?: React.ReactNode;
  emptyTestId?: string;
}

/** Table body row for loading / empty / filtered-empty / error states. */
export const TableStateRow: React.FC<TableStateRowProps> = ({
  colSpan,
  kind,
  message,
  hint,
  action,
  emptyTestId = 'table-state-empty',
}) => {
  if (kind === 'loading') {
    return (
      <>
        {SKELETON_ROWS.map((widths, row) => (
          <tr key={row} aria-hidden={row > 0 || undefined}>
            <td colSpan={colSpan} className='px-4 py-3.5'>
              {row === 0 && (
                <span role='status' className='sr-only'>
                  {message}
                </span>
              )}
              <div className='flex items-center gap-4' aria-hidden='true'>
                <SkeletonBone className='size-8 shrink-0 rounded-full' />
                {widths.map((w, i) => (
                  <SkeletonBone key={i} className={cn('h-3 rounded-full', w)} />
                ))}
              </div>
            </td>
          </tr>
        ))}
      </>
    );
  }
  if (kind === 'empty') {
    return (
      <tr>
        <td colSpan={colSpan} className='px-4 py-6'>
          <DashboardEmptyState title={message} description={hint} testId={emptyTestId} />
          {action && <div className='-mt-2 mb-2 flex justify-center'>{action}</div>}
        </td>
      </tr>
    );
  }
  const Icon = kind === 'error' ? AlertCircle : SearchX;
  return (
    <tr>
      <td colSpan={colSpan} className='py-12 px-4 text-center'>
        <Icon
          className={cn(
            'w-6 h-6 mx-auto mb-2',
            kind === 'error' ? 'text-red-600' : 'text-studio-ink-subtle',
          )}
          aria-hidden
        />
        <div
          className={cn(
            'text-sm font-semibold',
            kind === 'error' ? 'text-red-700' : 'text-studio-ink-muted',
          )}
        >
          {message}
        </div>
        {hint && <div className='text-xs text-studio-ink-subtle mt-1'>{hint}</div>}
        {action && <div className='mt-3 flex justify-center'>{action}</div>}
      </td>
    </tr>
  );
};
