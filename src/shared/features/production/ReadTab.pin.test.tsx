import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReadTab } from './ReadTab';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { pageCommentService, type PageCommentDto } from '@/services/pageComment.service';
import { pipelineService } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '@/roles/producer/lib/chapterProduction';

vi.mock('@/services/page.service', () => ({ pageService: { fetchPagesByChapter: vi.fn() } }));
vi.mock('@/services/panel.service', () => ({ panelService: { getPanelsByPage: vi.fn() } }));
vi.mock('@/services/assignment.service', () => ({
  assignmentService: { getTaskGrid: vi.fn(), fetchChangeRequests: vi.fn() },
}));
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getScriptWorkingCopy: vi.fn() },
}));
vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: { fetchPageArtBlob: vi.fn() },
}));
vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: { listBySeries: vi.fn(), create: vi.fn() },
}));
vi.mock('@/services/pipeline.service', () => ({
  pipelineService: { fetchPipelineStages: vi.fn() },
}));
vi.mock('@/shared/features/chapter-reader/letteredPage', () => ({
  renderLetteredPage: vi.fn(async (_c: string, _s: string, pageId: string) => `blob:${pageId}`),
}));

const chapterInfo = {
  chapter: {
    id: 'chap-1',
    seriesId: 'series-1',
    chapterNumber: 1,
    status: 'InProduction',
    pageCount: 2,
  },
  phase: 'production',
} as unknown as Pick<ProducerChapterInfo, 'chapter' | 'phase'>;

const pages = [
  { id: 'page-1', chapterId: 'chap-1', pageNumber: 1, widthPx: 300, heightPx: 420 },
  { id: 'page-2', chapterId: 'chap-1', pageNumber: 2, widthPx: 300, heightPx: 420 },
];

const pinnedComment: PageCommentDto = {
  id: 'cmt-1',
  seriesId: 'series-1',
  chapterId: 'chap-1',
  chapterNumber: 1,
  pageId: 'page-2',
  pageNumber: 2,
  pinX: 0.25,
  pinY: 0.6,
  message: 'Thoại bị che',
  authorUserId: 'u-1',
  authorName: 'Lan',
  status: 'Open',
  createdAt: '2026-12-07T00:00:00Z',
};

function renderTab(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('ReadTab – ghim góp ý khi đọc liền cả chương (Q31)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(pages as never);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    } as never);
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({ rows: [] } as never);
    vi.mocked(chapterEditionService.fetchPageArtBlob).mockResolvedValue(null as never);
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue([]);
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([pinnedComment]);
    vi.mocked(pageCommentService.create).mockResolvedValue({ ...pinnedComment, id: 'cmt-2' });
  });

  it('Editor ghim góp ý theo toạ độ trên ảnh trang và gửi kèm pinX/pinY', async () => {
    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='editor'
        defaultViewMode='chapter'
        onNavigateTab={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByTestId('read-pin-mode'));
    const figure = await screen.findByTestId('read-page-figure-1');
    figure.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400 }) as DOMRect;
    fireEvent.click(figure, { clientX: 50, clientY: 100 });

    expect(screen.getByTestId('page-comment-pin-draft')).toHaveStyle({ left: '25%', top: '25%' });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Sửa bóng thoại  ' } });
    fireEvent.click(screen.getByTestId('read-pin-send'));

    await waitFor(() =>
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-1',
        pinX: 0.25,
        pinY: 0.25,
        message: 'Sửa bóng thoại',
      }),
    );
    await waitFor(() => expect(screen.queryByTestId('read-pin-draft')).not.toBeInTheDocument());
  });

  it('góp ý đã ghim hiện đúng vị trí trên trang của nó', async () => {
    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='producer'
        defaultViewMode='chapter'
        onNavigateTab={vi.fn()}
      />,
    );
    const pin = await screen.findByTestId('page-comment-pin-cmt-1');
    expect(pin).toHaveStyle({ left: '25%', top: '60%' });
  });

  it('ngoài chế độ ghim, bấm trang chỉ mở trang, không tạo góp ý', async () => {
    const onSelectPage = vi.fn();
    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='editor'
        defaultViewMode='chapter'
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByTestId('read-page-figure-2'));
    expect(onSelectPage).toHaveBeenCalledWith(2);
    expect(screen.queryByTestId('read-pin-draft')).not.toBeInTheDocument();
  });

  it('vai chỉ đọc (viewer) không có nút ghim và không có khu xử lý góp ý', async () => {
    const renderPageNotes = vi.fn(() => <div data-testid='notes-slot' />);
    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='viewer'
        defaultViewMode='chapter'
        renderPageNotes={renderPageNotes}
        onNavigateTab={vi.fn()}
      />,
    );
    await screen.findByTestId('read-page-figure-1');
    expect(screen.queryByTestId('read-pin-mode')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('read-mode-page'));
    await screen.findByTestId('read-mode-page');
    expect(screen.queryByTestId('notes-slot')).not.toBeInTheDocument();
    expect(renderPageNotes).not.toHaveBeenCalled();
  });

  it('Producer (dự phòng Q27) có khu xử lý góp ý ở chế độ từng trang', async () => {
    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='producer'
        currentPage={1}
        renderPageNotes={() => <div data-testid='notes-slot' />}
        onNavigateTab={vi.fn()}
      />,
    );
    expect(await screen.findByTestId('notes-slot')).toBeInTheDocument();
  });
});
