import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StudioMembersView } from './StudioMembersView';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { seriesService, type SeriesDto, type SeriesProgressDto } from '@/services/series.service';

vi.mock('@/types', async () => {
  const actual = await vi.importActual('@/types');
  return {
    ...actual,
    getStoredCurrentUserId: () => 'u-self',
  };
});

vi.mock('@/shared/context/ConfirmContext', () => ({
  useConfirm: () => vi.fn().mockResolvedValue(true),
}));

const { mockShowToast } = vi.hoisted(() => ({ mockShowToast: vi.fn() }));
vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({
    showToast: mockShowToast,
  }),
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
    updateMemberRole: vi.fn(),
    resendInvitation: vi.fn(),
    removeMember: vi.fn(),
  },
}));

vi.mock('@/services/memberWork.service', () => ({
  memberWorkService: {
    getOpenWork: vi.fn().mockResolvedValue({
      userId: 'u-other',
      fullName: 'Minh Anh',
      hasLeft: false,
      counts: {
        stageTasks: 0,
        changeRequests: 0,
        editions: 0,
        translationPages: 0,
        bibleDesigns: 0,
        total: 0,
      },
      stageTasks: [],
      changeRequests: [],
      translations: [],
      bibleDesigns: [],
    }),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn(),
    getSeriesProgress: vi.fn(),
  },
}));

describe('StudioMembersView (P03)', () => {
  let queryClient: QueryClient;

  const mockSelfMember: WorkspaceMemberDto = {
    userId: 'u-self',
    fullName: 'Trung Kiên',
    email: 'kien@panelforge.com',
    role: 'Producer',
    isOwner: true,
    joinedAt: '2026-10-01T00:00:00Z',
    status: 'Active',
  };

  const mockOtherMember: WorkspaceMemberDto = {
    userId: 'u-other',
    fullName: 'Minh Anh',
    email: 'minhanh@panelforge.com',
    role: 'Artist',
    isOwner: false,
    joinedAt: '2026-10-10T00:00:00Z',
    status: 'Active',
  };

  const mockInvitedMember: WorkspaceMemberDto = {
    userId: 'u-invited',
    fullName: 'Hà Vy',
    email: 'havy@panelforge.com',
    role: 'Writer',
    isOwner: false,
    joinedAt: '2026-11-20T00:00:00Z',
    status: 'Pending',
  };

  const mockSeries1: SeriesDto = {
    id: 's1',
    workspaceId: 'ws-1',
    title: 'Series One',
    synopsis: '',
    readingDirection: 0,
    genre: 'action',
    format: 'webtoon',
    chaptersCount: 2,
    createdAt: '2026-11-01T00:00:00Z',
  };

  const mockSeries2: SeriesDto = {
    id: 's2',
    workspaceId: 'ws-1',
    title: 'Series Two',
    synopsis: '',
    readingDirection: 0,
    genre: 'action',
    format: 'webtoon',
    chaptersCount: 1,
    createdAt: '2026-11-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const BoardProbe = () => <div data-testid='board-url'>{useLocation().search}</div>;

  const renderComponent = (initialFilter = '') => {
    const url = `/workspaces/ws-1/members${initialFilter ? `?filter=${initialFilter}` : ''}`;
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path='/workspaces/:workspaceId/members' element={<StudioMembersView />} />
            <Route path='/workspaces/:workspaceId/board' element={<BoardProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('aggregates workload across multiple series for KPI cards', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      mockSelfMember,
      mockOtherMember,
      mockInvitedMember,
    ]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1, mockSeries2]);

    const prog1: SeriesProgressDto = {
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [
        {
          userId: 'u-other',
          fullName: 'Minh Anh',
          role: 'Artist',
          open: 5,
          overdue: 2,
          waitingReview: 1,
          done: 10,
        },
      ],
      overdue: [],
      burndown: [],
    };

    const prog2: SeriesProgressDto = {
      seriesId: 's2',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [
        {
          userId: 'u-other',
          fullName: 'Minh Anh',
          role: 'Artist',
          open: 6, // 5 + 6 = 11 (> 8 -> quá tải)
          overdue: 1, // 2 + 1 = 3 trễ
          waitingReview: 2,
          done: 5,
        },
      ],
      overdue: [],
      burndown: [],
    };

    vi.mocked(seriesService.getSeriesProgress).mockImplementation(async (seriesId) => {
      return seriesId === 's1' ? prog1 : prog2;
    });

    renderComponent();

    // Wait for progress queries to resolve (Việc đang mở: 11)
    expect(await screen.findByText('11')).toBeInTheDocument();

    // Thành viên: 3 và Việc trễ: 3
    const threes = screen.getAllByText('3');
    expect(threes.length).toBe(2);
    expect(screen.getByText('1 lời mời chưa nhận')).toBeInTheDocument();

    // Việc trễ: (1 người)
    expect(screen.getByText('1 người')).toBeInTheDocument();

    // Quá tải: 1 (> 8 việc mở)
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('renders "—" for workload KPIs when series progress fails', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, mockOtherMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1]);
    vi.mocked(seriesService.getSeriesProgress).mockRejectedValue(new Error('Progress failed'));

    renderComponent();

    // Thành viên vẫn có số
    expect(await screen.findByText('2')).toBeInTheDocument();

    // Các thẻ việc hiện "—"
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(3);
  });

  it('filters by late tasks (?filter=late)', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      mockSelfMember,
      mockOtherMember,
      mockInvitedMember,
    ]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1]);

    const prog: SeriesProgressDto = {
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [
        {
          userId: 'u-other',
          fullName: 'Minh Anh',
          role: 'Artist',
          open: 4,
          overdue: 2, // có trễ
          waitingReview: 0,
          done: 0,
        },
      ],
      overdue: [],
      burndown: [],
    };
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue(prog);

    renderComponent('late');

    // Chỉ Minh Anh hiển thị
    expect(await screen.findByText('Minh Anh')).toBeInTheDocument();
    expect(screen.queryByText('Trung Kiên')).not.toBeInTheDocument();
    expect(screen.queryByText('Hà Vy')).not.toBeInTheDocument();
  });

  it('lists late members before overloaded ones in the decision block, with a threshold mark', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, mockOtherMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1]);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [
        {
          userId: 'u-other',
          fullName: 'Minh Anh',
          role: 'Artist',
          open: 10,
          overdue: 2,
          waitingReview: 0,
          done: 0,
        },
      ],
      overdue: [],
      burndown: [],
    });

    renderComponent();

    const panel = await screen.findByTestId('panel-members-decide');
    const rows = panel.querySelectorAll('[data-severity]');
    expect(Array.from(rows).map((r) => r.getAttribute('data-severity'))).toEqual(['bad', 'warn']);
    expect(rows[0].textContent).toContain('Minh Anh: 2 việc trễ');
    expect(rows[1].textContent).toContain('Minh Anh đang quá tải');
    // Target mark sits at 8 on the shared scale (max of 12 and the busiest member = 12).
    const marks = screen.getAllByTestId('bullet-bar-target');
    expect(marks.some((m) => m.style.left.startsWith('66.6'))).toBe(true);
  });

  it('links the viewer to their own board with ?assignee=me, not their user id (TASK-63)', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, mockOtherMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([mockSeries1]);
    vi.mocked(seriesService.getSeriesProgress).mockResolvedValue({
      seriesId: 's1',
      generatedAt: '2026-11-29T00:00:00Z',
      chapters: [],
      workload: [
        {
          userId: 'u-self',
          fullName: 'Tôi',
          role: 'Producer',
          open: 1,
          overdue: 1,
          waitingReview: 0,
          done: 0,
        },
        {
          userId: 'u-other',
          fullName: 'Minh Anh',
          role: 'Artist',
          open: 1,
          overdue: 1,
          waitingReview: 0,
          done: 0,
        },
      ],
      overdue: [],
      burndown: [],
    });

    renderComponent();

    const panel = await screen.findByTestId('panel-members-decide');
    const selfRow = Array.from(panel.querySelectorAll('[data-severity]')).find((r) =>
      r.textContent?.includes('Trung Kiên'),
    );
    fireEvent.click(within(selfRow as HTMLElement).getByRole('button'));
    const search = (await screen.findByTestId('board-url')).textContent ?? '';
    expect(search).toContain('assignee=me');
    expect(search).not.toContain('u-self');
  });

  it('disables role select on current user row', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, mockOtherMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);

    renderComponent();

    const selfSelect = (await screen.findByLabelText(
      'Vai trò của Trung Kiên',
    )) as HTMLSelectElement;
    expect(selfSelect.disabled).toBe(true);

    const otherSelect = screen.getByLabelText('Vai trò của Minh Anh') as HTMLSelectElement;
    expect(otherSelect.disabled).toBe(false);
  });

  it('calls resendInvitation with userId when clicking Gửi lại', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockInvitedMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);
    vi.mocked(workspaceService.resendInvitation).mockResolvedValue();

    renderComponent();

    const resendBtn = await screen.findByText('Gửi lại');
    expect(screen.getByText('Đã mời')).toBeInTheDocument();
    fireEvent.click(resendBtn);

    expect(workspaceService.resendInvitation).toHaveBeenCalledWith('ws-1', 'u-invited');
  });

  it('offers only studio roles, including Publisher, in the role select (Q44)', async () => {
    const publisher: WorkspaceMemberDto = {
      ...mockOtherMember,
      userId: 'u-pub',
      fullName: 'Grace Publisher',
      email: 'publisher@example.com',
      role: 'Publisher',
    };
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, publisher]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);

    renderComponent();

    const select = (await screen.findByLabelText(
      'Vai trò của Grace Publisher',
    )) as HTMLSelectElement;
    expect(select.value).toBe('Publisher');
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['Member', 'Publisher']);
    expect(screen.getByRole('button', { name: 'Publisher' })).toBeInTheDocument();
  });

  it('keeps an old craft role visible but not selectable', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, mockOtherMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);

    renderComponent();

    const select = (await screen.findByLabelText('Vai trò của Minh Anh')) as HTMLSelectElement;
    expect(select.value).toBe('Artist');
    const artist = Array.from(select.options).find((o) => o.value === 'Artist');
    expect(artist?.disabled).toBe(true);
  });

  it('changes a member to Publisher through updateMemberRole', async () => {
    const member: WorkspaceMemberDto = { ...mockOtherMember, role: 'Member' };
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, member]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);
    vi.mocked(workspaceService.updateMemberRole).mockResolvedValue({
      ...member,
      role: 'Publisher',
    });

    renderComponent();

    const select = await screen.findByLabelText('Vai trò của Minh Anh');
    fireEvent.change(select, { target: { value: 'Publisher' } });

    await waitFor(() =>
      expect(workspaceService.updateMemberRole).toHaveBeenCalledWith('ws-1', 'u-other', {
        newRole: 'Publisher',
      }),
    );
  });

  it('shows the backend reason when removing a member is refused', async () => {
    vi.mocked(workspaceService.getMembers).mockResolvedValue([mockSelfMember, mockOtherMember]);
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([]);
    vi.mocked(workspaceService.removeMember).mockRejectedValue(new Error('Không gỡ được Owner'));

    renderComponent();
    fireEvent.click(await screen.findByRole('button', { name: 'Gỡ Minh Anh' }));

    // UHC-07: lỗi hiện trong hộp gỡ, hộp vẫn mở để thử lại
    await screen.findByTestId('member-work-empty');
    fireEvent.click(screen.getByTestId('remove-member-submit'));

    expect(await screen.findByText('Không gỡ được Owner')).toBeInTheDocument();
    expect(workspaceService.removeMember).toHaveBeenCalledWith('ws-1', 'u-other', []);
  });
});
