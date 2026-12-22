import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AuthResponse } from '@/types/auth';
import { AuthLayout } from './AuthLayout';
import { safeRedirectTarget } from '../redirectTarget';

vi.mock('./LandingPageView', () => ({ LandingPageView: () => <div /> }));
vi.mock('../landing/AuthGateModal', () => ({
  AuthGateModal: ({ onLoginSuccess }: { onLoginSuccess?: (r: AuthResponse) => void }) => (
    <button type='button' onClick={() => onLoginSuccess?.({ user: { id: 'u1' } } as AuthResponse)}>
      login
    </button>
  ),
}));

const loginFrom = async (url: string) => {
  const onLoginSuccess = vi.fn();
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path='/login'
          element={<AuthLayout mode='login' onLoginSuccess={onLoginSuccess} />}
        />
      </Routes>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'login' }));
  return onLoginSuccess.mock.calls[0];
};

describe('AuthLayout quay lại trang đang xem sau đăng nhập', () => {
  it('chuyển ?redirect cho App để về đúng chương đang đọc', async () => {
    const [, redirect] = await loginFrom('/login?redirect=%2Fcatalog%2Fread%2Fch-1%3Flang%3Dvi');
    expect(redirect).toBe('/catalog/read/ch-1?lang=vi');
  });

  it('bỏ đích dẫn ra trang ngoài', async () => {
    const [, redirect] = await loginFrom('/login?redirect=%2F%2Fevil.example%2Fphish');
    expect(redirect).toBeUndefined();
  });
});

describe('safeRedirectTarget', () => {
  it.each([
    ['/catalog/wallet', '/catalog/wallet'],
    ['//evil.example', undefined],
    ['/\\evil.example', undefined],
    ['https://evil.example', undefined],
    ['catalog', undefined],
    [null, undefined],
  ])('%s → %s', (raw, expected) => {
    expect(safeRedirectTarget(raw)).toBe(expected);
  });
});
