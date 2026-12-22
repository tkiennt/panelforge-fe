import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { bibleService, type BibleDesignQueueItemDto } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { formatDate } from '@/lib/format';
import { translate } from '@/lib/i18n';
import { BibleAssignDesignModal, BibleAssigneeRow } from './BibleDesignAssignment';
import { chapterDueReference, effectiveDesignAssignee } from './bibleDesignAssignee';

const dateText = (value: string) => formatDate(value, { dateStyle: 'medium', timeZone: 'UTC' });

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

describe('TASK-44.8 chapterDueReference', () => {
  it('gộp chương đang chờ và lấy hạn sớm nhất', () => {
    expect(
      chapterDueReference([
        { waitingChapterNumbers: [3, 1], earliestWaitingDueDate: '2027-02-01' },
        { waitingChapterNumbers: [1, 2], earliestWaitingDueDate: '2027-01-15' },
        { waitingChapterNumbers: null, earliestWaitingDueDate: null },
      ]),
    ).toEqual({ chapterNumbers: [1, 2, 3], earliestDueDate: '2027-01-15' });
    expect(chapterDueReference([])).toEqual({ chapterNumbers: [], earliestDueDate: null });
  });
});

describe('TASK-44.8 BibleAssigneeRow', () => {
  const renderRow = (chapterDueItems?: BibleDesignQueueItemDto[]) =>
    render(
      <BibleAssigneeRow
        label='Người vẽ'
        artists={[]}
        testId='row'
        chapterDueItems={chapterDueItems}
        onSave={vi.fn()}
      />,
    );

  it('hiện chương đang chờ và hạn chương để tham khảo', () => {
    renderRow([
      queueItem({ waitingChapterNumbers: [2], earliestWaitingDueDate: '2027-01-15' }),
      queueItem({ revisionId: 'r2', waitingChapterNumbers: [1], earliestWaitingDueDate: null }),
    ]);
    const ref = screen.getByTestId('row-chapter-due');
    expect(ref).toHaveTextContent('Ch.1, Ch.2');
    expect(ref).toHaveTextContent(dateText('2027-01-15'));
  });

  it('ghi rõ khi chưa có chương nào cần mục, và không hiện khi không truyền dữ liệu', () => {
    const { unmount } = renderRow([queueItem({ waitingChapterNumbers: [] })]);
    expect(screen.getByTestId('row-chapter-due')).toHaveTextContent(
      'Chưa có chương nào cần mục này.',
    );
    unmount();
    renderRow();
    expect(screen.queryByTestId('row-chapter-due')).not.toBeInTheDocument();
  });
});

describe('BibleAssignDesignModal', () => {
  const items = [
    queueItem({
      revisionId: 'r1',
      variantLabel: 'Nhí',
      waitingChapterNumbers: [2],
      earliestWaitingDueDate: '2027-02-01',
    }),
    queueItem({
      revisionId: 'r2',
      variantLabel: 'Trưởng thành',
      waitingChapterNumbers: [5],
      earliestWaitingDueDate: '2027-01-10',
    }),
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

  it('TASK-44.8: mỗi dòng và ô hạn hiện hạn chương đang chờ; giao cả mục tính mọi thời kỳ', () => {
    renderModal();
    expect(screen.getByTestId('bible-assign-chapter-due-r1')).toHaveTextContent('Ch.2');
    expect(screen.getByTestId('bible-assign-chapter-due-r3')).toHaveTextContent(
      'Chưa có chương nào cần mục này.',
    );
    expect(screen.getByTestId('bible-assign-design-modal')).toHaveTextContent(
      'Đang giao: Họa sĩ A · hạn —',
    );
    expect(screen.queryByTestId('bible-assign-chapter-due')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('bible-assign-row-r1'));
    const ref = () => screen.getByTestId('bible-assign-chapter-due');
    expect(ref()).toHaveTextContent('Ch.2');
    expect(ref()).toHaveTextContent(dateText('2027-02-01'));
    expect(ref()).not.toHaveTextContent('Ch.5');

    fireEvent.click(screen.getByTestId('bible-assign-whole-entry'));
    expect(ref()).toHaveTextContent('Ch.2, Ch.5');
    expect(ref()).toHaveTextContent(dateText('2027-01-10'));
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
describe('Bible strings use the project placeholder syntax (TASK-44.10)', () => {
  it.each(['vi', 'en'] as const)(
    'renders iteration and approval date without stray braces in %s',
    (lang) => {
      const iteration = translate('bible.detailModal.conceptIteration', { n: 3 }, lang);
      const approved = translate('bible.view.approvedOn', { date: '15/01/2027' }, lang);
      expect(iteration).toContain('3');
      expect(approved).toContain('15/01/2027');
      expect(iteration + approved).not.toMatch(/[{}]/);
    },
  );
});
