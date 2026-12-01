import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { EditorScheduleView } from './EditorScheduleView';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { useEditorQueue } from '@/roles/editor/hooks';
import {
  makeChapter,
  makeEditorQueueResult,
  makeSeries,
  paged,
  renderWithProviders,
} from '@/roles/editor/test-utils';

vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesList: vi.fn() },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChaptersBySeries: vi.fn() },
}));
vi.mock('@/roles/editor/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/roles/editor/hooks')>();
  return { ...actual, useEditorQueue: vi.fn() };
});

const DAY = 24 * 60 * 60 * 1000;
const isoDay = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * DAY);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

type SeriesWithRole = SeriesDto & { currentUserRole: string };
const editorSeries: SeriesWithRole = {
  ...makeSeries({ id: 'ser-ksg', title: 'Kiếm Sĩ Gió' }),
  currentUserRole: 'Editor',
};
const artistSeries: SeriesWithRole = {
  ...makeSeries({ id: 'ser-ttd', title: 'Tiệm Trà Đêm' }),
  currentUserRole: 'Artist',
};

describe('E03 · EditorScheduleView (lịch hạn chỉ xem)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useEditorQueue).mockReturnValue(
      makeEditorQueueResult({
        queue: [
          {
            id: 'q-1',
            kind: 'Page',
            phase: 'Production',
            seriesId: 'ser-ksg',
            chapterId: 'ch-12',
            waitingSince: null,
            target: { screen: 'E11', chapterId: 'ch-12' },
          },
        ],
      }),
    );
    vi.mocked(seriesService.getSeriesList).mockResolvedValue([editorSeries, artistSeries]);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue(
      paged([
        makeChapter({
          id: 'ch-12',
          seriesId: 'ser-ksg',
          chapterNumber: 12,
          title: 'Cơn bão đầu mùa',
          status: 'InProduction',
          createdAt: new Date(Date.now() - 10 * DAY).toISOString(),
          targetReleaseDate: isoDay(3),
        }),
        makeChapter({
          id: 'ch-11',
          seriesId: 'ser-ksg',
          chapterNumber: 11,
          title: 'Lời thề',
          status: 'ChapterApproved',
          createdAt: new Date(Date.now() - 20 * DAY).toISOString(),
          targetReleaseDate: isoDay(-2),
        }),
        makeChapter({
          id: 'ch-13',
          seriesId: 'ser-ksg',
          chapterNumber: 13,
          title: 'Người lạ',
          status: 'PreProduction',
          createdAt: new Date(Date.now() - 2 * DAY).toISOString(),
          targetReleaseDate: isoDay(25),
        }),
        makeChapter({
          id: 'ch-10',
          seriesId: 'ser-ksg',
          chapterNumber: 10,
          title: 'Đã phát hành',
          status: 'HandedOffAndPublished',
          createdAt: new Date(Date.now() - 40 * DAY).toISOString(),
          targetReleaseDate: isoDay(-14),
        }),
      ]),
    );
  });

  const renderView = () =>
    renderWithProviders(<EditorScheduleView currentUserId='editor-1' workspaceRole='EDITOR' />, {
      path: '/workspaces/:workspaceId/schedule',
      url: '/workspaces/ws-1/schedule',
    });

  it('chỉ hiện series mình là Editor và bỏ chương đã phát hành', async () => {
    renderView();

    expect(await screen.findByText('Ch.12 · Cơn bão đầu mùa')).toBeInTheDocument();
    expect(screen.getAllByText('Kiếm Sĩ Gió').length).toBeGreaterThan(0);
    expect(screen.queryByText('Tiệm Trà Đêm')).not.toBeInTheDocument();
    expect(chapterService.getChaptersBySeries).toHaveBeenCalledTimes(1);
    expect(chapterService.getChaptersBySeries).toHaveBeenCalledWith('ser-ksg', 1, 100);
    expect(screen.queryByText(/Ch\.10/)).not.toBeInTheDocument();
  });

  it('chỉ xem: không có nút sửa hạn hay kéo thả', async () => {
    renderView();
    await screen.findByText('Ch.12 · Cơn bão đầu mùa');

    expect(screen.getByText(/chỉ xem/i)).toBeInTheDocument();
    // Gantt chung dùng button cho chương điều hướng; không có nút sửa hạn hay kéo thả
    expect(screen.queryByRole('button', { name: /sửa hạn|đổi hạn/i })).not.toBeInTheDocument();
    expect(document.querySelector('[draggable="true"]')).toBeNull();
  });

  it('gắn chip Trễ / ≤ 7 ngày và đưa chương vào Cần chú ý kèm tình trạng góc nhìn Editor', async () => {
    renderView();
    const ch12 = await screen.findByText('Ch.12 · Cơn bão đầu mùa');
    expect(within(ch12.closest('button')!).getByText('≤ 7 ngày')).toBeInTheDocument();
    const ch11 = screen.getByText('Ch.11 · Lời thề');
    expect(within(ch11.closest('button')!).getByText('Trễ')).toBeInTheDocument();

    expect(screen.getByText(/Kiếm Sĩ Gió · Ch\.12/)).toBeInTheDocument();
    expect(screen.getByText(/Kiếm Sĩ Gió · Ch\.11/)).toBeInTheDocument();
    expect(screen.queryByText(/Kiếm Sĩ Gió · Ch\.13/)).not.toBeInTheDocument();
    expect(screen.getByText(/1 mục chờ bạn/)).toBeInTheDocument();
  });

  it('bấm nhãn chương điều hướng sang tab sản xuất của chương', async () => {
    renderView();
    const label = await screen.findByText('Ch.12 · Cơn bão đầu mùa');
    fireEvent.click(label);
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-12',
    );
  });
});
