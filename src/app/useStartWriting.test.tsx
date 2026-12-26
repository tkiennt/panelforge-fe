import React, { useCallback, useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from './routes';
import { useStartWriting } from './useStartWriting';
import { workspaceService, type WorkspaceDto } from '@/services/workspace.service';

// Plan 40 P1-5: Độc giả bấm *Bàn viết* thì vào `/writer`, `ReaderGate` không đá về `/catalog`.

configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 40_000 });

vi.mock('@/roles/reader/layout/ReaderLayout', () => ({
  ReaderLayout: ({ onStartWriting }: { onStartWriting?: () => Promise<void> }) => (
    <>
      <button type='button' data-testid='open-writing-desk' onClick={() => void onStartWriting?.()}>
        desk
      </button>
      <Outlet />
    </>
  ),
}));
vi.mock('@/roles/reader/views/PublicCatalogView', () => ({
  PublicCatalogView: () => <div data-testid='catalog' />,
}));
vi.mock('@/roles/writer/views/WriterDashboardView', () => ({
  WriterDashboardView: () => <div data-testid='writer-dashboard' />,
  default: () => <div data-testid='writer-dashboard' />,
}));
vi.mock('@/shared/features/collaboration/NotificationBell', () => ({
  NotificationBell: () => null,
}));

const personal = {
  id: 'ws-personal',
  name: 'Personal',
  kind: 'Personal',
  currentUserRole: 'WRITER',
} as WorkspaceDto;

let current = '';
const Where = () => {
  const location = useLocation();
  useEffect(() => {
    current = location.pathname;
  }, [location]);
  return null;
};

const routeProps = {
  isAuthenticated: true,
  onReaderJoinedStudio: vi.fn(),
  onStudioUnlocked: vi.fn(),
  defaultRedirectPath: '/catalog',
  handleSelectWorkspace: vi.fn(),
  currentUserInfo: { id: 'u1', name: 'Reader', email: 'r@test.com', role: 'USER' as any },
  firebaseUser: null,
  currentRole: 'USER' as const,
  currentWorkspaceRole: null,
  activeProjectRoles: [],
  activeWorkspace: null,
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

/** Giống `App.tsx`: `isReader` lấy từ `useReaderAccount`, `markStudioMember` hạ về false. */
const ReaderApp = () => {
  const [isReader, setIsReader] = useState<boolean | null>(true);
  const markStudioMember = useCallback(() => setIsReader(false), []);
  const startWriting = useStartWriting(markStudioMember);
  return <AppRoutes {...routeProps} isReader={isReader} onStartWriting={startWriting} />;
};

const renderReader = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/catalog']}>
        <ReaderApp />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('Độc giả mở Bàn viết (plan 40 A+)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('chưa viết ở đâu: tạo không gian viết riêng rồi vào /writer', async () => {
    vi.spyOn(workspaceService, 'fetchMyWorkspaces').mockResolvedValue([]);
    const create = vi
      .spyOn(workspaceService, 'createPersonalWorkspace')
      .mockResolvedValue(personal);
    renderReader();
    fireEvent.click(await screen.findByTestId('open-writing-desk'));
    expect(await screen.findByTestId('writer-dashboard')).toBeInTheDocument();
    expect(current).toBe('/writer');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('409 PERSONAL_WORKSPACE_EXISTS: vào không gian đã có', async () => {
    vi.spyOn(workspaceService, 'fetchMyWorkspaces').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'createPersonalWorkspace').mockRejectedValue(
      Object.assign(new Error('exists'), { code: 'PERSONAL_WORKSPACE_EXISTS' }),
    );
    const list = vi.spyOn(workspaceService, 'getMyWorkspaces').mockResolvedValue([personal]);
    renderReader();
    fireEvent.click(await screen.findByTestId('open-writing-desk'));
    expect(await screen.findByTestId('writer-dashboard')).toBeInTheDocument();
    expect(current).toBe('/writer');
    expect(list).toHaveBeenCalled();
  });

  it('đã có không gian riêng: không tạo thêm', async () => {
    vi.spyOn(workspaceService, 'fetchMyWorkspaces').mockResolvedValue([personal]);
    const create = vi.spyOn(workspaceService, 'createPersonalWorkspace');
    renderReader();
    fireEvent.click(await screen.findByTestId('open-writing-desk'));
    expect(await screen.findByTestId('writer-dashboard')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('lỗi khác: ở lại /catalog', async () => {
    vi.spyOn(workspaceService, 'fetchMyWorkspaces').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'createPersonalWorkspace').mockRejectedValue(new Error('down'));
    renderReader();
    fireEvent.click(await screen.findByTestId('open-writing-desk'));
    await waitFor(() => expect(workspaceService.createPersonalWorkspace).toHaveBeenCalled());
    expect(screen.getByTestId('catalog')).toBeInTheDocument();
    expect(current).toBe('/catalog');
  });
});
