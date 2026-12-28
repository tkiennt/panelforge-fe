import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioSettingsView } from './StudioSettingsView';
import { workspaceService, WorkspaceUsageDto } from '@/services/workspace.service';
import type { WorkspaceDto } from '@/types';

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
    updateSchedule: vi.fn(),
    getHolidays: vi.fn(),
    addHoliday: vi.fn(),
    deleteHoliday: vi.fn(),
    fillVietnamHolidays: vi.fn(),
  },
}));

vi.mock('@/shared/views/studio-overview/StudioAuditTab', () => ({
  StudioAuditTab: () => <div data-testid='mock-audit-tab'>Audit Logs</div>,
}));

describe('StudioSettingsView (P05)', () => {
  let queryClient: QueryClient;

  const mockWorkspace: WorkspaceDto = {
    id: 'ws-1',
    name: 'Manga Studio X',
    description: 'Studio description',
    ownerId: 'u-owner',
    ownerName: 'Owner Name',
    ownerEmail: 'owner@studio.com',
    usedStorageBytes: 25 * 1024 * 1024 * 1024,
    storageQuotaBytes: 100 * 1024 * 1024 * 1024,
    createdAt: '2026-01-01T00:00:00Z',
    memberCount: 12,
    isOwner: true,
  };

  const mockUsage: WorkspaceUsageDto = {
    workspaceId: 'ws-1',
    activeMemberCount: 12,
    storage: {
      used: 25 * 1024 * 1024 * 1024,
      quota: 100 * 1024 * 1024 * 1024,
      isUnlimited: false,
      percentUsed: 25,
    },
    aiTokens: null,
    images: null,
  };

  const mockAuditLogs = {
    items: [],
    total: 0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(workspaceService.getWorkspaceById).mockResolvedValue(mockWorkspace);
    vi.mocked(workspaceService.getWorkspaceUsage).mockResolvedValue(mockUsage);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([]);
    vi.mocked(workspaceService.getWorkspaceAuditLogs).mockResolvedValue(mockAuditLogs);
    vi.mocked(workspaceService.getHolidays).mockResolvedValue([]);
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

    const input = (await screen.findByLabelText(/Tên studio/i)) as HTMLInputElement;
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
    // Đúng dạng lỗi workspaceService.updateWorkspace ném ra: message đã dịch (không chứa "409"),
    // mã HTTP gắn ở thuộc tính `status`.
    const conflictError = Object.assign(new Error('Không thể cập nhật studio'), { status: 409 });
    vi.mocked(workspaceService.updateWorkspace).mockRejectedValueOnce(conflictError);
    // Người khác đã đổi tên trên server -> lần tải lại trả tên mới
    vi.mocked(workspaceService.getWorkspaceById)
      .mockResolvedValueOnce(mockWorkspace)
      .mockResolvedValueOnce({ ...mockWorkspace, name: 'Studio Do Người Khác Sửa' });

    renderComponent();

    const input = await screen.findByLabelText(/Tên studio/i);
    fireEvent.change(input, { target: { value: 'New Studio Name' } });

    const saveBtn = screen.getByRole('button', { name: /Lưu cài đặt/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringMatching(/Dữ liệu đã bị thay đổi bởi người khác, đang tải lại…/i),
        undefined,
        expect.objectContaining({ tone: 'danger' }),
      );
      // Workspace should be refetched
      expect(workspaceService.getWorkspaceById).toHaveBeenCalledTimes(2);
    });
    // Tải lại xong thì ô tên hiện giá trị mới trên server
    await waitFor(() => {
      expect(screen.getByLabelText(/Tên studio/i)).toHaveValue('Studio Do Người Khác Sửa');
    });
  });

  it('lỗi không phải 409: báo lỗi lưu, không tải lại workspace', async () => {
    const serverError = Object.assign(new Error('Không thể cập nhật studio'), { status: 500 });
    vi.mocked(workspaceService.updateWorkspace).mockRejectedValueOnce(serverError);

    renderComponent();

    const input = await screen.findByLabelText(/Tên studio/i);
    fireEvent.change(input, { target: { value: 'New Studio Name' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu cài đặt/i }));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.any(String),
        expect.anything(),
        expect.objectContaining({ tone: 'danger' }),
      );
    });
    expect(mockShowToast).not.toHaveBeenCalledWith(
      expect.stringMatching(/đang tải lại/i),
      expect.anything(),
      expect.anything(),
    );
    expect(workspaceService.getWorkspaceById).toHaveBeenCalledTimes(1);
  });

  it('saves successfully when valid name is entered', async () => {
    vi.mocked(workspaceService.updateWorkspace).mockResolvedValue({
      ...mockWorkspace,
      name: 'Studio Updated',
    });

    renderComponent();

    const input = await screen.findByLabelText(/Tên studio/i);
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

  describe('lịch làm việc (plan 43 D4)', () => {
    it('tắt bỏ cuối tuần gửi đủ 3 trường lịch', async () => {
      vi.mocked(workspaceService.getWorkspaceById).mockResolvedValue({
        ...mockWorkspace,
        timeZone: 'Asia/Tokyo',
        digestHour: 7,
        skipWeekends: true,
      });
      vi.mocked(workspaceService.updateSchedule).mockResolvedValue({
        timeZone: 'Asia/Tokyo',
        digestHour: 7,
        skipWeekends: false,
      });

      renderComponent();

      expect(await screen.findByText('Lịch làm việc')).toBeInTheDocument();
      expect(await screen.findByText('Chưa có ngày nghỉ')).toBeInTheDocument();
      const toggle = screen.getByRole('switch', { name: /Bỏ thứ 7, chủ nhật khi tính hạn/i });
      expect(toggle).toBeChecked();
      fireEvent.click(toggle);

      await waitFor(() =>
        expect(workspaceService.updateSchedule).toHaveBeenCalledWith('ws-1', {
          timeZone: 'Asia/Tokyo',
          digestHour: 7,
          skipWeekends: false,
        }),
      );
      await waitFor(() => expect(toggle).not.toBeChecked());
    });

    it('thêm ngày nghỉ trùng ngày (409) báo lỗi, không thêm dòng', async () => {
      vi.mocked(workspaceService.addHoliday).mockRejectedValueOnce(
        Object.assign(new Error('dup'), { status: 409 }),
      );

      renderComponent();

      fireEvent.change(await screen.findByTestId('new-holiday-date'), {
        target: { value: '2027-05-01' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Thêm ngày nghỉ' }));

      await waitFor(() =>
        expect(mockShowToast).toHaveBeenCalledWith(
          'Ngày này đã là ngày nghỉ.',
          undefined,
          expect.objectContaining({ tone: 'danger' }),
        ),
      );
      expect(workspaceService.addHoliday).toHaveBeenCalledWith('ws-1', {
        date: '2027-05-01',
        name: undefined,
      });
      expect(screen.getByText('Chưa có ngày nghỉ')).toBeInTheDocument();
    });

    it('điền ngày lễ năm nay rồi xoá một ngày', async () => {
      const year = new Date().getFullYear();
      vi.mocked(workspaceService.fillVietnamHolidays).mockResolvedValue([
        { id: 'h1', date: `${year}-01-01`, name: 'Tết Dương lịch' },
        { id: 'h2', date: `${year}-09-02`, name: 'Quốc khánh' },
      ]);
      vi.mocked(workspaceService.deleteHoliday).mockResolvedValue();

      renderComponent();

      fireEvent.click(await screen.findByRole('button', { name: `Điền ngày lễ ${year}` }));
      expect(await screen.findByText('Quốc khánh')).toBeInTheDocument();
      expect(workspaceService.fillVietnamHolidays).toHaveBeenCalledWith('ws-1', year);

      fireEvent.click(screen.getAllByRole('button', { name: /Xoá ngày nghỉ/ })[0]);
      await waitFor(() => expect(screen.queryByText('Tết Dương lịch')).not.toBeInTheDocument());
      expect(workspaceService.deleteHoliday).toHaveBeenCalledWith('ws-1', 'h1');
      expect(screen.getByText('Quốc khánh')).toBeInTheDocument();
    });
  });
});
