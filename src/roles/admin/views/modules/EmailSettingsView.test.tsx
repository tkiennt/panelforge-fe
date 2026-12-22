import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToastProvider } from '@/shared/context/ToastContext';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EmailSettingsView } from './EmailSettingsView';
import {
  adminService,
  EmailDeliveryError,
  type AdminEmailSettingsDto,
  type AdminEmailSettingsVersionDto,
} from '@/services/admin.service';

vi.mock('@/services/admin.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/admin.service')>()),
  adminService: {
    getEmailSettings: vi.fn(),
    updateEmailSettings: vi.fn(),
    sendTestEmail: vi.fn(),
    getEmailSettingsHistory: vi.fn(),
    restoreEmailSettings: vi.fn(),
    getEmailTemplates: vi.fn().mockResolvedValue([]),
    getEmailLogs: vi.fn(),
  },
}));

const notConfigured: AdminEmailSettingsDto = {
  isConfigured: false,
  smtpServer: null,
  smtpPort: null,
  senderName: null,
  senderEmail: null,
  hasPassword: false,
  changedAt: null,
  changedByName: null,
};

const configured: AdminEmailSettingsDto = {
  isConfigured: true,
  smtpServer: 'smtp.gmail.com',
  smtpPort: 587,
  senderName: 'PanelForge',
  senderEmail: 'noreply@panelforge.vn',
  hasPassword: true,
  changedAt: '2026-11-28T08:00:00Z',
  changedByName: 'Quản Trị',
};

const version: AdminEmailSettingsVersionDto = {
  id: 'v',
  smtpServer: 'smtp.gmail.com',
  smtpPort: 587,
  senderName: 'PanelForge',
  senderEmail: 'noreply@panelforge.vn',
  changedAt: '2026-11-28T08:00:00Z',
  changedByName: 'Quản Trị',
  isCurrent: false,
};

const renderView = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <EmailSettingsView />
      </ToastProvider>
    </QueryClientProvider>,
  );

describe('EmailSettingsView', () => {
  beforeEach(() => {
    vi.mocked(adminService.getEmailSettings).mockReset();
    vi.mocked(adminService.updateEmailSettings).mockReset();
    vi.mocked(adminService.sendTestEmail).mockReset();
    vi.mocked(adminService.getEmailSettingsHistory).mockReset().mockResolvedValue([]);
    vi.mocked(adminService.restoreEmailSettings).mockReset();
    vi.mocked(adminService.getEmailLogs).mockReset();
    vi.mocked(adminService.getEmailLogs).mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 20,
      failedLast24h: 0,
    });
  });

  it('requires a password on first setup and does not submit without it', async () => {
    vi.mocked(adminService.getEmailSettings).mockResolvedValue(notConfigured);
    renderView();
    await screen.findByText('Chưa cấu hình trong app');

    fireEvent.change(screen.getByLabelText(/Email gửi đi/), {
      target: { value: 'noreply@panelforge.vn' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));

    expect(await screen.findByText('Nhập mật khẩu SMTP cho lần cấu hình đầu tiên.')).toBeTruthy();
    expect(adminService.updateEmailSettings).not.toHaveBeenCalled();
  });

  it('keeps the saved password when the field is left blank', async () => {
    vi.mocked(adminService.getEmailSettings).mockResolvedValue(configured);
    vi.mocked(adminService.updateEmailSettings).mockResolvedValue(configured);
    renderView();
    await screen.findByText('Đang dùng cấu hình này');
    await waitFor(() =>
      expect((screen.getByLabelText(/Email gửi đi/) as HTMLInputElement).value).toBe(
        'noreply@panelforge.vn',
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình' }));

    await waitFor(() =>
      expect(adminService.updateEmailSettings).toHaveBeenCalledWith({
        smtpServer: 'smtp.gmail.com',
        smtpPort: 587,
        senderName: 'PanelForge',
        senderEmail: 'noreply@panelforge.vn',
        password: null,
      }),
    );
  });

  it('shows the server error when the test email cannot be sent', async () => {
    vi.mocked(adminService.getEmailSettings).mockResolvedValue(configured);
    vi.mocked(adminService.sendTestEmail).mockRejectedValue(new Error('Không gửi được email thử.'));
    renderView();
    await screen.findByText('Đang dùng cấu hình này');

    fireEvent.click(screen.getByRole('button', { name: 'Gửi email thử' }));

    expect(await screen.findByText('Không gửi được email thử.')).toBeTruthy();
  });

  it('restores an older version only after confirming', async () => {
    vi.mocked(adminService.getEmailSettings).mockResolvedValue(configured);
    vi.mocked(adminService.getEmailSettingsHistory).mockResolvedValue([
      { ...version, id: 'v2', isCurrent: true },
      { ...version, id: 'v1', senderEmail: 'old@panelforge.vn', isCurrent: false },
    ]);
    vi.mocked(adminService.restoreEmailSettings).mockResolvedValue({
      ...configured,
      senderEmail: 'old@panelforge.vn',
    });
    renderView();

    expect(await screen.findByText('Đang dùng')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục' }));
    expect(adminService.restoreEmailSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận khôi phục' }));

    await waitFor(() => expect(adminService.restoreEmailSettings).toHaveBeenCalledWith('v1'));
    await waitFor(() =>
      expect((screen.getByLabelText(/Email gửi đi/) as HTMLInputElement).value).toBe(
        'old@panelforge.vn',
      ),
    );
  });

  it('explains the SMTP failure reason and shows the server reply', async () => {
    vi.mocked(adminService.getEmailSettings).mockResolvedValue(configured);
    vi.mocked(adminService.sendTestEmail).mockRejectedValue(
      new EmailDeliveryError('x', 'AUTH_FAILED', '5.7.8 Username and Password not accepted'),
    );
    renderView();
    await screen.findByText('Đang dùng cấu hình này');

    fireEvent.click(screen.getByRole('button', { name: 'Gửi email thử' }));

    // Các thẻ lịch sử và mẫu email cũng có thể hiện alert riêng, nên chọn đúng alert của email thử.
    const alert = await waitFor(() => {
      const found = screen
        .getAllByRole('alert')
        .find((el) => el.textContent?.includes('Không gửi được email thử'));
      if (!found) throw new Error('test email alert not shown');
      return found;
    });
    expect(alert.textContent).toContain('Máy chủ SMTP từ chối đăng nhập');
    expect(alert.textContent).toContain('5.7.8 Username and Password not accepted');
  });

  it('lists email log rows with the failure reason and filters failed mails', async () => {
    vi.mocked(adminService.getEmailSettings).mockResolvedValue(configured);
    vi.mocked(adminService.getEmailLogs).mockResolvedValue({
      items: [
        {
          id: '1',
          createdAt: '2026-11-28T09:00:00Z',
          toEmail: 'artist@panelforge.vn',
          mailType: 'WORKSPACE_INVITATION',
          subject: '[PanelForge] Bạn được mời',
          succeeded: false,
          failureReason: 'CONNECTION_FAILED',
          errorDetail: 'Failure sending mail. → Connection refused',
          smtpServer: 'smtp.gmail.com',
          smtpPort: 587,
        },
      ],
      totalCount: 1,
      page: 1,
      pageSize: 20,
      failedLast24h: 1,
    });
    renderView();

    expect(await screen.findByText('artist@panelforge.vn')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Lời mời Studio (tài khoản mới)' })).toBeTruthy();
    expect(screen.getAllByText('1 thư lỗi trong 24 giờ').length).toBeGreaterThan(0);
    expect(screen.getByText('Failure sending mail. → Connection refused')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Lọc theo kết quả'), { target: { value: 'failed' } });
    await waitFor(() =>
      expect(adminService.getEmailLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ succeeded: false, page: 1 }),
      ),
    );
  });
});
