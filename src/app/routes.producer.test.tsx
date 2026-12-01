import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from './routes';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn().mockResolvedValue([]),
    getSeriesById: vi.fn().mockResolvedValue({ id: 'ser-1', title: 'Series 1' }),
  },
}));

vi.mock('@/shared/features/collaboration/NotificationBell', () => ({
  NotificationBell: () => <div data-testid='notification-bell' />,
}));

vi.mock('@/roles/producer/views/StudioScheduleView', () => ({
  StudioScheduleView: () => <div data-testid='studio-schedule-view'>Studio Schedule</div>,
  default: () => <div data-testid='studio-schedule-view'>Studio Schedule</div>,
}));

vi.mock('@/roles/producer/views/StudioMembersView', () => ({
  StudioMembersView: () => <div data-testid='studio-members-view'>Studio Members</div>,
  default: () => <div data-testid='studio-members-view'>Studio Members</div>,
}));

vi.mock('@/roles/producer/views/SeriesCrewView', () => ({
  SeriesCrewView: () => <div data-testid='series-crew-view'>Series Crew</div>,
  default: () => <div data-testid='series-crew-view'>Series Crew</div>,
}));

vi.mock('@/roles/producer/views/SeriesDashboardView', () => ({
  SeriesDashboardView: () => <div data-testid='series-overview-view'>Series Overview</div>,
  default: () => <div data-testid='series-overview-view'>Series Overview</div>,
}));

vi.mock('@/roles/producer/views/SeriesOverviewView', () => ({
  SeriesOverviewView: () => <div data-testid='series-overview-view'>Series Overview</div>,
  default: () => <div data-testid='series-overview-view'>Series Overview</div>,
}));

vi.mock('@/roles/producer/views/ProducerReaderStatsView', () => ({
  ProducerReaderStatsView: () => <div data-testid='producer-revenue-view'>Producer Revenue</div>,
  default: () => <div data-testid='producer-revenue-view'>Producer Revenue</div>,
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

vi.mock('@/roles/producer/views/SeriesSettingsView', () => ({
  SeriesSettingsView: () => <div data-testid='series-settings-view'>Series Settings</div>,
  default: () => <div data-testid='series-settings-view'>Series Settings</div>,
}));

vi.mock('@/roles/producer/views/ProducerChapterManagementView', () => {
  const MockProducerChapters = () => {
    const location = useLocation();
    return <div data-testid='producer-chapters-view'>Producer Chapters {location.search}</div>;
  };
  return {
    ProducerChapterManagementView: MockProducerChapters,
    default: MockProducerChapters,
  };
});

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

vi.mock('@/roles/editor/views/studio/EditorScheduleView', () => ({
  EditorScheduleView: () => <div data-testid='editor-schedule-view'>Editor Schedule</div>,
}));

vi.mock('@/roles/editor/views/studio/EditorStudioOverview', () => ({
  EditorStudioOverview: () => <div data-testid='editor-studio-overview'>Editor Overview</div>,
}));

vi.mock('@/services/chapter.service', async (importOriginal) => {
  const { chapterService, ...original } = await importOriginal<typeof import('@/services/chapter.service')>();
  return {
    ...original,
    chapterService: {
      ...chapterService,
      getChaptersBySeries: vi.fn().mockResolvedValue({
        items: [{ id: 'c1', chapterNumber: 1, title: 'Chapter 1', status: 'InProduction', isScriptFrozen: true }],
        total: 1,
      }),
    },
  };
});

vi.mock('@/roles/writer/views/ScriptEditorView', () => ({
  default: () => <div data-testid='script-editor'>{useLocation().search}</div>,
}));

vi.mock('@/roles/artist/views/ArtistDeskView', () => ({
  ArtistDeskView: () => <div data-testid='artist-desk'>{useLocation().search}</div>,
}));

vi.mock('@/roles/letterer/views/production/LettererChapterProductionView', () => ({
  LettererChapterProductionView: () => {
    const location = useLocation();
    return <div data-testid='letterer-chapter-production'>{location.search}</div>;
  },
}));

vi.mock('@/shared/features/production-workspace/WorkspaceView', () => ({
  WorkspaceView: () => <div data-testid='shared-production-workspace' />,
}));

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

  const renderRoutes = (initialUrl: string, propOverrides: Partial<typeof defaultProps> = {}) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialUrl]}>
          <AppRoutes {...defaultProps} {...propOverrides} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('redirects series dashboard → overview', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/dashboard');
    expect(await screen.findByTestId('series-overview-view')).toBeInTheDocument();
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

  it.each([
    ['ARTIST', 'artist-chapter-card-1', 'artist-desk'],
    ['WRITER', 'chapter-card-1', 'script-editor'],
  ])('opens the selected chapter in the focused desk for %s', async (role, cardId, deskId) => {
    renderRoutes('/workspaces/ws-1/series/ser-1/production?chapter=c1', {
      currentWorkspaceRole: role,
      activeProjectRoles: [role],
    });
    const card = await screen.findByTestId(cardId);
    expect(card).toHaveAttribute('aria-current', 'true');
    fireEvent.click(card);
    expect(await screen.findByTestId(deskId)).toHaveTextContent('chapterId=c1');
    expect(screen.getByTestId('focus-workspace-layout')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('focus-series-link'));
    expect(await screen.findByTestId(cardId)).toHaveAttribute('aria-current', 'true');
  });

  it('keeps the Letterer production entry and its chapter query', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/production?chapter=c1', {
      currentWorkspaceRole: 'LETTERER',
      activeProjectRoles: ['LETTERER'],
    });
    expect(await screen.findByTestId('letterer-chapter-production')).toHaveTextContent('chapter=c1');
  });

  it('keeps the shared grid accessible for Artist', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/workspace?tab=progress&chapterId=c1', {
      currentWorkspaceRole: 'ARTIST',
      activeProjectRoles: ['ARTIST'],
    });
    expect(await screen.findByTestId('shared-production-workspace')).toBeInTheDocument();
  });

  it('renders StudioScheduleView on schedule route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/schedule');
    expect(await screen.findByTestId('studio-schedule-view')).toBeInTheDocument();
  });

  // Editor có màn lịch hạn riêng (E03), không dùng tab schedule của Studio Hub.
  it('renders EditorScheduleView on schedule route for EDITOR (E03)', async () => {
    renderRoutes('/workspaces/ws-1/schedule', {
      currentWorkspaceRole: 'EDITOR' as any,
      activeProjectRoles: ['EDITOR'],
    });
    expect(await screen.findByTestId('editor-schedule-view')).toBeInTheDocument();
    expect(screen.queryByTestId('studio-schedule-view')).not.toBeInTheDocument();
  });

  it('renders StudioMembersView on members route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/members');
    expect(await screen.findByTestId('studio-members-view')).toBeInTheDocument();
  });

  // Editor không có màn nhân sự studio; trang chủ studio của Editor là E01 /overview.
  it('sends EDITOR from members to EditorStudioOverview (E01)', async () => {
    renderRoutes('/workspaces/ws-1/members', {
      currentWorkspaceRole: 'EDITOR' as any,
      activeProjectRoles: ['EDITOR'],
    });
    expect(await screen.findByTestId('editor-studio-overview')).toBeInTheDocument();
    expect(screen.queryByTestId('studio-members-view')).not.toBeInTheDocument();
  });

  it('renders SeriesCrewView on crew route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/crew');
    expect(await screen.findByTestId('series-crew-view')).toBeInTheDocument();
  });

  it('renders StudioSettingsView on settings route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/settings');
    expect(await screen.findByTestId('studio-settings-view')).toBeInTheDocument();
  });

  it('renders SeriesSettingsView on series settings route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/settings');
    expect(await screen.findByTestId('series-settings-view')).toBeInTheDocument();
  });

  it('renders SeriesRevenueView on series revenue route for PRODUCER', async () => {
    renderRoutes('/workspaces/ws-1/series/ser-1/revenue');
    expect(await screen.findByTestId('series-revenue-view')).toBeInTheDocument();
  });
});
