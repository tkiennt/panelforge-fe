import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { openComboboxOptions, pickComboboxOption } from '@/test/combobox';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditionPageAssignment } from './EditionPageAssignment';
import {
  chapterEditionService,
  type PageTranslationStatusDto,
} from '@/services/chapter-edition.service';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { getEditionPages: vi.fn(), assignEditionPages: vi.fn() },
}));
vi.mock('@/services/series.service', () => ({ seriesService: { getSeriesMembers: vi.fn() } }));

const page = (
  pageNumber: number,
  over: Partial<PageTranslationStatusDto> = {},
): PageTranslationStatusDto => ({
  pageId: `p${pageNumber}`,
  pageNumber,
  status: 'InProgress',
  translatedBalloons: 0,
  totalBalloons: 3,
  isGate2Approved: true,
  hasStaleBalloons: false,
  hasHardOverflow: false,
  assigneeUserId: 'u-lead',
  assigneeName: 'Linh',
  isLeadAssignee: true,
  ...over,
});

const member = (userId: string, fullName: string, seriesRole: string): SeriesMemberDto => ({
  id: `m-${userId}`,
  seriesId: 's1',
  userId,
  fullName,
  email: `${userId}@test.com`,
  seriesRole,
  joinedAt: '2026-11-01T00:00:00Z',
  status: 'Active',
});

const renderPanel = (canAssign = true) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <EditionPageAssignment
        workspaceId='w1'
        seriesId='s1'
        chapterId='c1'
        lang='en'
        leadName='Linh'
        canAssign={canAssign}
      />
    </QueryClientProvider>,
  );

describe('EditionPageAssignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(seriesService.getSeriesMembers).mockResolvedValue([
      member('u-lead', 'Linh', 'Letterer'),
      member('u-minh', 'Minh', 'Letterer'),
      member('u-artist', 'An', 'Artist'),
    ]);
    vi.mocked(chapterEditionService.assignEditionPages).mockResolvedValue(undefined);
  });

  it('chọn dải trang bằng Shift rồi giao cho một Letterer khác; chỉ Letterer có trong danh sách', async () => {
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([
      page(1),
      page(2),
      page(3),
      page(4, { status: 'Submitted' }),
    ]);
    renderPanel();

    fireEvent.click(await screen.findByTestId('edition-page-tile-1'));
    fireEvent.click(screen.getByTestId('edition-page-tile-3'), { shiftKey: true });
    expect(screen.getByTestId('edition-page-tile-4')).toBeDisabled();

    const input = await screen.findByTestId('edition-page-assignee-select');
    await waitFor(async () =>
      expect((await openComboboxOptions(input)).map((o) => o.textContent)).toEqual([
        'Linh',
        'Minh',
      ]),
    );
    await pickComboboxOption(input, 'Minh');
    fireEvent.click(screen.getByTestId('edition-page-assign-confirm'));

    await waitFor(() =>
      expect(chapterEditionService.assignEditionPages).toHaveBeenCalledWith(
        'c1',
        'en',
        ['p1', 'p2', 'p3'],
        'u-minh',
      ),
    );
  });

  it('bấm thẻ một người chọn các trang chưa nộp của người đó', async () => {
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([
      page(1),
      page(2, { assigneeUserId: 'u-minh', assigneeName: 'Minh', isLeadAssignee: false }),
      page(3, {
        assigneeUserId: 'u-minh',
        assigneeName: 'Minh',
        isLeadAssignee: false,
        status: 'Approved',
      }),
    ]);
    renderPanel();

    fireEvent.click(await screen.findByTestId('edition-person-u-minh'));
    expect(screen.getByTestId('edition-page-tile-2')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('edition-page-tile-1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('không phải Producer hoặc ấn bản đã qua duyệt: chỉ xem, không chọn được trang', async () => {
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([page(1)]);
    renderPanel(false);

    expect(await screen.findByTestId('edition-page-tile-1')).toBeDisabled();
    expect(seriesService.getSeriesMembers).not.toHaveBeenCalled();
  });
});
