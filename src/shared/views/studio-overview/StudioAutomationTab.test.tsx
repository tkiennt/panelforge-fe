import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioAutomationTab } from './StudioAutomationTab';
import { workspaceService } from '@/services/workspace.service';
import axiosClient from '@/api/axiosClient';

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StudioAutomationTab (TASK-359)', () => {
  const defaultAutomationSettings = {
    workspaceId: 'ws-test',
    autoNextStage: false,
    assignMode: 'KeepPageOwner' as const,
    autoRouteReview: false,
    leadHours: 24,
    escalationHours: null,
    rowVersion: null,
  };

  beforeEach(() => {
    vi.spyOn(axiosClient, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/automation-activity')) {
        return {
          data: {
            last7Days: { autoAssigned: 0, skipped: 0, escalated: 0 },
            items: [],
          },
        } as any;
      }
      return { data: [] } as any;
    });
  });

  it('loads default automation settings with active R1/R2/R3 hints and no config-only notes (TASK-359 / TASK-361 / TASK-362)', async () => {
    const getSpy = vi
      .spyOn(workspaceService, 'getAutomationSettings')
      .mockResolvedValue(defaultAutomationSettings);

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('studio-automation-tab')).toBeInTheDocument();
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('ws-test');
    });

    expect(screen.queryByText(/chỉ lưu cấu hình/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('automation-step5-note')).not.toBeInTheDocument();
    expect(screen.getByText(/Ai làm trang ở công đoạn trước thì làm tiếp/i)).toBeInTheDocument();
    expect(screen.getByText(/Giao người đúng vai trò đang ít việc nhất/i)).toBeInTheDocument();

    const autoNextSwitch = screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' });
    const autoRouteSwitch = screen.getByRole('switch', { name: 'Gợi ý người duyệt' });
    const escalationSwitch = screen.getByRole('switch', {
      name: 'Báo Producer khi trễ quá hạn',
    });
    const keepOwnerRadio = screen.getByRole('radio', { name: /Giữ người cũ/i });
    const balanceRadio = screen.getByRole('radio', { name: /Chia theo tải/i });
    const leadInput = screen.getByLabelText('Nhắc trước hạn (giờ)') as HTMLInputElement;
    const escalationInput = screen.getByLabelText(
      'Báo Producer sau khi trễ (giờ)',
    ) as HTMLInputElement;

    expect(autoNextSwitch).not.toBeChecked();
    expect(autoRouteSwitch).not.toBeChecked();
    expect(escalationSwitch).not.toBeChecked();
    expect(keepOwnerRadio).toBeChecked();
    expect(balanceRadio).not.toBeChecked();
    expect(leadInput.value).toBe('24');
    expect(escalationInput.value).toBe('');
    expect(screen.getByTestId('automation-save-btn')).not.toBeDisabled();
  });

  it('saves automation settings for Producer/Owner and forwards updated rowVersion (BR-11)', async () => {
    vi.spyOn(workspaceService, 'getAutomationSettings').mockResolvedValue(
      defaultAutomationSettings,
    );
    const putSpy = vi
      .spyOn(axiosClient, 'put')
      .mockReset()
      .mockResolvedValueOnce({
        data: {
          workspaceId: 'ws-test',
          autoNextStage: true,
          assignMode: 'BalanceOnly',
          autoRouteReview: true,
          leadHours: 12,
          escalationHours: 48,
          rowVersion: 7,
        },
      })
      .mockResolvedValueOnce({
        data: {
          workspaceId: 'ws-test',
          autoNextStage: true,
          assignMode: 'BalanceOnly',
          autoRouteReview: true,
          leadHours: 12,
          escalationHours: null,
          rowVersion: 8,
        },
      });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByLabelText('Nhắc trước hạn (giờ)');

    // Client validation blocks invalid leadHours (1-168)
    fireEvent.change(screen.getByLabelText('Nhắc trước hạn (giờ)'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('automation-save-btn'));
    expect(await screen.findByTestId('automation-save-error')).toHaveTextContent('1 đến 168');
    expect(putSpy).not.toHaveBeenCalled();

    // Valid save #1 (rowVersion: null -> 7)
    fireEvent.click(screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' }));
    fireEvent.click(screen.getByRole('radio', { name: /Chia theo tải/i }));
    fireEvent.click(screen.getByRole('switch', { name: 'Gợi ý người duyệt' }));
    fireEvent.change(screen.getByLabelText('Nhắc trước hạn (giờ)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Báo Producer sau khi trễ (giờ)'), {
      target: { value: '48' },
    });
    fireEvent.click(screen.getByTestId('automation-save-btn'));

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith('/workspaces/ws-test/automation-settings', {
        autoNextStage: true,
        assignMode: 'BalanceOnly',
        autoRouteReview: true,
        leadHours: 12,
        escalationHours: 48,
        rowVersion: null,
      });
    });

    // Valid save #2 clears escalationHours -> null and sends rowVersion: 7
    fireEvent.change(screen.getByLabelText('Báo Producer sau khi trễ (giờ)'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByTestId('automation-save-btn'));

    await waitFor(() => {
      expect(putSpy).toHaveBeenLastCalledWith('/workspaces/ws-test/automation-settings', {
        autoNextStage: true,
        assignMode: 'BalanceOnly',
        autoRouteReview: true,
        leadHours: 12,
        escalationHours: null,
        rowVersion: 7,
      });
    });
  });

  it('handles 409 Conflict on stale rowVersion with reload action (BR-11)', async () => {
    const getSpy = vi
      .spyOn(workspaceService, 'getAutomationSettings')
      .mockResolvedValueOnce(defaultAutomationSettings)
      .mockResolvedValueOnce({
        ...defaultAutomationSettings,
        autoNextStage: true,
        leadHours: 36,
        rowVersion: 5,
      });

    vi.spyOn(axiosClient, 'put')
      .mockReset()
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            error: 'Cấu hình Automation vừa được người khác thay đổi. Tải lại rồi thử lại.',
            code: 'Conflict',
          },
        },
      });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByLabelText('Nhắc trước hạn (giờ)');
    fireEvent.click(screen.getByTestId('automation-save-btn'));

    const conflictAlert = await screen.findByTestId('automation-save-error');
    expect(conflictAlert).toHaveAttribute('role', 'alert');
    expect(conflictAlert).toHaveTextContent(/người khác sửa/i);

    const reloadBtn = screen.getByTestId('automation-reload-btn');
    fireEvent.click(reloadBtn);

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(2);
      expect((screen.getByLabelText('Nhắc trước hạn (giờ)') as HTMLInputElement).value).toBe('36');
    });
    expect(screen.queryByTestId('automation-save-error')).not.toBeInTheDocument();
  });

  it('renders read-only disabled controls when the viewer cannot edit (BR-07)', async () => {
    const getSpy = vi.spyOn(workspaceService, 'getAutomationSettings').mockResolvedValue({
      ...defaultAutomationSettings,
      autoNextStage: true,
      escalationHours: 24,
      rowVersion: 2,
    });
    const putSpy = vi.spyOn(workspaceService, 'updateAutomationSettings');

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('automation-readonly-badge')).toHaveTextContent('Chỉ xem');
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('ws-test');
    });

    expect(screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Giữ người cũ/i })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Chia theo tải/i })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Gợi ý người duyệt' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Báo Producer khi trễ quá hạn' })).toBeDisabled();
    expect(screen.getByLabelText('Nhắc trước hạn (giờ)')).toBeDisabled();
    expect(screen.getByLabelText('Báo Producer sau khi trễ (giờ)')).toBeDisabled();
    expect(screen.getByTestId('automation-save-btn')).toBeDisabled();
    expect(putSpy).not.toHaveBeenCalled();
  });

  it('renders How It Works block with saved rule statuses that only update after saving (TASK-364 / BR-11)', async () => {
    vi.spyOn(workspaceService, 'getAutomationSettings').mockResolvedValue(
      defaultAutomationSettings,
    );
    vi.spyOn(axiosClient, 'put')
      .mockReset()
      .mockResolvedValueOnce({
        data: {
          workspaceId: 'ws-test',
          autoNextStage: true,
          assignMode: 'BalanceOnly',
          autoRouteReview: true,
          leadHours: 24,
          escalationHours: 12,
          rowVersion: 3,
        },
      });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const howItWorks = await screen.findByTestId('automation-how-it-works');
    expect(howItWorks).toHaveTextContent('Cách hoạt động');
    expect(howItWorks).toHaveTextContent(/Duyệt ô/i);
    expect(howItWorks).toHaveTextContent(/giao công đoạn kế/i);
    expect(howItWorks).toHaveTextContent(/gợi ý 1 Editor/i);
    expect(howItWorks).toHaveTextContent(/quá hạn báo Producer/i);

    // Initially all 3 saved rules are OFF
    expect(screen.getByTestId('automation-rule-status-r1')).toHaveTextContent('Đang tắt');
    expect(screen.getByTestId('automation-rule-status-r2')).toHaveTextContent('Đang tắt');
    expect(screen.getByTestId('automation-rule-status-r3')).toHaveTextContent('Đang tắt');

    // Toggling draft form controls before clicking Save must NOT flip saved status badges
    fireEvent.click(screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' }));
    fireEvent.click(screen.getByRole('radio', { name: /Chia theo tải/i }));
    fireEvent.click(screen.getByRole('switch', { name: 'Gợi ý người duyệt' }));
    fireEvent.change(screen.getByLabelText('Báo Producer sau khi trễ (giờ)'), {
      target: { value: '12' },
    });

    expect(screen.getByTestId('automation-rule-status-r1')).toHaveTextContent('Đang tắt');
    expect(screen.getByTestId('automation-rule-status-r2')).toHaveTextContent('Đang tắt');
    expect(screen.getByTestId('automation-rule-status-r3')).toHaveTextContent('Đang tắt');

    // Saving updates saved rule statuses
    fireEvent.click(screen.getByTestId('automation-save-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('automation-rule-status-r1')).toHaveTextContent('Đang bật');
      expect(screen.getByTestId('automation-rule-status-r2')).toHaveTextContent('Đang bật');
      expect(screen.getByTestId('automation-rule-status-r3')).toHaveTextContent('Đang bật');
    });
  });

  it('loads Recent Activity (take=20), renders 7-day counts and AutoAssigned/Skipped/Escalated items, and opens Grid V3 on click (TASK-364)', async () => {
    vi.spyOn(workspaceService, 'getAutomationSettings').mockResolvedValue({
      ...defaultAutomationSettings,
      autoNextStage: true,
      rowVersion: 1,
    });
    const axiosGetSpy = vi.spyOn(axiosClient, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/automation-activity')) {
        return {
          data: {
            last7Days: { autoAssigned: 4, skipped: 2, escalated: 1 },
            items: [
              {
                kind: 'AutoAssigned',
                occurredAt: '2026-11-26T12:00:00Z',
                seriesId: 'series-1',
                seriesTitle: 'Hành Trình Bất Tận',
                chapterId: 'chap-10',
                chapterNumber: 1,
                stageName: 'Ink',
                pageNumbers: [3],
                assigneeUserId: 'u-artist',
                assigneeName: 'Artist A',
                reason: 'Giữ người đã làm trang này',
              },
              {
                kind: 'Skipped',
                occurredAt: '2026-11-26T11:00:00Z',
                seriesId: 'series-1',
                seriesTitle: 'Hành Trình Bất Tận',
                chapterId: 'chap-10',
                chapterNumber: 1,
                stageName: null,
                pageNumbers: [],
                assigneeUserId: null,
                assigneeName: null,
                reason: 'Không có Inker.',
              },
              {
                kind: 'Escalated',
                occurredAt: '2026-11-26T10:00:00Z',
                seriesId: 'series-2',
                seriesTitle: 'Thành Phố Hoàng Hôn',
                chapterId: 'chap-22',
                chapterNumber: 5,
                stageName: null,
                pageNumbers: [],
                assigneeUserId: null,
                assigneeName: null,
                reason: 'Hạn 2026-11-25 10:00 UTC · lô abc. Gia hạn, chia lại hoặc nhắc người làm.',
              },
            ],
          },
        } as any;
      }
      return { data: [] } as any;
    });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/workspaces/ws-test/series?tab=automation']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series'
              element={<StudioAutomationTab workspaceId='ws-test' canEdit />}
            />
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/production'
              element={<div data-testid='grid-v3-destination'>Grid V3 Loaded</div>}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const activityBlock = await screen.findByTestId('automation-recent-activity');
    await waitFor(() => {
      expect(axiosGetSpy).toHaveBeenCalledWith('/workspaces/ws-test/automation-activity', {
        params: { take: 20 },
      });
    });

    expect(screen.getByTestId('automation-stat-assigned')).toHaveTextContent('4');
    expect(screen.getByTestId('automation-stat-skipped')).toHaveTextContent('2');
    expect(screen.getByTestId('automation-stat-escalated')).toHaveTextContent('1');

    expect(activityBlock).toHaveTextContent(
      /Chương 1.*Ink.*Trang 3.*Artist A.*Giữ người đã làm trang này/,
    );
    expect(activityBlock).toHaveTextContent(/Không có Inker\./);
    expect(activityBlock).toHaveTextContent(/Gia hạn, chia lại hoặc nhắc người làm\./);

    const links = screen.getAllByTestId('automation-activity-item');
    expect(links).toHaveLength(3);
    expect(links[0]).toHaveAttribute(
      'href',
      '/workspaces/ws-test/series/series-1/production?chapter=chap-10&tab=grid',
    );
    expect(links[2]).toHaveAttribute(
      'href',
      '/workspaces/ws-test/series/series-2/production?chapter=chap-22&tab=grid',
    );

    // Click stat tile to filter recent activity by kind, then reset to all
    fireEvent.click(screen.getByTestId('automation-stat-skipped'));
    expect(screen.getAllByTestId('automation-activity-item')).toHaveLength(1);
    expect(screen.getByTestId('automation-activity-item')).toHaveTextContent(/Không có Inker\./);
    fireEvent.click(screen.getByTestId('automation-activity-filter-clear'));
    const restoredLinks = screen.getAllByTestId('automation-activity-item');
    expect(restoredLinks).toHaveLength(3);

    fireEvent.click(restoredLinks[0]);
    expect(await screen.findByTestId('grid-v3-destination')).toBeInTheDocument();
  });

  it('renders empty message for Recent Activity after a failed load in read-only mode (TASK-364)', async () => {
    vi.spyOn(workspaceService, 'getAutomationSettings').mockResolvedValue(
      defaultAutomationSettings,
    );
    let failActivityOnce = true;
    const axiosGetSpy = vi.spyOn(axiosClient, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/automation-activity')) {
        if (failActivityOnce) {
          failActivityOnce = false;
          throw { response: { status: 500, data: { error: 'Lỗi tải hoạt động' } } };
        }
        return {
          data: {
            last7Days: { autoAssigned: 0, skipped: 0, escalated: 0 },
            items: [],
          },
        } as any;
      }
      return { data: [] } as any;
    });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Lỗi tải hoạt động')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Chưa có hoạt động tự động nào')).toBeInTheDocument();
    expect(axiosGetSpy).toHaveBeenCalledWith('/workspaces/ws-test/automation-activity', {
      params: { take: 20 },
    });
  });

  it('supports muted inactive mode cards, escalation switch + quick hour chips, recommended preset, and undo dirty changes', async () => {
    vi.spyOn(workspaceService, 'getAutomationSettings').mockResolvedValue(
      defaultAutomationSettings,
    );

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <StudioAutomationTab workspaceId='ws-test' canEdit />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByTestId('studio-automation-tab');

    // 1) Concrete plain-language examples are shown
    expect(screen.getByText(/Ví dụ: Trang 3 vừa duyệt xong/i)).toBeInTheDocument();

    // 2) When autoNextStage is OFF, mode card does NOT glow orange and shows inactive hint
    const keepOwnerCard = screen.getByTestId('assign-mode-card-KeepPageOwner');
    expect(keepOwnerCard.className).not.toContain('border-orange-500');
    expect(screen.getByText(/Bật tự giao để áp dụng chế độ này/i)).toBeInTheDocument();
    expect(screen.queryByTestId('automation-dirty-indicator')).not.toBeInTheDocument();

    // Turning autoNextStage ON lights up the selected mode card and marks form dirty
    fireEvent.click(screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' }));
    expect(keepOwnerCard.className).toContain('border-orange-500');
    expect(screen.getByTestId('automation-dirty-indicator')).toHaveTextContent(/Chưa lưu/i);

    // 3) Escalation switch toggles default 24h -> quick chip 48h (≈ 2 ngày) -> OFF ('')
    const escalationSwitch = screen.getByRole('switch', {
      name: 'Báo Producer khi trễ quá hạn',
    });
    const escalationInput = screen.getByLabelText(
      'Báo Producer sau khi trễ (giờ)',
    ) as HTMLInputElement;
    expect(escalationSwitch).not.toBeChecked();

    fireEvent.click(escalationSwitch);
    expect(escalationSwitch).toBeChecked();
    expect(escalationInput.value).toBe('24');

    fireEvent.click(screen.getByTestId('escalation-quick-chip-48'));
    expect(escalationInput.value).toBe('48');
    expect(screen.getByTestId('escalation-duration-preview')).toHaveTextContent(/2 ngày/i);
    expect(screen.getByTestId('automation-deadline-timeline')).toHaveTextContent('-24h');
    expect(screen.getByTestId('automation-deadline-timeline')).toHaveTextContent('+48h');

    fireEvent.click(escalationSwitch);
    expect(escalationSwitch).not.toBeChecked();
    expect(escalationInput.value).toBe('');

    // 4) Undo reverts everything back to savedSettings and clears dirty indicator
    fireEvent.click(screen.getByTestId('automation-reset-btn'));
    expect(screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' })).not.toBeChecked();
    expect(screen.queryByTestId('automation-dirty-indicator')).not.toBeInTheDocument();

    // 5) Recommended preset fills optimal Studio configuration in one click
    fireEvent.click(screen.getByTestId('automation-recommended-preset-btn'));
    expect(screen.getByRole('switch', { name: 'Tự giao công đoạn kế tiếp' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Gợi ý người duyệt' })).toBeChecked();
    expect(escalationSwitch).toBeChecked();
    expect(escalationInput.value).toBe('24');
    expect(screen.getByTestId('automation-dirty-indicator')).toBeInTheDocument();
  });
});
