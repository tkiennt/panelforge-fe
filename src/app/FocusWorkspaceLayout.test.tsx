import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render as renderUi, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { FocusStudioHeaderBar, FocusWorkspaceLayout } from './FocusWorkspaceLayout';
import { CurrentUser } from './AppShell';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: { getMyWork: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getMyEditionTasks: vi.fn().mockResolvedValue([]) },
}));

const render = (ui: React.ReactElement) =>
  renderUi(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('FocusWorkspaceLayout Component', () => {
  const dummyUser: CurrentUser = {
    name: 'Kishimoto M.',
    role: 'USER',
    workspaceRole: 'ARTIST' as any,
    activeRoles: ['ARTIST'],
    avatarInitials: 'KM',
  };

  const renderLayout = (route = '/workspaces/ws-1/series/ser-1/artist?chapterId=01') => {
    return render(
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route
            element={
              <FocusWorkspaceLayout
                currentUser={dummyUser}
                activeWorkspace={{ id: 'ws-1', name: 'Manga Studio X' }}
                activeSeries={{ id: 'ser-1', title: 'Chainsaw Blade', subtitle: 'Arc 1' }}
              />
            }
          >
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/artist'
              element={<div data-testid='artist-desk-content'>Artist Desk Screen</div>}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
  };

  it('renders FocusWorkspaceLayout with system warm-paper header colors, series/chapter links, and no technical jargon', () => {
    renderLayout();

    const layout = screen.getByTestId('focus-workspace-layout');
    expect(layout).toHaveClass('bg-studio-canvas', 'text-studio-ink');

    const header = screen.getByTestId('focus-studio-header');
    expect(header).toHaveClass('bg-studio-paper-pure', 'border-studio-line-soft');
    expect(screen.queryByTestId('focus-back-btn')).not.toBeInTheDocument();

    // Artist desk: series link returns to the chapter in production (like Letterer)
    const seriesLink = screen.getByTestId('focus-series-link');
    expect(seriesLink).toHaveTextContent('Chainsaw Blade');
    expect(seriesLink).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=01',
    );

    // Chapter breadcrumb points directly to chapter workspace
    const chapterBreadcrumb = screen.getByTestId('focus-chapter-breadcrumb');
    expect(chapterBreadcrumb).toHaveTextContent('Chương 01');
    expect(screen.getByTestId('focus-chapter-link')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=01',
    );

    // No technical jargon visible
    expect(
      screen.queryByText(/SHA-256|CAS|DPI|B5 Master|Zen Mode|Manga B5 Desk/i),
    ).not.toBeInTheDocument();

    // Content is rendered and AppShellSidebar is present in Writer Studio design
    expect(screen.getByTestId('artist-desk-content')).toBeInTheDocument();
    expect(screen.getByTestId('app-shell-sidebar')).toBeInTheDocument();
  });

  it('collapses the app sidebar on the artist drawing desk and lets the user open it for the visit', () => {
    localStorage.removeItem('pf.sidebar.collapsed');
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist/desk?chapterId=01']}>
        <Routes>
          <Route
            element={
              <FocusWorkspaceLayout
                currentUser={dummyUser}
                activeWorkspace={{ id: 'ws-1', name: 'Manga Studio X' }}
                activeSeries={{ id: 'ser-1', title: 'Chainsaw Blade', subtitle: 'Arc 1' }}
              />
            }
          >
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
              element={<div data-testid='artist-desk-content'>Desk</div>}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('app-shell-sidebar')).toHaveAttribute('data-collapsed', 'true');
    expect(localStorage.getItem('pf.sidebar.collapsed')).toBeNull();
  });

  it('keeps the remembered sidebar state outside the drawing desk', () => {
    localStorage.removeItem('pf.sidebar.collapsed');
    renderLayout();
    expect(screen.getByTestId('app-shell-sidebar')).toHaveAttribute('data-collapsed', 'false');
  });

  it('supports toggling full focus mode on and off cleanly for artist desk', () => {
    renderLayout();

    const focusBtn = screen.getByTestId('focus-zen-toggle-btn');
    expect(focusBtn).toHaveTextContent('Tập trung');
    fireEvent.click(focusBtn);

    expect(screen.queryByTestId('focus-studio-header')).not.toBeInTheDocument();
    const exitPill = screen.getByTestId('focus-zen-pill');
    expect(exitPill).toHaveTextContent('Thoát (F)');

    fireEvent.click(screen.getByText(/Thoát \(F\)/i));
    expect(screen.getByTestId('focus-studio-header')).toBeInTheDocument();
    expect(screen.queryByTestId('focus-zen-pill')).not.toBeInTheDocument();
  });

  it('keeps the shared navigation in the Letterer desk without duplicating its header', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/letterer/desk?chapter=01']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/letterer/desk'
            element={
              <FocusWorkspaceLayout
                currentUser={{ ...dummyUser, workspaceRole: 'LETTERER', activeRoles: ['LETTERER'] }}
                activeWorkspace={{ id: 'ws-1', name: 'Manga Studio X' }}
                activeSeries={{ id: 'ser-1', title: 'Chainsaw Blade', subtitle: 'Arc 1' }}
              >
                <div data-testid='letterer-desk-content' />
              </FocusWorkspaceLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const sidebar = within(screen.getByTestId('app-shell-sidebar'));
    // TASK-42.6 #1: cấp series của Letterer mở đầu bằng Tổng quan series (không còn mục Việc của tôi).
    expect(sidebar.getByRole('link', { name: 'Tổng quan Series' })).toHaveAttribute(
      'href',
      '#/workspaces/ws-1/series/ser-1/overview',
    );
    expect(sidebar.getByRole('link', { name: 'Lịch' })).toHaveAttribute(
      'href',
      '#/workspaces/ws-1/schedule?series=ser-1',
    );
    expect(screen.getByTestId('letterer-desk-content')).toBeInTheDocument();
    expect(screen.queryByTestId('focus-studio-header')).not.toBeInTheDocument();
    // Cùng khung với bàn vẽ: sidebar app thu gọn, có dòng báo khi màn hẹp.
    expect(screen.getByTestId('app-shell-sidebar')).toHaveAttribute('data-collapsed', 'true');
    expect(screen.getByTestId('focus-desk-narrow-notice')).toHaveClass('md:hidden');
  });

  it('reuses and updates the persisted sidebar theme in focus routes', () => {
    localStorage.setItem('pf.sidebar.theme', 'ocean');
    renderLayout();

    const sidebar = screen.getByTestId('app-shell-sidebar');
    expect(sidebar).toHaveAttribute('data-sb-theme', 'ocean');

    fireEvent.click(within(sidebar).getByTestId('sidebar-user-menu-btn'));
    fireEvent.click(screen.getByTestId('sidebar-theme-paper'));

    expect(sidebar).toHaveAttribute('data-sb-theme', 'paper');
    expect(localStorage.getItem('pf.sidebar.theme')).toBe('paper');
    localStorage.removeItem('pf.sidebar.theme');
  });

  it('hides focus mode button and zen toggle UI for writer script editor, and renders clean breadcrumb with suffix', () => {
    const writerUser: CurrentUser = {
      name: 'Arata K.',
      role: 'USER',
      workspaceRole: 'WRITER' as any,
      activeRoles: ['WRITER'],
      avatarInitials: 'AK',
    };

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/script/editor?chapterId=05']}>
        <Routes>
          <Route
            element={
              <FocusWorkspaceLayout
                currentUser={writerUser}
                activeWorkspace={{ id: 'ws-1', name: 'Studio MAPPA' }}
                activeSeries={{ id: 'ser-1', title: 'Shibuya Overdrive' }}
              />
            }
          >
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/script/editor'
              element={<div data-testid='script-editor-content'>Script Editor Screen</div>}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    // Focus mode toggle button is NOT present in writer editor
    expect(screen.queryByTestId('focus-zen-toggle-btn')).not.toBeInTheDocument();

    // Pressing 'F' does NOT enter zen mode
    fireEvent.keyDown(window, { key: 'f' });
    expect(screen.getByTestId('focus-studio-header')).toBeInTheDocument();
    expect(screen.queryByTestId('focus-zen-pill')).not.toBeInTheDocument();

    // Topbar omits redundant Studio back crumb (sidebar already has "Về Sảnh Studio")
    expect(screen.queryByTestId('focus-back-btn')).not.toBeInTheDocument();

    // Series link
    expect(screen.getByTestId('focus-series-link')).toHaveTextContent('Shibuya Overdrive');
    expect(screen.getByTestId('focus-series-link')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/overview',
    );

    // Chapter breadcrumb has (Kịch bản) suffix
    const chapterBreadcrumb = screen.getByTestId('focus-chapter-breadcrumb');
    expect(chapterBreadcrumb).toHaveTextContent(/Chương 05.*\(Kịch bản\)/);

    // No stage stepper when stages is empty
    expect(screen.queryByTestId('focus-stage-stepper')).not.toBeInTheDocument();
  });

  it('Editor focus sidebar uses the shared series menu without script links (CTR-08)', () => {
    const editorUser: CurrentUser = {
      name: 'Vũ Biên Tập',
      role: 'USER',
      workspaceRole: 'EDITOR' as any,
      activeRoles: ['EDITOR'],
      avatarInitials: 'VB',
    };

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/chapters/ch-1/review/scroll']}>
        <Routes>
          <Route
            element={
              <FocusWorkspaceLayout
                currentUser={editorUser}
                activeWorkspace={{ id: 'ws-1', name: 'Studio Moonlight' }}
                activeSeries={{ id: 'ser-1', title: 'Demo Duyệt Editor' }}
              />
            }
          >
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/review/scroll'
              element={<div data-testid='scroll-review-content'>Scroll Review</div>}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const sidebar = screen.getByTestId('app-shell-sidebar');
    // Cùng menu series với khung studio (buildNav, plan 17 §3.7).
    expect(within(sidebar).getByRole('link', { name: 'Việc của tôi' })).toHaveAttribute(
      'href',
      expect.stringContaining('/workspaces/ws-1/series/ser-1/review-queue'),
    );
    expect(within(sidebar).getByText('Tổng quan Series')).toBeInTheDocument();
    expect(within(sidebar).getByText('Series Bible')).toBeInTheDocument();
    expect(within(sidebar).getByText('Sản xuất chương')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Bàn duyệt')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Kiểm tra & Hiệu đính')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Việc đang làm')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText(/Kịch bản/i)).not.toBeInTheDocument();
  });
});

describe('FocusStudioHeaderBar stage stepper', () => {
  it('keeps batch submission in the artist menu when replacing a submitted page', () => {
    render(
      <MemoryRouter>
        <FocusStudioHeaderBar
          pathname='/workspaces/ws-1/series/ser-1/artist/desk'
          userRole='ARTIST'
          headerConfig={{
            onResubmitStage: () => undefined,
            onSubmitStage: () => undefined,
            showWithdrawButton: true,
            withdrawInMenu: true,
            saveState: 'saved',
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('focus-resubmit-btn').closest('[popover]')).toBeNull();
    expect(screen.getByTestId('focus-submit-stage-btn').closest('[popover]')).toBeTruthy();
    expect(screen.queryByTestId('focus-save-state')).not.toBeInTheDocument();
  });
  const renderStepper = (pencilCompleted?: boolean) =>
    render(
      <MemoryRouter>
        <FocusStudioHeaderBar
          pathname='/workspaces/ws-1/series/ser-1/artist/desk'
          userRole='ARTIST'
          headerConfig={{
            stages: [
              { id: 'st-pencil', key: 'pencil', label: 'Pencil', completed: pencilCompleted },
              { id: 'st-ink', key: 'ink', label: 'Ink' },
              { id: 'st-color', key: 'color', label: 'Color' },
            ],
            currentStageIndex: 1,
            onSelectStage: () => undefined,
          }}
        />
      </MemoryRouter>,
    );

  it('shows an earlier stage as awaiting approval when it is not approved yet', () => {
    renderStepper(false);
    const pencil = screen.getByTestId('focus-stage-step-0');
    expect(pencil).toHaveAttribute('data-stage-state', 'awaiting-approval');
    expect(pencil).toHaveTextContent('chờ duyệt');
    expect(screen.getByTestId('focus-stage-step-1')).toHaveAttribute('data-stage-state', 'current');
  });

  it('marks the deadline meta as overdue when the desk says so', () => {
    render(
      <MemoryRouter>
        <FocusStudioHeaderBar
          pathname='/workspaces/ws-1/series/ser-1/artist/desk'
          userRole='ARTIST'
          workspaceId='ws-1'
          seriesId='ser-1'
          headerConfig={{
            chapters: [{ id: 'ch-7', chapterNumber: 7 }],
            currentChapterId: 'ch-7',
            chapterMeta: 'Hạn 09/12/2026',
            isChapterMetaOverdue: true,
          }}
        />
      </MemoryRouter>,
    );
    const meta = screen.getByTestId('focus-chapter-meta');
    expect(meta).toHaveAttribute('data-overdue', 'true');
    expect(meta).toHaveClass('text-studio-danger');
  });

  it('keeps an earlier stage completed when no approval info is given', () => {
    renderStepper(undefined);
    expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
      'data-stage-state',
      'completed',
    );
  });
});
