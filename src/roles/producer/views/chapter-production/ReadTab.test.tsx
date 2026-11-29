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
import { pageCommentService } from '@/services/pageComment.service';
import { pipelineService } from '@/services/pipeline.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
    fetchPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
    getChangeRequests: vi.fn(),
    fetchChangeRequests: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getScriptWorkingCopy: vi.fn(),
  },
}));

vi.mock('@/services/chapter-edition.service', () => ({
  chapterEditionService: {
    getPageArtUrl: vi.fn(),
    fetchPageArtUrl: vi.fn(),
  },
}));

vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: {
    listBySeries: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock('@/services/pipeline.service', () => ({
  pipelineService: {
    getPipelineStages: vi.fn(),
    fetchPipelineStages: vi.fn(),
  },
}));

const mockChapterInfo: ProducerChapterInfo = {
  chapter: {
    id: 'chap-1',
    seriesId: 'series-1',
    chapterNumber: 1,
    title: 'Hồi 1: Bão nổi',
    status: 'InProduction',
    isScriptFrozen: true,
    totalPanels: 10,
    pageCount: 3,
  } as any,
  phase: 'production',
  pageCount: 3,
  locked: false,
  prog: [100, 50, 0],
};

const mockPages = [
  { id: 'page-1', chapterId: 'chap-1', pageNumber: 1, widthPx: 300, heightPx: 420 },
  { id: 'page-2', chapterId: 'chap-1', pageNumber: 2, widthPx: 300, heightPx: 420 },
  { id: 'page-3', chapterId: 'chap-1', pageNumber: 3, widthPx: 300, heightPx: 420 },
];

const mockPanelsPage1 = [
  {
    id: 'panel-1',
    pageId: 'page-1',
    panelNumber: 1,
    boundingBox: JSON.stringify({ x: 10, y: 10, width: 100, height: 100 }),
  },
  {
    id: 'panel-2',
    pageId: 'page-1',
    panelNumber: 2,
    boundingBox: JSON.stringify({ x: 10, y: 120, width: 100, height: 100 }),
  },
];

const mockScriptCopy = {
  contentHash: 'hash-1',
  lineCount: 2,
  rows: [
    { key: 'r1', page: 1, panel: 1, type: 'Action', label: 'Mô tả', text: 'Trời mưa gió lớn' },
    { key: 'r2', page: 1, panel: 2, type: 'Dialogue', label: 'Kai', text: 'Cơn bão đã tới!' },
  ],
};

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('ReadTab Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(mockPages as any);
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue(mockPages as any);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue(mockPanelsPage1 as any);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([]);
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue(mockScriptCopy as any);
    vi.mocked(chapterEditionService.fetchPageArtUrl).mockResolvedValue(
      'https://example.com/art1.png',
    );
    vi.mocked(chapterEditionService.getPageArtUrl).mockResolvedValue(
      'https://example.com/art1.png',
    );
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    vi.mocked(pipelineService.fetchPipelineStages).mockResolvedValue([]);
    vi.mocked(pipelineService.getPipelineStages).mockResolvedValue([]);
  });

  it('disabled ở hai đầu (Trang trước ở trang 1; Trang sau ở trang cuối)', async () => {
    const { rerender } = renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
    });

    const prevBtn = screen.getByText(/Trang trước/i);
    const nextBtn = screen.getByText(/Trang sau/i);
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    // Chuyển sang trang 3 (trang cuối)
    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReadTab chapterInfo={mockChapterInfo} currentPage={3} onNavigateTab={vi.fn()} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 3')).toBeInTheDocument();
    });

    const prevBtnAtEnd = screen.getByText(/Trang trước/i);
    const nextBtnAtEnd = screen.getByText(/Trang sau/i);
    expect(prevBtnAtEnd).not.toBeDisabled();
    expect(nextBtnAtEnd).toBeDisabled();
  });

  it('chọn trang gọi callback đúng số trang', async () => {
    const onSelectPage = vi.fn();
    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
    });

    // Bấm nút Trang sau
    const nextBtn = screen.getByText(/Trang sau/i);
    fireEvent.click(nextBtn);
    expect(onSelectPage).toHaveBeenCalledWith(2);

    // Bấm nút tab trang 3 trên dải trang
    const page3Btn = screen.getByRole('tab', { name: /Trang 3/i });
    fireEvent.click(page3Btn);
    expect(onSelectPage).toHaveBeenCalledWith(3);
  });

  it('khung có phiếu mở được đánh dấu viền đỏ stroke-rose-500', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([
      {
        id: 'cr-1',
        chapterId: 'chap-1',
        pageId: 'page-1',
        panelId: 'panel-1',
        description: 'Kiếm sai bên tay',
        status: 'Open',
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
    ]);

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Kiếm sai bên tay')).toBeInTheDocument();
      const rects = document.querySelectorAll('svg rect');
      expect(rects.length).toBeGreaterThan(0);
      const hasRoseStroke = Array.from(rects).some((r) =>
        r.getAttribute('class')?.includes('stroke-rose-500'),
      );
      expect(hasRoseStroke).toBe(true);
    });
  });

  it('phản đối hiện đúng: chỉ hiện chip Phản đối, không hiện vòng N; viền trái đỏ', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([
      {
        id: 'cr-dispute',
        chapterId: 'chap-1',
        pageId: 'page-1',
        panelId: 'panel-1',
        description: 'Thiếu vết sẹo má trái',
        status: 'Open',
        objectionReason: 'Minh Anh: sẹo chỉ có từ Ch.12 — đây là trang hồi tưởng.',
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
    ]);

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Thiếu vết sẹo má trái')).toBeInTheDocument();
    });

    // Chip chỉ là "Phản đối", tuyệt đối không có "vòng N"
    expect(screen.getByText(/^Phản đối$/i)).toBeInTheDocument();
    expect(screen.queryByText(/vòng/i)).not.toBeInTheDocument();

    // Nội dung phản đối với viền đỏ
    const objectionEl = screen.getByText(/Minh Anh: sẹo chỉ có từ Ch.12 — đây là trang hồi tưởng/i);
    expect(objectionEl).toBeInTheDocument();
    expect(objectionEl.className).toContain('border-rose-500');
  });

  it('trạng thái Verified là "Đã xác nhận" và Rejected là "Đã bác"', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([
      {
        id: 'cr-verified',
        chapterId: 'chap-1',
        pageId: 'page-1',
        description: 'Đã hoàn thành nét vẽ',
        status: 'Verified',
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
      {
        id: 'cr-rejected',
        chapterId: 'chap-1',
        pageId: 'page-1',
        description: 'Yêu cầu không phù hợp',
        status: 'Rejected',
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
    ]);

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
      expect(screen.getByText('Đã bác')).toBeInTheDocument();
    });
  });

  it('phiếu gắn khung không tìm thấy hiện "Khung" thay vì "K1", thiếu layer không ghi "Tranh"', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockResolvedValue([
      {
        id: 'cr-unknown-panel',
        chapterId: 'chap-1',
        pageId: 'page-1',
        panelId: 'panel-999-not-found',
        description: 'Khung bí ẩn',
        status: 'Open',
        responsibleUserId: 'u-1',
        createdByUserId: 'u-2',
        assignmentId: 'a-1',
        createdAt: '2026-11-20T10:00:00Z',
      } as any,
    ]);

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Khung bí ẩn')).toBeInTheDocument();
    });

    // Thẻ phiếu sửa không được ghi K1 hay Tranh
    const crCard = screen.getByText('Khung bí ẩn').closest('.rounded-lg');
    expect(crCard).not.toBeNull();
    expect(crCard?.textContent).not.toContain('K1');
    expect(crCard?.textContent).not.toContain('Tranh');
    // Header chỉ ghi "Khung"
    expect(screen.getByText(/^Khung$/)).toBeInTheDocument();
    // Không hiển thị "Editor" như tên người
    expect(screen.queryByText('Editor')).not.toBeInTheDocument();
  });

  it('gửi ghi chú gọi create với đúng pageId, xoá ô nhập khi thành công', async () => {
    const onShowToast = vi.fn();
    vi.mocked(pageCommentService.create).mockResolvedValue({
      id: 'c-new',
      message: 'Kiểm tra lại bóng thoại',
      pageId: 'page-1',
    } as any);

    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onNavigateTab={vi.fn()}
        onShowToast={onShowToast}
      />,
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Ghi chú cho Editor/i)).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText(/Ghi chú cho Editor/i);
    const sendBtn = screen.getByRole('button', { name: /^Gửi ghi chú$/i });

    expect(sendBtn).toBeDisabled();

    fireEvent.change(textarea, { target: { value: '  Kiểm tra lại bóng thoại  ' } });
    expect(sendBtn).not.toBeDisabled();

    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(pageCommentService.create).toHaveBeenCalledWith('chap-1', {
        pageId: 'page-1',
        message: 'Kiểm tra lại bóng thoại',
      });
      expect(onShowToast).toHaveBeenCalledWith('Đã gửi ghi chú', '');
    });

    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('đang gửi ở trang 1 rồi đổi sang trang 2: lỗi chỉ hiện ở trang 1 và nháp trang 1 được giữ', async () => {
    let rejectPromise: (reason?: any) => void;
    vi.mocked(pageCommentService.create).mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectPromise = reject;
        }),
    );

    const { rerender } = renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Ghi chú cho Editor/i)).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText(/Ghi chú cho Editor/i);
    fireEvent.change(textarea, { target: { value: 'Ghi chú trang 1' } });

    const sendBtn = screen.getByRole('button', { name: /^Gửi ghi chú$/i });
    fireEvent.click(sendBtn);

    // Chuyển sang trang 2 trong khi request đang gửi
    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReadTab chapterInfo={mockChapterInfo} currentPage={2} onNavigateTab={vi.fn()} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 2')).toBeInTheDocument();
    });

    // Trả về lỗi
    rejectPromise!(new Error('Lỗi mạng tại trang 1'));

    await waitFor(() => {
      // Ở trang 2, không hiện lỗi của trang 1
      expect(screen.queryByText('Lỗi mạng tại trang 1')).not.toBeInTheDocument();
    });

    // Quay lại trang 1: lỗi hiện tại trang 1 và nháp trang 1 vẫn còn
    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Lỗi mạng tại trang 1');
      const textareaPage1 = screen.getByPlaceholderText(/Ghi chú cho Editor/i);
      expect((textareaPage1 as HTMLTextAreaElement).value).toBe('Ghi chú trang 1');
    });
  });

  it('lỗi từng API (phiếu, ghi chú, khung, lưới) hiện lỗi, không hiện trạng thái trống; ô nhập và lịch sử luôn dùng được', async () => {
    vi.mocked(assignmentService.fetchChangeRequests).mockRejectedValue(new Error('Lỗi tải CR'));
    vi.mocked(pageCommentService.listBySeries).mockRejectedValue(new Error('Lỗi tải comment'));
    vi.mocked(panelService.getPanelsByPage).mockRejectedValue(new Error('Lỗi tải panel'));
    vi.mocked(assignmentService.getTaskGrid).mockRejectedValue(new Error('Lỗi tải grid'));

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Không thể tải phiếu sửa')).toBeInTheDocument();
      expect(screen.getByText('Không thể tải ghi chú')).toBeInTheDocument();
      expect(screen.getAllByText('Không thể tải danh sách khung').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Không thể tải tiến độ công đoạn')).toBeInTheDocument();
    });

    // Không được hiện "Chưa có nhận xét cho trang này."
    expect(screen.queryByText(/Chưa có nhận xét cho trang này/i)).not.toBeInTheDocument();

    // Ô nhập ghi chú và nút Lịch sử trang 1 luôn dùng được
    expect(screen.getByPlaceholderText(/Ghi chú cho Editor/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Gửi ghi chú/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lịch sử trang 1/i })).toBeInTheDocument();
  });

  it('trang không liên tục (1, 3, 5): tìm trang theo pageNumber và điều hướng đúng', async () => {
    const nonConsecutivePages = [
      { id: 'p-1', chapterId: 'chap-1', pageNumber: 1, widthPx: 300, heightPx: 420 },
      { id: 'p-3', chapterId: 'chap-1', pageNumber: 3, widthPx: 300, heightPx: 420 },
      { id: 'p-5', chapterId: 'chap-1', pageNumber: 5, widthPx: 300, heightPx: 420 },
    ];
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(nonConsecutivePages as any);

    const onSelectPage = vi.fn();
    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={3}
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 3')).toBeInTheDocument();
    });

    // Nút "‹ Trang trước" chuyển về trang 1 (không phải 2)
    const prevBtn = screen.getByText(/Trang trước/i);
    fireEvent.click(prevBtn);
    expect(onSelectPage).toHaveBeenCalledWith(1);

    // Nút "Trang sau ›" chuyển sang trang 5 (không phải 4)
    const nextBtn = screen.getByText(/Trang sau/i);
    fireEvent.click(nextBtn);
    expect(onSelectPage).toHaveBeenCalledWith(5);
  });

  it('mở lại URL có page khi dữ liệu tải chậm thì giữ đúng trang', async () => {
    let resolvePages: (value: any) => void;
    vi.mocked(pageService.fetchPagesByChapter).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePages = resolve;
        }),
    );

    const onSelectPage = vi.fn();
    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={3}
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );

    // Đang tải: không được gọi onSelectPage đưa về trang 1
    expect(onSelectPage).not.toHaveBeenCalled();

    // Dữ liệu về
    resolvePages!(mockPages);

    await waitFor(() => {
      expect(screen.getByText('Trang 3')).toBeInTheDocument();
    });
    // Vẫn ở trang 3, không bị ép về trang 1
    expect(onSelectPage).not.toHaveBeenCalled();
  });

  it('trang ngoài phạm vi (page=99) được đưa về trang gần nhất và gọi onSelectPage với replace: true', async () => {
    const onSelectPage = vi.fn();
    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={99}
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 3')).toBeInTheDocument();
    });

    expect(onSelectPage).toHaveBeenCalledWith(3, { replace: true });
  });

  it('chương 0 trang: hiện trạng thái trống không hiện điều hướng Trang 1', async () => {
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue([]);

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText(/chưa có trang vẽ/i)).toBeInTheDocument();
    });

    expect(screen.queryByText('‹ Trang trước')).not.toBeInTheDocument();
    expect(screen.queryByText('Trang sau ›')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('phím mũi tên chuyển focus sang nút tab trang mới', async () => {
    const onSelectPage = vi.fn();
    renderWithClient(
      <ReadTab
        chapterInfo={mockChapterInfo}
        currentPage={1}
        onSelectPage={onSelectPage}
        onNavigateTab={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
    });

    const page1Btn = screen.getByRole('tab', { name: /Trang 1/i });
    page1Btn.focus();

    fireEvent.keyDown(page1Btn, { key: 'ArrowRight' });

    expect(onSelectPage).toHaveBeenCalledWith(2);
    const page2Btn = screen.getByRole('tab', { name: /Trang 2/i });
    expect(document.activeElement).toBe(page2Btn);
  });

  it('tỷ lệ trang khác 300x420 thì ảnh và SVG vẫn dùng chung khung aspect-ratio', async () => {
    const widePages = [
      { id: 'page-wide', chapterId: 'chap-1', pageNumber: 1, widthPx: 1200, heightPx: 800 },
    ];
    vi.mocked(pageService.fetchPagesByChapter).mockResolvedValue(widePages as any);

    renderWithClient(
      <ReadTab chapterInfo={mockChapterInfo} currentPage={1} onNavigateTab={vi.fn()} />,
    );

    await waitFor(() => {
      const img = screen.getByAltText('Trang 1');
      const container = img.parentElement;
      expect(container).toHaveStyle({ aspectRatio: '1200 / 800' });
      const svg = container?.querySelector('svg');
      expect(svg).toHaveAttribute('viewBox', '0 0 1200 800');
      expect(svg).not.toHaveAttribute('preserveAspectRatio');
    });
  });
});
