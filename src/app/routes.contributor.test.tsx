import React, { useEffect } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from './routes';
import type { WorkspaceRole } from '@/types';

// TASK-42.6 #5, #6 (plan 17 §4.2): route 4 cấp của Writer / Artist / Letterer, mỗi đường cũ tới màn
// cuối bằng đúng một lần chuyển hướng.

vi.mock('@/shared/features/contributor-series/ContributorSeriesOverview', () => {
  const Mock = ({ role }: { role: string }) => (
    <div data-testid='contributor-series-overview' data-role={role} />
  );
  return { ContributorSeriesOverview: Mock, default: Mock };
});
vi.mock('@/shared/features/collaboration/MyWorkView', () => ({
  MyWorkView: () => <div data-testid='series-my-work' />,
}));
vi.mock('@/shared/views/StudioOverviewView', () => ({
  StudioOverviewView: () => <div data-testid='studio-overview-view' />,
  default: () => <div data-testid='studio-overview-view' />,
}));
vi.mock('@/shared/features/task-board/TaskBoard', () => ({
  default: () => <div data-testid='task-board' />,
}));
vi.mock('@/shared/features/series-crew/SeriesMembersView', () => ({
  SeriesMembersView: () => <div data-testid='series-members-view' />,
}));
vi.mock('@/shared/features/production/AuthorChapterProductionView', () => ({
  AuthorChapterProductionView: ({ role }: { role: string }) => (
    <div data-testid='author-chapter-production' data-role={role} />
  ),
}));
vi.mock('@/roles/letterer/views/production/LettererChapterProductionView', () => ({
  LettererChapterProductionView: () => <div data-testid='letterer-chapter-production' />,
}));
vi.mock('@/roles/producer/views/StudioScheduleView', () => ({
  StudioScheduleView: () => <div data-testid='studio-schedule-view' />,
  default: () => <div data-testid='studio-schedule-view' />,
}));
vi.mock('@/shared/views/MyWorkHubView', () => ({
  MyWorkHubView: () => <div data-testid='my-work-hub' />,
}));
vi.mock('@/shared/features/collaboration/NotificationBell', () => ({
  NotificationBell: () => <div data-testid='notification-bell' />,
}));
vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn().mockResolvedValue([]),
    getMySeries: vi.fn().mockResolvedValue([]),
    getSeriesById: vi.fn().mockResolvedValue({ id: 'ser-1', title: 'Series 1' }),
    getSeriesProgress: vi.fn().mockResolvedValue({ chapters: [] }),
  },
}));

/** Ghi mọi location đã đi qua: đường cũ + một lần chuyển hướng = đúng 2 mục. */
const visited: string[] = [];
const History = () => {
  const location = useLocation();
  useEffect(() => {
    visited.push(location.pathname + location.search);
  }, [location]);
  return null;
};

const baseProps = {
  isAuthenticated: true,
  isReader: false,
  onReaderJoinedStudio: vi.fn().mockResolvedValue(undefined),
  onStudioUnlocked: vi.fn().mockResolvedValue(undefined),
  defaultRedirectPath: '/workspaces',
  handleSelectWorkspace: vi.fn(),
  currentUserInfo: { id: 'u1', name: 'Member', email: 'm@test.com', role: 'USER' as any },
  firebaseUser: null,
  currentRole: 'USER' as any,
  activeProject: null,
  setActiveProject: vi.fn(),
  handleLogout: vi.fn(),
  showToast: vi.fn(),
  setIsTwoFactorModalOpen: vi.fn(),
  setIsChangePasswordModalOpen: vi.fn(),
  members: [],
  setMembers: vi.fn(),
  handleInviteMember: vi.fn(),
  assistants: [],
  provenanceLogs: [],
  handleAddEntity: vi.fn(),
};

const renderAs = (role: WorkspaceRole, url: string, inSeries = true) => {
  visited.length = 0;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <AppRoutes
          {...baseProps}
          currentWorkspaceRole={role}
          activeProjectRoles={[role]}
          activeWorkspace={{ id: 'ws-1', name: 'Studio', currentUserRole: null } as any}
          verifiedSeriesRole={inSeries ? role : undefined}
        />
        <History />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const ROLES: WorkspaceRole[] = ['WRITER', 'ARTIST', 'LETTERER'];
const S = '/workspaces/ws-1/series/ser-1';

/** Đã tới `target` và chỉ qua một lần chuyển hướng (hoặc không chuyển khi `from` là đích). */
const expectLanded = async (from: string, target: string) => {
  await waitFor(() => expect(visited.at(-1)).toBe(target));
  expect(visited).toEqual(from === target ? [target] : [from, target]);
};

describe('Route 4 cấp của Writer / Artist / Letterer (TASK-42.6)', () => {
  describe.each(ROLES)('%s', (role) => {
    it('series index → tổng quan series, một bước', async () => {
      renderAs(role, S);
      const el = await screen.findByTestId('contributor-series-overview');
      expect(el).toHaveAttribute('data-role', role);
      await expectLanded(S, `${S}/overview`);
    });

    it('tổng quan series là màn cuối', async () => {
      renderAs(role, `${S}/overview`);
      expect(await screen.findByTestId('contributor-series-overview')).toHaveAttribute(
        'data-role',
        role,
      );
      await expectLanded(`${S}/overview`, `${S}/overview`);
    });

    it('dashboard cũ → tổng quan series, một bước', async () => {
      renderAs(role, `${S}/dashboard`);
      await screen.findByTestId('contributor-series-overview');
      await expectLanded(`${S}/dashboard`, `${S}/overview`);
    });

    it('my-work của series → tổng quan series, một bước', async () => {
      renderAs(role, `${S}/my-work`);
      await screen.findByTestId('contributor-series-overview');
      await expectLanded(`${S}/my-work`, `${S}/overview`);
    });

    it('khung chương giữ tham số chương, không chuyển hướng', async () => {
      renderAs(role, `${S}/production?chapter=chap-1`);
      if (role === 'LETTERER') {
        expect(await screen.findByTestId('letterer-chapter-production')).toBeInTheDocument();
      } else {
        expect(await screen.findByTestId('author-chapter-production')).toHaveAttribute(
          'data-role',
          role,
        );
      }
      await expectLanded(`${S}/production?chapter=chap-1`, `${S}/production?chapter=chap-1`);
    });

    it('board cũ → bảng việc series, giữ bộ lọc, một bước', async () => {
      renderAs(role, `${S}/board?flags=overdue`);
      await screen.findByTestId('task-board');
      await expectLanded(`${S}/board?flags=overdue`, `${S}/work?flags=overdue`);
    });

    it('bảng việc series là màn cuối', async () => {
      renderAs(role, `${S}/work`);
      await screen.findByTestId('task-board');
      await expectLanded(`${S}/work`, `${S}/work`);
    });

    it('Nhân sự series mở danh sách thành viên', async () => {
      renderAs(role, `${S}/crew`);
      expect(await screen.findByTestId('series-members-view')).toBeInTheDocument();
      await expectLanded(`${S}/crew`, `${S}/crew`);
    });

    it.each(['/workspaces/ws-1/overview', '/workspaces/ws-1/series'])(
      'studio: %s → tổng quan studio, một bước',
      async (from) => {
        renderAs(role, from, false);
        await screen.findByTestId('studio-overview-view');
        await expectLanded(from, '/workspaces/ws-1');
      },
    );

    it.each(['my-work', 'schedule', 'board'])(
      'studio: trang %s (đích của đổi studio) là màn cuối',
      async (page) => {
        renderAs(role, `/workspaces/ws-1/${page}`, false);
        await waitFor(() => expect(visited.length).toBeGreaterThan(0));
        await expectLanded(`/workspaces/ws-1/${page}`, `/workspaces/ws-1/${page}`);
      },
    );
  });

  it('Writer giữ chế độ góp ý ở my-work?view=feedback, không chuyển hướng', async () => {
    renderAs('WRITER', `${S}/my-work?view=feedback`);
    expect(await screen.findByTestId('series-my-work')).toBeInTheDocument();
    await expectLanded(`${S}/my-work?view=feedback`, `${S}/my-work?view=feedback`);
  });
});
