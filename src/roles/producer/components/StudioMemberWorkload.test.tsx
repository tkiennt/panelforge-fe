import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StudioMemberWorkload } from './StudioMemberWorkload';
import { aggregateWorkload } from '../lib/studioDashboard';

const rows = aggregateWorkload(
  [
    {
      seriesId: 's',
      generatedAt: '',
      chapters: [],
      overdue: [],
      burndown: [],
      workload: [
        {
          userId: 'late',
          fullName: 'Late Artist',
          role: 'Artist',
          open: 4,
          waitingReview: 1,
          overdue: 2,
          done: 1,
        },
        {
          userId: 'ok',
          fullName: 'Ok Editor',
          role: 'Editor',
          open: 1,
          waitingReview: 0,
          overdue: 0,
          done: 3,
        },
      ],
    },
  ],
  [{ userId: 'idle', fullName: 'Idle Writer', role: 'Writer', status: 'Active' }],
);

describe('StudioMemberWorkload', () => {
  it('shows every member, idle ones with an empty bar', () => {
    render(<StudioMemberWorkload rows={rows} />);
    expect(screen.getByTestId('member-row-late')).toBeInTheDocument();
    expect(screen.getByTestId('member-row-ok')).toBeInTheDocument();
    expect(screen.getByTestId('member-row-idle')).toHaveTextContent(
      /Chưa có việc được giao|No work assigned/,
    );
    expect(screen.getByTestId('members-filter-all')).toHaveTextContent('3');
  });

  it('filters to members with overdue work', () => {
    render(<StudioMemberWorkload rows={rows} />);
    fireEvent.click(screen.getByTestId('members-filter-overdue'));
    expect(screen.getByTestId('members-filter-overdue')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('member-row-late')).toBeInTheDocument();
    expect(screen.queryByTestId('member-row-ok')).toBeNull();
    expect(screen.queryByTestId('member-row-idle')).toBeNull();
  });
});
