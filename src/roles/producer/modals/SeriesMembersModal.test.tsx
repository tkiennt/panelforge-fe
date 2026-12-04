import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SeriesMembersModal } from './SeriesMembersModal';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesMembers: vi.fn(),
    addSeriesMember: vi.fn(),
    updateSeriesMember: vi.fn(),
    removeSeriesMember: vi.fn(),
  },
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
    getStudioPublishers: vi.fn(),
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
    vi.mocked(workspaceService.getStudioPublishers).mockResolvedValue([
      {
        userId: 'user-pub',
        fullName: 'Grace Publisher',
        email: 'publisher@example.com',
        avatarUrl: null,
        isGranted: true,
        grantedAt: '2026-12-04T00:00:00Z',
      },
      {
        userId: 'user-pub-2',
        fullName: 'Not Granted',
        email: 'other@example.com',
        avatarUrl: null,
        isGranted: false,
        grantedAt: null,
      },
    ]);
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

  it('hiện Publisher được cấp quyền Studio ở cuối danh sách, chỉ để xem', async () => {
    render(
      <SeriesMembersModal
        isOpen={true}
        workspaceId='ws-1'
        seriesId='series-123'
        seriesTitle='Chainsaw Man'
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByTestId('series-publisher-user-pub')).toHaveTextContent(
      'Grace Publisher',
    );
    expect(screen.queryByTestId('series-publisher-user-pub-2')).not.toBeInTheDocument();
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

    await waitFor(() => {
      expect(screen.getByText('Aka Akasaka')).toBeInTheDocument();
      expect(screen.getByText('Tatsuki Fujimoto')).toBeInTheDocument();
    });

    const addBtn = screen.getByRole('button', { name: /Thêm thành viên/i });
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

    const deleteBtn = screen.getByTitle(/Xóa thành viên/i);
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

    // Makoto Shinkai có badge Quản trị và lock icon
    expect(screen.getByText('Quản trị')).toBeInTheDocument();
    expect(
      screen.getByTitle('Producer là thành viên quản trị mặc định (không thể sửa hoặc xóa)'),
    ).toBeInTheDocument();

    // Không còn đổi vai trò trong Series (vai trò theo Workspace); chỉ Aka Akasaka có nút xoá
    expect(screen.queryAllByTitle(/Đổi vai trò/i)).toHaveLength(0);
    expect(screen.getAllByTitle(/Xóa thành viên/i)).toHaveLength(1);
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
