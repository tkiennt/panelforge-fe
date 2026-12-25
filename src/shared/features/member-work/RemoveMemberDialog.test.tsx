import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { pickComboboxOption, openComboboxOptions } from '@/test/combobox';
import { memberWorkService, type MemberWorkItemDto } from '@/services/memberWork.service';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { useRemoveMemberDialog } from './RemoveMemberDialog';

vi.mock('@/services/memberWork.service', () => ({
  memberWorkService: { getOpenWork: vi.fn(), reassign: vi.fn() },
}));
vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesMembers: vi.fn(), removeSeriesMember: vi.fn() },
}));
vi.mock('@/services/workspace.service', () => ({
  workspaceService: { removeMember: vi.fn() },
}));
const toast = { success: vi.fn(), warning: vi.fn(), info: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));

const item = (over: Partial<MemberWorkItemDto>): MemberWorkItemDto => ({
  itemType: 'StageTask',
  itemId: 't1',
  holderUserId: 'u-left',
  seriesId: 's1',
  seriesTitle: 'Mây Trắng',
  chapterId: 'c1',
  chapterNumber: 3,
  pageNumber: 5,
  stageName: 'Tô mực',
  languageCode: null,
  name: null,
  status: 'InProgress',
  dueDate: null,
  canReassign: true,
  receiverRoles: ['Artist'],
  ...over,
});

const openWork = (stageTasks: MemberWorkItemDto[], changeRequests: MemberWorkItemDto[] = []) => ({
  userId: 'u-left',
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
  stageTasks,
  changeRequests,
  translations: [],
  bibleDesigns: [],
});

/** Chờ danh sách thành viên Series (nguồn người nhận) về xong. */
const receiversLoaded = async () => {
  await waitFor(() => expect(seriesService.getSeriesMembers).toHaveBeenCalled());
  await act(async () => {});
};

const Harness: React.FC<{ mode?: 'remove' | 'reassign' }> = ({ mode = 'remove' }) => {
  const dialog = useRemoveMemberDialog({ workspaceId: 'ws-1' });
  return (
    <>
      <button
        type='button'
        onClick={() => dialog.open({ userId: 'u-left', name: 'Minh Anh' }, mode)}
      >
        open
      </button>
      {dialog.element}
    </>
  );
};

describe('RemoveMemberDialog (UHC-07)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      {
        id: '1',
        seriesId: 's1',
        userId: 'u-left',
        fullName: 'Minh Anh',
        email: '',
        seriesRole: 'Artist',
        joinedAt: '',
      },
      {
        id: '2',
        seriesId: 's1',
        userId: 'u-artist',
        fullName: 'Hùng Trần',
        email: '',
        seriesRole: 'Artist',
        joinedAt: '',
      },
      {
        id: '3',
        seriesId: 's1',
        userId: 'u-editor',
        fullName: 'Lan Phạm',
        email: '',
        seriesRole: 'Editor',
        joinedAt: '',
      },
    ]);
  });

  it('lists only reassignable work, offers receivers of the right role, and removes in one call', async () => {
    vi.mocked(memberWorkService.getOpenWork).mockResolvedValue(
      openWork(
        [item({}), item({ itemId: 't-review', canReassign: false })],
        [item({ itemType: 'ChangeRequest', itemId: 'cr1', receiverRoles: [] })],
      ),
    );
    vi.mocked(workspaceService.removeMember).mockResolvedValue({
      message: 'ok',
      reassignedCount: 1,
      unassignedCount: 1,
    });
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));

    const taskSelect = await screen.findByTestId('member-work-receiver-t1');
    expect(screen.queryByTestId('member-work-receiver-t-review')).toBeNull();
    expect(screen.getByTestId('remove-member-submit')).toHaveTextContent('Gỡ thành viên');

    // Ô Tô mực chỉ nhận Artist; người đang rời không có trong danh sách
    await receiversLoaded();
    const options = await openComboboxOptions(taskSelect);
    expect(options.map((o) => o.textContent)).toEqual([expect.stringMatching(/^Hùng Trần/)]);
    fireEvent.click(options[0]);

    expect(screen.getByTestId('remove-member-submit')).toHaveTextContent('Giao việc và gỡ');
    fireEvent.click(screen.getByTestId('remove-member-submit'));

    await waitFor(() =>
      expect(workspaceService.removeMember).toHaveBeenCalledWith('ws-1', 'u-left', [
        { itemType: 'StageTask', itemId: 't1', newUserId: 'u-artist' },
      ]),
    );
    expect(toast.warning).toHaveBeenCalledWith(
      'Đã gỡ Minh Anh. 1 việc chưa giao.',
      '',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Giao việc' }) }),
    );
  }, 15000);

  it('"assign all to" fills only rows the person can take', async () => {
    vi.mocked(memberWorkService.getOpenWork).mockResolvedValue(
      openWork([item({}), item({ itemId: 't2', receiverRoles: ['Editor'] })]),
    );
    vi.mocked(memberWorkService.reassign).mockResolvedValue({
      reassignedCount: 1,
      unassignedCount: 1,
    });
    render(<Harness mode='reassign' />);
    fireEvent.click(screen.getByText('open'));

    await screen.findByTestId('member-work-receiver-t1');
    await receiversLoaded();
    await pickComboboxOption(screen.getByTestId('member-work-bulk'), 'Hùng Trần');
    fireEvent.click(screen.getByTestId('remove-member-submit'));

    await waitFor(() =>
      expect(memberWorkService.reassign).toHaveBeenCalledWith('ws-1', 'u-left', [
        { itemType: 'StageTask', itemId: 't1', newUserId: 'u-artist' },
      ]),
    );
  });

  it('says there is no open work and removes without reassignments', async () => {
    vi.mocked(memberWorkService.getOpenWork).mockResolvedValue(openWork([]));
    vi.mocked(workspaceService.removeMember).mockResolvedValue({
      message: 'ok',
      reassignedCount: 0,
      unassignedCount: 0,
    });
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));

    expect(await screen.findByText('Không còn việc dở.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('remove-member-submit'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Đã gỡ Minh Anh'));
    expect(workspaceService.removeMember).toHaveBeenCalledWith('ws-1', 'u-left', []);
  });
});
