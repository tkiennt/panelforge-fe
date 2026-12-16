import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LettererScriptTab } from './LettererScriptTab';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { elementService } from '@/services/element.service';
import type { TaskGridDto } from '@/types';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getScriptWorkingCopy: vi.fn(),
  },
}));

vi.mock('@/services/chapterCast.service', () => ({
  chapterCastService: {
    getChapterCast: vi.fn(),
  },
}));

vi.mock('@/services/element.service', () => ({
  elementService: {
    fetchPageSnapshot: vi.fn(),
  },
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const defaultChapter: ChapterDto = {
  id: 'chap-1',
  seriesId: 'ser-1',
  chapterNumber: 1,
  title: 'Chương 1',
  status: 'InProduction',
  isScriptFrozen: true,
  scriptStatus: 'Frozen',
  versionVector: 1,
  pagesCount: 2,
  createdAt: '2026-10-01T00:00:00Z',
};

const defaultTaskGrid: TaskGridDto = {
  chapterId: 'chap-1',
  stages: [
    {
      id: 'stage-letter',
      name: 'Letter',
      stageOrder: 3,
      allowedRole: 'Letterer',
      isApprovalGate: true,
      granularity: 'Page',
      isEnabled: true,
      prerequisiteStageIds: [],
    },
  ],
  pages: [
    { id: 'p-1', pageNumber: 1 },
    { id: 'p-2', pageNumber: 2 },
  ],
  tasks: [],
  lots: [],
};

const renderScriptTab = (
  props: Partial<React.ComponentProps<typeof LettererScriptTab>> = {},
  route = '/workspaces/ws-1/series/ser-1/production?tab=script&page=1',
) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/production'
            element={
              <LettererScriptTab
                chapter={defaultChapter}
                phase='production'
                workspaceId='ws-1'
                seriesId='ser-1'
                taskGrid={defaultTaskGrid}
                currentUserId='user-me'
                letterStageIds={['st-letter']}
                {...props}
              />
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('LettererScriptTab (L07)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({ entities: [] } as any);
    vi.mocked(elementService.fetchPageSnapshot).mockResolvedValue({
      pageId: 'p-1',
      version: 1,
      pageNumber: 1,
      elements: [],
    });
  });

  it('lọc hiển thị dòng kịch bản theo 3 chế độ: Tất cả, Mô tả để vẽ, Thoại & SFX', async () => {
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({
      id: 'sc-1',
      chapterId: 'chap-1',
      versionNumber: 1,
      rows: [
        {
          key: 'row-1',
          lineId: 'l-1',
          page: 1,
          panel: 1,
          type: 'Action',
          text: 'Nhân vật A nhìn ra cửa sổ mưa rơi',
        },
        {
          key: 'row-2',
          lineId: 'l-2',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Nhân vật A',
          text: 'Trời mưa to quá!',
        },
        {
          key: 'row-3',
          lineId: 'l-3',
          page: 1,
          panel: 1,
          type: 'Sfx',
          text: 'RÀO RÀO',
        },
      ],
    } as any);

    renderScriptTab();

    await waitFor(() => {
      expect(screen.getByText('Nhân vật A nhìn ra cửa sổ mưa rơi')).toBeInTheDocument();
      expect(screen.getByText('Trời mưa to quá!')).toBeInTheDocument();
      expect(screen.getByText('RÀO RÀO')).toBeInTheDocument();
    });

    // Chuyển sang lọc "Mô tả để vẽ"
    const artFilterBtn = screen.getByRole('tab', { name: /Mô tả để vẽ/i });
    fireEvent.click(artFilterBtn);

    expect(screen.getByText('Nhân vật A nhìn ra cửa sổ mưa rơi')).toBeInTheDocument();
    expect(screen.queryByText('Trời mưa to quá!')).not.toBeInTheDocument();
    expect(screen.queryByText('RÀO RÀO')).not.toBeInTheDocument();

    // Chuyển sang lọc "Thoại & SFX"
    const txtFilterBtn = screen.getByRole('tab', { name: /Thoại & SFX/i });
    fireEvent.click(txtFilterBtn);

    expect(screen.queryByText('Nhân vật A nhìn ra cửa sổ mưa rơi')).not.toBeInTheDocument();
    expect(screen.getByText('Trời mưa to quá!')).toBeInTheDocument();
    expect(screen.getByText('RÀO RÀO')).toBeInTheDocument();
  });

  it('hiển thị nhãn "đã đặt trên trang" khi SFX khớp scriptLineId với phần tử trên trang', async () => {
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({
      id: 'sc-1',
      chapterId: 'chap-1',
      versionNumber: 1,
      rows: [
        {
          key: 'line:sfx-placed-id',
          lineId: 'sfx-placed-id',
          page: 1,
          panel: 1,
          type: 'Sfx',
          text: 'BÙM',
        },
        {
          key: 'line:sfx-unplaced-id',
          lineId: 'sfx-unplaced-id',
          page: 1,
          panel: 1,
          type: 'Sfx',
          text: 'XOẢNG',
        },
      ],
    } as any);

    vi.mocked(elementService.fetchPageSnapshot).mockResolvedValue({
      pageId: 'p-1',
      version: 1,
      pageNumber: 1,
      elements: [
        {
          elementId: 'el-sfx-1',
          elementType: 'SOUND_EFFECT',
          scriptLineId: 'sfx-placed-id',
          content: 'BÙM',
        } as any,
      ],
    });

    renderScriptTab();

    await waitFor(() => {
      expect(screen.getByText('đã đặt trên trang')).toBeInTheDocument();
      expect(screen.getByText('chưa đặt')).toBeInTheDocument();
    });
  });

  it('chỉ mở bàn chữ cho trang được giao và có thể làm', async () => {
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({
      id: 'sc-1',
      chapterId: 'chap-1',
      versionNumber: 1,
      rows: [
        {
          key: 'row-1',
          lineId: 'l-1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          text: 'Chào bạn',
        },
      ],
    } as any);

    const taskGrid = {
      ...defaultTaskGrid,
      tasks: [
        {
          id: 'letter-1',
          pageId: 'p-1',
          pipelineStageId: 'st-letter',
          assigneeUserId: 'user-me',
          status: 'Assigned',
          isStartable: true,
        },
      ],
    } as TaskGridDto;
    const { unmount } = renderScriptTab({ taskGrid });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Đặt chữ trang 1/i })).toBeInTheDocument();
    });

    unmount();

    const locked = renderScriptTab({
      taskGrid: { ...taskGrid, tasks: [{ ...taskGrid.tasks[0], isStartable: false }] },
    });
    expect(await screen.findByText('Chào bạn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đặt chữ trang 1/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Mô tả để vẽ/i }));
    expect(screen.getByText('Trang này không có dòng phù hợp bộ lọc.')).toBeInTheDocument();
    locked.unmount();

    renderScriptTab({ taskGrid, phase: 'postProduction' });

    await waitFor(() => {
      expect(screen.getByText('Chào bạn')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Đặt chữ trang 1/i })).not.toBeInTheDocument();
  });
});
