import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { BibleAssignDesignModal } from './BibleDesignAssignment';
import { effectiveDesignAssignee } from './bibleDesignAssignee';

const queueItem = (over: Partial<BibleDesignQueueItemDto>): BibleDesignQueueItemDto => ({
  entryId: 'e1',
  code: 'CHR-001',
  name: 'Goku',
  category: 'characters' as BibleDesignQueueItemDto['category'],
  revisionId: 'r1',
  reviewStatus: 'Draft',
  updatedAt: '2026-12-01T00:00:00Z',
  ...over,
});

describe('effectiveDesignAssignee', () => {
  it('ưu tiên người giao riêng thời kỳ, nếu không có thì theo cả mục', () => {
    const entry = { assignedArtistUserId: 'a', assignmentDueDate: '2026-12-10' };
    expect(effectiveDesignAssignee(entry, { assignedArtistUserId: 'b' })).toEqual({
      userId: 'b',
      dueDate: null,
      fromEntry: false,
    });
    expect(effectiveDesignAssignee(entry, {})).toEqual({
      userId: 'a',
      dueDate: '2026-12-10',
      fromEntry: true,
    });
    expect(effectiveDesignAssignee(null, null)).toBeNull();
  });
});

describe('BibleAssignDesignModal', () => {
  const items = [
    queueItem({ revisionId: 'r1', variantLabel: 'Nhí' }),
    queueItem({ revisionId: 'r2', variantLabel: 'Trưởng thành' }),
    queueItem({ entryId: 'e2', name: 'Vegeta', revisionId: 'r3', assignedArtistName: 'Họa sĩ A' }),
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(seriesService, 'getSeriesMembers').mockResolvedValue([
      {
        id: 'm1',
        seriesId: 's1',
        userId: 'art-1',
        fullName: 'Họa sĩ A',
        email: '',
        seriesRole: 'Artist',
        joinedAt: '',
      },
      {
        id: 'm2',
        seriesId: 's1',
        userId: 'ed-1',
        fullName: 'Editor',
        email: '',
        seriesRole: 'Editor',
        joinedAt: '',
      },
    ]);
  });

  const renderModal = (onAssigned = vi.fn()) =>
    render(
      <BibleAssignDesignModal
        isOpen
        seriesId='s1'
        items={items}
        onClose={vi.fn()}
        onAssigned={onAssigned}
      />,
    );

  it('giao từng thời kỳ đã chọn qua một lần gọi', async () => {
    const assign = vi.spyOn(bibleService, 'assignDesign').mockResolvedValue([]);
    const onAssigned = vi.fn();
    renderModal(onAssigned);
    expect(screen.getByTestId('bible-assign-design-modal')).toHaveTextContent('Họa sĩ A');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Họa sĩ A' })).toBeInTheDocument(),
    );
    expect(screen.queryByRole('option', { name: 'Editor' })).not.toBeInTheDocument();

    expect(screen.getByTestId('bible-assign-design-submit')).toBeDisabled();
    fireEvent.click(screen.getByTestId('bible-assign-row-r1'));
    fireEvent.click(screen.getByTestId('bible-assign-row-r3'));
    fireEvent.change(screen.getByTestId('bible-assign-artist'), { target: { value: 'art-1' } });
    fireEvent.change(screen.getByTestId('bible-assign-due'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByTestId('bible-assign-design-submit'));

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('s1', [
        { entryId: 'e1', revisionId: 'r1', artistUserId: 'art-1', dueDate: '2026-12-31' },
        { entryId: 'e2', revisionId: 'r3', artistUserId: 'art-1', dueDate: '2026-12-31' },
      ]),
    );
    expect(onAssigned).toHaveBeenCalled();
  });

  it('giao cả mục: gộp các thời kỳ cùng mục thành một dòng không có revisionId', async () => {
    const assign = vi.spyOn(bibleService, 'assignDesign').mockResolvedValue([]);
    renderModal();
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Họa sĩ A' })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId('bible-assign-row-r1'));
    fireEvent.click(screen.getByTestId('bible-assign-row-r2'));
    fireEvent.click(screen.getByTestId('bible-assign-whole-entry'));
    fireEvent.change(screen.getByTestId('bible-assign-artist'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByTestId('bible-assign-design-submit'));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('s1', [
        { entryId: 'e1', revisionId: null, artistUserId: 'art-1', dueDate: null },
      ]),
    );
  });

  it('hiện lỗi từ máy chủ và giữ modal mở', async () => {
    vi.spyOn(bibleService, 'assignDesign').mockRejectedValue(new Error('Chỉ Editor được giao'));
    const onAssigned = vi.fn();
    renderModal(onAssigned);
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Họa sĩ A' })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId('bible-assign-row-r1'));
    fireEvent.change(screen.getByTestId('bible-assign-artist'), { target: { value: 'art-1' } });
    fireEvent.click(screen.getByTestId('bible-assign-design-submit'));
    expect(await screen.findByText('Chỉ Editor được giao')).toBeInTheDocument();
    expect(onAssigned).not.toHaveBeenCalled();
  });
});
