import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ChapterReaderView } from './ChapterReaderView';
import { pageService } from '@/services/page.service';
import { assignmentService } from '@/services/assignment.service';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChapterById: vi.fn().mockResolvedValue({ id: 'chap-1', chapterNumber: 1, title: 'Mở đầu' }),
    getChaptersBySeries: vi.fn().mockResolvedValue({ items: [] }),
    getScriptWorkingCopy: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: { getSeriesById: vi.fn().mockResolvedValue({ id: 'se-1', title: 'Đốm Lửa' }) },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn().mockResolvedValue([{ id: 'page-1', pageNumber: 1 }]),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn().mockResolvedValue([
      { id: 'panel-1', pageId: 'page-1', panelNumber: 1 },
      { id: 'panel-2', pageId: 'page-1', panelNumber: 2 },
    ]),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getChangeRequests: vi.fn().mockResolvedValue([]),
    getTaskGrid: vi.fn(),
    requestStageTaskChanges: vi.fn(),
    approveStageTask: vi.fn(),
  },
}));

vi.mock('@/shared/features/series-reader/useChapterPagesLoader', () => ({
  useChapterPagesLoader: () => ({ chapterDataMap: {}, loadChapter: vi.fn() }),
}));

const showToast = vi.fn();

const renderReader = () =>
  render(
    <MemoryRouter initialEntries={['/workspaces/ws-1/series/se-1/chapters/chap-1/read']}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/read'
          element={
            <ChapterReaderView
              currentUserId='u-editor'
              readerRole='editor'
              onShowToast={showToast}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );

describe('ChapterReaderView – trả sửa theo khung (Q35 / BR-39)', () => {
  beforeEach(() => {
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      tasks: [{ id: 'task-1', pageId: 'page-1', status: 'Submitted' }],
      stages: [],
      lots: [],
    } as any);
    vi.mocked(assignmentService.requestStageTaskChanges).mockReset();
    vi.mocked(assignmentService.requestStageTaskChanges).mockResolvedValue({} as any);
  });

  it('TASK-98.12 (N5): trang của chương tải lỗi thì hiện khung lỗi kèm Thử lại, không hiện chương trống', async () => {
    vi.mocked(pageService.getPagesByChapter).mockRejectedValueOnce(
      new Error('Không kết nối được máy chủ.'),
    );
    renderReader();

    expect(await screen.findByText('Không kết nối được máy chủ.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() =>
      expect(screen.queryByText('Không kết nối được máy chủ.')).not.toBeInTheDocument(),
    );
  });

  it('không tự chọn khung đầu tiên và chỉ gửi khi người duyệt đã chọn khung', async () => {
    renderReader();

    const input = await screen.findByPlaceholderText(/Nhập nhận xét chi tiết/);
    fireEvent.change(input, { target: { value: 'Mắt nhân vật lệch' } });

    expect(screen.getByText('Chưa chọn khung')).toBeInTheDocument();
    expect(screen.getByTestId('reader-change-blocker')).toBeInTheDocument();
    const reworkBtn = within(input.parentElement!).getByRole('button', { name: /Yêu cầu vẽ lại/ });
    expect(reworkBtn).toBeDisabled();

    fireEvent.click(document.getElementById('script-card-2')!);
    expect(screen.queryByTestId('reader-change-blocker')).not.toBeInTheDocument();
    expect(reworkBtn).toBeEnabled();
    fireEvent.click(reworkBtn);

    await waitFor(() =>
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith('chap-1', 'task-1', {
        items: [{ panelId: 'panel-2', layer: 'Artwork', comment: 'Mắt nhân vật lệch' }],
        comment: 'Mắt nhân vật lệch',
        reworkDueDate: expect.any(String),
      }),
    );
  });
});

describe('ChapterReaderView – duyệt trang', () => {
  beforeEach(() => {
    showToast.mockReset();
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      tasks: [
        { id: 'task-1', pageId: 'page-1', status: 'Submitted', currentSubmissionId: 'sub-1' },
      ],
      stages: [],
      lots: [],
    } as any);
  });

  it('gửi đúng lần nộp đang xem và báo lý do chặn từ API thay vì báo thành công', async () => {
    vi.mocked(assignmentService.approveStageTask).mockRejectedValue(
      new Error('Artist đã nộp bản mới, hãy xem bản mới trước khi duyệt.'),
    );
    renderReader();

    fireEvent.click(await screen.findByRole('button', { name: /Duyệt đạt trang này/ }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.anything(),
        'Artist đã nộp bản mới, hãy xem bản mới trước khi duyệt.',
        { tone: 'danger' },
      ),
    );
    expect(assignmentService.approveStageTask).toHaveBeenCalledWith('chap-1', 'task-1', 'sub-1');
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});
