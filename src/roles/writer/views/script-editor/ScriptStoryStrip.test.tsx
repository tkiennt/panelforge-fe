import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { storyService, type PlotThreadDto } from '@/services/story.service';
import { ScriptStoryStrip } from './ScriptStoryStrip';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: { outline: vi.fn(), threads: vi.fn() },
}));

vi.mock('@/services/series.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  seriesService: { updateStoryArc: vi.fn() },
}));

vi.mock('@/services/chapter.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chapterService: { updateChapter: vi.fn(), getChapterById: vi.fn() },
}));

const chapter = (id: string, chapterNumber: number, arcIds: string[] = []) => ({
  id,
  chapterNumber,
  title: null,
  status: 'Draft',
  scriptStatus: 'Draft' as const,
  inStoryOrder: null,
  storyTimeLabel: null,
  arcIds,
  rowVersion: 1,
});

const thread = (
  id: string,
  openedIn: string,
  beats: [PlotThreadDto['beats'][number]['beatKind'], string][],
  extra: Partial<PlotThreadDto> = {},
): PlotThreadDto => ({
  id,
  title: `Tuyến ${id}`,
  kind: 'Mystery',
  status: 'Open',
  openedInChapterId: openedIn,
  plannedPayoffChapter: null,
  resolvedInChapterId: null,
  ownerUserId: 'u',
  abandonReason: null,
  reopenReason: null,
  rowVersion: 1,
  entries: [],
  beats: beats.map(([beatKind, chapterId], i) => ({
    id: `${id}-${i}`,
    beatKind,
    chapterId,
    chapterNumber: 0,
    scriptLineId: null,
    lineOrder: null,
    narrationMode: null,
    quotedText: null,
    isLineDeleted: false,
    isRetracted: false,
    createdBy: 'u',
    createdAt: '',
    retractedAt: null,
    retractedBy: null,
    retractedReason: null,
  })),
  ...extra,
});

function renderStrip(extraProps: Partial<React.ComponentProps<typeof ScriptStoryStrip>> = {}) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <MemoryRouter>
          <ScriptStoryStrip
            workspaceId='w'
            seriesId='s'
            chapterId='c3'
            chapterNumber={3}
            chapterTitle='Đêm mưa'
            chapterReleaseDate='2027-01-20'
            {...extraProps}
          />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe('ScriptStoryStrip', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('nhóm tuyến theo việc tuyến làm ở chương đang viết', async () => {
    vi.mocked(storyService.outline).mockResolvedValue({
      seriesId: 's',
      arcs: [
        {
          id: 'a1',
          title: 'Đất nước Sóng',
          order: 1,
          goal: null,
          status: 'Active',
          reopenReason: null,
          rowVersion: 1,
          chapterIds: ['c3'],
        },
      ],
      chapters: [chapter('c1', 1), chapter('c3', 3, ['a1']), chapter('c5', 5)],
    });
    vi.mocked(storyService.threads).mockResolvedValue([
      thread('mo', 'c3', [['Setup', 'c3']]),
      thread('tien', 'c1', [
        ['Setup', 'c1'],
        ['Escalate', 'c3'],
      ]),
      thread('tra', 'c1', [
        ['Setup', 'c1'],
        ['Payoff', 'c3'],
      ]),
      thread('han', 'c1', [['Setup', 'c1']], { plannedPayoffChapter: 3 }),
      thread('qua', 'c1', [['Setup', 'c1']]),
      thread('sau', 'c5', [['Setup', 'c5']]),
      thread('bo', 'c1', [['Setup', 'c1']], { status: 'Abandoned' }),
    ]);

    renderStrip();

    expect(await screen.findByRole('link', { name: 'Đất nước Sóng' })).toHaveAttribute(
      'href',
      '/workspaces/w/series/s/story',
    );
    expect(
      within(screen.getByTestId('story-strip-opened')).getByText('Tuyến mo'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('story-strip-progress')).getByText('Tuyến tien'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('story-strip-payoff')).getByText('Tuyến tra'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('story-strip-due')).getByText('Tuyến han'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('story-strip-carried')).getByText('Tuyến qua'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Tuyến sau')).not.toBeInTheDocument();
    expect(screen.queryByText('Tuyến bo')).not.toBeInTheDocument();
  });

  it('ẩn khi chương không có arc và tuyến', async () => {
    vi.mocked(storyService.outline).mockResolvedValue({
      seriesId: 's',
      arcs: [],
      chapters: [chapter('c3', 3)],
    });
    vi.mocked(storyService.threads).mockResolvedValue([]);

    renderStrip();

    await vi.waitFor(() => expect(storyService.threads).toHaveBeenCalled());
    expect(screen.queryByTestId('script-story-strip')).not.toBeInTheDocument();
  });

  it('hiển thị, sửa và lưu tiền đề Series và dàn ý chương với expectedChapterVersion', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.outline).mockResolvedValue({ seriesId: 's', arcs: [], chapters: [] });
    vi.mocked(storyService.threads).mockResolvedValue([]);
    vi.mocked(seriesService.updateStoryArc).mockResolvedValue({ value: 'Tiền đề mới' });
    vi.mocked(chapterService.updateChapter).mockResolvedValue({
      id: 'c3',
      seriesId: 's',
      chapterNumber: 3,
      versionVector: 4,
      createdAt: '',
      pagesCount: 0,
      outline: 'Dàn ý mới',
    });

    const onSeriesStoryArcUpdated = vi.fn();
    const onChapterUpdated = vi.fn();

    renderStrip({
      seriesStoryArc: 'Tiền đề cũ',
      chapterOutline: 'Dàn ý cũ',
      chapterVersion: 3,
      canEditStoryMeta: true,
      onSeriesStoryArcUpdated,
      onChapterUpdated,
    });

    expect(
      within(screen.getByTestId('story-meta-premise')).getByText('Tiền đề cũ'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('story-meta-outline')).getByText('Dàn ý cũ'),
    ).toBeInTheDocument();

    await user.click(screen.getByTestId('edit-series-premise-btn'));
    const premiseInput = screen.getByTestId('story-meta-textarea');
    await user.clear(premiseInput);
    await user.type(premiseInput, 'Tiền đề mới');
    await user.click(screen.getByTestId('save-story-meta-btn'));

    expect(seriesService.updateStoryArc).toHaveBeenCalledWith('s', 'Tiền đề mới');
    await vi.waitFor(() => expect(onSeriesStoryArcUpdated).toHaveBeenCalledWith('Tiền đề mới'));

    await user.click(screen.getByTestId('edit-chapter-outline-btn'));
    const outlineInput = screen.getByTestId('story-meta-textarea');
    await user.clear(outlineInput);
    await user.type(outlineInput, 'Dàn ý mới');
    await user.click(screen.getByTestId('save-story-meta-btn'));

    expect(chapterService.updateChapter).toHaveBeenCalledWith('c3', {
      title: 'Đêm mưa',
      targetReleaseDate: '2027-01-20',
      outline: 'Dàn ý mới',
      expectedChapterVersion: 3,
    });
    await vi.waitFor(() =>
      expect(onChapterUpdated).toHaveBeenCalledWith(
        expect.objectContaining({ outline: 'Dàn ý mới', versionVector: 4 }),
      ),
    );

    // Xoá trắng dàn ý: phải gửi chuỗi rỗng, null thì BE giữ nguyên.
    await user.click(screen.getByTestId('edit-chapter-outline-btn'));
    await user.clear(screen.getByTestId('story-meta-textarea'));
    await user.click(screen.getByTestId('save-story-meta-btn'));
    expect(chapterService.updateChapter).toHaveBeenLastCalledWith(
      'c3',
      expect.objectContaining({ title: 'Đêm mưa', outline: '' }),
    );
  });

  it('hiện Alert khi lưu dàn ý gặp xung đột 409 và tải lại dữ liệu mới', async () => {
    const user = userEvent.setup();
    vi.mocked(storyService.outline).mockResolvedValue({ seriesId: 's', arcs: [], chapters: [] });
    vi.mocked(storyService.threads).mockResolvedValue([]);
    vi.mocked(chapterService.updateChapter).mockRejectedValue(
      Object.assign(new Error('Conflict'), { status: 409, code: 'STALE_DATA' }),
    );
    vi.mocked(chapterService.getChapterById).mockResolvedValue({
      id: 'c3',
      seriesId: 's',
      chapterNumber: 3,
      versionVector: 5,
      createdAt: '',
      pagesCount: 0,
      outline: 'Dàn ý từ server',
    });

    const onChapterUpdated = vi.fn();
    renderStrip({
      seriesStoryArc: 'Tiền đề',
      chapterOutline: 'Dàn ý cũ',
      chapterVersion: 3,
      canEditStoryMeta: true,
      onChapterUpdated,
    });

    await user.click(screen.getByTestId('edit-chapter-outline-btn'));
    await user.click(screen.getByTestId('save-story-meta-btn'));

    expect(await screen.findByTestId('outline-conflict-alert')).toBeInTheDocument();
    expect(chapterService.updateChapter).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('save-story-meta-btn')).toBeDisabled();

    await user.click(screen.getByTestId('reload-outline-btn'));
    expect(chapterService.getChapterById).toHaveBeenCalledWith('c3');
    await vi.waitFor(() =>
      expect(screen.getByTestId('story-meta-textarea')).toHaveValue('Dàn ý từ server'),
    );
    expect(onChapterUpdated).toHaveBeenCalledWith(expect.objectContaining({ versionVector: 5 }));
  });

  it('chỉ đọc dàn ý khi chương đã khoá và ẩn nút sửa với vai trò khác', async () => {
    vi.mocked(storyService.outline).mockResolvedValue({ seriesId: 's', arcs: [], chapters: [] });
    vi.mocked(storyService.threads).mockResolvedValue([]);

    const { rerender } = renderStrip({
      seriesStoryArc: 'Tiền đề',
      chapterOutline: 'Dàn ý đã chốt',
      chapterVersion: 2,
      canEditStoryMeta: true,
      isChapterLocked: true,
    });

    expect(screen.getByTestId('edit-series-premise-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('edit-chapter-outline-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('chapter-outline-locked-badge')).toBeInTheDocument();

    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <I18nProvider>
          <MemoryRouter>
            <ScriptStoryStrip
              workspaceId='w'
              seriesId='s'
              chapterId='c3'
              chapterNumber={3}
              chapterTitle='Đêm mưa'
              chapterReleaseDate='2027-01-20'
              seriesStoryArc='Tiền đề'
              chapterOutline='Dàn ý đã chốt'
              chapterVersion={2}
              canEditStoryMeta={false}
              isChapterLocked={false}
            />
          </MemoryRouter>
        </I18nProvider>
      </QueryClientProvider>,
    );

    expect(screen.queryByTestId('edit-series-premise-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('edit-chapter-outline-btn')).not.toBeInTheDocument();
  });
});
