import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { EditorSeriesBibleView } from './EditorSeriesBibleView';
import { authService } from '@/services/auth.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import { seriesWorkService } from '@/services/seriesWork.service';
import {
  bibleService,
  type BibleDesignQueueItemDto,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { makeSeries, renderWithProviders } from '@/roles/editor/test-utils';
import { pickComboboxOption } from '@/test/combobox';

vi.mock('@/services/auth.service', () => ({
  authService: { getMe: vi.fn() },
}));
vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesById: vi.fn() },
}));
vi.mock('@/services/seriesWork.service', () => ({
  seriesWorkService: { getAssignableMembers: vi.fn().mockResolvedValue([]), getWorkSlots: vi.fn() },
}));
vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
    getBibleDesignQueue: vi.fn(),
    getEntryHistory: vi.fn(),
    assignDesign: vi.fn(),
    getEntryUsages: vi.fn(),
    getConceptComments: vi.fn(),
    confirmRevision: vi.fn(),
    requestReworkRevision: vi.fn(),
  },
}));

const series: SeriesDetailDto = {
  ...makeSeries({ id: 'ser-ksg', title: 'Kiếm Sĩ Gió' }),
  chapters: [],
};

const revision = (
  overrides: Partial<BibleEntryRevisionDto> & { id: string; bibleEntryId: string },
): BibleEntryRevisionDto => ({
  versionNumber: 2,
  summary: '',
  snapshotJson: '{}',
  contentHash: 'hash',
  isInitialVersion: false,
  createdAt: '2026-11-20T00:00:00Z',
  ...overrides,
});

const entry = (
  overrides: Partial<BibleEntryDto> & { id: string; name: string },
): BibleEntryDto => ({
  seriesBibleId: 'bible-1',
  category: 'Character',
  code: overrides.id.toUpperCase(),
  description: '',
  detailsJson: '{}',
  createdAt: '2026-11-01T00:00:00Z',
  isActive: true,
  ...overrides,
});

const kaiPending = entry({
  id: 'kai',
  name: 'Kai',
  pendingReviewRevision: revision({
    id: 'rev-kai-2',
    bibleEntryId: 'kai',
    reviewStatus: 'ConceptSubmitted',
    artistUserId: 'artist-1',
    currentConceptEventId: 'evt-1',
  }),
});
const minhCanon = entry({
  id: 'minh',
  name: 'Minh Anh',
  effectiveRevision: revision({
    id: 'rev-minh-1',
    bibleEntryId: 'minh',
    reviewStatus: 'CanonLocked',
    isLocked: true,
  }),
});
const benLocation = entry({ id: 'loc-ben', name: 'Bến cảng', category: 'Location' });

const queueItem = (entryId: string, waiting: number[]): BibleDesignQueueItemDto => ({
  entryId,
  code: entryId.toUpperCase(),
  name: entryId,
  category: 'Character',
  revisionId: `rev-${entryId}-2`,
  reviewStatus: 'ConceptSubmitted',
  updatedAt: '2026-11-25T00:00:00Z',
  waitingChapterNumbers: waiting,
});

const renderView = (url = '/workspaces/ws-1/series/ser-ksg/bible') =>
  renderWithProviders(
    <React.StrictMode>
      <EditorSeriesBibleView workspaceRole='EDITOR' />
    </React.StrictMode>,
    {
      path: '/workspaces/:workspaceId/series/:seriesId/bible',
      url,
    },
  );

describe('E05 · EditorSeriesBibleView', () => {
  it('shows work alongside locked Canon and saves an era assignment from the table', async () => {
    vi.mocked(seriesWorkService.getAssignableMembers).mockResolvedValue([
      {
        userId: 'artist-2',
        displayName: 'Artist B',
        heldWorkTypes: ['Artwork'],
        openTaskCount: 0,
        isEligible: true,
        blockedReason: null,
      },
    ]);
    vi.mocked(bibleService.assignDesign).mockResolvedValue([]);
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      {
        ...queueItem('kai', []),
        stageName: 'Trưởng thành',
        reviewStatus: 'Draft',
        assignedArtistUserId: 'artist-1',
        assignedArtistName: 'Artist A',
        inheritsAssignment: true,
        productionStarted: true,
        hasLockedCanon: true,
      },
    ]);
    renderView();
    fireEvent.click(await screen.findByRole('tab', { name: 'Sản xuất' }));
    const table = await screen.findByRole('table', { name: 'Sản xuất' });
    const expand = within(table).getByRole('button', { name: 'Mở hoặc thu gọn thời kỳ của Kai' });
    expect(expand).toHaveAttribute('aria-expanded', 'true');
    const header = expand.closest('tr')!;
    // Dòng nhân vật chỉ tóm tắt: giao việc theo thời kỳ, không lặp phân công cấp nhân vật.
    expect(within(header).queryByRole('combobox')).toBeNull();
    expect(header).toHaveTextContent('Artist A');
    const era = within(table).getByRole('row', { name: /Trưởng thành/ });
    expect(era).toHaveTextContent('Artist A');
    expect(era).toHaveTextContent('Kế thừa từ nhân vật');
    expect(era).toHaveTextContent('Đang vẽ');
    expect(era).toHaveTextContent('Đã khoá Canon');
    expect(within(era).getByRole('combobox', { name: /Artist.*Trưởng thành/ })).toBeVisible();
    expect(within(era).getByRole('button', { name: 'Lưu' })).toBeDisabled();
    await pickComboboxOption(
      within(era).getByTestId('production-assignee-rev-kai-2-artist'),
      'Artist B',
    );
    fireEvent.change(within(era).getByTestId('production-assignee-rev-kai-2-due'), {
      target: { value: '2026-12-15' },
    });
    fireEvent.click(within(era).getByTestId('production-assignee-rev-kai-2-save'));
    await waitFor(() =>
      expect(bibleService.assignDesign).toHaveBeenCalledWith('ser-ksg', [
        {
          entryId: 'kai',
          revisionId: 'rev-kai-2',
          artistUserId: 'artist-2',
          dueDate: '2026-12-15',
        },
      ]),
    );
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesWorkService.getAssignableMembers).mockResolvedValue([]);
    vi.mocked(authService.getMe).mockResolvedValue({
      id: 'editor-1',
      email: 'editor@studio.test',
      role: 'USER',
      canCreateStudio: false,
    });
    vi.mocked(seriesService.getSeriesById).mockResolvedValue(series);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'ser-ksg',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: [minhCanon, kaiPending, benLocation],
    });
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([queueItem('kai', [13])]);
    vi.mocked(bibleService.getEntryHistory).mockResolvedValue([]);
    vi.mocked(bibleService.getEntryUsages).mockResolvedValue([]);
    vi.mocked(bibleService.getConceptComments).mockResolvedValue([]);
    vi.mocked(bibleService.confirmRevision).mockResolvedValue(
      revision({ id: 'rev-kai-2', bibleEntryId: 'kai', reviewStatus: 'CanonLocked' }),
    );
    vi.mocked(bibleService.requestReworkRevision).mockResolvedValue(
      revision({ id: 'rev-kai-2', bibleEntryId: 'kai', reviewStatus: 'ReworkRequired' }),
    );
  });

  it('tab loại đếm số mục và chip số mục chờ xác nhận', async () => {
    renderView();
    const tablist = await screen.findByRole('tablist', { name: 'Loại mục Bible' });
    // Mặc định mở mọi loại: 2 nhân vật (1 chờ xác nhận) và 1 bối cảnh.
    expect(within(tablist).getByRole('tab', { selected: true })).toHaveTextContent('Tất cả (3)');
    expect(within(tablist).getByRole('tab', { name: /Nhân vật/ })).toHaveTextContent(
      /\(2\).*1 chờ/,
    );
    expect(within(tablist).getByRole('tab', { name: /Bối cảnh/ })).toHaveTextContent(/\(1\)$/);
  });

  it('shows 24 entries first and reveals the rest with show more', async () => {
    const many = Array.from({ length: 30 }, (_, i) => entry({ id: `c${i}`, name: `Char ${i}` }));
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'ser-ksg',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: many,
    });
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([]);
    renderView();
    const more = await screen.findByTestId('bible-entries-show-more');
    expect(screen.getAllByText(/^Char \d+$/)).toHaveLength(24);
    expect(more).toHaveTextContent('Xem thêm 6 mục');
    fireEvent.click(more);
    expect(screen.getAllByText(/^Char \d+$/)).toHaveLength(30);
    expect(screen.queryByTestId('bible-entries-show-more')).toBeNull();
  });

  it('ẩn bộ lọc nhanh không có mục nào', async () => {
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([queueItem('kai', [])]);
    renderView();
    const filters = within(await screen.findByRole('group', { name: 'Lọc nhanh Series Bible' }));
    expect(filters.getByRole('button', { name: /^Chờ duyệt\s*\(1\)$/ })).toBeInTheDocument();
    expect(filters.queryByRole('button', { name: /Có chương đang chờ/ })).not.toBeInTheDocument();
  });

  it('counts each status once per entry across categories and keeps the counts while searching', async () => {
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      queueItem('kai', [13]),
      { ...queueItem('minh', []), revisionId: 'older-review' },
      { ...queueItem('minh', []), revisionId: 'another-review' },
    ]);
    renderView();
    const status = await screen.findByRole('combobox', { name: 'Lọc theo trạng thái' });
    const option = (name: string) => within(status).getByRole('option', { name });
    expect(option('Bản nháp (1)')).toBeInTheDocument();
    expect(option('Chờ duyệt (2)')).toBeInTheDocument();
    expect(option('Đã khoá Canon (1)')).toBeInTheDocument();
    // Thẻ chỉ còn badge việc cần làm: chờ duyệt thắng Canon đã khoá.
    const row = screen.getByRole('button', { name: /Minh Anh/ });
    expect(row).toHaveTextContent('Chờ duyệt');
    expect(row).not.toHaveTextContent('Đã khoá Canon');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'không khớp' } });
    expect(screen.queryByRole('button', { name: /Minh Anh/ })).not.toBeInTheDocument();
    expect(option('Chờ duyệt (2)')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.change(status, { target: { value: 'Draft' } });
    expect(screen.queryByRole('button', { name: /Minh Anh/ })).not.toBeInTheDocument();
  });

  it('shows status cards first and opens review details only after choosing an entry', async () => {
    renderView();
    const card = await screen.findByRole('button', { name: /Kai.*Chờ duyệt/ });
    expect(screen.queryByRole('heading', { name: 'Kai' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở hồ sơ' })).not.toBeInTheDocument();
    fireEvent.click(card);
    // Chọn mục là mở thẳng hồ sơ đầy đủ (route đổi sang trang hồ sơ khi có `workbench`).
    expect(screen.getByTestId('location')).toHaveTextContent(/entry=kai&workbench=kai/);
    expect(screen.getByRole('heading', { name: 'Kai' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Minh Anh/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Đang chặn: Ch\.13/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Khoá Canon' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yêu cầu làm lại' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quay về danh sách' }));
    expect(screen.getByRole('button', { name: /Kai.*Chờ duyệt/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kai' })).not.toBeInTheDocument();
  });

  it('Khoá Canon gọi confirmRevision với revision đang chờ', async () => {
    renderView('/workspaces/ws-1/series/ser-ksg/bible?entry=kai');
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    const lock = await screen.findByRole('button', { name: 'Khoá Canon' });
    fireEvent.click(lock);
    await waitFor(() => expect(ask).toHaveBeenCalledWith(expect.stringContaining('Kai')));
    expect(bibleService.confirmRevision).not.toHaveBeenCalled();
    fireEvent.click(lock);
    await waitFor(() =>
      expect(bibleService.confirmRevision).toHaveBeenCalledWith('ser-ksg', 'kai', 'rev-kai-2', {
        conceptEventId: 'evt-1',
      }),
    );
  });

  it.each(['EDITOR', 'LETTERER'] as const)('mở workbench ở đúng revision cho %s', async (role) => {
    renderWithProviders(
      <EditorSeriesBibleView workspaceRole={role} readOnly={role === 'LETTERER'} />,
      {
        path: '/workspaces/:workspaceId/series/:seriesId/bible',
        url: '/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh',
      },
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Mở hồ sơ' }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh&workbench=minh&revisionId=rev-minh-1',
    );
  });

  it('keeps an exact historical revision in its era and passes the selected revision to the dossier', async () => {
    vi.mocked(bibleService.getEntryHistory).mockResolvedValue([
      revision({
        id: 'past',
        bibleEntryId: 'minh',
        versionNumber: 1,
        stageName: 'Thời thơ ấu',
        snapshotJson: JSON.stringify({
          Description: 'Mô tả bản cũ',
          DetailsJson: JSON.stringify({ ArtistNotes: 'Ghi chú bản cũ' }),
        }),
      }),
      revision({
        id: 'newer',
        bibleEntryId: 'minh',
        versionNumber: 3,
        stageName: 'Thời thơ ấu',
        reviewStatus: 'Draft',
      }),
      revision({
        id: 'adult',
        bibleEntryId: 'minh',
        versionNumber: 4,
        stageName: 'Trưởng thành',
        reviewStatus: 'Draft',
      }),
    ]);
    renderView('/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh&rev=past');
    expect(await screen.findByText('Mô tả bản cũ')).toBeInTheDocument();
    expect(screen.getByText('Ghi chú bản cũ')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Mở hồ sơ' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(screen.getByTestId('location')).toHaveTextContent('revisionId=past');

    fireEvent.click(screen.getByRole('tab', { name: 'Trưởng thành' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(screen.getByTestId('location')).toHaveTextContent('revisionId=adult');
  });

  it('filters artwork by revision status and preserves a pinned revision for a matching entry', async () => {
    const child = revision({
      id: 'draft-child',
      bibleEntryId: 'minh',
      stageName: 'Tuổi thơ',
      reviewStatus: 'Draft',
    });
    const adult = revision({
      id: 'redraw-adult',
      bibleEntryId: 'minh',
      stageName: 'Trưởng thành',
      reviewStatus: 'ReworkRequired',
    });
    vi.mocked(bibleService.getEntryHistory).mockResolvedValue([child, adult]);
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      {
        ...queueItem('minh', []),
        revisionId: child.id,
        reviewStatus: 'Draft',
        stageName: 'Tuổi thơ',
        assignedArtistUserId: 'editor-1',
        assignmentDueDate: '2026-12-20',
      },
      {
        ...queueItem('minh', []),
        revisionId: adult.id,
        reviewStatus: 'ReworkRequired',
        stageName: 'Trưởng thành',
        assignedArtistUserId: 'editor-1',
      },
      // Giao cho Artist khác: không phải việc của người đang xem.
      {
        ...queueItem('kai', [13]),
        revisionId: 'rev-kai-other',
        reviewStatus: 'Draft',
        assignedArtistUserId: 'artist-9',
      },
    ]);
    renderWithProviders(<EditorSeriesBibleView workspaceRole='ARTIST' readOnly />, {
      path: '/workspaces/:workspaceId/series/:seriesId/bible',
      url: '/workspaces/ws-1/series/ser-ksg/bible?cat=char',
    });
    const work = await screen.findByTestId('artist-assigned-bible-work');
    expect(work).toHaveTextContent('Việc được giao cho bạn (2)');
    expect(within(work).queryByTestId('artist-assigned-rev-kai-other')).toBeNull();
    // Bị trả vẽ lại xếp trước việc mới.
    expect(within(work).getAllByRole('listitem')[0]).toHaveTextContent('Trưởng thành');
    expect(within(work).getByTestId('artist-assigned-draft-child')).toHaveTextContent('Tuổi thơ');
    const filters = within(await screen.findByRole('group', { name: 'Lọc nhanh Series Bible' }));
    fireEvent.click(filters.getByRole('button', { name: /^Cần vẽ\s*\(1\)$/ }));
    expect(screen.queryByRole('button', { name: /Kai/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Minh Anh/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mở hồ sơ' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(screen.getByTestId('location')).toHaveTextContent('revisionId=draft-child');

    fireEvent.click(screen.getByRole('tab', { name: 'Tuổi thơ' }));
    fireEvent.click(filters.getByRole('button', { name: /^Cần vẽ lại\s*\(1\)$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(screen.getByTestId('location')).toHaveTextContent('queue=redraw');
    expect(screen.getByTestId('location')).toHaveTextContent('revisionId=draft-child');

    fireEvent.click(screen.getByRole('tab', { name: 'Trưởng thành' }));
    expect(screen.getAllByRole('button', { name: 'Mở hồ sơ' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(screen.getByTestId('location')).toHaveTextContent('revisionId=redraw-adult');

    fireEvent.click(
      within(within(work).getByTestId('artist-assigned-draft-child')).getByRole('button'),
    );
    expect(screen.getByTestId('location')).toHaveTextContent('rev=draft-child');
  });

  it('limits Editor review results to other artists and combines the queue with search', async () => {
    vi.mocked(bibleService.getBibleDesignQueue).mockResolvedValue([
      queueItem('kai', [13]),
      { ...queueItem('minh', [8]), artistUserId: 'editor-1' },
    ]);
    renderView();
    const filters = within(await screen.findByRole('group', { name: 'Lọc nhanh Series Bible' }));
    fireEvent.click(await filters.findByRole('button', { name: /^Chờ duyệt\s*\(1\)$/ }));
    expect(screen.queryByRole('button', { name: /Minh Anh/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kai/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở hồ sơ' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Minh' } });
    expect(screen.getByText('Không có mục khớp')).toBeInTheDocument();
    expect(filters.getByRole('button', { name: /^Chờ duyệt\s*\(0\)$/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it.each([
    { role: 'WRITER', label: /^Cần định nghĩa\s*\(1\)$/, name: 'Mục nháp' },
    { role: 'LETTERER', label: /^Đã khoá Canon\s*\(1\)$/, name: 'Minh Anh' },
  ])('shows only the relevant quick filter for $role', async ({ role, label, name }) => {
    const bible = await bibleService.getSeriesBible('ser-ksg');
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      ...bible,
      entries: [
        ...bible.entries,
        entry({ id: 'stub', name: 'Mục nháp', isStub: true }),
        entry({ id: 'crowd', name: 'Quần chúng', isStub: true, isCrowd: true }),
      ],
    });
    renderWithProviders(<EditorSeriesBibleView workspaceRole={role} readOnly />, {
      path: '/workspaces/:workspaceId/series/:seriesId/bible',
      url: '/workspaces/ws-1/series/ser-ksg/bible?cat=char',
    });
    const filters = within(await screen.findByRole('group', { name: 'Lọc nhanh Series Bible' }));
    // Writer có thêm "Có chương đang chờ" vì mục nháp của họ chặn bắt đầu sản xuất.
    expect(filters.getAllByRole('button')).toHaveLength(role === 'WRITER' ? 3 : 2);
    fireEvent.click(filters.getByRole('button', { name: label }));
    expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Kai|Quần chúng/ })).not.toBeInTheDocument();
  });

  it('Yêu cầu làm lại bắt buộc lý do; có lý do thì gọi requestReworkRevision', async () => {
    renderView('/workspaces/ws-1/series/ser-ksg/bible?entry=kai');
    fireEvent.click(await screen.findByRole('button', { name: 'Yêu cầu làm lại' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cần nhập lý do');
    expect(bibleService.requestReworkRevision).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc khi yêu cầu làm lại)'), {
      target: { value: '  Sẹo phải ở má trái  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu làm lại' }));
    await waitFor(() =>
      expect(bibleService.requestReworkRevision).toHaveBeenCalledWith(
        'ser-ksg',
        'kai',
        'rev-kai-2',
        { reason: 'Sẹo phải ở má trái' },
      ),
    );
  });

  it('ẩn hai nút khi chính mình là Artist đã nộp', async () => {
    vi.mocked(authService.getMe).mockResolvedValue({
      id: 'artist-1',
      email: 'artist@studio.test',
      role: 'USER',
      canCreateStudio: false,
    });
    renderView('/workspaces/ws-1/series/ser-ksg/bible?entry=kai');
    expect(
      await screen.findByText('Bạn đã nộp bản này — cần Editor khác xác nhận'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Khoá Canon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yêu cầu làm lại' })).not.toBeInTheDocument();
  });

  it('mục canon không có khối quyết định và không có nút sửa / thêm', async () => {
    renderView('/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh');
    expect(await screen.findByRole('heading', { name: 'Minh Anh' })).toBeInTheDocument();
    const preview = screen.getByRole('heading', { name: 'Minh Anh' }).closest('section')!;
    expect(within(preview).getByText('Đã khoá Canon')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Khoá Canon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm|\+ Era|Sửa/ })).not.toBeInTheDocument();
  });

  it('shows the dossier summary on the list detail without opening the dossier', async () => {
    const bible = await bibleService.getSeriesBible('ser-ksg');
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      ...bible,
      entries: bible.entries.map((e) =>
        e.id === 'minh'
          ? {
              ...minhCanon,
              effectiveRevision: {
                ...minhCanon.effectiveRevision!,
                events: [
                  {
                    id: 'e1',
                    type: 'Created',
                    actorId: null,
                    comment: null,
                    imageUrl: null,
                    eventHash: 'h',
                    createdAt: '2026-11-20T00:00:00Z',
                  },
                  {
                    id: 'e2',
                    type: 'Locked',
                    actorId: null,
                    comment: null,
                    imageUrl: null,
                    eventHash: 'h',
                    createdAt: '2026-11-21T00:00:00Z',
                  },
                ],
              },
            }
          : e,
      ),
    } as Awaited<ReturnType<typeof bibleService.getSeriesBible>>);
    vi.mocked(bibleService.getEntryUsages).mockResolvedValue([
      {
        chapterId: 'ch-1',
        chapterNumber: 1,
        chapterTitle: 'Khởi đầu',
        lineCount: 3,
        isScriptFrozen: true,
        isCanonSatisfied: true,
      },
    ] as Awaited<ReturnType<typeof bibleService.getEntryUsages>>);
    vi.mocked(bibleService.getConceptComments).mockResolvedValue([
      {
        id: 'c-1',
        revisionId: 'rev-minh-1',
        conceptEventId: 'evt-1',
        authorId: 'u-2',
        authorDisplayName: 'Writer Lan',
        body: 'Tóc dài hơn một chút',
        createdAt: '2026-11-21T00:00:00Z',
        replies: [],
      },
    ]);

    renderView('/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh');
    const summary = await screen.findByTestId('bible-entry-dossier-summary');
    const card = screen.getByRole('heading', { name: 'Minh Anh' }).closest('section')!;
    expect(card).toContainElement(summary);
    expect(await within(summary).findByText('Khởi đầu')).toBeInTheDocument();
    expect(within(summary).getByText('Xuất hiện ở chương')).toBeInTheDocument();
    expect(await within(summary).findByText('Tóc dài hơn một chút')).toBeInTheDocument();
    expect(within(summary).getByText('Việc cần làm tiếp')).toBeInTheDocument();
    expect(within(summary).getByText('Lịch sử duyệt')).toBeInTheDocument();
    expect(within(summary).getByText(/Khởi tạo phiên bản v2/)).toBeInTheDocument();
    expect(bibleService.getEntryUsages).toHaveBeenCalledWith('ser-ksg', 'minh');
    expect(bibleService.getConceptComments).toHaveBeenCalledWith('ser-ksg', 'minh', 'rev-minh-1');
    expect(screen.getByRole('button', { name: 'Mở hồ sơ' })).toBeInTheDocument();
  });

  it('shows the description only once when the notes repeat it', async () => {
    const bible = await bibleService.getSeriesBible('ser-ksg');
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      ...bible,
      entries: bible.entries.map((e) =>
        e.id === 'minh'
          ? {
              ...minhCanon,
              description: 'BULMA 1',
              detailsJson: JSON.stringify({ artistNotes: 'BULMA 1' }),
            }
          : e,
      ),
    } as Awaited<ReturnType<typeof bibleService.getSeriesBible>>);

    renderView('/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh');
    const heading = await screen.findByRole('heading', { name: 'Minh Anh' });
    const preview = heading.closest('section')!;
    expect(within(preview).getAllByText('BULMA 1')).toHaveLength(1);
    expect(within(preview).getAllByText('Mô tả')).toHaveLength(1);
  });

  it('shows read-only visualDna inside BibleEntryReviewPanel when present and hides when null (TASK-520)', async () => {
    const dnaText = 'Face: determined brow; Hair: spiky dark hair; Outfit: navy jacket';
    const bible = await bibleService.getSeriesBible('ser-ksg');
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      ...bible,
      entries: bible.entries.map((e) =>
        e.id === 'minh'
          ? {
              ...minhCanon,
              effectiveRevision: {
                ...minhCanon.effectiveRevision!,
                visualDna: dnaText,
              },
            }
          : e.id === 'kai'
            ? {
                ...kaiPending,
                pendingReviewRevision: {
                  ...kaiPending.pendingReviewRevision!,
                  visualDna: null,
                },
              }
            : e,
      ),
    } as Awaited<ReturnType<typeof bibleService.getSeriesBible>>);

    const { unmount } = renderView('/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=minh');
    const block = await screen.findByTestId('bible-visual-dna');
    expect(within(block).getByText(dnaText)).toHaveAttribute('lang', 'en');
    unmount();

    renderView('/workspaces/ws-1/series/ser-ksg/bible?cat=char&entry=kai');
    await screen.findByRole('heading', { name: 'Kai' });
    expect(screen.queryByTestId('bible-visual-dna')).not.toBeInTheDocument();
  });
});
