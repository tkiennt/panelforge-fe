import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioSettingsView } from './StudioSettingsView';
import { workspaceService } from '@/services/workspace.service';

const mockShowToast = vi.fn();
vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getWorkspaceById: vi.fn(),
    getWorkspaceUsage: vi.fn(),
    getMembers: vi.fn(),
    getWorkspaceAuditLogs: vi.fn(),
    updateWorkspace: vi.fn(),
  },
}));

vi.mock('@/shared/views/studio-overview/StudioAuditTab', () => ({
  StudioAuditTab: () => <div data-testid='mock-audit-tab'>Audit Logs</div>,
}));

describe('StudioSettingsView (P05)', () => {
  let queryClient: QueryClient;

  const mockWorkspace = {
    id: 'ws-1',
    name: 'Manga Studio X',
    description: 'Studio description',
    ownerId: 'u-owner',
    ownerName: 'Owner Name',
    ownerEmail: 'owner@studio.com',
    plan: 'PRO',
    usedStorageBytes: 25 * 1024 * 1024 * 1024,
    storageQuotaBytes: 100 * 1024 * 1024 * 1024,
  };

  const mockUsage = {
    workspaceId: 'ws-1',
    activeMemberCount: 12,
    storage: {
      used: 25 * 1024 * 1024 * 1024,
      quota: 100 * 1024 * 1024 * 1024,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(workspaceService.getWorkspaceById).mockResolvedValue(mockWorkspace as any);
    vi.mocked(workspaceService.getWorkspaceUsage).mockResolvedValue(mockUsage as any);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([]);
    vi.mocked(workspaceService.getWorkspaceAuditLogs).mockResolvedValue({
      items: [],
      total: 0,
    } as any);
  });

  const renderComponent = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/settings']}>
          <Routes>
            <Route path='/workspaces/:workspaceId/settings' element={<StudioSettingsView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('validates required name: shows error and focuses input when empty', async () => {
    renderComponent();

    const input = (await screen.findByLabelText(/Tên studio \*/i)) as HTMLInputElement;
    expect(input.value).toBe('Manga Studio X');

    // Clear input
    fireEvent.change(input, { target: { value: '   ' } });

    const saveBtn = screen.getByRole('button', { name: /Lưu cài đặt/i });
    fireEvent.click(saveBtn);

    // Verify error alert appears
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Tên studio không được trống/i);

    // Verify input gets focus
    expect(document.activeElement).toBe(input);

    // Verify update API was not called
    expect(workspaceService.updateWorkspace).not.toHaveBeenCalled();
  });

  it('handles 409 conflict: shows conflict toast and refetches workspace', async () => {
    vi.mocked(workspaceService.updateWorkspace).mockRejectedValueOnce(
      new Error('Conflict error: 409 Conflict'),
    );

    renderComponent();

    const input = await screen.findByLabelText(/Tên studio \*/i);
    fireEvent.change(input, { target: { value: 'New Studio Name' } });

    const saveBtn = screen.getByRole('button', { name: /Lưu cài đặt/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringMatching(/Dữ liệu đã bị thay đổi bởi người khác, đang tải lại\.\.\./i),
        undefined,
        expect.objectContaining({ tone: 'danger' }),
      );
      // Workspace should be refetched
      expect(workspaceService.getWorkspaceById).toHaveBeenCalledTimes(2);
    });
  });

  it('saves successfully when valid name is entered', async () => {
    vi.mocked(workspaceService.updateWorkspace).mockResolvedValue({
      ...mockWorkspace,
      name: 'Studio Updated',
    } as any);

    renderComponent();

    const input = await screen.findByLabelText(/Tên studio \*/i);
    fireEvent.change(input, { target: { value: 'Studio Updated' } });

    const saveBtn = screen.getByRole('button', { name: /Lưu cài đặt/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(workspaceService.updateWorkspace).toHaveBeenCalledWith('ws-1', {
        name: 'Studio Updated',
      });
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringMatching(/Đã lưu cài đặt studio/i),
        undefined,
        expect.objectContaining({ tone: 'success' }),
      );
    });
  });
});
