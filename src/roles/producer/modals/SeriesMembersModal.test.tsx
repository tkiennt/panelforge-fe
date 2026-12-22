import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SeriesMembersModal } from './SeriesMembersModal';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesMembers: vi.fn(),
    getSeriesCandidates: vi.fn(),
    addSeriesMember: vi.fn(),
    updateSeriesMember: vi.fn(),
    removeSeriesMember: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
    getWorkspaceById: vi.fn().mockResolvedValue({ id: 'ws-1', name: 'Studio Workspace' }),
  },
}));

vi.mock('@/shared/context/ConfirmContext', () => ({
  useConfirm: () => vi.fn().mockResolvedValue(true),
}));

vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    showToast: vi.fn(),
  }),
}));

const openCandidates = async () => fireEvent.click(await screen.findByTestId('crew-toggle-add'));

describe('SeriesMembersModal - Phân quyền và gán nhân sự 2 cấp', () => {
  const mockSeriesMembers = [
    {
      id: 'sm-1',
      seriesId: 'series-123',
      userId: 'user-writer',
      fullName: 'Aka Akasaka',
      email: 'aka@studio.com',
      avatarUrl: null,
      seriesRole: 'Writer',
      joinedAt: '2026-10-01T00:00:00Z',
    },
  ];

  const mockWorkspaceMembers = [
    {
      userId: 'user-writer',
      fullName: 'Aka Akasaka',
      email: 'aka@studio.com',
      role: 'Member',
      isOwner: false,
      status: 'Active' as const,
      joinedAt: '2026-09-01T00:00:00Z',
    },
    {
      userId: 'user-artist',
      fullName: 'Tatsuki Fujimoto',
      email: 'tatsuki@studio.com',
      role: 'Artist',
      isOwner: false,
      status: 'Active' as const,
      joinedAt: '2026-09-01T00:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([...mockSeriesMembers]);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([...mockWorkspaceMembers]);
    // API ứng viên: thành viên Studio đang hoạt động, kèm cờ đã ở trong Series.
    vi.mocked(seriesService.getSeriesCandidates).mockImplementation(async (seriesId) => {
      const crew = await seriesService.getSeriesMembers('ws-1', seriesId);
      const studio = await workspaceService.getMembers('ws-1');
      return studio
        .filter((m) => m.status === 'Active')
        .map((m) => ({
          userId: m.userId,
          fullName: m.fullName,
          email: m.email,
          workspaceRole: m.role,
          isAlreadyMember: crew.some((c) => c.userId === m.userId),
        })) as never;
    });
    vi.mocked(seriesService.addSeriesMember).mockResolvedValue({
      id: 'sm-2',
      seriesId: 'series-123',
      userId: 'user-artist',
      fullName: 'Tatsuki Fujimoto',
      email: 'tatsuki@studio.com',
      avatarUrl: null,
      seriesRole: 'Artist',
      joinedAt: '2026-10-21T00:00:00Z',
    });
    vi.mocked(seriesService.removeSeriesMember).mockResolvedValue();
  });

  it('render danh sách thành viên hiện có của bộ truyện', async () => {
    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Aka Akasaka')).toBeInTheDocument();
      expect(screen.getByText('aka@studio.com')).toBeInTheDocument();
      expect(screen.getAllByText('Writer (Biên kịch)').length).toBeGreaterThan(0);
    });
  });

  it('hiện Publisher active của Studio ở khối chỉ xem mà không gọi getStudioPublishers', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      ...mockWorkspaceMembers,
      {
        userId: 'user-pub',
        fullName: 'Grace Publisher',
        email: 'publisher@example.com',
        role: 'Publisher',
        isOwner: false,
        status: 'Active' as const,
        joinedAt: '2026-09-01T00:00:00Z',
      },
      {
        userId: 'user-pub-pending',
        fullName: 'Pending Publisher',
        email: 'pending-pub@example.com',
        role: 'Publisher',
        isOwner: false,
        status: 'Pending' as const,
        joinedAt: '2026-09-01T00:00:00Z',
      },
    ]);

    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );

    const publisherBlock = await screen.findByTestId('series-publisher-user-pub');
    expect(publisherBlock).toHaveTextContent('Grace Publisher');
    expect(screen.queryByTestId('series-publisher-user-pub-pending')).not.toBeInTheDocument();
    expect(workspaceService).not.toHaveProperty('getStudioPublishers');
  });

  it('không hiển thị ứng viên có vai trò Publisher ở cột ứng viên', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      ...mockWorkspaceMembers,
      {
        userId: 'user-pub',
        fullName: 'Grace Publisher',
        email: 'publisher@example.com',
        role: 'Publisher',
        isOwner: false,
        status: 'Active' as const,
        joinedAt: '2026-09-01T00:00:00Z',
      },
    ]);

    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );
    await openCandidates();

    await waitFor(() => {
      expect(screen.getByText('Tatsuki Fujimoto')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('candidate-role-user-pub')).not.toBeInTheDocument();
    expect(screen.getByText(/1 người/i)).toBeInTheDocument();
  });

  it('mặc định chọn đúng vai trò studio Writer cho ứng viên Writer và gửi seriesRole Writer khi thêm', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      {
        userId: 'user-writer-2',
        fullName: 'Naoki Urasawa',
        email: 'naoki@studio.com',
        role: 'Writer',
        isOwner: false,
        status: 'Active' as const,
        joinedAt: '2026-09-01T00:00:00Z',
      },
    ]);

    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );
    await openCandidates();

    const roleSelect = (await screen.findByTestId(
      'candidate-role-user-writer-2',
    )) as HTMLSelectElement;
    expect(roleSelect.value).toBe('Writer');

    const addBtn = screen.getByRole('button', { name: /^Thêm/ });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(seriesService.addSeriesMember).toHaveBeenCalledWith('ws-1', 'series-123', {
        userId: 'user-writer-2',
        seriesRole: 'Writer',
      });
    });
  });

  it('chỉ hiển thị thành viên workspace chưa có trong series để thêm', async () => {
    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );
    await openCandidates();

    await waitFor(() => {
      expect(screen.getByText(/1 người/i)).toBeInTheDocument();
    });

    // Check Tatsuki Fujimoto hiển thị trực quan trong danh sách sẵn sàng
    expect(screen.getByText('Tatsuki Fujimoto')).toBeInTheDocument();
  });

  it('gọi seriesService.addSeriesMember khi bấm nút Thêm vào truyện của ứng viên', async () => {
    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );
    await openCandidates();

    await waitFor(() => {
      expect(screen.getByText('Aka Akasaka')).toBeInTheDocument();
      expect(screen.getByText('Tatsuki Fujimoto')).toBeInTheDocument();
    });

    const addBtn = screen.getByRole('button', { name: /^Thêm/ });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(seriesService.addSeriesMember).toHaveBeenCalledWith('ws-1', 'series-123', {
        userId: 'user-artist',
        seriesRole: 'Artist',
      });
    });
  });

  it('gọi seriesService.removeSeriesMember khi bấm nút xóa thành viên', async () => {
    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Aka Akasaka')).toBeInTheDocument();
    });

    const deleteBtn = screen.getByTitle(/Xoá thành viên/i);
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(seriesService.removeSeriesMember).toHaveBeenCalledWith(
        'ws-1',
        'series-123',
        'user-writer',
      );
    });
  });

  it('không hiển thị nút xóa và nút đổi role cho thành viên Producer', async () => {
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      ...mockSeriesMembers,
      {
        id: 'sm-producer',
        seriesId: 'series-123',
        userId: 'user-producer',
        fullName: 'Makoto Shinkai',
        email: 'shinkai@studio.com',
        avatarUrl: null,
        seriesRole: 'Producer',
        joinedAt: '2026-10-01T00:00:00Z',
      },
    ]);

    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Makoto Shinkai')).toBeInTheDocument();
    });

    // Vai Producer chỉ là chữ, kèm lý do không đổi được
    expect(
      screen.getByTitle('Producer là thành viên quản trị mặc định (không thể sửa hoặc xoá)'),
    ).toBeInTheDocument();

    // Producer không có select đổi vai trò hay nút xoá; thành viên thường có select đổi vai trò và nút xoá
    expect(screen.queryByTestId('member-role-select-user-producer')).not.toBeInTheDocument();
    expect(screen.getByTestId('member-role-select-user-writer')).toBeInTheDocument();
    expect(screen.getAllByTitle(/Xoá thành viên/i)).toHaveLength(1);
  });

  it('gọi seriesService.updateSeriesMember khi đổi vai trò thành viên trong series', async () => {
    vi.mocked(seriesService.updateSeriesMember).mockResolvedValue({
      ...mockSeriesMembers[0],
      seriesRole: 'Editor',
    });

    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );

    const roleSelect = (await screen.findByTestId(
      'member-role-select-user-writer',
    )) as HTMLSelectElement;
    expect(roleSelect.value).toBe('Writer');

    fireEvent.change(roleSelect, { target: { value: 'Editor' } });

    await waitFor(() => {
      expect(seriesService.updateSeriesMember).toHaveBeenCalledWith(
        'ws-1',
        'series-123',
        'user-writer',
        { seriesRole: 'Editor' },
      );
    });
  });

  it('hiển thị chính xác tên Workspace khi toàn bộ thành viên đã được gán vào Series (không để lộ {workspaceName})', async () => {
    // Tất cả thành viên workspace (Aka Akasaka) đều đã nằm trong seriesMembers
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([...mockSeriesMembers]);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockWorkspaceMembers[0]]); // user-writer

    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        workspaceName='Manga Studio Pro'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );
    await openCandidates();

    await waitFor(() => {
      expect(
        screen.getByText('Tất cả thành viên Manga Studio Pro đã được gán vào Series.'),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Mời thêm thành viên vào Manga Studio Pro để mở rộng đội ngũ.'),
      ).toBeInTheDocument();
    });

    // Tuyệt đối không để lộ placeholder {workspaceName}
    expect(screen.queryByText(/\{workspaceName\}/i)).not.toBeInTheDocument();
  });
});
