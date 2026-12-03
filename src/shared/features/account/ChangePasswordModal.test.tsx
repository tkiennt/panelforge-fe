import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChangePasswordModal } from './ChangePasswordModal';
import { authService } from '@/services/auth.service';
import { I18nProvider } from '@/lib/i18n';

vi.mock('@/services/auth.service', () => ({
  authService: {
    changePassword: vi.fn(),
    sendChangePasswordOtp: vi.fn(),
  },
}));

describe('ChangePasswordModal Component', () => {
  const mockOnClose = vi.fn();
  const mockOnSuccess = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('token', 'mock-token-xyz');
    localStorage.setItem('panelforge_lang', 'en');
  });

  const renderModal = (modal: React.ReactElement) => render(<I18nProvider>{modal}</I18nProvider>);

  it('renders all fields in English when 2FA is disabled', () => {
    renderModal(
      <ChangePasswordModal isOpen={true} onClose={mockOnClose} twoFactorEnabled={false} />,
    );

    expect(screen.getByText('Change Password')).toBeInTheDocument();
    expect(screen.getByText('Current Password')).toBeInTheDocument();
    expect(screen.getByText('New Password')).toBeInTheDocument();
    expect(screen.getByText('Confirm New Password')).toBeInTheDocument();
    expect(screen.getByText('Email OTP Code')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Changes/i })).toBeInTheDocument();

    // 2FA warning and OTP input should NOT be present
    expect(
      screen.queryByText(
        '2FA is enabled. Please enter the 6-digit code from your Authenticator app.',
      ),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Authenticator Code (6 digits)')).not.toBeInTheDocument();
  });

  it('renders 2FA red warning and OTP input when twoFactorEnabled is true', () => {
    renderModal(
      <ChangePasswordModal isOpen={true} onClose={mockOnClose} twoFactorEnabled={true} />,
    );

    expect(
      screen.getByText(
        '2FA is enabled. Please enter the 6-digit code from your Authenticator app.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Authenticator Code (6 digits)')).toBeInTheDocument();
  });

  it('submits form with currentPassword, newPassword, confirmPassword, emailOtp and otpCode', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.changePassword).mockResolvedValueOnce({
      success: true,
      message: 'Password changed successfully.',
    });

    renderModal(
      <ChangePasswordModal
        isOpen={true}
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
        twoFactorEnabled={true}
      />,
    );

    const currentPassInput = screen.getByLabelText('Current Password');
    const newPassInput = screen.getByLabelText('New Password', { exact: true });
    const confirmPassInput = screen.getByLabelText('Confirm New Password');
    const emailOtpInput = screen.getByLabelText('Email OTP Code');
    const otpInput = screen.getByLabelText('Authenticator Code (6 digits)');
    const submitBtn = screen.getByRole('button', { name: /Save Changes/i });

    await user.type(currentPassInput, 'OldPass123!');
    await user.type(newPassInput, 'NewPass123!');
    await user.type(confirmPassInput, 'NewPass123!');
    await user.type(emailOtpInput, '65432');
    await user.type(otpInput, '123456');

    await user.click(submitBtn);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter the 6-digit OTP code from your email.',
    );
    expect(authService.changePassword).not.toHaveBeenCalled();

    await user.type(emailOtpInput, '1');

    await user.click(submitBtn);

    expect(authService.changePassword).toHaveBeenCalledWith(
      {
        currentPassword: 'OldPass123!',
        newPassword: 'NewPass123!',
        confirmPassword: 'NewPass123!',
        emailOtp: '654321',
        otpCode: '123456',
      },
      'mock-token-xyz',
    );
  });
});
