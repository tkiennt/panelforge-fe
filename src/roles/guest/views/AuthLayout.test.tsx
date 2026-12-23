import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';

vi.mock('./LandingPageView', () => ({ LandingPageView: () => <div data-testid='landing' /> }));

const Where = () => <div data-testid='where'>{useLocation().pathname + useLocation().search}</div>;

const renderAt = (entries: string[]) =>
  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Routes>
        <Route path='/login' element={<AuthLayout mode='login' />} />
        <Route path='*' element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe('AuthLayout đóng dialog', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('bị đẩy từ trang cần đăng nhập (?redirect) thì đóng về trang chủ, không quay lại trang riêng tư', async () => {
    renderAt([
      '/workspaces/ws-1/series/se-1/workspace',
      '/login?redirect=%2Fworkspaces%2Fws-1%2Fseries%2Fse-1%2Fworkspace',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('redirect tới trang công khai (catalog) thì quay về đó', async () => {
    renderAt(['/login?redirect=%2Fcatalog']);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('where')).toHaveTextContent('/catalog');
  });

  it('redirect tới trang độc giả cần đăng nhập (Thư viện) thì đóng về trang chủ, không lặp lại /login', async () => {
    renderAt(['/login?redirect=%2Fcatalog%2Flibrary']);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('backdrop={null} chỉ vẽ hộp đăng nhập, không kèm landing page (trang nền do route vẽ)', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthLayout mode='login' backdrop={null} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('auth-gate-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('landing')).not.toBeInTheDocument();
  });

  it('mặc định vẫn vẽ landing page phía sau', () => {
    renderAt(['/login']);
    expect(screen.getByTestId('landing')).toBeInTheDocument();
  });
});
