import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/lib/i18n';
import { ToastProvider } from '@/shared/context/ToastContext';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { seriesCollaborationService } from '@/services/seriesCollaboration.service';
import { bibleService } from '@/services/bible.service';
import { storyService } from '@/services/story.service';
import { WriterPersonalSeriesView } from './WriterPersonalSeriesView';

const chapter = (n: number, over = {}) => ({
  id: `ch-${n}`,
  seriesId: 'ser-1',
  chapterNumber: n,
  title: `Tên ${n}`,
  targetReleaseDate: '2027-01-05',
  versionVector: 0,
  createdAt: '',
  pagesCount: 3,
  targetPageCount: 20,
  status: 'PreProduction',
  ...over,
});
const page = (items: unknown[]) =>
  ({ items, totalCount: items.length, pageIndex: 1, pageSize: 100, totalPages: 1 }) as never;
const storyChapter = (n: number, over = {}) => ({
  id: `ch-${n}`,
  arcIds: ['arc-1'],
  summary: { text: 'x' },
  ...over,
});

const mockStory = (
  chapters: unknown[],
  arcs: unknown[],
  threads: unknown[],
  entries: unknown[],
) => {
  vi.spyOn(storyService, 'outline').mockResolvedValue({
    seriesId: 'ser-1',
    arcs,
    chapters,
  } as never);
  vi.spyOn(storyService, 'linkGraph').mockResolvedValue({
    seriesId: 'ser-1',
    arcs,
    chapters: [],
    threads,
    bibleEntries: [],
  } as never);
  vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValue({ entries } as never);
};

const renderView = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/overview']}>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/overview'
                element={<WriterPersonalSeriesView />}
              />
              <Route path='*' element={<div data-testid='elsewhere' />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem('panelforge_lang', 'vi');
  vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
    id: 'ser-1',
    workspaceId: 'ws-1',
    title: 'Naruto',
    synopsis: null,
    canEditBasics: true,
  } as never);
  vi.spyOn(seriesCollaborationService, 'mine').mockResolvedValue([]);
});

describe('WriterPersonalSeriesView (spec V3 §13)', () => {
  it('series trống: một nút chính là Tạo chương, chỉ ra tóm tắt còn thiếu', async () => {
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue(page([]));
    mockStory([], [], [], []);
    renderView();

    const start = await screen.findByTestId('writer-series-start');
    expect(within(start).getByTestId('create-chapter-btn')).toHaveAttribute(
      'data-variant',
      'primary',
    );
    expect(document.querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
    expect(await screen.findByTestId('write-synopsis-btn')).toBeVisible();
    expect(await screen.findByText(/Cần ít nhất một chương có kịch bản/)).toBeVisible();
    expect(screen.queryByText('Tới lượt bạn')).toBeNull();
  });

  it('nhiều chương: viết tiếp chương đầu chưa có kịch bản, mỗi dòng nói còn thiếu gì', async () => {
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue(
      page([chapter(3, { pagesCount: 0, title: null }), chapter(1), chapter(2), chapter(4)]),
    );
    mockStory(
      [
        storyChapter(1),
        storyChapter(2, { summary: null }),
        storyChapter(3, { summary: null, arcIds: [] }),
        storyChapter(4),
      ],
      [{ id: 'arc-1', title: 'Đội 7', chapterIds: [] }],
      [
        { id: 't1', title: 'Phong ấn', status: 'Open', plannedPayoffChapter: 2, beats: [] },
        { id: 't3', title: 'Chưa tới', status: 'Open', plannedPayoffChapter: 4, beats: [] },
        { id: 't2', title: 'Đã trả', status: 'Resolved', plannedPayoffChapter: 1, beats: [] },
      ],
      [
        { id: 'e1', category: 'Character' },
        { id: 'e2', category: 'Prop' },
        { id: 'e3', category: 'Terminology' },
      ],
    );
    renderView();

    expect(await screen.findByTestId('continue-writing-btn')).toHaveTextContent('Viết Chương 3');
    expect(screen.getByTestId('create-chapter-btn')).toHaveAttribute('data-variant', 'secondary');
    expect(screen.getAllByTestId(/^chapter-row-/).map((x) => x.dataset.testid)).toEqual([
      'chapter-row-ch-1',
      'chapter-row-ch-2',
      'chapter-row-ch-3',
      'chapter-row-ch-4',
    ]);
    await waitFor(() =>
      expect(screen.getByTestId('chapter-row-ch-3')).toHaveTextContent(
        'Còn thiếu: kịch bản, tên chương, tóm tắt chương, arc',
      ),
    );
    expect(screen.getByTestId('chapter-row-ch-2')).toHaveTextContent('Còn thiếu: tóm tắt chương');
    expect(screen.getByTestId('chapter-row-ch-1')).toHaveTextContent('3/20 trang · Đội 7');
    expect(screen.getByTestId('chapter-row-ch-1')).not.toHaveTextContent('Còn thiếu');
    expect(screen.getByTestId('series-story-summary')).toHaveTextContent('1 arc, 3 tuyến truyện');
    expect(screen.getByTestId('series-story-summary')).toHaveTextContent(
      /qua chương dự kiến: Phong ấn$/,
    );
    expect(screen.getByTestId('series-bible-summary')).toHaveTextContent(
      'Nhân vật1Thuật ngữ & Đạo cụ2',
    );
  });

  it('đổi tên tại dòng giữ nguyên ngày phát hành', async () => {
    const user = userEvent.setup();
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue(page([chapter(1)]));
    mockStory([storyChapter(1)], [], [], []);
    const update = vi
      .spyOn(chapterService, 'updateChapter')
      .mockResolvedValue(chapter(1, { title: 'Mới' }) as never);
    renderView();

    await user.click(await screen.findByTestId('chapter-edit-ch-1'));
    const input = screen.getByTestId('edit-chapter-title-input');
    await user.clear(input);
    await user.type(input, 'Mới');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(update).toHaveBeenCalledWith('ch-1', {
      chapterNumber: 1,
      title: 'Mới',
      targetReleaseDate: '2027-01-05',
      expectedChapterVersion: 0,
    });
    await waitFor(() => expect(screen.queryByTestId('edit-chapter-title-input')).toBeNull());
  });

  it('đang hợp tác: gửi chương ngay tại dòng, góp ý của Studio nằm ở đúng chương', async () => {
    const user = userEvent.setup();
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue(
      page([chapter(1), chapter(2), chapter(3, { pagesCount: 0 })]),
    );
    mockStory([], [], [], []);
    vi.spyOn(seriesCollaborationService, 'mine').mockResolvedValue([
      {
        id: 'col-1',
        sourceSeriesId: 'ser-1',
        studioWorkspaceId: 'studio',
        studioName: 'KomaForge',
        studioSeriesId: 'studio-ser',
        status: 'Active',
        samples: [],
      } as never,
    ]);
    const states = (second: 'Ready' | 'InStudio') =>
      [
        { chapterId: 'ch-1', chapterNumber: 1, state: 'InStudio', studioChapterId: 's-1' },
        {
          chapterId: 'ch-2',
          chapterNumber: 2,
          state: second,
          studioChapterId: second === 'InStudio' ? 's-2' : null,
        },
        { chapterId: 'ch-3', chapterNumber: 3, state: 'NoScript', studioChapterId: null },
      ] as never;
    vi.spyOn(seriesCollaborationService, 'studioChapters')
      .mockResolvedValueOnce(states('Ready'))
      .mockResolvedValue(states('InStudio'));
    const send = vi
      .spyOn(seriesCollaborationService, 'sendToStudio')
      .mockResolvedValue({ versionNumber: 1 } as never);
    vi.spyOn(chapterService, 'getScriptComments').mockImplementation(async (id) =>
      id === 's-1' ? ([{ status: 'Open' }, { status: 'Resolved' }] as never) : [],
    );
    renderView();

    const link = await screen.findByRole('link', { name: /^1 góp ý ở Studio/ });
    expect(link.getAttribute('href')).toContain('/workspaces/studio/series/studio-ser/');
    expect(
      within(screen.getByTestId('chapter-row-ch-1')).getByRole('link', {
        name: /^1 góp ý ở Studio/,
      }),
    ).toBe(link);
    expect(screen.getByTestId('chapter-action-ch-1')).toHaveAttribute(
      'href',
      link.getAttribute('href'),
    );
    expect(screen.getByTestId('continue-writing-btn')).toHaveTextContent('Viết Chương 3');
    expect(screen.getAllByTestId(/^send-to-studio-/)).toHaveLength(1);

    await user.click(screen.getByTestId('send-to-studio-2'));
    expect(send).toHaveBeenCalledWith('ser-1', 'ch-2');
    await waitFor(() =>
      expect(screen.getByTestId('studio-chapter-state-2')).toHaveTextContent('Đã ở Studio'),
    );
    expect(screen.queryByTestId('series-propose')).toBeNull();
  });

  it('chưa biết chương nào ở Studio thì chưa gợi ý chương viết tiếp', async () => {
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue(page([chapter(1)]));
    mockStory([], [], [], []);
    vi.spyOn(seriesCollaborationService, 'mine').mockRejectedValue(new Error('x'));
    renderView();

    expect(await screen.findByTestId('chapter-row-ch-1')).toBeVisible();
    expect(screen.queryByTestId('continue-writing-btn')).toBeNull();
    expect(screen.getByTestId('create-chapter-btn')).toHaveAttribute('data-variant', 'secondary');
  });

  it('409 khi đổi tên: báo lỗi và tải lại danh sách để lần sau có phiên bản mới', async () => {
    const user = userEvent.setup();
    const load = vi
      .spyOn(chapterService, 'getChaptersBySeries')
      .mockResolvedValue(page([chapter(1)]));
    mockStory([], [], [], []);
    vi.spyOn(chapterService, 'updateChapter').mockRejectedValue(
      Object.assign(new Error('Chương đã đổi'), { status: 409 }),
    );
    renderView();

    await user.click(await screen.findByTestId('chapter-edit-ch-1'));
    await user.type(screen.getByTestId('edit-chapter-title-input'), '!');
    const before = load.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Chương đã đổi')).toBeVisible();
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(before));
  });
});
