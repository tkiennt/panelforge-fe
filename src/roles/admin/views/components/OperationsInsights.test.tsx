import { render, screen, fireEvent } from '@testing-library/react';
import { adminService } from '@/services/admin.service';
import { it, expect, vi } from 'vitest';
import { OperationsInsights } from './OperationsInsights';

it('compares completed weeks, separates email errors and shows forecast and approved plans', async () => {
  const week = {
    start: '2026-11-16',
    users: 2,
    studios: 1,
    retainedBytes: 100,
    aiCalls: 0,
    aiUnsuccessful: 0,
    translationFailures: 0,
    characters: 0,
    tokens: 0,
    emailsSent: 3,
    emailsFailed: 0,
  };
  render(
    <OperationsInsights
      resources={null}
      stats={{
        totalUsers: 10,
        admins: 1,
        registeredUsers: 9,
        totalWorkspaces: 2,
        totalWorkspaceMembers: 6,
        serverTimeUtc: '2026-12-01',
        weeks: [week, { ...week, start: '2026-11-23', users: 3, emailsFailed: 4 }],
        forecasts: [{ workspaceId: 'w', name: 'Tia', daysLeft: 23 }],
        planSales: [{ name: 'Pro', purchases: 12 }],
      }}
    />,
  );
  expect(screen.getByText(/\+50%/)).toBeInTheDocument();
  expect(screen.getByText('23 ngày')).toBeInTheDocument();
  expect(screen.getByText('Pro')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'emailsFailed' } });
  expect(screen.getByText('Tuần gần nhất 4')).toBeInTheDocument();
  const load = vi
    .spyOn(adminService, 'fetchSystemStats')
    .mockResolvedValue({
      totalUsers: 2,
      admins: 0,
      registeredUsers: 2,
      totalWorkspaces: 1,
      totalWorkspaceMembers: 2,
      serverTimeUtc: week.start,
      weeks: [{ ...week, emailsFailed: 9 }],
    });
  fireEvent.click(screen.getByText('7 ngày'));
  expect(await screen.findByText('Tổng trong kỳ 9')).toBeInTheDocument();
  expect(load).toHaveBeenCalledWith(
    expect.objectContaining({ start: expect.any(String), end: expect.any(String) }),
  );
  load.mockRestore();
});
