import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { LandingPageView } from './LandingPageView';
import { useLandingGate } from '../landing/LandingGate';

vi.mock('./LoginPage', () => ({
  LoginPage: ({ onLoginSuccess }: { onLoginSuccess: (r: unknown) => void }) => (
    <button type='button' onClick={() => onLoginSuccess({ token: 't', user: { id: 'u1' } })}>
      fake-login
    </button>
  ),
}));
vi.mock('./RegisterPage', () => ({
  RegisterPage: () => <p>fake-register</p>,
}));
vi.mock('@/shared/modals/ChapterReaderModal', () => ({
  ChapterReaderModal: ({ onUnlock }: { onUnlock: () => void }) => (
    <button type='button' onClick={onUnlock}>
      fake-unlock
    </button>
  ),
}));
vi.mock('../landing/reader/LandingReaderSections', () => ({
  LandingReaderSections: () => {
    const { requireAuth, openReader } = useLandingGate();
    return (
      <div>
        <button type='button' onClick={() => openReader('s1', 'c3')}>
          read-preview
        </button>
        <button
          type='button'
          onClick={() => requireAuth({ type: 'BUY_CHAPTER', seriesId: 's1', chapterId: 'c3' })}
        >
          buy-chapter
        </button>
      </div>
    );
  },
}));
vi.mock('../landing/studio/LandingStudioSections', () => ({
  LandingStudioSections: () => {
    const { requireAuth } = useLandingGate();
    return (
      <button type='button' onClick={() => requireAuth({ type: 'BUY_STUDIO_PLAN', planId: 'p9' })}>
        buy-plan
      </button>
    );
  },
}));

const Where = () => {
  const location = useLocation();
  return <p data-testid='where'>{location.pathname + location.search}</p>;
};

const renderLanding = (props: Parameters<typeof LandingPageView>[0] = {}) =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path='/' element={<LandingPageView {...props} />} />
        <Route path='*' element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.setItem('panelforge_lang', 'vi');
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof matchMedia;
});

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe('LandingPageView – cổng đăng nhập', () => {
  it('khách bấm Mở Studio: mở hộp đăng nhập theo ngữ cảnh Studio và lưu việc đang chờ', async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByTestId('nav-open-studio'));

    expect(screen.getByTestId('auth-gate-modal')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Đăng nhập để mở Studio' })).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem('pf_pending_action') || '{}')).toEqual({
      type: 'OPEN_STUDIO',
    });
  });

  it('đăng nhập xong thì chuyển tới đúng gói đã chọn và xoá việc đang chờ', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    renderLanding({ onLoginSuccess });

    await user.click(screen.getByRole('button', { name: 'buy-plan' }));
    expect(screen.getByRole('heading', { name: 'Đăng nhập để mở Studio' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'fake-login' }));

    expect(onLoginSuccess).toHaveBeenCalledWith(
      { token: 't', user: { id: 'u1' } },
      '/catalog/pricing?plan=p9',
    );
    expect(sessionStorage.getItem('pf_pending_action')).toBeNull();
  });

  it('mở khóa chương: ngữ cảnh mở khóa, đăng nhập xong về đúng chương', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    renderLanding({ onLoginSuccess });

    await user.click(screen.getByRole('button', { name: 'buy-chapter' }));
    expect(
      screen.getByRole('heading', { name: 'Đăng nhập để mở khoá chương' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'fake-login' }));

    expect(onLoginSuccess.mock.calls[0][1]).toBe('/catalog?series=s1&chapter=c3');
  });

  it('đọc thử không cần đăng nhập; nút mở khóa trong trình đọc mới mở cổng', async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole('button', { name: 'read-preview' }));
    expect(screen.queryByTestId('auth-gate-modal')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'fake-unlock' }));
    expect(screen.getByTestId('auth-gate-modal')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'fake-unlock' })).not.toBeInTheDocument();
  });

  it('nút Đăng nhập trên thanh điều hướng không gắn việc nào, đóng hộp thì xoá việc đang chờ', async () => {
    const user = userEvent.setup();
    const onLoginSuccess = vi.fn();
    renderLanding({ onLoginSuccess });

    await user.click(screen.getByTestId('nav-open-studio'));
    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(sessionStorage.getItem('pf_pending_action')).toBeNull();

    await user.click(screen.getAllByRole('button', { name: 'Đăng nhập' })[0]);
    expect(screen.getByRole('heading', { name: 'Đăng nhập PanelForge' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'fake-login' }));
    expect(onLoginSuccess.mock.calls[0][1]).toBeUndefined();
  });

  it('đã đăng nhập: requireAuth chuyển thẳng tới trang thanh toán, không mở hộp', async () => {
    const user = userEvent.setup();
    renderLanding({ isAuthenticated: true });

    await user.click(screen.getByRole('button', { name: 'buy-plan' }));

    expect(screen.queryByTestId('auth-gate-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/catalog/pricing?plan=p9');
  });
});
