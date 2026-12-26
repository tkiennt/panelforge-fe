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

  it.each(['ARTIST', 'LETTERER'] as const)(
    'không tải hay hiển thị ghi chú cho %s',
    async (contributorRole) => {
      renderTab(
        <ReadTab
          chapterInfo={chapterInfo}
          role='viewer'
          contributorRole={contributorRole}
          currentPage={2}
          onNavigateTab={vi.fn()}
        />,
      );
      await screen.findByRole('tabpanel');
      expect(pageCommentService.listBySeries).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByText('Nhận xét')).not.toBeInTheDocument());
      expect(screen.queryByText(pinnedComment.message)).not.toBeInTheDocument();
      expect(screen.queryByText('Không thể tải ghi chú')).not.toBeInTheDocument();
    },
  );
  it('Writer vẫn đọc được ghi chú', async () => {
    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='viewer'
        contributorRole='WRITER'
        currentPage={2}
        onNavigateTab={vi.fn()}
      />,
    );
    expect(await screen.findByText(pinnedComment.message)).toBeInTheDocument();
  });
  it.each([403, 500])('vai chưa rõ chỉ ẩn lỗi ghi chú 403, mã %i', async (status) => {
    vi.mocked(pageCommentService.listBySeries).mockRejectedValueOnce(
      Object.assign(new Error('notes'), { status }),
    );
    renderTab(<ReadTab chapterInfo={chapterInfo} role='viewer' onNavigateTab={vi.fn()} />);
    await screen.findByRole('tabpanel');
    expect(pageCommentService.listBySeries).toHaveBeenCalledTimes(1);
    if (status === 403) expect(screen.queryByText('Không thể tải ghi chú')).not.toBeInTheDocument();
    else expect(await screen.findByText('Không thể tải ghi chú')).toBeInTheDocument();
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
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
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

  it('ghim trong panel gửi đúng panelId của panel chứa điểm ghim', async () => {
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pageId) => {
      if (pageId === 'page-1') {
        return [
          {
            id: 'panel-1',
            pageId: 'page-1',
            panelNumber: 1,
            readingOrder: 1,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.4, coordinateSpace: 'page' },
            }),
            createdAt: '2026-12-07T00:00:00Z',
          },
          {
            id: 'panel-2',
            pageId: 'page-1',
            panelNumber: 2,
            readingOrder: 2,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.55, w: 0.9, h: 0.4, coordinateSpace: 'page' },
            }),
            createdAt: '2026-12-07T00:00:00Z',
          },
        ] as never;
      }
      return [] as never;
    });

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
    // (0.25, 0.25) nằm trong panel-1 (0.05..0.95 x 0.05..0.45)
    fireEvent.click(figure, { clientX: 50, clientY: 100 });

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Sửa nét mặt' } });
    fireEvent.click(screen.getByTestId('read-pin-send'));

    await waitFor(() =>
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-1',
        panelId: 'panel-1',
        pinX: 0.25,
        pinY: 0.25,
        message: 'Sửa nét mặt',
      }),
    );
  });

  it('ghim ở rãnh giữa hai panel không gửi panelId (ghim cấp trang)', async () => {
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pageId) => {
      if (pageId === 'page-1') {
        return [
          {
            id: 'panel-1',
            pageId: 'page-1',
            panelNumber: 1,
            readingOrder: 1,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.4, coordinateSpace: 'page' },
            }),
            createdAt: '2026-12-07T00:00:00Z',
          },
          {
            id: 'panel-2',
            pageId: 'page-1',
            panelNumber: 2,
            readingOrder: 2,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.55, w: 0.9, h: 0.4, coordinateSpace: 'page' },
            }),
            createdAt: '2026-12-07T00:00:00Z',
          },
        ] as never;
      }
      return [] as never;
    });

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
    // (0.5, 0.5) nằm ở rãnh giữa y=0.45 và y=0.55
    fireEvent.click(figure, { clientX: 100, clientY: 200 });

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Rãnh hơi rộng' } });
    fireEvent.click(screen.getByTestId('read-pin-send'));

    await waitFor(() => expect(pageCommentService.create).toHaveBeenCalled());
    const [, sentBody] = vi.mocked(pageCommentService.create).mock.calls[0];
    expect(sentBody).toEqual({
      pageId: 'page-1',
      pinX: 0.5,
      pinY: 0.5,
      message: 'Rãnh hơi rộng',
    });
    expect('panelId' in sentBody).toBe(false);
  });

  it('chế độ cả chương: ghim ở trang khác trang hiện tại chờ tải panel của đúng trang đó và gửi đúng panelId', async () => {
    let resolvePage2Panels!: (value: unknown) => void;
    const page2PanelsPromise = new Promise((resolve) => {
      resolvePage2Panels = resolve;
    });

    vi.mocked(panelService.getPanelsByPage).mockImplementation((pageId) => {
      if (pageId === 'page-1') {
        return Promise.resolve([
          {
            id: 'p1-panel',
            pageId: 'page-1',
            panelNumber: 1,
            readingOrder: 1,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.9, coordinateSpace: 'page' },
            }),
            createdAt: '2026-12-07T00:00:00Z',
          },
        ] as never);
      }
      if (pageId === 'page-2') {
        return page2PanelsPromise as never;
      }
      return Promise.resolve([] as never);
    });

    renderTab(
      <ReadTab
        chapterInfo={chapterInfo}
        role='editor'
        currentPage={1}
        defaultViewMode='chapter'
        onNavigateTab={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByTestId('read-pin-mode'));
    const figure2 = await screen.findByTestId('read-page-figure-2');
    figure2.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400 }) as DOMRect;
    fireEvent.click(figure2, { clientX: 50, clientY: 100 });

    expect(panelService.getPanelsByPage).toHaveBeenCalledWith('page-2');

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ghim ở trang 2' } });
    fireEvent.click(screen.getByTestId('read-pin-send'));

    // Chưa tải xong panel trang 2 -> chưa gửi request tạo góp ý và không lấy nhầm panel trang 1
    await Promise.resolve();
    expect(pageCommentService.create).not.toHaveBeenCalled();

    resolvePage2Panels([
      {
        id: 'p2-panel',
        pageId: 'page-2',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({
          normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.4, coordinateSpace: 'page' },
        }),
        createdAt: '2026-12-07T00:00:00Z',
      },
    ]);

    await waitFor(() =>
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-2',
        panelId: 'p2-panel',
        pinX: 0.25,
        pinY: 0.25,
        message: 'Ghim ở trang 2',
      }),
    );
  });

  it('ghim vẫn hoạt động trên trang có khung xiên, borderless và khung % cũ không nhãn', async () => {
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pageId) => {
      if (pageId === 'page-1') {
        return [
          {
            id: 'legacy-pct-panel',
            pageId: 'page-1',
            panelNumber: 1,
            readingOrder: 1,
            boundingBox: JSON.stringify({ x: 10, y: 10, w: 35, h: 35 }),
            createdAt: '2026-12-07T00:00:00Z',
          },
          {
            id: 'slanted-borderless-panel',
            pageId: 'page-1',
            panelNumber: 2,
            readingOrder: 2,
            boundingBox: JSON.stringify({
              normalized: { x: 0.1, y: 0.5, w: 0.8, h: 0.4, coordinateSpace: 'page' },
              borderless: true,
              corners: [
                { x: 0, y: 0 },
                { x: 1, y: 0.2 },
                { x: 1, y: 1 },
                { x: 0, y: 0.8 },
              ],
            }),
            createdAt: '2026-12-07T00:00:00Z',
          },
        ] as never;
      }
      return [] as never;
    });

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
    // Điểm (0.25, 0.25) thuộc khung % cũ không nhãn (10..45%)
    fireEvent.click(figure, { clientX: 50, clientY: 100 });

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Khung dữ liệu cũ' } });
    fireEvent.click(screen.getByTestId('read-pin-send'));

    await waitFor(() =>
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-1',
        panelId: 'legacy-pct-panel',
        pinX: 0.25,
        pinY: 0.25,
        message: 'Khung dữ liệu cũ',
      }),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Tiếp tục ghim vào khung xiên + borderless ở (0.5, 0.7)
    fireEvent.click(figure, { clientX: 100, clientY: 280 });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Khung xiên không viền' } });
    fireEvent.click(screen.getByTestId('read-pin-send'));

    await waitFor(() =>
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-1',
        panelId: 'slanted-borderless-panel',
        pinX: 0.5,
        pinY: 0.7,
        message: 'Khung xiên không viền',
      }),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
