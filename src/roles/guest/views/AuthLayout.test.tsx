import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { AuthLayout } from './AuthLayout';

vi.mock('./LandingPageView', () => ({ LandingPageView: () => <div /> }));
vi.mock('../components/VersionedBlueprintVisual', () => ({ VersionedBlueprintVisual: () => null }));

const Where = () => <div data-testid='where'>{useLocation().pathname + useLocation().search}</div>;

const renderAt = (entries: string[]) =>
  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <I18nProvider>
        <Routes>
          <Route
            path='/login'
            element={
              <AuthLayout mode='login'>
                <div>form</div>
              </AuthLayout>
            }
          />
          <Route path='*' element={<Where />} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );

describe('AuthLayout đóng dialog', () => {
  beforeEach(() => {
    document.body.style.overflow = '';
    localStorage.removeItem('panelforge_lang');
  });

  it('đổi ngôn ngữ ngay trong hộp thoại đăng nhập', async () => {
    renderAt(['/login']);
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.click(dialog.getByTestId('lang-btn-en'));
    expect(dialog.getByTestId('lang-btn-en')).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('panelforge_lang')).toBe('en');
  });

  it('bị đẩy từ trang cần đăng nhập (?redirect) thì đóng về trang chủ, không quay lại trang riêng tư', async () => {
    renderAt([
      '/workspaces/ws-1/series/se-1/workspace',
      '/login?redirect=%2Fworkspaces%2Fws-1%2Fseries%2Fse-1%2Fworkspace',
    ]);
    await userEvent.click(screen.getByTestId('auth-close-btn'));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('redirect tới trang công khai (catalog) thì quay về đó', async () => {
    renderAt(['/login?redirect=%2Fcatalog']);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('where')).toHaveTextContent('/catalog');
  });
});
