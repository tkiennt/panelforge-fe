import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminRoute, AppRoutes } from './routes';
import type { WorkspaceRole } from '@/types';

it('does not open the admin portal when the cached role disagrees with the session', () => {
  localStorage.setItem('userRole', 'ADMINISTRATOR');
  try {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path='/workspaces' element={<div data-testid='workspace-catalog' />} />
          <Route
            path='/admin'
            element={
              <AdminRoute currentRole='USER'>
                <div data-testid='admin-portal' />
              </AdminRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('workspace-catalog')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-portal')).not.toBeInTheDocument();
  } finally {
    localStorage.removeItem('userRole');
  }
});

vi.mock('@/shared/features/collaboration/MyWorkView', () => ({
  MyWorkView: () => <div data-testid='series-my-work' />,
}));

vi.mock('@/shared/features/contributor-series/ContributorSeriesOverview', () => {
  const MockContributorOverview = ({ role }: { role: string }) => {
    const location = useLocation();
    return (
      <div data-testid='contributor-series-overview' data-role={role}>
        {location.pathname}
        {location.search}
      </div>
    );
  };
  return { ContributorSeriesOverview: MockContributorOverview, default: MockContributorOverview };
});

vi.mock('@/shared/features/story/StoryOutlineView', () => ({
  default: () => <div data-testid='series-tab-story' />,
}));
vi.mock('@/shared/features/script-pool/ScriptPoolView', () => ({
  default: () => <div data-testid='series-tab-script-pool' />,
}));
vi.mock('@/shared/features/series-reader/SeriesReaderView', () => ({
  SeriesReaderView: ({ approvedOnly }: { approvedOnly?: boolean }) => (
    <div data-testid='series-reader-view' data-approved-only={String(Boolean(approvedOnly))} />
  ),
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn().mockResolvedValue([]),
    getSeriesById: vi.fn().mockResolvedValue({ id: 'ser-1', title: 'Series 1' }),
    getSeriesProgress: vi.fn().mockResolvedValue({ chapters: [] }),
  },
}));

vi.mock('@/shared/features/collaboration/NotificationBell', () => ({
  NotificationBell: () => <div data-testid='notification-bell' />,
}));

vi.mock('@/roles/producer/views/StudioScheduleView', () => {
  const MockSchedule = (props: { readOnly?: boolean; defaultScope?: string }) => (
    <div
      data-testid='studio-schedule-view'
      data-read-only={String(Boolean(props.readOnly))}
      data-scope={props.defaultScope ?? 'studio'}
    >
      Studio Schedule
    </div>
  );
  return { StudioScheduleView: MockSchedule, default: MockSchedule };
});

vi.mock('@/roles/producer/views/StudioMembersView', () => ({
  StudioMembersView: () => <div data-testid='studio-members-view'>Studio Members</div>,
  default: () => <div data-testid='studio-members-view'>Studio Members</div>,
}));

vi.mock('@/shared/features/series-work/SeriesWorkSlotsDialog', () => ({
  SeriesWorkSlotsDialog: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='series-work-slots-dialog' /> : null,
  useWorkSlots: () => ({ data: [] }),
  countSlotHolders: () => 0,
}));

vi.mock('@/roles/producer/views/SeriesOverviewView', () => ({
  SeriesOverviewView: () => <div data-testid='series-overview-view'>Series Overview</div>,
  default: () => <div data-testid='series-overview-view'>Series Overview</div>,
}));

vi.mock('@/roles/editor/views/series/EditorSeriesOverview', () => ({
  EditorSeriesOverview: () => (
    <div data-testid='editor-series-overview'>Editor Series Overview</div>
  ),
  default: () => <div data-testid='editor-series-overview'>Editor Series Overview</div>,
}));

vi.mock('@/roles/producer/views/StudioRevenueView', () => ({
  StudioRevenueView: () => <div data-testid='studio-revenue-view'>Studio Revenue</div>,
  default: () => <div data-testid='studio-revenue-view'>Studio Revenue</div>,
}));

vi.mock('@/roles/producer/views/SeriesRevenueView', () => ({
  SeriesRevenueView: () => <div data-testid='series-revenue-view'>Series Revenue</div>,
  default: () => <div data-testid='series-revenue-view'>Series Revenue</div>,
}));

vi.mock('@/roles/producer/views/StudioSettingsView', () => ({
  StudioSettingsView: () => <div data-testid='studio-settings-view'>Studio Settings</div>,
  default: () => <div data-testid='studio-settings-view'>Studio Settings</div>,
}));

vi.mock('@/roles/producer/views/ChapterProductionView', () => {
  const MockChapterProduction = () => {
    const location = useLocation();
    return <div data-testid='chapter-production-view'>Chapter Production {location.search}</div>;
  };
  return {
    ChapterProductionView: MockChapterProduction,
    default: MockChapterProduction,
  };
});

vi.mock('@/shared/views/StudioOverviewView', () => {
  const MockStudioOverview = () => {
    const location = useLocation();
    return <div data-testid='studio-overview-view'>Studio Overview {location.search}</div>;
  };
  return {
    StudioOverviewView: MockStudioOverview,
    default: MockStudioOverview,
  };
});

vi.mock('@/roles/editor/views/studio/EditorStudioOverview', () => ({
  EditorStudioOverview: () => <div data-testid='editor-studio-overview'>Editor Overview</div>,
}));

vi.mock('@/services/chapter.service', async (importOriginal) => {
  const { chapterService, ...original } =
    await importOriginal<typeof import('@/services/chapter.service')>();
  return {
    ...original,
    chapterService: {
      ...chapterService,
      getChaptersBySeries: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'c1',
            chapterNumber: 1,
            title: 'First story chapter',
            status: 'InProduction',
            isScriptFrozen: true,
          },
          {
            id: 'c2',
            chapterNumber: 2,
            title: 'Second story chapter',
            status: 'PreProduction',
            isScriptFrozen: false,
          },
        ],
        total: 2,
      }),
    },
  };
});

vi.mock('@/services/assignment.service', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/services/assignment.service')>();
  const lots = ['WRITER', 'ARTIST', 'LETTERER'].map((role) => ({
    id: role,
    assignedRole: role,
    seriesId: 'ser-1',
    chapterId: 'c1',
    stageName: { WRITER: 'Draft script', ARTIST: 'Ink', LETTERER: 'Letter' }[role],
    tasks: [{ id: role + '-task', pageNumber: 2, status: 'InProgress' }],
  }));
  return {
    ...original,
    assignmentService: {
      ...original.assignmentService,
      getMyTaskLots: vi.fn().mockResolvedValue(lots),
      getTaskGrid: vi.fn().mockResolvedValue({ stages: [], tasks: [], pages: [] }),
    },
  };
});

vi.mock('@/services/pipeline.service', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/services/pipeline.service')>();
  return {
    ...original,
    pipelineService: {
      ...original.pipelineService,
      getSeriesPipeline: vi.fn().mockResolvedValue({
        stages: [
          { id: 'ink', name: 'Ink', slug: 'ink', allowedRole: 'ARTIST', stageOrder: 1 },
          { id: 'letter', name: 'Letter', slug: 'letter', allowedRole: 'LETTERER', stageOrder: 2 },
        ],
      }),
    },
  };
});

vi.mock('@/roles/writer/views/script-editor/ScriptEditorView', () => ({
  default: function ScriptEditorMock() {
    return <div data-testid='script-editor'>{useLocation().search}</div>;
  },
}));

vi.mock('@/roles/artist/views/ArtistDeskView', () => ({
  ArtistDeskView: () => <div data-testid='artist-desk'>{useLocation().search}</div>,
}));

const LocationProbe = () => {
  const location = useLocation();
  return (
    <span data-testid='location-probe' hidden>
      {location.pathname}
      {location.search}
    </span>
  );
};

describe('Producer Routes & Redirects (prod-01)', () => {
  const defaultProps = {
    isAuthenticated: true,
    isReader: false,
    onReaderJoinedStudio: vi.fn().mockResolvedValue(undefined),
    onStudioUnlocked: vi.fn().mockResolvedValue(undefined),
    defaultRedirectPath: '/workspaces',
    handleSelectWorkspace: vi.fn(),
    currentUserInfo: {
      id: 'u1',
      name: 'Producer User',
      email: 'producer@test.com',
      role: 'USER' as any,
    },
    firebaseUser: null,
    currentRole: 'USER' as any,
    currentWorkspaceRole: 'PRODUCER' as any,
    activeProjectRoles: ['PRODUCER'],
    activeWorkspace: { id: 'ws-1', name: 'Studio Test' } as any,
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

  const renderRoutes = (
    initialUrl: string,
    propOverrides: Partial<React.ComponentProps<typeof AppRoutes>> = {},
  ) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialUrl]}>
          <AppRoutes {...defaultProps} {...propOverrides} />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('redirects series dashboard → overview', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/dashboard');
    // Test đầu tiên của file nạp các trang lazy lần đầu: cần chờ lâu hơn 1s mặc định.
    expect(
      await screen.findByTestId('series-overview-view', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  });

  // B1 (Kiên 29/12): mở series thì vào chỗ làm việc của khe việc; Tổng quan vẫn ở thanh tab.
  it.each<[WorkspaceRole, string]>([
    ['PRODUCER', '/workspaces/ws-1/series/ser-1/production'],
    ['WRITER', '/workspaces/ws-1/series/ser-1/script-pool'],
    ['ARTIST', '/workspaces/ws-1/series/ser-1/production'],
    ['LETTERER', '/workspaces/ws-1/series/ser-1/production'],
    ['EDITOR', '/workspaces/ws-1/series/ser-1/review-queue'],
  ])(
    'lands a verified %s on its work slot when opening the series',
    async (role, path) => {
      renderRoutes('/workspaces/ws-1/series/ser-1', {
        currentWorkspaceRole: role,
        activeProjectRoles: [role],
        activeWorkspace: {
          id: 'ws-1',
          name: 'Studio Test',
          currentUserRole: null,
        } as React.ComponentProps<typeof AppRoutes>['activeWorkspace'],
        verifiedSeriesRole: role,
      });
      await waitFor(() => expect(screen.getByTestId('location-probe').textContent).toBe(path), {
        timeout: 12_000,
      });
    },
    15_000,
  );

  // B4: người kiêm nhiều khe vào theo thứ tự Producer → Publisher → Duyệt → Kịch bản → Vẽ → Chữ.
  it.each<[string[], string]>([
    [['ARTIST', 'WRITER', 'EDITOR'], '/workspaces/ws-1/series/ser-1/review-queue'],
    [['ARTIST', 'WRITER'], '/workspaces/ws-1/series/ser-1/script-pool'],
  ])(
    'lands a member holding %j on the highest-priority slot',
    async (roles, path) => {
      renderRoutes('/workspaces/ws-1/series/ser-1', {
        currentWorkspaceRole: roles[0] as WorkspaceRole,
        activeProjectRoles: roles,
        activeWorkspace: {
          id: 'ws-1',
          name: 'Studio Test',
          currentUserRole: null,
        } as React.ComponentProps<typeof AppRoutes>['activeWorkspace'],
        verifiedSeriesRole: roles[0] as WorkspaceRole,
      });
      await waitFor(() => expect(screen.getByTestId('location-probe').textContent).toBe(path), {
        timeout: 12_000,
      });
    },
    15_000,
  );

  it.each<WorkspaceRole>(['WRITER', 'ARTIST', 'LETTERER'])(
    'redirects series my-work to the overview and keeps the query for %s',
    async (role) => {
      renderRoutes('/workspaces/ws-1/series/ser-1/my-work?chapterId=c1&taskId=t1', {
        currentWorkspaceRole: role,
        activeProjectRoles: [role],
      });
      const el = await screen.findByTestId('contributor-series-overview');
      expect(el).toHaveTextContent('/series/ser-1/overview?chapterId=c1&taskId=t1');
    },
  );

  it('keeps the Writer revision-request mode on my-work?view=feedback', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/my-work?view=feedback', {
      currentWorkspaceRole: 'WRITER',
      activeProjectRoles: ['WRITER'],
    });
    expect(await screen.findByTestId('series-my-work')).toBeInTheDocument();
    expect(screen.queryByTestId('contributor-series-overview')).not.toBeInTheDocument();
  });

  it('keeps series my-work for EDITOR', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/my-work', {
      currentWorkspaceRole: 'EDITOR',
      activeProjectRoles: ['EDITOR'],
    });
    expect(await screen.findByTestId('series-my-work')).toBeInTheDocument();
  });

  // Q6: Artist, Letterer đọc bộ truyện, chỉ chương đã duyệt; Writer đọc mọi chương.
  it.each<[WorkspaceRole, string]>([
    ['ARTIST', 'true'],
    ['LETTERER', 'true'],
    ['WRITER', 'false'],
  ])('opens Đọc bộ truyện for %s (approved only: %s)', async (role, approvedOnly) => {
    renderRoutes('/workspaces/ws-1/series/ser-1/read', {
      currentWorkspaceRole: role,
      activeProjectRoles: [role],
    });
    expect(await screen.findByTestId('series-reader-view')).toHaveAttribute(
      'data-approved-only',
      approvedOnly,
    );
  });

  it('offers a return to the studio when the server confirms there is no series role', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1', {
      currentWorkspaceRole: null,
      activeProjectRoles: [],
      verifiedSeriesRole: null,
    });
    expect(await screen.findByText('Bạn chưa được phân vai trong Series này.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại studio' }));
    expect(await screen.findByTestId('studio-overview-view')).toBeInTheDocument();
  });

  it('redirects reader-stats → revenue', async () => {
    renderRoutes('/workspaces/ws-1/reader-stats');
    expect(await screen.findByTestId('studio-revenue-view')).toBeInTheDocument();
  });

  it('redirects payments → revenue', async () => {
    renderRoutes('/workspaces/ws-1/payments');
    expect(await screen.findByTestId('studio-revenue-view')).toBeInTheDocument();
  });

  it('renders ChapterProductionView on production route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/production?chapter=c1&tab=pipeline');
    const el = await screen.findByTestId('chapter-production-view');
    expect(el).toHaveTextContent('chapter=c1');
    expect(el).toHaveTextContent('tab=pipeline');
  });

  it('redirects legacy chapters?chapterId=c1 → production?chapter=c1 for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/chapters?chapterId=c1');
    const el = await screen.findByTestId('chapter-production-view');
    expect(el).toHaveTextContent('chapter=c1');
  });

  it('sends PRODUCER from the chapter publishing screen to the post-production tab (R6)', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/chapters/c1/publishing');
    const el = await screen.findByTestId('chapter-production-view');
    expect(el).toHaveTextContent('chapter=c1');
    expect(el).toHaveTextContent('tab=postproduction');
  });

  it('waits for the series role before choosing a legacy redirect target', async () => {
    const view = renderRoutes('/workspaces/ws-1/series/ser-1/chapters?chapterId=c1', {
      roleResolved: false,
    } as any);
    expect(screen.queryByTestId('chapter-production-view')).not.toBeInTheDocument();
    view.unmount();
  });

  it.each<[WorkspaceRole, RegExp, string]>([
    ['ARTIST', /^mở bàn vẽ trang 2$/i, 'artist-desk'],
    ['WRITER', /^xem kịch bản$/i, 'script-editor'],
  ])(
    'opens the selected chapter in the existing desk for %s',
    async (role, openLabel, deskId) => {
      // The chapter frame and desks load lazily. Wait for each destination before checking it.
      const routeWait = { timeout: 10_000 };
      const selectedChapterRadio = () =>
        screen.findByRole('radio', { name: /first story chapter/i, checked: true }, routeWait);

      renderRoutes('/workspaces/ws-1/series/ser-1/production?chapter=c1', {
        currentWorkspaceRole: role,
        activeProjectRoles: [role],
      });
      expect(await selectedChapterRadio()).toBeInTheDocument();
      // CTR-05: khung chương chung hiện mọi chương của series, chương không có việc chỉ không có số việc.
      expect(screen.getByRole('radio', { name: /second story chapter/i })).toHaveAttribute(
        'aria-checked',
        'false',
      );
      expect(screen.queryByTestId(deskId)).not.toBeInTheDocument();
      if (role === 'ARTIST')
        expect(screen.queryByText('Letter', { exact: true })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: openLabel }));
      expect(await screen.findByTestId(deskId, {}, routeWait)).toHaveTextContent('chapterId=c1');
      expect(screen.getByTestId('focus-workspace-layout')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('focus-series-link'));
      // Spec V3 §13: Writer về Tổng quan series; vai khác về chương vừa mở.
      if (role === 'WRITER') {
        expect(
          await screen.findByTestId('contributor-series-overview', {}, routeWait),
        ).toBeInTheDocument();
        return;
      }
      expect(await selectedChapterRadio()).toBeInTheDocument();
    },
    35_000,
  );

  it('lets Artist browse other chapters and preserves the drawing pre-production guard', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/production', {
      currentWorkspaceRole: 'ARTIST',
      activeProjectRoles: ['ARTIST'],
    });
    const chapter = await screen.findByRole('radio', { name: /second story chapter/i });
    fireEvent.click(chapter);
    expect(chapter).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mở bàn vẽ/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('author-chapter-production')).toBeInTheDocument();
  });

  it('keeps the Letterer production entry and its chapter query', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/production?chapter=c1', {
      currentWorkspaceRole: 'LETTERER',
      activeProjectRoles: ['LETTERER'],
    });
    expect(await screen.findByTestId('letterer-chapter-production')).toBeInTheDocument();
    expect(screen.getByTestId('location-probe')).toHaveTextContent('chapter=c1');
  });

  it('redirects the Artist V2 workspace picker to the chapter grid', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/workspace?tab=progress&chapterId=c1', {
      currentWorkspaceRole: 'ARTIST',
      activeProjectRoles: ['ARTIST'],
    });
    expect(await screen.findByTestId('author-chapter-production')).toBeInTheDocument();
    const probe = screen.getByTestId('location-probe').textContent ?? '';
    const [pathname, search = ''] = probe.split('?');
    expect(pathname).toBe('/workspaces/ws-1/series/ser-1/production');
    const params = new URLSearchParams(search);
    expect(params.get('chapter')).toBe('c1');
    expect(params.get('tab')).toBe('grid');
  });

  it('renders the editable studio-wide schedule for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/schedule');
    const view = await screen.findByTestId('studio-schedule-view');
    expect(view).toHaveAttribute('data-read-only', 'false');
    expect(view).toHaveAttribute('data-scope', 'studio');
  });

  // CTR-10: một màn Lịch cho mọi vai; Editor xem chỉ đọc, mặc định series của mình.
  it('renders the shared read-only schedule scoped to my series for EDITOR', async () => {
    renderRoutes('/workspaces/ws-1/schedule', {
      currentWorkspaceRole: 'EDITOR' as any,
      activeProjectRoles: ['EDITOR'],
    });
    const view = await screen.findByTestId('studio-schedule-view');
    expect(view).toHaveAttribute('data-read-only', 'true');
    expect(view).toHaveAttribute('data-scope', 'mine');
  });

  it('renders StudioMembersView on members route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/members');
    expect(await screen.findByTestId('studio-members-view')).toBeInTheDocument();
  });

  // Plan 41: cấp studio không còn vai Editor; người không phải Producer bị chặn ở màn nhân sự.
  it('blocks a studio member without a studio role from members', async () => {
    renderRoutes('/workspaces/ws-1/members', {
      currentWorkspaceRole: null,
      activeProjectRoles: [],
    });
    expect(await screen.findByTestId('workspace-role-forbidden')).toBeInTheDocument();
    expect(screen.queryByTestId('studio-members-view')).not.toBeInTheDocument();
  });

  it('opens the series overview with Assign work on the old crew route (RDS-V02)', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/crew');
    expect(await screen.findByTestId('series-work-slots-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('series-overview-view')).toBeInTheDocument();
    expect(screen.getByTestId('series-header')).toBeInTheDocument();
  });

  it.each(['script-pool', 'story'])(
    'renders the %s tab under the series header for PRODUCER (RDS-V01)',
    async (tab) => {
      renderRoutes(`/workspaces/ws-1/series/ser-1/${tab}`);
      expect(await screen.findByTestId(`series-tab-${tab}`)).toBeInTheDocument();
      expect(screen.getByTestId(`series-header-tab-${tab}`)).toHaveAttribute(
        'aria-selected',
        'true',
      );
    },
  );

  // RDS-V22, V30, V50: mọi vai sáng tác và Publisher đều xem được tab Cốt truyện.
  it.each(['ARTIST', 'LETTERER', 'PUBLISHER'])(
    'lets %s through the story tab role gate',
    async (role) => {
      renderRoutes('/workspaces/ws-1/series/ser-1/story', {
        currentWorkspaceRole: role as any,
        activeProjectRoles: [role],
      });
      expect(await screen.findByTestId('series-tab-story')).toBeInTheDocument();
    },
  );

  it('renders StudioSettingsView on settings route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/settings');
    expect(await screen.findByTestId('studio-settings-view')).toBeInTheDocument();
  });

  it('sends the retired series settings route to the series overview', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/settings');
    expect(await screen.findByTestId('series-overview-view')).toBeInTheDocument();
  });

  it('renders SeriesRevenueView on series revenue route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/revenue');
    expect(await screen.findByTestId('series-revenue-view')).toBeInTheDocument();
  });

  it('redirects retired ai-images route to series overview for PRODUCER and EDITOR (TASK-456.17)', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/ai-images');
    expect(await screen.findByTestId('series-overview-view')).toBeInTheDocument();
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/workspaces/ws-1/series/ser-1/overview',
    );

    renderRoutes('/workspaces/ws-1/series/ser-1/ai-images', {
      currentWorkspaceRole: 'EDITOR' as any,
      activeProjectRoles: ['EDITOR'],
    });
    expect(await screen.findByTestId('editor-series-overview')).toBeInTheDocument();
  });
});
