import React, { useEffect } from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { configure, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from './routes';
import type { WorkspaceRole } from '@/types';
import { assignmentService } from '@/services/assignment.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { workspaceService } from '@/services/workspace.service';
import { seriesService } from '@/services/series.service';

// TASK-42.6 #5, #6 (plan 17 §4.2): route 4 cấp của Writer / Artist / Letterer, mỗi đường cũ tới màn
// cuối bằng đúng một lần chuyển hướng.

// Lần đầu tới mỗi route, Vitest biên dịch module lazy của route đó; máy bận thì mất hơn 3 giây chờ mặc định.
configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 40_000 });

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
vi.mock('@/shared/features/series-work/SeriesWorkSlotsDialog', () => ({
  SeriesWorkSlotsDialog: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='series-work-slots-dialog' /> : null,
  useWorkSlots: () => ({ data: [] }),
  countSlotHolders: () => 0,
}));
vi.mock('@/shared/features/production/ContributorChapterFrame', () => ({
  ContributorChapterFrame: ({ role }: { role: string }) => (
    <div data-testid='contributor-chapter-frame' data-role={role} />
  ),
}));
vi.mock('@/roles/writer/views/WriterPersonalSeriesView', () => ({
  WriterPersonalSeriesView: () => <div data-testid='writer-personal-series' />,
}));
vi.mock('@/roles/writer/views/WriterDashboardView', () => ({
  WriterDashboardView: () => <div data-testid='writer-dashboard' />,
  default: () => <div data-testid='writer-dashboard' />,
}));
vi.mock('@/roles/writer/views/script-editor/ScriptEditorView', () => ({
  ScriptEditorView: () => <div data-testid='script-editor' />,
  default: () => <div data-testid='script-editor' />,
}));
vi.mock('@/roles/producer/views/StudioScheduleView', () => ({
  StudioScheduleView: () => <div data-testid='studio-schedule-view' />,
  default: () => <div data-testid='studio-schedule-view' />,
}));
vi.mock('@/shared/views/MyWorkHubView', () => ({
  MyWorkHubView: () => <div data-testid='my-work-hub' />,
}));
vi.mock('@/roles/editor/views/studio/EditorReviewQueueView', () => ({
  EditorReviewQueueView: () => <div data-testid='editor-review-queue' />,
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

const renderAs = (
  role: WorkspaceRole | null,
  url: string,
  inSeries = true,
  overrides: Partial<React.ComponentProps<typeof AppRoutes>> = {},
) => {
  visited.length = 0;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <AppRoutes
          {...baseProps}
          currentWorkspaceRole={role}
          activeProjectRoles={role ? [role] : []}
          activeWorkspace={{ id: 'ws-1', name: 'Studio', currentUserRole: null } as any}
          verifiedSeriesRole={inSeries ? role : undefined}
          {...overrides}
        />
        <History />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const ROLES: WorkspaceRole[] = ['WRITER', 'ARTIST', 'LETTERER'];
const DESK_ROLES: WorkspaceRole[] = ['ARTIST', 'LETTERER'];
const S = '/workspaces/ws-1/series/ser-1';

/** Đã tới `target` và chỉ qua một lần chuyển hướng (hoặc không chuyển khi `from` là đích). */
const expectLanded = async (from: string, target: string) => {
  await waitFor(() => expect(visited.at(-1)).toBe(target));
  expect(visited).toEqual(from === target ? [target] : [from, target]);
};

const splitUrl = (url: string) => {
  const idx = url.indexOf('?');
  return idx === -1
    ? { pathname: url, params: new URLSearchParams() }
    : { pathname: url.slice(0, idx), params: new URLSearchParams(url.slice(idx + 1)) };
};

const sortedEntries = (params: URLSearchParams) =>
  Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));

const expectOneHopTo = async (from: string, expected: string) => {
  await waitFor(() => expect(visited.length).toBeGreaterThanOrEqual(2));
  expect(visited).toHaveLength(2);
  expect(visited[0]).toBe(from);
  const actual = splitUrl(visited[1]);
  const exp = splitUrl(expected);
  expect(actual.pathname).toBe(exp.pathname);
  expect(sortedEntries(actual.params)).toEqual(sortedEntries(exp.params));
  return visited[1];
};

describe('Route 4 cấp của Writer / Artist / Letterer (TASK-42.6)', () => {
  it.each(['overview', 'dashboard'])(
    'shows a load error on %s when Series details are unavailable',
    async (page) => {
      renderAs(null, `${S}/${page}`, true, {
        seriesUnavailable: true,
      });
      expect(await screen.findByText('Không tải được thông tin Series.')).toBeInTheDocument();
      expect(screen.queryByTestId('contributor-series-overview')).not.toBeInTheDocument();
      await expectLanded(`${S}/${page}`, `${S}/overview`);
    },
  );

  it('keeps the access denied message when the member lacks permission', async () => {
    renderAs(null, `${S}/overview`);
    expect(await screen.findByText('Không có quyền truy cập')).toBeInTheDocument();
    expect(screen.queryByText('Không tải được thông tin Series.')).not.toBeInTheDocument();
  });

  describe.each(ROLES)('%s', (role) => {
    it('series index → chỗ làm việc của khe việc, một bước (B1)', async () => {
      renderAs(role, S);
      await expectLanded(S, role === 'WRITER' ? `${S}/script-pool` : `${S}/production`);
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
      expect(await screen.findByTestId('contributor-chapter-frame')).toHaveAttribute(
        'data-role',
        role,
      );
      await expectLanded(`${S}/production?chapter=chap-1`, `${S}/production?chapter=chap-1`);
    });

    // c428570d: bảng việc cấp series của vai này gộp vào tab Bảng việc của khung chương.
    it('board cũ → tab Bảng việc của khung chương, giữ bộ lọc, một bước', async () => {
      renderAs(role, `${S}/board?flags=overdue`);
      await screen.findByTestId('contributor-chapter-frame');
      await expectOneHopTo(`${S}/board?flags=overdue`, `${S}/production?tab=grid&flags=overdue`);
    });

    it('work cũ → tab Bảng việc của khung chương, một bước', async () => {
      renderAs(role, `${S}/work`);
      await screen.findByTestId('contributor-chapter-frame');
      await expectOneHopTo(`${S}/work`, `${S}/production?tab=grid`);
    });

    it('route crew cũ mở Tổng quan series; chỉ Producer có Phân việc (plan 41)', async () => {
      renderAs(role, `${S}/crew`);
      await screen.findByTestId('contributor-series-overview');
      expect(screen.queryByTestId('series-work-slots-dialog')).not.toBeInTheDocument();
      await expectLanded(`${S}/crew`, `${S}/overview?crew=1`);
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

type PickerCase = {
  role: WorkspaceRole;
  from: string;
  expected: string;
  testId: 'contributor-chapter-frame' | 'contributor-series-overview' | 'focus-workspace-layout';
};

const PICKER_CASES: PickerCase[] = [
  {
    role: 'WRITER',
    from: '/script?chapterId=chap-1&page=3',
    expected: '/script/editor?chapterId=chap-1',
    testId: 'focus-workspace-layout',
  },
  ...(['/script', '/script/editor'] as const).map((from) => ({
    role: 'WRITER' as const,
    from,
    expected: '/overview',
    testId: 'contributor-series-overview' as const,
  })),
  ...DESK_ROLES.map((role) => ({
    role,
    from: '/script?chapterId=chap-1&page=3',
    expected: '/production?chapter=chap-1&tab=script&page=3',
    testId: 'contributor-chapter-frame' as const,
  })),
  {
    role: 'WRITER',
    from: '/artist?chapter=chap-1',
    expected: '/production?chapter=chap-1&tab=work',
    testId: 'contributor-chapter-frame',
  },
  {
    role: 'ARTIST',
    from: '/artist?chapter=chap-1&page=2',
    expected: '/production?chapter=chap-1&tab=work&page=2',
    testId: 'contributor-chapter-frame',
  },
  {
    role: 'LETTERER',
    from: '/artist?chapter=chap-1',
    expected: '/production?chapter=chap-1&tab=letter',
    testId: 'contributor-chapter-frame',
  },
  ...(['WRITER', 'ARTIST'] as const).map((role) => ({
    role,
    from: '/letterer?chapter=chap-1',
    expected: '/production?chapter=chap-1&tab=work',
    testId: 'contributor-chapter-frame' as const,
  })),
  {
    role: 'LETTERER',
    from: '/letterer?chapter=chap-1&page=4',
    expected: '/production?chapter=chap-1&tab=letter&page=4',
    testId: 'contributor-chapter-frame',
  },
  ...ROLES.map((role) => ({
    role,
    from: '/workspace?chapterId=chap-1',
    expected: '/production?chapter=chap-1&tab=grid',
    testId: 'contributor-chapter-frame' as const,
  })),
  ...ROLES.map((role) => ({
    role,
    from: '/workspace?tab=crew',
    expected: '/overview?crew=1',
    testId: 'contributor-series-overview' as const,
  })),
  ...DESK_ROLES.map((role) => ({
    role,
    from: '/script',
    expected: '/production?tab=script',
    testId: 'contributor-chapter-frame' as const,
  })),
];

describe('TASK-42.6 #4 — V2 chapter pickers', () => {
  it.each(PICKER_CASES)(
    '$role: $from → $expected (1 hop, stays)',
    async ({ role, from, expected, testId }) => {
      const startUrl = `${S}${from}`;
      const expectedUrl = `${S}${expected}`;
      const first = renderAs(role, startUrl);
      const landed = await expectOneHopTo(startUrl, expectedUrl);
      first.unmount();

      renderAs(role, landed);
      const el = await screen.findByTestId(testId);
      if (testId === 'contributor-chapter-frame') {
        expect(el).toHaveAttribute('data-role', role);
      }
      await expectLanded(landed, landed);
    },
  );
});

describe('spec V3 §13 — Writer không có tầng Studio', () => {
  beforeEach(() => {
    vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([]);
    vi.spyOn(chapterEditionService, 'getMyEditionTasks').mockResolvedValue([]);
  });
  const mine = (over: object) =>
    vi
      .spyOn(workspaceService, 'fetchMyWorkspaces')
      .mockResolvedValue([
        { id: 'ws-1', name: 'Studio', kind: 'Studio', currentUserRole: 'WRITER', ...over },
      ] as never);

  it('người chỉ làm Writer: /workspaces/ws-1 → /writer lọc theo studio', async () => {
    mine({});
    renderAs('WRITER', '/workspaces/ws-1', false);
    expect(await screen.findByTestId('writer-dashboard')).toBeInTheDocument();
    await waitFor(() => expect(visited.at(-1)).toBe('/writer?studio=ws-1'));
  });

  it('không gian viết riêng → /writer; tài khoản còn vai khác giữ trang Studio', async () => {
    mine({ kind: 'Personal' });
    const personal = renderAs('WRITER', '/workspaces/ws-1', false);
    expect(await screen.findByTestId('writer-dashboard')).toBeInTheDocument();
    expect(visited.at(-1)).toBe('/writer');
    personal.unmount();

    mine({});
    vi.mocked(workspaceService.fetchMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Studio', kind: 'Studio', currentUserRole: 'WRITER' },
      { id: 'ws-2', name: 'Khác', kind: 'Studio', currentUserRole: 'EDITOR' },
    ] as never);
    renderAs('WRITER', '/workspaces/ws-1', false);
    expect(await screen.findByTestId('studio-overview-view')).toBeInTheDocument();
    expect(visited.at(-1)).toBe('/workspaces/ws-1');
  });

  it('không gian viết riêng không có Sản xuất chương: có chương mở trình soạn, không thì Tổng quan series', async () => {
    mine({ kind: 'Personal' });
    const withChapter = renderAs('WRITER', `${S}/production?chapter=chap-1&tab=work`);
    await waitFor(() => expect(visited.at(-1)).toBe(`${S}/script/editor?chapterId=chap-1`));
    withChapter.unmount();
    renderAs('WRITER', `${S}/production`);
    expect(await screen.findByTestId('writer-personal-series')).toBeInTheDocument();
    expect(screen.queryByTestId('contributor-series-overview')).toBeNull();
    await waitFor(() => expect(visited.at(-1)).toBe(`${S}/overview`));
  });
});

// Plan 41: vai duyệt nằm ở series; cấp studio người duyệt chỉ là thành viên (không có vai).
describe('Cần duyệt cấp studio', () => {
  it('mở cho thành viên được giao duyệt ở một series của studio', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValueOnce([
      { workspaceId: 'ws-1', seriesId: 'ser-1', myRole: 'Editor', myWorkTypes: ['Review'] } as any,
    ]);
    renderAs(null, '/workspaces/ws-1/review-queue', false);
    expect(await screen.findByTestId('editor-review-queue')).toBeInTheDocument();
  });

  it('B4: mở cho người giữ cả Kịch bản và Duyệt dù vai đơn là Writer', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValueOnce([
      {
        workspaceId: 'ws-1',
        seriesId: 'ser-1',
        myRole: 'Writer',
        myWorkTypes: ['Script', 'Review'],
      } as any,
    ]);
    renderAs(null, '/workspaces/ws-1/review-queue', false);
    expect(await screen.findByTestId('editor-review-queue')).toBeInTheDocument();
  });

  it('chặn thành viên không duyệt series nào của studio', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValueOnce([
      { workspaceId: 'ws-2', seriesId: 'ser-9', myRole: 'Editor', myWorkTypes: ['Review'] } as any,
      { workspaceId: 'ws-1', seriesId: 'ser-1', myRole: 'Editor', myWorkTypes: ['Script'] } as any,
    ]);
    renderAs(null, '/workspaces/ws-1/review-queue', false);
    expect(await screen.findByTestId('workspace-role-forbidden')).toBeInTheDocument();
  });
});
